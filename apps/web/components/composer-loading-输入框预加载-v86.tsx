export function ComposerLoading({ active }: { active: boolean }) {
  if (!active) return null;
  return <div className="composer-loading-v86" role="status" aria-live="polite">
    <span className="composer-loading-ring-v86" aria-hidden="true" />
    <span>正在准备聊天…</span>
  </div>;
}
