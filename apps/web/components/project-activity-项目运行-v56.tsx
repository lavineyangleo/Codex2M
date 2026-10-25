export function ProjectActivityIndicator({ name, count }: { name: string; count: number | null }) {
  if (count === null || count <= 0) {
    return <span className="sidebar-project-activity-placeholder" aria-hidden="true" />;
  }
  const label = count === null ? `${name}：运行状态暂不可用` : `${name}：${count} 个任务正在运行`;
  return (
    <span className="sidebar-project-activity" data-running={count !== null && count > 0}
      aria-label={label} role="img" title={label}>
      <span className="sidebar-project-running-count" aria-hidden="true">{count ?? '—'}</span>
      <span className="sidebar-project-running-ring" aria-hidden="true" />
    </span>
  );
}
