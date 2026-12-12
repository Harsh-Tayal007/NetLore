export function KeyboardShortcut({ children, className = "" }: { children: string; className?: string }) {
  return <kbd className={`keyboard-shortcut ${className}`} aria-hidden="true">{children}</kbd>;
}
