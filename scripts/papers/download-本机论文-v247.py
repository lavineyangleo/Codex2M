"""Codex2M DOI adapter. Uses the installed doi2full-text skill, never xydata."""
import hashlib
import html
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import tempfile
import unicodedata
from html.parser import HTMLParser
from urllib.parse import quote, urljoin, urlsplit
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler, Request


def public_url(url):
    parsed = urlsplit(url)
    if parsed.scheme not in ('http', 'https') or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError('论文地址不是公开 HTTP/HTTPS 地址')
    if parsed.port not in (None, 80, 443):
        raise ValueError('论文地址端口不受支持')
    addresses = socket.getaddrinfo(parsed.hostname, parsed.port or 443)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError('论文地址不能指向本机或私有网络')
    return url


class PublicRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, public_url(newurl))


def fetch(url, accept='application/json'):
    opener = build_opener(ProxyHandler({}), PublicRedirect())
    request = Request(public_url(url), headers={'Accept': accept, 'User-Agent': 'Codex2M-PaperDownload/1.0'})
    with opener.open(request, timeout=25) as response:
        data = response.read(4 * 1024 * 1024 + 1)
        if len(data) > 4 * 1024 * 1024:
            raise ValueError('论文元数据页面过大')
        return data, response.url


class CitationMeta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.pdfs = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag.lower() == 'meta' and attrs.get('name', '').lower() == 'citation_pdf_url':
            if attrs.get('content'):
                self.pdfs.append(attrs['content'])


def resolve_paper(doi):
    raw, _ = fetch('https://api.crossref.org/works/' + quote(doi, safe=''))
    work = json.loads(raw)['message']
    if work.get('DOI', '').lower() != doi.lower():
        raise ValueError('元数据 DOI 不匹配')
    titles = work.get('title') or []
    title = html.unescape(re.sub('<[^>]+>', '', titles[0])).strip() if titles else ''
    if not title:
        raise ValueError('未取得真实论文标题')
    urls = [item['URL'] for item in work.get('link', [])
            if item.get('content-type', '').lower() == 'application/pdf' and item.get('URL')]
    evidence = 'crossref.link'
    if not urls:
        data, landed = fetch('https://doi.org/' + quote(doi, safe='/'), 'text/html')
        parser = CitationMeta()
        parser.feed(data.decode('utf-8', errors='replace'))
        urls = [urljoin(landed, item) for item in parser.pdfs]
        evidence = 'publisher.citation_pdf_url'
    if not urls:
        raise ValueError('未找到出版社提供的 PDF 链接；未猜测地址，也未切换 xydata')
    return {'doi': doi, 'title': title, 'url': public_url(urls[0]), 'urlEvidence': evidence}


def safe_name(value):
    value = re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', value).strip(' .')[:140]
    if not value or value.upper().split('.')[0] in {'CON', 'PRN', 'AUX', 'NUL', *[f'COM{i}' for i in range(10)], *[f'LPT{i}' for i in range(10)]}:
        value = '_' + value
    return value


def normalized(value):
    return ''.join(c for c in unicodedata.normalize('NFKC', value).casefold() if c.isalnum())


def verify(file, paper):
    from pypdf import PdfReader
    with file.open('rb') as stream:
        if stream.read(5) != b'%PDF-':
            raise ValueError('下载内容不是原始 PDF')
    reader = PdfReader(file)
    if not len(reader.pages):
        raise ValueError('PDF 没有可解析的页面')
    first_page = reader.pages[0].extract_text() or ''
    # Require the exact title on the first page; a DOI in references is not identity evidence.
    title_match = len(normalized(paper['title'])) >= 15 and normalized(paper['title']) in normalized(first_page)
    doi_match = re.search(re.escape(paper['doi']) + r'(?![a-z0-9])', re.sub(r'\s+', '', first_page), re.I) is not None
    if not title_match and not doi_match:
        raise ValueError('PDF 已取得，但首页未匹配 DOI 或真实标题，未归档；需人工核对')
    return {'pages': len(reader.pages), 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(),
            'identityEvidence': 'first-page-doi' if doi_match else 'first-page-title'}


