export function BrandLogo({ size = 40, className = '' }: { size?: number; className?: string }) {
  return <img className={`codex2m-brand-logo ${className}`.trim()} src="/pwa/codex2m-logo-v2.png"
    width={size} height={size} alt="Codex2M" draggable={false} />;
}
