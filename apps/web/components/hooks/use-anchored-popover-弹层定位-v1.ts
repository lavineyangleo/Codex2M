'use client';

import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** Fixed popovers stay inside the visual viewport, including an open mobile keyboard. */
export function useAnchoredPopover(open: boolean, anchor: RefObject<HTMLElement | null>, popover: RefObject<HTMLElement | null>, preferredWidth = 304) {
  const [position, setPosition] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect(), node = popover.current;
      if (!rect || !node) return;
      const edge = 12, gap = 8;
      const x = viewport?.offsetLeft ?? 0, y = viewport?.offsetTop ?? 0;
      const vw = viewport?.width ?? innerWidth, vh = viewport?.height ?? innerHeight;
      const width = Math.max(0, Math.min(preferredWidth, vw - edge * 2));
      node.style.width = `${width}px`;
      const desired = node.scrollHeight + 2;
      const above = Math.max(0, rect.top - y - edge - gap);
      const below = Math.max(0, y + vh - rect.bottom - edge - gap);
      const openAbove = above >= desired || above >= below;
      const available = openAbove ? above : below;
      // If the anchor is hidden behind the keyboard, use the remaining visible screen.
      const maxHeight = Math.max(0, Math.min(vh - edge * 2, available < Math.min(desired, 120) ? vh - edge * 2 : available));
      const height = Math.min(desired, maxHeight);
      const proposedTop = openAbove ? rect.top - height - gap : rect.bottom + gap;
      const top = Math.max(y + edge, Math.min(proposedTop, y + vh - height - edge));
      const left = Math.max(x + edge, Math.min(rect.right - width, x + vw - width - edge));
      setPosition({ position: 'fixed', visibility: 'visible', width, maxHeight, top, left, right: 'auto', bottom: 'auto', overflowY: 'auto', boxSizing: 'border-box', zIndex: 1000 });
    };
    place();
    const observer = new ResizeObserver(place);
    if (popover.current) observer.observe(popover.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [open, anchor, popover, preferredWidth]);
  return position;
}
