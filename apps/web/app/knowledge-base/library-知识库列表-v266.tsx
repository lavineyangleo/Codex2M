'use client';

import '../styles/knowledge-citation-国标引用-v252.css';
import { WeightedTag } from '@/components/knowledge-tag-权重按钮-v214';
import { tagWeight } from '@/lib/knowledge-weight-关键词权重-v214';
import { saveWechatWithStatus } from '@/lib/wechat-save-保存核对-v239';
import type { LibraryFile } from '@/lib/knowledge-index-目录缓存-v266';
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLibraryIndex } from './use-library-手机缓存-v266';
import '../styles/knowledge-base-知识库玻璃-v157.css';
import { ArticlePaperDownload } from '@/components/knowledge-paper-批量下载-v209';
import { KnowledgeIcon } from '@/components/knowledge-icon-导航图标-v206';

type LoadFiles = ReturnType<typeof useLibraryIndex>['loadFiles'];
type TagState = 'pending' | 'running';
const PAGE_SIZE = 16;

function useTagTasks(loadFiles: LoadFiles, organizingHere: boolean) {
  const [tasks, setTasks] = useState(() => new Map<string, TagState>());
  const receiveTasks = useEffectEvent((next: Map<string, TagState>, checkCompletion: boolean) => {
    if (tasks.size === next.size && [...next].every(([path, state]) => tasks.get(path) === state)) return;
    setTasks(next);
    if (checkCompletion && [...tasks.keys()].some((path) => !next.has(path))) void loadFiles('changed');
  });

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    let hasSnapshot = false;
    async function poll() {
      clearTimeout(timer);
      if (document.hidden || polling || controller.signal.aborted) return;
      polling = true;
      let delay = 15000;
      try {
        const response = await fetch('/api/knowledge-base/files/organize', {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { tasks } = await response.json();
        if (controller.signal.aborted || !Array.isArray(tasks)) return;
        const next = new Map<string, TagState>();
        for (const task of tasks) {
          if (typeof task?.path !== 'string' || (task.state !== 'pending' && task.state !== 'running')) return;
          next.set(task.path, task.state);
        }
        receiveTasks(next, hasSnapshot && !organizingHere);
        hasSnapshot = true;
        if (next.size || organizingHere) delay = 1500;
      } catch {
        // 保留上次确认的任务，网络恢复后继续比较。
      } finally {
        polling = false;
        if (!controller.signal.aborted && !document.hidden) timer = setTimeout(poll, delay);
      }
    }
    document.addEventListener('visibilitychange', poll);
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [organizingHere]);
  return tasks;
}

function useMobileLayout() {
  const [mobile, setMobile] = useState<boolean | null>(null);
  useEffect(() => {
    const screen = window.matchMedia('(max-width: 700px)');
    const update = () => setMobile(screen.matches);
    update();
    screen.addEventListener('change', update);
    return () => screen.removeEventListener('change', update);
  }, []);
  return mobile;
}

const TagFilter = memo(function TagFilter({
  mobile,
  counts,
  total,
  selectedTag,
  onSelect,
}: {
  mobile: boolean;
  counts: Map<string, number>;
  total: number;
  selectedTag: string | null;
  onSelect: (tag: string | null) => void;
}) {
  const [open, setOpen] = useState(!mobile);
  const sorted = useMemo(() => {
    if (!open) return [];
    const collator = new Intl.Collator('zh-CN');
    return [...counts].sort(([a], [b]) => collator.compare(a, b));
  }, [counts, open]);
  function choose(tag: string | null) {
    onSelect(tag);
    if (mobile) setOpen(false);
  }
  return (
    <details
      className={mobile ? 'knowledge-mobile-tags-v188' : 'knowledge-tag-sidebar-v166'}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      {mobile ? (
        <summary>
          <span>标签筛选</span>
          <span className="knowledge-mobile-tag-current-v188">{selectedTag || '全部文章'}</span>
          <small>{counts.size} 个标签</small>
        </summary>
      ) : (
        <summary>
          ◇ 标签 <span>{counts.size}</span>
        </summary>
      )}
      {open && (
        <nav aria-label={mobile ? '手机标签筛选' : '标签分类'}>
          <button type="button" aria-pressed={selectedTag === null} onClick={() => choose(null)}>
            全部文章 <small>({total})</small>
          </button>
          {sorted.map(([tag, count]) => (
            <button type="button" key={tag} aria-pressed={selectedTag === tag} onClick={() => choose(tag)}>
              {tag} <small>({count})</small>
            </button>
          ))}
          {!counts.size && <p>暂无标签，请先整理文章。</p>}
        </nav>
      )}
    </details>
  );
});

const ArticleCard = memo(function ArticleCard({
  file,
  task,
  selectedTag,
  setSelectedTag,
  onWeightSaved,
  loadFiles,
  organizing,
  locked,
  busy,
  organize,
  deleteArticle,
}: {
  file: LibraryFile;
  task: TagState | undefined;
  selectedTag: string | null;
  setSelectedTag: (tag: string | null) => void;
  onWeightSaved: (path: string, tag: string, weight: number) => void;
  loadFiles: LoadFiles;
  organizing: boolean;
  locked: boolean;
  busy: boolean;
  organize: (path: string) => Promise<void>;
  deleteArticle: (path: string, title: string) => Promise<void>;
}) {
  return (
    <article className="knowledge-file">
      <div className="knowledge-file-main">
        <a
          href={`/knowledge-base/article?path=${encodeURIComponent(file.path)}`}
          title="打开文章与 AI 解读"
          target="_blank"
          rel="noreferrer"
        >
          <strong>{file.meta?.title || file.name}</strong>
        </a>
        {file.meta?.subtitle ? <div className="knowledge-subtitle">{file.meta.subtitle}</div> : null}
        <div className="knowledge-file-info-v203">
          {file.journalRatings?.length ? (
            <span className="knowledge-journal-v203">
              {file.journalRatings.map((rating, index) => (
                <span
                  key={index}
                  tabIndex={0}
                  title={`期刊评级｜${rating.journal}｜${rating.field}：${rating.grade}`}
                  aria-label={`期刊评级 ${rating.grade}，${rating.journal}，${rating.field}`}
                >
                  <b data-field={rating.field}>{rating.grade}</b>
                </span>
              ))}
            </span>
          ) : (
            <span className="knowledge-journal-unknown-v203" title="没有匹配到对应文章学科的期刊评级">
              暂无期刊评级
            </span>
          )}
          <span className="knowledge-file-meta-v187">
            {' '}
            · {file.extension.toUpperCase()} · {(file.size / 1024).toFixed(1)} KB
          </span>
        </div>
        {file.addedAt && (
          <time
            className="knowledge-added-v187"
            dateTime={file.addedAt}
            title="文件创建时间（旧归档未记录原始收藏时间）"
          >
            {new Date(file.addedAt).toLocaleDateString('zh-CN', {
              timeZone: 'Asia/Shanghai',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
            })}
          </time>
        )}
        {(file.meta?.repeatCount || 0) > 0 && (
          <small>
            重复标记 {file.meta?.repeatCount} 次 · 权重 {1 + (file.meta?.repeatCount || 0)}
          </small>
        )}
        <span className="knowledge-paper-trigger-v173">
          <a
            className="knowledge-reference-v171"
            href={`/knowledge-base/article?path=${encodeURIComponent(file.path)}`}
            title={
              file.papers?.length
                ? file.papers
                    .map((paper, index) => `${index + 1}. ${paper.citation || paper.title || paper.id}`)
                    .join('\n')
                : '暂未识别到论文引用'
            }
            aria-describedby={`paper-preview-${encodeURIComponent(file.path)}`}
            aria-label={`查看文章文件夹，${file.papers?.length || 0} 篇论文`}
          >
            <span aria-hidden="true">📚</span>：{file.papers?.length || 0}
          </a>
          <span
            id={`paper-preview-${encodeURIComponent(file.path)}`}
            className="knowledge-paper-popover-v173"
            role="tooltip"
          >
            <strong>关联论文 · {file.papers?.length || 0}</strong>
            {file.papers?.length ? (
              file.papers.map((paper, index) => (
                <span key={paper.id}>
                  [{index + 1}] {paper.citation || paper.title} · {paper.file ? '本地 PDF' : '尚未下载'}
                  {paper.missingFields?.length ? ' · 出版字段待补全' : ''}
                  <small className="paper-rating-v254">{paper.rating}</small>
                </span>
              ))
            ) : (
              <span>暂未识别到论文引用</span>
            )}
            <small>点击进入文章文件夹</small>
          </span>
        </span>
        <ArticlePaperDownload
          article={file.path}
          papers={file.papers || []}
          onComplete={() => loadFiles('changed')}
        />
        {file.snippet && <p className="knowledge-snippet-v165">{file.snippet}</p>}
        {file.meta?.tags?.length ? (
          <div className="knowledge-tags">
            {file.meta.tags.map((tag) => (
              <WeightedTag
                key={tag}
                article={file.path}
                tag={tag}
                weight={tagWeight(file.meta?.tagWeights, tag)}
                selected={selectedTag === tag}
                onSelect={() => setSelectedTag(tag)}
                onSaved={(weight) => onWeightSaved(file.path, tag, weight)}
              />
            ))}
          </div>
        ) : null}
      </div>
      <div className="knowledge-file-controls-v172">
        {task ? (
          <span
            className="knowledge-tag-status-v190"
            data-state={task}
            role="status"
            aria-label={task === 'running' ? '正在打标签' : '等待打标签'}
            title={task === 'running' ? '正在打标签' : '等待打标签'}
          >
            <span className="knowledge-tag-ring-v190" aria-hidden="true" />
          </span>
        ) : null}
        <button
          type="button"
          className="knowledge-organize-icon-v172"
          title={organizing ? '正在整理' : '重新整理'}
          aria-label={`${organizing ? '正在整理' : '重新整理'}：${file.meta?.title || file.name}`}
          aria-busy={organizing}
          disabled={locked || !['.md', '.markdown'].includes(file.extension)}
          onClick={() => void organize(file.path)}
        >
          <KnowledgeIcon name="refresh" />
        </button>
        <button
          type="button"
          className="knowledge-organize-icon-v172 knowledge-delete-v176"
          title="删除文章"
          aria-label={`删除：${file.meta?.title || file.name}`}
          disabled={locked || busy}
          onClick={() => void deleteArticle(file.path, file.meta?.title || file.name)}
        >
          <KnowledgeIcon name="delete" />
        </button>
      </div>
    </article>
  );
});

export default function KnowledgeBasePage({ initialScope }: { initialScope: string }) {
  const [folder, setFolder] = useState('');
  const [folderState, setFolderState] = useState<'idle' | 'loading' | 'ready'>('idle');
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [input, setInput] = useState('');
  const candidate = input.match(/https?:\/\/[^\s<>"“”]+/i)?.[0]?.replace(/[，。；！）)]+$/, '') || '';
  let url = '';
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.hostname === 'mp.weixin.qq.com') url = parsed.href;
    } catch {}
  }
  const query = url ? '' : input;
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingArticle, setPendingArticle] = useState<{ url: string; file?: string } | null>(null);
  const [saveProgress, setSaveProgress] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [organizing, setOrganizing] = useState('');
  const [organizingAll, setOrganizingAll] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [category, setCategory] = useState('*');
  const [newCategory, setNewCategory] = useState('');
  const [libraryStatus, setLibraryStatus] = useState('');
  const [moving, setMoving] = useState(false);
  const { files, setFiles, categories, searching, loadFiles, syncError, showingCache } = useLibraryIndex(
    query,
    category,
    initialScope,
  );
  const tagTasks = useTagTasks(loadFiles, !!organizing || organizingAll || saveProgress === 'running');
  const mobile = useMobileLayout();

  useEffect(() => {
    try {
      document.documentElement.dataset.theme = localStorage.getItem('codex2m-theme') === 'dark' ? 'dark' : 'light';
    } catch {}
  }, []);

  const tagCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files) {
      for (const tag of new Set(file.meta?.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return counts;
  }, [files]);
  const visibleFiles = useMemo(
    () =>
      selectedTag === null
        ? files
        : files
            .filter((file) => file.meta?.tags?.includes(selectedTag))
            .sort(
              (a, b) => tagWeight(b.meta?.tagWeights, selectedTag) - tagWeight(a.meta?.tagWeights, selectedTag),
            ),
    [files, selectedTag],
  );

  const page = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<number | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const hasMore = visibleFiles.length > limit;
  const renderedFiles = visibleFiles.slice(0, limit);

  const resetList = useCallback(() => {
    setLimit(PAGE_SIZE);
    if (page.current) page.current.scrollTop = 0;
  }, []);
  useLayoutEffect(resetList, [query, category, selectedTag, resetList]);
  useLayoutEffect(() => {
    if (nextFocus.current === null) return;
    list.current?.children.item(nextFocus.current)?.querySelector('a')?.focus({ preventScroll: true });
    nextFocus.current = null;
  }, [limit]);
  useEffect(() => {
    const button = more.current;
    if (!button || !hasMore || typeof IntersectionObserver === 'undefined') return;
    let active = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (active && entry.isIntersecting && button !== document.activeElement) setLimit(limit + PAGE_SIZE);
      },
      { root: page.current, rootMargin: '0px 0px 640px 0px' },
    );
    observer.observe(button);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [hasMore, limit]);

  const onWeightSaved = useCallback(
    (path: string, tag: string, weight: number) => {
      setFiles((previous) =>
        previous.map((item) =>
          item.path === path
            ? { ...item, meta: { ...item.meta, tagWeights: { ...item.meta?.tagWeights, [tag]: weight } } }
            : item,
        ),
      );
      setLibraryStatus(`${tag} 权重已更新为 ${weight}/5`);
      void loadFiles('changed');
    },
    [loadFiles, setFiles],
  );

  async function classify(payload: object) {
    if (moving || organizing || organizingAll) return;
    setMoving(true);
    setLibraryStatus('正在保存分类…');
    try {
      const r = await fetch('/api/knowledge-base/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error || '分类失败');
      setLibraryStatus('分类已保存');
      setNewCategory('');
      await loadFiles('changed');
    } catch (e) {
      setLibraryStatus(e instanceof Error ? e.message : '分类失败');
    } finally {
      setMoving(false);
    }
  }
  async function openSettings() {
    settingsDialog.current?.showModal();
    if (folderState !== 'idle') return;
    setFolderState('loading');
    try {
      const response = await fetch('/api/knowledge-base', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw Error();
      const config = await response.json();
      setFolder(config.path || '');
      setFolderState('ready');
    } catch {
      setFolderState('idle');
      setLibraryStatus('未能读取保存目录。请重新打开设置或手动输入目录。');
    }
  }
  async function saveFolder() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch('/api/knowledge-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: folder }),
      });
      const v = await r.json();
      if (!r.ok) {
        setLibraryStatus(v.error || '保存失败');
        return;
      }
      setFolder(v.path);
      setInput('');
      setCategory('*');
      setSelectedTag(null);
      setNewCategory('');
      setPendingArticle(null);
      setSaveProgress('idle');
      setStatus('');
      setLibraryStatus('保存目录已更新');
      resetList();
      await loadFiles('root');
    } catch {
      setLibraryStatus('保存失败，请检查连接后重试');
    } finally {
      setBusy(false);
    }
  }
  async function convert(format: 'article' | 'pdf') {
    if (busy || !url) return;
    setPendingArticle({ url });
    setBusy(true);
    setSaveProgress('running');
    setStatus(format === 'article' ? '正在保存文章并自动整理标题、标签…' : '正在转换并保存…');
    try {
      const r = await saveWechatWithStatus(url, format);
      const text = await r.text();
      let v;
      try {
        v = JSON.parse(text);
      } catch {
        setSaveProgress('error');
        setStatus(
          r.ok
            ? '服务返回了异常响应，暂时无法确认保存结果，请先刷新知识库检查。'
            : `保存接口返回 HTTP ${r.status}，请先刷新知识库确认文章是否已保存。`,
        );
        return;
      }
      if (r.status === 409 && v.duplicate) {
        if (
          !window.confirm(
            `发现重复文章，是否重复标记？\n${v.title}\n${v.reason}。确认后提高共现权重，不另存副本。`,
          )
        ) {
          setPendingArticle(null);
          setSaveProgress('idle');
          setStatus('已取消重复标记，未新增文章');
          return;
        }
        const confirmation = await fetch('/api/knowledge-base/wechat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url, format, duplicateToken: v.token }),
        });
        const result = await confirmation.json();
        if (!confirmation.ok) {
          setSaveProgress('error');
          setStatus(result.error || '重复标记失败');
          return;
        }
        setPendingArticle(null);
        setSaveProgress('done');
        setStatus(`已重复标记 ${result.repeatCount} 次，共现权重 ${result.weight}；未创建重复文件`);
        await loadFiles('changed');
        return;
      }
      setStatus(
        r.ok
          ? `已保存到知识库：${v.file}${v.organized ? `，已自动生成 ${v.tagCount} 个标签` : ''}${
              v.organizationError ? `；文章已保存，但自动整理失败：${v.organizationError}` : ''
            }${typeof v.imageCount === 'number' ? `，已下载 ${v.imageCount} 张图片` : ''}${
              typeof v.paperCount === 'number' ? `，已下载 ${v.paperCount} 篇论文` : ''
            }${v.paperFailures?.length ? `；论文下载失败：${v.paperFailures.join('；')}` : ''}`
          : v.error || '转换失败',
      );
      setSaveProgress(r.ok ? 'done' : 'error');
      if (r.ok) {
        setPendingArticle({ url, file: v.file });
        setSelectedTag(null);
        setCategory('*');
        try {
          await loadFiles('changed');
        } catch {
          setStatus((previous) => previous + '；列表刷新失败，请点击刷新查看。');
        }
      }
    } catch {
      setSaveProgress('error');
      setStatus(
        '与本机服务的连接中断，暂时无法确认保存结果。请确认电脑端正在运行，恢复连接后先刷新知识库，避免重复收藏。',
      );
    } finally {
      setBusy(false);
    }
  }
  const deleteArticle = useCallback(
    async (file: string, title: string) => {
      if (moving || organizing || organizingAll || busy) return;
      if (!window.confirm(`删除“${title}”？文章及标签将移入回收目录，关联图片和论文保留。`)) return;
      setMoving(true);
      try {
        const response = await fetch('/api/knowledge-base/files', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: file }),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error || '删除失败');
        setFiles(items => items.filter(item => item.path !== file));
        setLibraryStatus('已移入回收目录');
        await loadFiles('changed');
      } catch (error) {
        setLibraryStatus(error instanceof Error ? error.message : '删除失败');
      } finally {
        setMoving(false);
      }
    },
    [busy, loadFiles, moving, organizing, organizingAll, setFiles],
  );
  const organize = useCallback(
    async (file: string) => {
      if (moving || organizingAll || organizing) return;
      setOrganizing(file);
      setStatus('正在分析文章并生成标题、七个关键词…');
      try {
        const r = await fetch('/api/knowledge-base/files/organize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: file }),
        });
        const v = await r.json();
        if (!r.ok) throw new Error(v.error || '整理失败');
        setStatus(`已整理：${v.title}｜${v.subtitle} · ${v.tags.join('、')}`);
        await loadFiles('changed');
      } catch (e) {
        setStatus(e instanceof Error ? e.message : '整理失败');
      } finally {
        setOrganizing('');
      }
    },
    [loadFiles, moving, organizing, organizingAll],
  );
  async function organizeAll() {
    if (moving || organizingAll || organizing) return;
    setOrganizingAll(true);
    setStatus('正在逐篇整理全部文章，请不要关闭页面…');
    try {
      const r = await fetch('/api/knowledge-base/files/organize-all', { method: 'POST' });
      const v = await r.json();
      if (!r.ok) throw new Error(v.error || '批量整理失败');
      setStatus(`批量整理完成：成功 ${v.success} 篇，失败 ${v.failed} 篇`);
      await loadFiles('changed');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : '批量整理失败');
    } finally {
      setOrganizingAll(false);
    }
  }
  const filter = mobile !== null && (
    <TagFilter
      mobile={mobile}
      counts={tagCounts}
      total={files.length}
      selectedTag={selectedTag}
      onSelect={setSelectedTag}
    />
  );
  const count = `找到 ${visibleFiles.length} 份文件`;
  let searchStatus = count;
  if (syncError) searchStatus = syncError;
  else if (showingCache) searchStatus = `显示缓存中的 ${visibleFiles.length} 份文件 · 正在与电脑同步…`;
  else if (searching) searchStatus = query ? '正在检索…' : '正在读取知识库…';
  return (
    <main ref={page} className="knowledge-page knowledge-workspace-v206" data-ui-version="206">
      <aside className="knowledge-rail-v206">
        <a className="knowledge-brand-v206" href="/knowledge-base/navigation">
          <img src="/pwa/codex2m-logo-v2.png" width="30" height="30" alt="" />
          <span>
            <small>个人知识库</small>
            <strong>Codex2M 知识库</strong>
          </span>
        </a>
        <nav className="knowledge-nav-v206" aria-label="知识库导航">
          <a href="/knowledge-base/navigation">
            <KnowledgeIcon name="home" />
            导航
          </a>
          <a href="/knowledge-base" aria-current="page">
            <KnowledgeIcon name="library" />
            文章
          </a>
          <a href="/knowledge-base/graph">
            <KnowledgeIcon name="graph" />
            知识图谱
          </a>
        </nav>
        {mobile === false && filter}
        <div className="knowledge-rail-footer-v206">
          <a href="/sessions">
            <KnowledgeIcon name="chat" />
            返回聊天
          </a>
          <button type="button" onClick={() => void openSettings()}>
            <KnowledgeIcon name="settings" />
            设置
          </button>
        </div>
      </aside>
      <div className="knowledge-content">
        <section className="knowledge-card knowledge-unified-v168">
          <label htmlFor="knowledge-input">搜索或收藏</label>
          <textarea
            id="knowledge-input"
            rows={4}
            value={input}
            disabled={busy}
            onChange={(e) => {
              setInput(e.target.value);
              setSaveProgress('idle');
              setStatus('');
            }}
            placeholder="搜索你的知识，或粘贴微信文章链接…"
            autoCapitalize="none"
            spellCheck={false}
          />
          <small>
            {url
              ? '已识别微信文章链接，可保存文章或转换为 PDF。'
              : '输入即搜索标题、标签及正文；PDF 当前检索标题和标签。'}
          </small>
          {url && (
            <div className="knowledge-actions">
              <button disabled={busy} onClick={() => void convert('article')}>
                保存文章
              </button>
              <button className="knowledge-primary" disabled={busy} onClick={() => void convert('pdf')}>
                转换为 PDF
              </button>
            </div>
          )}
          {!pendingArticle && (
            <div className="knowledge-status" role="status" aria-live="polite">
              {busy && <span className="knowledge-spinner" aria-hidden="true" />}
              {status}
            </div>
          )}
        </section>

        <section className="knowledge-card knowledge-library">
          <div className="knowledge-section-heading">
            <h2 className="knowledge-library-title-v206">
              <KnowledgeIcon name="library" />
              文章
            </h2>
            <div className="knowledge-section-actions">
              <button
                title="整理全部文章"
                aria-label="整理全部文章"
                aria-busy={organizingAll}
                disabled={moving || organizingAll || !!organizing}
                onClick={() => void organizeAll()}
              >
                <KnowledgeIcon name="sparkles" />
              </button>
              <button
                title="刷新文章"
                aria-label="刷新文章"
                disabled={organizingAll}
                onClick={() => void loadFiles()}
              >
                <KnowledgeIcon name="refresh" />
              </button>
            </div>
          </div>
          <div className="knowledge-search-v165">
            <div role="status">
              {searchStatus}
              {libraryStatus && ` · ${libraryStatus}`}
            </div>
          </div>
          {mobile === true && filter}
          <div className="knowledge-tag-layout-v166">
            <div className="knowledge-tag-results-v166">
              {pendingArticle &&
                !(pendingArticle.file && renderedFiles.some((file) => file.path === pendingArticle.file)) && (
                  <article
                    className="knowledge-file knowledge-pending-v224"
                    aria-busy={saveProgress === 'running'}
                  >
                    <div className="knowledge-file-main">
                      <strong>
                        {pendingArticle.file ? (
                          <a href={`/knowledge-base/article?path=${encodeURIComponent(pendingArticle.file)}`}>
                            {pendingArticle.file.split('/').pop()?.replace(/\.md$/i, '')}
                          </a>
                        ) : saveProgress === 'error' ? (
                          '微信文章 · 待确认保存结果'
                        ) : (
                          '新的微信文章'
                        )}
                      </strong>
                      <a
                        className="knowledge-pending-source-v224"
                        href={pendingArticle.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {pendingArticle.url}
                      </a>
                      <div role="status" className="knowledge-pending-status-v224">
                        {saveProgress === 'running' ? '正在保存并整理…' : status}
                      </div>
                      {saveProgress === 'error' && (
                        <button type="button" onClick={() => void loadFiles()}>
                          刷新知识库确认
                        </button>
                      )}
                    </div>
                    {saveProgress === 'running' && (
                      <span className="knowledge-spinner" role="status" aria-label="正在保存微信文章" />
                    )}
                  </article>
                )}
              {selectedTag !== null && (
                <div className="knowledge-tag-selection-v166">
                  <strong>
                    {selectedTag} · {visibleFiles.length} 篇
                  </strong>
                  <button onClick={() => setSelectedTag(null)}>查看全部</button>
                </div>
              )}
              {renderedFiles.length ? (
                <div className="knowledge-file-list" ref={list}>
                  {renderedFiles.map((file) => (
                    <ArticleCard
                      key={file.path}
                      file={file}
                      task={tagTasks.get(file.path)}
                      selectedTag={selectedTag}
                      setSelectedTag={setSelectedTag}
                      onWeightSaved={onWeightSaved}
                      loadFiles={loadFiles}
                      organizing={organizing === file.path}
                      locked={moving || organizingAll || !!organizing}
                      busy={busy}
                      organize={organize}
                      deleteArticle={deleteArticle}
                    />
                  ))}
                  {hasMore && (
                    <button
                      ref={more}
                      type="button"
                      onClick={() => {
                        nextFocus.current = limit;
                        setLimit(limit + PAGE_SIZE);
                      }}
                    >
                      加载更多文章（已显示 {limit} / {visibleFiles.length}）
                    </button>
                  )}
                </div>
              ) : (
                !searching && !syncError && <div className="knowledge-empty">没有匹配文件，可更换关键词或标签</div>
              )}
            </div>
          </div>
        </section>
        <p className="knowledge-footnote">手机收藏 · 电脑归档</p>
      </div>
      <dialog ref={settingsDialog} className="knowledge-dialog-v206 knowledge-card">
        <div className="knowledge-dialog-heading-v206">
          <h2>知识库设置</h2>
          <button type="button" aria-label="关闭设置" onClick={() => settingsDialog.current?.close()}>
            <KnowledgeIcon name="close" />
          </button>
        </div>
        <section>
          <h3>保存位置</h3>
          <p>文章保存在连接电脑的指定目录中。</p>
          <label htmlFor="knowledge-folder">保存目录</label>
          <input
            id="knowledge-folder"
            value={folder}
            disabled={folderState === 'loading'}
            onChange={(e) => {
              setFolder(e.target.value);
              setFolderState('ready');
            }}
            placeholder={folderState === 'loading' ? '正在读取保存目录…' : '输入电脑上的文件夹路径'}
          />
          <button disabled={busy || !folder.trim()} onClick={() => void saveFolder()}>
            保存目录
          </button>
        </section>
        <section>
          <h3>分类管理</h3>
          <div className="knowledge-category-body-v205">
            <label htmlFor="kb-folder">分类文件夹</label>
            <select id="kb-folder" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="*">全部分类</option>
              <option value="">未分类（根目录）</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void classify({ action: 'create', name: newCategory, parent: category === '*' ? '' : category });
              }}
            >
              <input
                aria-label="新分类名称"
                placeholder="新建分类文件夹"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
              />
              <button disabled={moving || !!organizing || organizingAll || !newCategory.trim()}>新建分类</button>
            </form>
          </div>
        </section>
        <p role="status">{libraryStatus}</p>
      </dialog>
    </main>
  );
}
