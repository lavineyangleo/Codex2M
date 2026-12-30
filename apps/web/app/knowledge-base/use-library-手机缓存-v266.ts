'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearLibraryIndex, isLibraryIndex, readLibraryIndex, saveLibraryIndex,
  type LibraryFile, type LibraryIndex,
} from '@/lib/knowledge-index-目录缓存-v266';

type Refresh = (reason?: 'changed' | 'root') => Promise<void>;

export function useLibraryIndex(query: string, category: string, initialScope: string) {
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [searching, setSearching] = useState(true);
  const [showingCache, setShowingCache] = useState(false);
  const [syncError, setSyncError] = useState('');
  const scope = useRef(initialScope);
  const current = useRef<Refresh>(async () => {});
  const loadFiles: Refresh = useCallback(reason => current.current(reason), []);

  useEffect(() => {
    const whole = !query.trim() && category === '*';
    let index = whole ? readLibraryIndex(scope.current) : null;
    let active: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let displayed = false;

    function show(value: LibraryIndex | null) {
      setFiles(value?.files ?? []);
      if (value) setCategories(value.folders);
      displayed = !!value;
    }
    function discard() {
      clearLibraryIndex();
      index = null;
      scope.current = '';
      show(null);
      setCategories([]);
      setShowingCache(false);
    }
    async function sync(reason?: 'changed' | 'root') {
      clearTimeout(timer);
      active?.abort();
      if (reason === 'root') {
        discard();
        if (!whole) return; // The folder form resets the query and category together.
      } else if (reason === 'changed') {
        clearLibraryIndex();
        index = null;
        setShowingCache(false);
      }
      const controller = active = new AbortController();
      const deadline = setTimeout(() => controller.abort(), 40_000);
      setSearching(true);
      setSyncError('');
      try {
        const params = new URLSearchParams({ view: 'index', q: query });
        if (category !== '*') params.set('folder', category);
        const response = await fetch('/api/knowledge-base/files?' + params, {
          cache: 'no-store', signal: controller.signal,
          headers: index ? { 'X-Codex2M-Library': index.version } : {},
        });
        const data = await response.json().catch(() => null);
        if (active !== controller) return;
        if (response.status === 401 || response.status === 403) {
          discard();
          setSyncError('登录已失效，请重新登录。');
          return;
        }
        if (response.status === 409) {
          discard();
          setSyncError(data?.error || '请检查电脑上的知识库目录。');
          return;
        }
        if (!response.ok) throw Error();
        if (index && data?.unchanged && data.version === index.version && data.scope === index.scope) {
          if (showingCachedCopy) saveLibraryIndex(index);
        } else if (isLibraryIndex(data)) {
          if (scope.current !== data.scope) clearLibraryIndex();
          scope.current = data.scope;
          show(data);
          if (whole) {
            index = data;
            saveLibraryIndex(index);
          }
        } else {
          throw Error();
        }
        showingCachedCopy = false;
        setShowingCache(false);
      } catch {
        if (active === controller) {
          setSyncError(displayed ? '同步失败，当前显示上次的列表，请刷新重试。' : '未能读取知识库，请刷新重试。');
        }
      } finally {
        clearTimeout(deadline);
        if (active === controller) {
          active = undefined;
          setSearching(false);
        }
      }
    }
    function resume() {
      if (!document.hidden && !active) void sync();
    }
    let showingCachedCopy = !!index;
    current.current = sync;
    show(index);
    setShowingCache(showingCachedCopy);
    setSearching(true);
    setSyncError('');
    if (query.trim()) timer = setTimeout(sync, 300);
    else void sync();
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      clearTimeout(timer);
      active?.abort();
      active = undefined;
      current.current = async () => {};
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [query, category]);

  return { files, setFiles, categories, searching, loadFiles, showingCache, syncError };
}