def run_download(root, dois, skill):
    root = root.resolve(strict=True)
    out = root / '文献'
    out.mkdir(exist_ok=True)
    if out.resolve().parent != root:
        raise ValueError('文献目录不能链接到文章目录之外')
    entry = skill / 'scripts/local-pdf-本机下载-v3.ps1'
    if not entry.is_file():
        raise ValueError('未安装 doi2full-text 技能，或未配置 DOI2FULL_TEXT_SKILL_DIR')
    saved, failed = [], []
    for doi in dois:
        try:
            if not isinstance(doi, str) or not re.fullmatch(r'10\.\d{4,9}/[^\s<>"\\]+', doi, re.I):
                raise ValueError('DOI 格式无效')
            # Reuse only an identity-verified local original; retain its bibliography.
            existing = None
            for sidecar in out.glob('*.pdf.meta.json'):
                try:
                    meta = json.loads(sidecar.read_text(encoding='utf-8-sig'))
                    candidate = Path(str(sidecar)[:-10])
                    if str(meta.get('doi', '')).lower() != doi.lower() or not meta.get('title'):
                        continue
                    if candidate.resolve().parent != out.resolve():
                        continue
                    verify(candidate, {'doi': doi, 'title': meta['title']})
                    existing = {'id': doi, 'title': meta['title'], 'file': candidate.relative_to(root).as_posix()}
                    break
                except Exception:
                    continue
            if existing:
                saved.append(existing)
                continue
            paper = resolve_paper(doi)
            key = hashlib.sha256(doi.lower().encode()).hexdigest()[:12]
            target = out / (safe_name(paper['title']) + '.pdf')
            if target.resolve().parent != out.resolve():
                raise ValueError('论文文件路径越界')
            if target.exists():
                try:
                    check = verify(target, paper)
                except Exception:
                    target = out / (safe_name(paper['title'])[:120] + '-' + key + '.pdf')
            if target.resolve().parent != out.resolve():
                raise ValueError('论文文件路径越界')
            # Download into an isolated staging folder so a failed identity check is never listed as a paper.
            if not target.exists():
                with tempfile.TemporaryDirectory(prefix='codex2m-paper-') as temp:
                    stage = Path(temp)
                    queue = stage / 'queue.json'
                    queue.write_text(json.dumps([{'name': paper['title'], 'url': paper['url']}], ensure_ascii=False), encoding='utf-8')
                    process = subprocess.run(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass',
                        '-File', str(entry), '-Queue', str(queue), '-Output', str(stage)],
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    report_file = stage / 'download-report.json'
                    if not report_file.is_file():
                        raise ValueError('本机浏览器未完成下载：请确认技能已初始化、下载窗口未被占用，并在电脑处理登录或验证码')
                    report = json.loads(report_file.read_text(encoding='utf-8-sig'))
                    evidence = out / '.download-reports' / key
                    if not evidence.resolve().is_relative_to(out.resolve()):
                        raise ValueError('下载报告路径越界')
                    evidence.mkdir(parents=True, exist_ok=True)
                    (evidence / 'queue.json').write_bytes(queue.read_bytes())
                    (evidence / 'download-report.json').write_bytes(report_file.read_bytes())
                    item = report[0] if report else {}
                    if process.returncode or item.get('status') not in ('DOWNLOADED', 'SKIP_EXISTING_PDF'):
                        raise ValueError('本机浏览器未取得 PDF：' + str(item.get('status', '无下载报告')) + '；请在电脑确认出版社登录或验证码')
                    downloaded = stage / (safe_name(paper['title']) + '.pdf')
                    check = verify(downloaded, paper)
                    # Exclusive create never overwrites an existing file.
                    with target.open('xb') as stream:
                        stream.write(downloaded.read_bytes())
            check = verify(target, paper)
            meta = {**paper, **check, 'provider': 'doi2full-text/local-browser'}
            meta_path = Path(str(target) + '.meta.json')
            if meta_path.resolve().parent != out.resolve():
                raise ValueError('论文元数据路径越界')
            if meta_path.exists():
                prior = json.loads(meta_path.read_text(encoding='utf-8-sig'))
                meta = {**prior, **meta}
            meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding='utf-8')
            saved.append({'id': doi, 'title': paper['title'], 'file': target.relative_to(root).as_posix()})
        except Exception as error:
            # Never include upstream response bodies or credentials in the web response.
            reason = str(error) if isinstance(error, ValueError) else type(error).__name__ + '：本机下载或元数据请求失败'
            failed.append(str(doi) + '：' + reason)
    return {'saved': saved, 'failed': failed}


def main():
    try:
        args = json.load(sys.stdin)
        skill = Path(os.environ.get('DOI2FULL_TEXT_SKILL_DIR', str(Path.home() / '.codex/skills/doi2full-text')))
        dois = list(dict.fromkeys(args['dois']))
        if len(dois) > 20:
            raise ValueError('单次最多下载 20 篇论文，请分批下载')
        # A process-wide OS lock is also shared by all Codex2M workers and released on exit.
        import msvcrt
        lock_dir = Path(os.environ['LOCALAPPDATA']) / 'doi2full-text'
        lock_dir.mkdir(parents=True, exist_ok=True)
        with (lock_dir / 'codex2m-download.lock').open('a+b') as lock:
            if lock.tell() == 0:
                lock.write(b'0'); lock.flush()
            lock.seek(0)
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
            except OSError:
                raise ValueError('已有论文正在下载，请等待电脑下载窗口完成后重试')
            result = run_download(Path(args['root']), dois, skill)
    except Exception as error:
        result = {'saved': [], 'failed': [str(error) if isinstance(error, ValueError) else '本机论文下载环境不可用：' + type(error).__name__]}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
