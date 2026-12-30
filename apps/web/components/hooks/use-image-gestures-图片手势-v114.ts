import { useRef, useState, type PointerEvent } from 'react';

type Point = { x: number; y: number };
export function useImageGestures() {
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
  const current = useRef(view);
  const points = useRef(new Map<number, Point>());
  function update(next: typeof view) { current.current = next; setView(next); }
  function reset() { points.current.clear(); update({ scale: 1, x: 0, y: 0 }); }
  function toggle() { points.current.clear(); update({ scale: current.current.scale > 1 ? 1 : 2, x: 0, y: 0 }); }
  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    if (!points.current.has(event.pointerId)) return;
    const before = [...points.current.values()];
    points.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = [...points.current.values()];
    const previous = current.current;
    let { scale, x, y } = previous;
    const rect = event.currentTarget.getBoundingClientRect();
    if (before.length === 2) {
      const distance = (p: Point[]) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const oldDistance = distance(before);
      if (oldDistance < 1) return;
      scale = Math.min(5, Math.max(1, scale * distance(after) / oldDistance));
      const midpoint = (p: Point[]) => ({ x: (p[0].x + p[1].x) / 2 - rect.left - rect.width / 2, y: (p[0].y + p[1].y) / 2 - rect.top - rect.height / 2 });
      const a = midpoint(before), b = midpoint(after), ratio = scale / previous.scale;
      x = b.x - (a.x - x) * ratio; y = b.y - (a.y - y) * ratio;
    } else if (before.length === 1 && scale > 1) {
      x += after[0].x - before[0].x; y += after[0].y - before[0].y;
    }
    const limitX = rect.width * (scale - 1) / 2, limitY = rect.height * (scale - 1) / 2;
    update({ scale, x: Math.max(-limitX, Math.min(limitX, x)), y: Math.max(-limitY, Math.min(limitY, y)) });
  }
  function end(event: PointerEvent<HTMLDivElement>) { points.current.delete(event.pointerId); }
  return { view, reset, toggle, handlers: { onPointerDown: down, onPointerMove: move, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end } };
}
