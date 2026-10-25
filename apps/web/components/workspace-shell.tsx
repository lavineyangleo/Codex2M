'use client';

import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { useMobileViewport } from './hooks/use-mobile-viewport-手机视口-v1';

type WorkspaceShellProps = {
  children: ReactNode;
  contextPanel?: ReactNode;
  onSidebarWidthChange: (nextWidth: number) => void;
  sidebar: ReactNode;
  sidebarOpen: boolean;
  sidebarWidth: number;
  onCloseSidebar?: () => void;
  isMobileViewport?: boolean;
};

export function WorkspaceShell({
  children,
  contextPanel,
  onSidebarWidthChange,
  sidebar,
  sidebarOpen,
  sidebarWidth,
  onCloseSidebar,
  isMobileViewport,
}: WorkspaceShellProps) {
  const resizeOriginRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const shellRef = useRef<HTMLElement | null>(null);
  useMobileViewport(shellRef);

  useEffect(() => {
    if (!sidebarOpen || !isMobileViewport) return;
    const previous = document.activeElement as HTMLElement | null;
    const sidebarElement = shellRef.current?.querySelector<HTMLElement>('.workspace-shell-sidebar');
    sidebarElement?.querySelector<HTMLButtonElement>('.workspace-sidebar-collapse')?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) { event.preventDefault(); onCloseSidebar?.(); }
      if (event.key === 'Tab' && !document.querySelector('dialog[open]')) {
        const items = Array.from(sidebarElement?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input') || []).filter(e => e.offsetParent !== null);
        if (!items.length) return;
        if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
        else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0].focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); previous?.focus(); };
  }, [sidebarOpen, isMobileViewport, onCloseSidebar]);

  useEffect(() => {
    function handlePointerMove(event: PointerEvent | globalThis.PointerEvent) {
      const origin = resizeOriginRef.current;
      if (!origin) {
        return;
      }
      const delta = event.clientX - origin.startX;
      onSidebarWidthChange(origin.startWidth + delta);
    }

    function handlePointerUp(event: globalThis.PointerEvent) {
      const origin = resizeOriginRef.current;
      if (!origin || event.pointerId !== origin.pointerId) {
        return;
      }
      resizeOriginRef.current = null;
      document.body.classList.remove('workspace-resizing');
    }

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      document.body.classList.remove('workspace-resizing');
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onSidebarWidthChange]);

  function handleResizeStart(event: PointerEvent<HTMLButtonElement>) {
    resizeOriginRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: sidebarWidth,
    };
    document.body.classList.add('workspace-resizing');
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  return (
    <section
      ref={shellRef}
      className={`workspace-shell${sidebarOpen ? ' sidebar-open' : ' sidebar-closed'}${contextPanel ? ' has-context-panel' : ''}`}
      style={{ ['--sidebar-width' as string]: `${sidebarWidth}px` }}
    >
      <div className="workspace-shell-body">
        {sidebarOpen && isMobileViewport ? <button className="workspace-mobile-scrim" type="button" tabIndex={-1} aria-label="关闭目录" onClick={onCloseSidebar} /> : null}
        <div className="workspace-shell-sidebar">{sidebar}</div>
        {sidebarOpen ? (
          <button
            aria-label="调整目录宽度"
            className="workspace-shell-resizer"
            onPointerDown={handleResizeStart}
            type="button"
          />
        ) : null}
        <div className="workspace-shell-main" inert={Boolean(sidebarOpen && isMobileViewport)}>{children}</div>
        {contextPanel ? (
          <aside className="workspace-shell-context-panel">
            {contextPanel}
          </aside>
        ) : null}
      </div>
    </section>
  );
}
