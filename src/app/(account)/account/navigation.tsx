"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Icon } from "../../../components/ui/icon";

const groups = [
  ["Identity", [["/account", "Overview"], ["/account/profile", "Public profile"], ["/account/verify", "Email verification"]]],
  ["Preferences", [["/account#appearance", "Appearance"], ["/account/notifications", "Notifications"], ["/account/watchlist", "Watchlist"], ["/account/fandoms", "Followed fandoms"]]],
  ["Contributions", [["/account#contributions", "Invitations and applications"], ["/suggestions", "Your suggestions"]]],
  ["Security and data", [["/account/security", "Account security"], ["/account/data", "Account data"], ["/account#session", "Session"]]],
] as const;

export function AccountNavigation() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <div className="account-navigation" data-open={open} onKeyDown={(event) => {
    if (open && event.key === "Escape" && trigger.current?.getClientRects().length) {
      setOpen(false);
      trigger.current.focus();
    }
  }}>
    <button ref={trigger} type="button" className="button account-nav-toggle" aria-expanded={open} aria-controls="account-navigation-links"
      onClick={() => setOpen(!open)}><Icon name="settings" /> Account navigation <Icon name="chevron" size={14} /></button>
    <nav id="account-navigation-links" aria-label="Account settings">
      {groups.map(([title, items]) => <div key={title} className="account-nav-group">
        <h2>{title}</h2>
        <ul>{items.map(([href, label]) => <li key={href}>
          <Link href={href} prefetch={false} aria-current={href === path ? "page" : undefined}
            onNavigate={() => setOpen(false)}>{label}</Link>
        </li>)}</ul>
      </div>)}
    </nav>
  </div>;
}
