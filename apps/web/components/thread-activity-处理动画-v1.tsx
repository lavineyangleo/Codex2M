'use client';

import { useEffect, useState } from 'react';
import type { ThreadActivity } from '@/lib/thread-activity-处理状态-v1';

export function ThreadActivityIndicator({ activity, disconnected = false }: { activity: ThreadActivity; disconnected?: boolean }) {
  const [online, setOnline] = useState(true);
  const [visible, setVisible] = useState(true);
  const [elapsed, setElapsed] = useState<number | null>(null);
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      setVisible(document.visibilityState === 'visible');
      const start = activity.startedAt ? Date.parse(activity.startedAt) : NaN;
      setElapsed(Number.isFinite(start) ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : null);
    };
    update();
    const timer = setInterval(update, 1000);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', update); window.removeEventListener('offline', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [activity.startedAt]);
  const paused = !online || disconnected;
  const label = paused ? '连接中断，正在重新获取进度' : activity.label;
  const animated = !paused && visible && activity.kind !== 'approval';
  return <div className={`thread-activity${animated ? ' is-animated' : ''}${paused ? ' is-disconnected' : ''}`}
    data-activity-kind={paused ? 'disconnected' : activity.kind}>
    <span className="thread-activity-dots" aria-hidden="true"><i /><i /><i /></span>
    <span className="thread-activity-content"><span className="thread-activity-label" role="status" aria-live="polite">{label}</span>
      {!paused && activity.detail ? <span className="thread-activity-detail" title={activity.detail}>{activity.detail}</span> : null}
    </span>
    {!paused && elapsed !== null ? <time className="thread-activity-time" aria-hidden="true">{elapsed < 60 ? `${elapsed}秒` : `${Math.floor(elapsed / 60)}分${elapsed % 60}秒`}</time> : null}
  </div>;
}
