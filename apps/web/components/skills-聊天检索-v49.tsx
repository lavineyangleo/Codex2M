'use client';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
type Skill = { name: string; description: string };
export function ChatSkills({ input, value, onChange, threadId, cwd }: {
  input: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (text: string) => void; threadId?: string; cwd?: string | null;
}) {
  const [skills, setSkills] = useState<Skill[]>([]), [query, setQuery] = useState(''), [error, setError] = useState('');
  const [loading, setLoading] = useState(false), [token, setToken] = useState<{ start: number; end: number } | null>(null);
  const [active, setActive] = useState(0), [position, setPosition] = useState({ left: 0, bottom: 0, width: 0, maxHeight: 360 });
  const menu = useRef<HTMLDivElement>(null), search = useRef<HTMLInputElement>(null);
  const dismissed = useRef<string | null>(null);
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = skills.filter(s => terms.every(t => `${s.name} ${s.description}`.toLocaleLowerCase().includes(t)));
  function close() { dismissed.current = value; setToken(null); }
  function insert(index: number) {
    const skill = matches[index]; if (!skill || !token) return;
    const next = value.slice(0, token.start) + '@' + skill.name + ' ' + value.slice(token.end);
    const cursor = token.start + skill.name.length + 2; dismissed.current = next; setToken(null); onChange(next);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(cursor, cursor); });
  }
  useEffect(() => {
    const element = input.current; if (!element) return;
    const refresh = () => {
      if (dismissed.current === value || element.selectionStart !== element.selectionEnd) return;
      const end = element.selectionStart; const match = value.slice(0, end).match(/(?:^|\s)@([^\s@]*)$/u);
      if (!match) { setToken(null); return; }
      setToken({ start: end - match[1].length - 1, end }); setQuery(match[1]); setActive(0);
    };
    refresh(); element.addEventListener('click', refresh); element.addEventListener('keyup', refresh);
    return () => { element.removeEventListener('click', refresh); element.removeEventListener('keyup', refresh); };
  }, [value, input]);
  const opened = Boolean(token);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController(); setLoading(true); setError('');
    const params = new URLSearchParams({ kind: 'skills', ...(threadId ? { threadId } : cwd ? { cwd } : {}) });
    fetch('/api/workbench/capabilities?' + params, { signal: controller.signal }).then(async r => {
      const body = await r.json(); if (!r.ok) throw new Error(body.error); setSkills(body.skills); if (body.partial) setError('部分技能暂时未能读取');
    }).catch(e => { if (!controller.signal.aborted) { setSkills([]); setError(e.message || '读取失败'); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [opened, threadId, cwd]);
  useLayoutEffect(() => {
    if (!opened || !input.current) return;
    const form = input.current.form!;
    const place = () => { const r = form.getBoundingClientRect(); setPosition({ left: Math.max(10, r.left), bottom: innerHeight - r.top + 10, width: Math.min(500, innerWidth - 20, r.width), maxHeight: Math.max(120, Math.min(380, r.top - 20)) }); };
    place(); const observer = new ResizeObserver(place); observer.observe(form); window.addEventListener('resize', place);
    return () => { observer.disconnect(); window.removeEventListener('resize', place); };
  }, [opened, input]);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (!opened) return;
    menu.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, opened]);
  useEffect(() => {
    if (!opened) return;
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || (event.target !== input.current && !menu.current?.contains(event.target as Node))) return;
      if (['Escape', 'ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
        event.preventDefault(); event.stopPropagation();
        if (event.key === 'Escape') { close(); input.current?.focus(); }
        else if (event.key === 'Enter') insert(active);
        else if (matches.length) setActive(i => (i + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
      } else if (event.key === 'Tab' && event.target === input.current && !event.shiftKey) { event.preventDefault(); search.current?.focus(); }
    };
    const outside = (e: PointerEvent) => { if (e.target !== input.current && !menu.current?.contains(e.target as Node)) close(); };
    document.addEventListener('keydown', key, true); document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener('pointerdown', outside); };
  });
  if (!opened) return null;
  return createPortal(<div ref={menu} className="chat-skills glass-panel-v49" style={position} role="dialog" aria-label="搜索 Skills">
    <header><strong>Skills</strong><span>{matches.length} 个</span><button type="button" aria-label="关闭技能" onClick={() => { close(); input.current?.focus(); }}>×</button></header>
    <input ref={search} type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索技能名称或描述" aria-label="搜索技能" />
    <div role="listbox" aria-label="技能列表">{matches.map((s, i) => <button type="button" role="option" aria-selected={i === active} key={s.name}
      onMouseEnter={() => setActive(i)} onClick={() => insert(i)}><span>@</span><div><strong>{s.name}</strong><small>{s.description}</small></div></button>)}</div>
    {loading || error || !matches.length ? <p role="status">{loading ? '正在读取电脑 Skills…' : error || '没有匹配的技能'}</p> : null}
  </div>, document.body);
}
