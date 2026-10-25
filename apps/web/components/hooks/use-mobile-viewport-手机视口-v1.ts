'use client';

import { useEffect, type RefObject } from 'react';

export function useMobileViewport(shell: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const viewport = window.visualViewport;
    const resize = () => {
      if (!shell.current) return;
      // Preserve browser zoom; only adapt the workspace to browser chrome/keyboard resizing.
      const mobile = window.matchMedia('(max-width: 960px)').matches;
      if (mobile && viewport && Math.abs(viewport.scale - 1) < .01) shell.current.style.height = `${viewport.height}px`;
      else shell.current.style.removeProperty('height');
    };
    resize();
    viewport?.addEventListener('resize', resize);
    window.addEventListener('resize', resize);
    return () => { viewport?.removeEventListener('resize', resize); window.removeEventListener('resize', resize); shell.current?.style.removeProperty('height'); };
  }, [shell]);
}
