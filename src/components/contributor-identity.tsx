import type { ReactNode } from "react";
import { isGeneratedHandle } from "./profile-handle";
import { Avatar } from "./ui/avatar";
import { BorderBeam } from "./ui/border-beam";
import { DotPattern } from "./ui/dot-pattern";

export function ContributorIdentity({ name, handle, bio, label, compact = false, children }: {
  name: string; handle: string; bio?: string | null; label?: string; compact?: boolean; children?: ReactNode;
}) {
  const Title = compact ? "h2" : "h1";
  return <header className="profile-identity" data-compact={compact || undefined}>
    <div className="identity-cover" aria-hidden="true">
      <DotPattern />
      {!compact && <BorderBeam />}
      <svg viewBox="0 0 420 124" fill="none" aria-hidden="true" focusable="false">
        <path d="M30 125 132 40 228 86 338 15 421 49M115 125l113-39 113 38M132 40l-12-33m108 79 35-65" stroke="currentColor" strokeDasharray="3 5" />
        <g fill="currentColor"><circle cx="132" cy="40" r="4" /><circle cx="228" cy="86" r="5" /><circle cx="338" cy="15" r="4" /><circle cx="263" cy="21" r="3" /></g>
      </svg>
    </div>
    <div className="identity-summary">
      <Avatar name={name} />
      <div className="min-w-0">
        <Title className="font-display font-semibold wrap-anywhere">{name}</Title>
        {!isGeneratedHandle(handle) && <p className="font-mono text-meta text-ink-muted">@{handle}</p>}
        {label && <p className="text-meta text-ink-muted">{label}</p>}
      </div>
      {children}
    </div>
    {bio && <p className="identity-bio whitespace-pre-wrap wrap-anywhere">{bio}</p>}
  </header>;
}
