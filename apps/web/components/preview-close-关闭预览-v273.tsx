import '../app/styles/preview-close-关闭预览-v273.css';

export function PreviewClose({ onClose, label = '关闭预览' }: { onClose: () => void; label?: string }) {
  return (
    <button type="button" className="preview-close-v273" aria-label={label} title={label} autoFocus onClick={onClose}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
    </button>
  );
}
