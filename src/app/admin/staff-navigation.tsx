"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useContext, useEffect, useId, useState, type ReactNode } from "react";
import { routeIsWithin } from "../../components/site-nav";
import { StaffRailContext } from "../../components/staff-rail";
import { Button, IconButton } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import type { staffGroups } from "./staff-links";

const wide = "(min-width: 56rem)";
type NavItem = ReturnType<typeof staffGroups>[number]["items"][number];

function ContentStudioGroup({ items, pathname, collapsed, close, children }: {
  items: NavItem[]; pathname: string; collapsed: boolean; close?: () => void; children: ReactNode;
}) {
  const id = useId();
  const [manual, setManual] = useState<{ path: string; open: boolean }>();
  const sectionActive = items.some(({ href }) => routeIsWithin(pathname, href));
  const open = manual?.path === pathname ? manual.open : sectionActive;
  return <li className="staff-studio-navigation" data-section-active={sectionActive || undefined}>
    <div className="staff-studio-navigation-heading">
      {children}
      {!collapsed && <button className="staff-studio-disclosure" type="button"
        aria-label={open ? "Collapse content modules" : "Expand content modules"}
        aria-expanded={open} aria-controls={id} onClick={() => setManual({ path: pathname, open: !open })}>
        <Icon name="chevron" size={16} />
      </button>}
    </div>
    {!collapsed && <ul id={id} hidden={!open} aria-label="Content Studio modules" className="staff-studio-modules">
      {items.map(({ href, label, icon }) => <li key={href}>
        <Link href={href} prefetch={false} className="staff-nav-link" aria-current={routeIsWithin(pathname, href) ? "page" : undefined}
          onNavigate={close}><Icon name={icon} size={16} />{label}</Link>
      </li>)}
    </ul>}
  </li>;
}

function StaffLinks({ groups, role, collapsed = false, close }: {
  groups: ReturnType<typeof staffGroups>; role: string; collapsed?: boolean; close?: () => void;
}) {
  const pathname = usePathname() ?? "/admin";
  return <nav aria-label="Staff navigation" className="staff-nav">
    <div className="staff-nav-role">
      <Icon name="shield" />
      <span className={collapsed ? "sr-only" : "capitalize"}>{role} workspace</span>
    </div>
    {groups.filter(({ items }) => items.length).map(({ label, items }) => <div key={label} className="staff-nav-group">
      <h2 className={collapsed ? "sr-only" : "staff-nav-label"}>{label}</h2>
      <ul aria-label={label}>
        {items.map(({ href, label: name, icon, children }) => {
          const path = href.split("?")[0];
          const active = !href.includes("#") && (path === "/admin" ? pathname === path : routeIsWithin(pathname, path));
          const link = <Link href={href} prefetch={false} className="staff-nav-link" aria-current={active ? "page" : undefined}
              title={collapsed ? name : undefined} onNavigate={close}>
              <Icon name={icon} /><span className={collapsed ? "sr-only" : undefined}>{name}</span>
            </Link>;
          return children ? <ContentStudioGroup key={href} items={children} pathname={pathname} collapsed={collapsed} close={close}>
            {link}
          </ContentStudioGroup> : <li key={href}>{link}</li>;
        })}
      </ul>
    </div>)}
  </nav>;
}

export function StaffWorkspace({ groups, role, children }: {
  groups: ReturnType<typeof staffGroups>; role: string; children: ReactNode;
}) {
  const rail = useContext(StaffRailContext);
  const setOpen = rail?.setOpen;
  useEffect(() => {
    const media = window.matchMedia(wide);
    function closeOnWide(event: MediaQueryListEvent) { if (event.matches) setOpen?.(false); }
    media.addEventListener("change", closeOnWide);
    return () => media.removeEventListener("change", closeOnWide);
  }, [setOpen]);

  return <div className="staff-workspace" data-collapsed={rail?.collapsed || undefined}>
    <aside id="staff-sidebar" className="staff-sidebar"><StaffLinks groups={groups} role={role} collapsed={rail?.collapsed} /></aside>
    <div className="staff-content min-w-0 space-y-5">
      {rail && !rail.headerControls && <Button id="staff-fallback-toggle" className="staff-mobile-toggle"
        aria-haspopup="dialog" aria-expanded={rail.open} aria-controls={rail.open ? "staff-nav-drawer" : undefined}
        onClick={() => rail.setOpen(true)}>Staff navigation</Button>}
      {children}
    </div>
    <Dialog.Root open={rail?.open ?? false} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content id="staff-nav-drawer" className="dialog-panel staff-nav-drawer" onCloseAutoFocus={(event) => {
          const trigger = window.matchMedia(wide).matches
            ? document.getElementById("staff-rail-toggle") ?? document.querySelector<HTMLElement>("#staff-sidebar [aria-current='page']")
            : document.getElementById("staff-drawer-toggle") ?? document.getElementById("staff-fallback-toggle");
          if (trigger) { event.preventDefault(); trigger.focus(); }
        }}>
          <header className="flex items-center justify-between gap-2">
            <Dialog.Title className="text-section font-semibold">Staff console</Dialog.Title>
            <Dialog.Close asChild><IconButton icon="close" label="Close staff navigation" /></Dialog.Close>
          </header>
          <Dialog.Description className="sr-only">Authorized staff destinations and system health.</Dialog.Description>
          <StaffLinks groups={groups} role={role} close={() => setOpen?.(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </div>;
}
