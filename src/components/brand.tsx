export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className="brand-art" data-compact={compact || undefined} aria-hidden="true" />;
}
