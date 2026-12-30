// Reconcile a slow/lost POST response against actual persisted article metadata.
export async function saveWechatWithStatus(url: string, format: 'article' | 'pdf') {
  const started = Date.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  const persisted = new Promise<Response>(resolve => {
    const check = async () => {
      try {
        const response = await fetch('/api/knowledge-base/wechat?url=' + encodeURIComponent(url), { cache: 'no-store', signal: controller.signal });
        if (response.ok) {
          const state = await response.json();
          if (state.saved && state.organized && Date.parse(state.addedAt) >= started - 1000) {
            resolve(Response.json(state));
            return;
          }
        }
      } catch { /* The POST remains authoritative when status is unavailable. */ }
      if (!finished) timer = setTimeout(check, 4000);
    };
    if (format === 'article') timer = setTimeout(check, 4000);
  });
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch('/api/knowledge-base/wechat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url, format }), signal: controller.signal });
        return new Response(await response.text(), { status: response.status, headers: response.headers });
      })(),
      persisted,
    ]);
  } finally {
    finished = true;
    if (timer) clearTimeout(timer);
    controller.abort();
  }
}
