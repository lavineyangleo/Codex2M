export function ThreadActivityIndicator({ name, running }: { name: string; running: boolean }) {
  if (!running) return null;
  return <span className="sidebar-project-activity sidebar-thread-activity" data-running="true"
    role="img" aria-label={`${name}：正在运行`} title="正在运行">
    <span className="sidebar-project-running-ring" aria-hidden="true" />
  </span>;
}
