'use client';

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { WebCodexThreadModelOptions } from '@/lib/server/queries';
import { DEFAULT_WEB_MODEL, effortDisplayName, modelDisplayName } from '@/lib/model-preferences-模型偏好-v1';
import { useAnchoredPopover } from './hooks/use-anchored-popover-弹层定位-v1';
import '../app/styles/model-picker-切换反馈-v269.css';

export type ModelSettingsUpdate = { model?: string | null; reasoningEffort?: string | null };
type Props = {
  options: WebCodexThreadModelOptions | null;
  model?: string | null;
  reasoningEffort?: string | null;
  loading: boolean;
  disabled?: boolean;
  onLoad: () => void;
  onChange: (update: ModelSettingsUpdate) => Promise<boolean>;
};

function Chevron({ back = false }: { back?: boolean }) {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" style={back ? { transform: 'rotate(180deg)' } : undefined}><path d="m6 4 4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function ModelPicker({ options, model, reasoningEffort, loading, disabled = false, onLoad, onChange }: Props) {
  const [panel, setPanel] = useState<'effort' | 'models' | null>(null);
  const [motion, setMotion] = useState<'open' | 'forward' | 'back' | 'selected'>('open');
  const [pendingModel, setPendingModel] = useState<string | null>(null);
  const [draftEffort, setDraftEffort] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const position = useAnchoredPopover(Boolean(panel), trigger, popover, 256);
  const inFlight = useRef(false);
  const change = useRef(onChange);
  change.current = onChange;
  const effectiveModel = options?.effectiveModelId ?? model ?? DEFAULT_WEB_MODEL;
  const selected = options?.availableModels.find(m => m.model === effectiveModel || m.id === effectiveModel);
  const modelName = modelDisplayName(selected?.model ?? effectiveModel);
  const efforts = selected?.supportedReasoningEfforts ?? [];
  const currentEffort = options?.effectiveReasoningEffort ?? reasoningEffort ?? selected?.defaultReasoningEffort ?? null;
  const effort = draftEffort ?? currentEffort;
  const index = Math.max(0, efforts.indexOf(effort ?? ''));
  const busy = saving || disabled;

  useEffect(() => { setDraftEffort(null); }, [effectiveModel, currentEffort]);

  async function save(update: ModelSettingsUpdate) {
    if (inFlight.current || disabled) return false;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const ok = await change.current(update);
      if (!ok) setError('设置未保存，请重试。');
      return ok;
    } catch {
      setError('设置未保存，请重试。');
      return false;
    } finally {
      inFlight.current = false;
      setSaving(false);
      setDraftEffort(null);
    }
  }

  async function chooseModel(id: string, update: ModelSettingsUpdate) {
    if (inFlight.current || disabled) return;
    const origin = popover.current;
    setPendingModel(id);
    const ok = await save(update);
    setPendingModel(null);
    // A request may complete after the user has already dismissed this dialog.
    if (ok && origin && origin === popover.current) {
      setMotion('selected');
      setPanel('effort');
    }
  }

  // Keep dragging smooth, and send only the settled value (including keyboard changes).
  useEffect(() => {
    if (!draftEffort || draftEffort === currentEffort || dragging || busy) return;
    const timer = window.setTimeout(() => void save({ reasoningEffort: draftEffort }), 250);
    return () => window.clearTimeout(timer);
  }, [draftEffort, currentEffort, dragging, busy]);

  useLayoutEffect(() => {
    if (!panel) return;
    const frame = requestAnimationFrame(() => popover.current?.querySelector<HTMLElement>(panel === 'models' ? '[aria-checked="true"]' : '.model-picker-model-link')?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !popover.current?.contains(event.target) && !trigger.current?.contains(event.target)) setPanel(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setPanel(null); trigger.current?.focus(); }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [panel]);

  const astraAvailable = options?.availableModels.some(m => m.model === DEFAULT_WEB_MODEL || m.id === DEFAULT_WEB_MODEL);
  return <div className="model-picker">
    <button type="button" ref={trigger} className="model-picker-trigger" aria-label={`模型与思考强度：${modelName}，${effortDisplayName(currentEffort)}`}
      aria-expanded={Boolean(panel)} aria-haspopup="dialog" disabled={disabled}
      onClick={() => { setPanel(panel ? null : 'effort'); if (!panel) { setMotion('open'); onLoad(); } }}>
      <span>{modelName}</span><span className="model-picker-trigger-effort">{effortDisplayName(currentEffort)}</span>
      <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
    </button>
    {panel && createPortal(<div ref={popover} className={`model-picker-popover model-picker-${panel}`} style={position} role="dialog" aria-label={panel === 'models' ? '选择模型' : '调整思考强度'} aria-busy={busy}>
      <div key={panel} className="picker-transition-v269" data-motion={motion}>
      {panel === 'models' ? <>
        <div className="model-picker-heading"><span role="status">{pendingModel ? '正在切换…' : '选择模型'}</span>
          <button type="button" aria-label="返回思考强度" onClick={() => { setMotion('back'); setPanel('effort'); }}><Chevron back /></button>
        </div>
        <button className="model-picker-option model-picker-default" type="button" disabled={busy || !astraAvailable}
          aria-busy={pendingModel === 'default'} onClick={() => void chooseModel('default', { model: DEFAULT_WEB_MODEL, reasoningEffort: null })}>
          <span>默认<small>6 Astra · 模型默认强度</small></span>
        </button>
        <div role="menu" aria-label="可用模型" onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
          const active = buttons.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (active + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
          buttons[next]?.focus();
        }}>
          {options?.availableModels.map(option => {
            const checked = option.model === effectiveModel || option.id === effectiveModel;
            return <button type="button" role="menuitemradio" aria-checked={checked} className="model-picker-option" key={option.id || option.model} disabled={busy}
              aria-busy={pendingModel === option.model} onClick={() => void chooseModel(option.model, { model: option.model })}>
              <span>{modelDisplayName(option.model || option.displayName)}</span>
              {checked ? <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none"><path d="m4 10 4 4 8-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg> : null}
            </button>;
          })}
        </div>
      </> : <>
        <div className="model-picker-effort-heading">
          <span className="model-picker-effort-label" aria-live="polite">{effortDisplayName(effort)}</span>
          <button type="button" className="model-picker-reset" aria-label="重置为模型默认强度" title="重置为模型默认强度" disabled={busy || !selected} onClick={() => void save({ reasoningEffort: null })}>
            <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none"><path d="M4 7a6.5 6.5 0 1 1-.4 5M4 3v4h4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button type="button" className="model-picker-model-link" onClick={() => { setMotion('forward'); setPanel('models'); }}>{modelName}<Chevron /></button>
        </div>
        {efforts.length > 0 ? <>
          <div className="model-picker-range" style={{ '--effort-fill': `${efforts.length > 1 ? index / (efforts.length - 1) * 100 : 0}%` } as CSSProperties}>
            <div className="model-picker-track" aria-hidden="true"><div />{efforts.map((value, i) => <i key={value} style={{ left: `${efforts.length > 1 ? i / (efforts.length - 1) * 100 : 0}%` }} />)}</div>
            <input type="range" min={0} max={Math.max(0, efforts.length - 1)} step={1} value={index} disabled={efforts.length < 2} aria-disabled={busy || efforts.length < 2}
              aria-label="思考强度" aria-valuetext={effortDisplayName(effort)}
              onPointerDown={event => { if (!busy) { event.currentTarget.setPointerCapture(event.pointerId); setDragging(true); } }}
              onPointerUp={() => setDragging(false)} onPointerCancel={() => { setDragging(false); setDraftEffort(null); }} onLostPointerCapture={() => setDragging(false)}
              onKeyDown={event => { if (busy && ['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) event.preventDefault(); }}
              onChange={event => { if (!busy) setDraftEffort(efforts[Number(event.target.value)]); }} />
          </div>
          <div className="model-picker-scale" aria-hidden="true"><span>{effortDisplayName(efforts[0])}</span><span>{saving ? '保存中…' : '思考强度'}</span><span>{effortDisplayName(efforts.at(-1))}</span></div>
        </> : !loading && options ? <p className="model-picker-status">此模型不支持调整思考强度</p> : null}
      </>}
      </div>
      {loading && !options ? <p className="model-picker-status" role="status">正在读取本机模型…</p> : null}
      {!loading && !options ? <button className="model-picker-retry" type="button" onClick={onLoad}>重新加载模型</button> : null}
      {error ? <p className="model-picker-status model-picker-error" role="alert">{error}</p> : null}
    </div>, document.body)}
  </div>;
}
