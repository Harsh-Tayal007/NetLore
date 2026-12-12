"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AuthForm } from "../app/(account)/auth-form";
import { isSearchShortcut, searchShortcut } from "./search-shortcut";
import { InstallApp, usePwaInstall } from "./pwa-install";
import { publicSearchKinds } from "../modules/search/input";
import { publicSearchTargets } from "./search-results";
import { accountNav, desktopNav, docsNav, legalNav, mobileMenuNav, mobileNav, quickSaveHref, routeIsWithin, siteLayout, visibleDesktopNav,
  type ShellViewer } from "./site-nav";
import type { Theme } from "./theme";
import { ThemeAppearanceContext, ThemeToggle, useThemeAppearance } from "./theme-toggle";
import { StaffRailContext } from "./staff-rail";
import { Button, IconButton } from "./ui/button";
import { Avatar } from "./ui/avatar";
import CardNav from "../../vendor/react-bits/cardnav";
import { Brand } from "./brand";
import { Field } from "./ui/field";
import { Icon } from "./ui/icon";
import { KeyboardShortcut } from "./ui/keyboard-shortcut";
import { SearchField } from "./ui/search-field";
import { Select } from "./ui/select";
import { SlidingNav } from "./ui/sliding-indicator";
import { desktopMenuHover } from "./desktop-menu-hover";

const guest: ShellViewer = { signedIn: false, registrationOpen: false };

function AccountMenu({ viewer, appearance, staff = false }: { viewer: ShellViewer; appearance: ReturnType<typeof useThemeAppearance>; staff?: boolean }) {
  const items = accountNav(viewer).filter(({ href }) => !staff || href === "/account" || href === "/account/security");
  return <Menu.Root>
    <Menu.Trigger className="icon-button account-trigger" aria-label={staff ? "Staff account menu" : "Account menu"} title={staff ? "Staff account menu" : "Account menu"}>
      <Avatar name={viewer.signedIn ? viewer.name : undefined} />
    </Menu.Trigger>
    <Menu.Portal>
      <Menu.Content className="site-menu" sideOffset={6} align="end" collisionPadding={12}>
        {viewer.signedIn && <Menu.Label className="site-menu-label flex items-center gap-2"><Avatar name={viewer.name} />{viewer.name}</Menu.Label>}
        {items.map((item) => <Menu.Item asChild key={item.href}>
          <Link className="site-menu-item" href={item.href} prefetch={false}>{item.label}</Link>
        </Menu.Item>)}
        <Menu.Separator className="site-menu-separator" />
        <Menu.Item className="site-menu-item" onSelect={appearance.system} disabled={appearance.preference === "system"}>
          {appearance.preference === "system" ? "Using system appearance" : "Use system appearance"}
        </Menu.Item>
        {viewer.signedIn && <AuthForm mode="logout" formClassName="site-menu-auth" renderSubmit={(label, disabled) => (
          <Menu.Item asChild disabled={disabled} onSelect={(event) => event.preventDefault()}>
            <button type="submit" className="site-menu-item" disabled={disabled}>{label}</button>
          </Menu.Item>
        )} />}
      </Menu.Content>
    </Menu.Portal>
  </Menu.Root>;
}

function SearchDialog({ directoryShortcut, archiveFirst, signedIn }: { directoryShortcut: boolean; archiveFirst: boolean; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const shortcutOrigin = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!directoryShortcut) return;
    function shortcut(event: KeyboardEvent) {
      if (!isSearchShortcut(event) || !trigger.current?.getClientRects().length) return;
      event.preventDefault();
      shortcutOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [directoryShortcut]);

  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger ref={trigger} className="search-trigger" aria-label="Search NetLore"
      aria-keyshortcuts={directoryShortcut ? searchShortcut : undefined} title="Search NetLore">
      <Icon name="search" /><span className="search-trigger-label">Search</span>
      {directoryShortcut && <KeyboardShortcut>{searchShortcut}</KeyboardShortcut>}
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="dialog-overlay" />
      <Dialog.Content className="dialog-panel site-search-dialog site-search-dialog--global" onOpenAutoFocus={(event) => {
        event.preventDefault(); field.current?.focus();
      }} onCloseAutoFocus={(event) => {
        const previous = shortcutOrigin.current;
        shortcutOrigin.current = null;
        if (previous?.isConnected && previous !== document.body && previous.getClientRects().length > 0) {
          event.preventDefault(); previous.focus();
        }
      }}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <Dialog.Title className="text-section font-semibold">Search</Dialog.Title>
          <Dialog.Close asChild><IconButton icon="close" label="Close search" /></Dialog.Close>
        </div>
        <Dialog.Description className="sr-only">Search NetLore’s published collections.</Dialog.Description>
        <form action="/search" className="grid gap-3">
          <SearchField label="Search terms" ref={field} name="q" maxLength={120} required />
          <Field label="Scope"><Select name="kind" defaultValue={archiveFirst ? "archive" : ""}>
            <option value="">Public discovery</option>
            {publicSearchKinds.map((kind) => <option key={kind} value={kind}>{publicSearchTargets[kind].label}</option>)}
          </Select></Field>
          <div className="flex flex-wrap gap-2">
            <Button kind="primary" type="submit">Search</Button>
            {signedIn && <Link className="button" href="/search?mode=personal" prefetch={false} onNavigate={() => setOpen(false)}>Search my workspace</Link>}
          </div>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function DesktopNavigation({ pathname }: { pathname: string }) {
  const active = visibleDesktopNav.find(({ families }) => families.some((route) => routeIsWithin(pathname, route)));
  const [open, setOpen] = useState("");
  const [menu] = useState(() => desktopMenuHover(setOpen));
  const content = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => menu.cancel, [menu]);
  function finePointer(pointer: string) {
    return pointer === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  }
  function selectOpenMenu(label: string) {
    const current = menu.current();
    if (current.group !== label || !current.fromHover) return false;
    menu.choose(label);
    restoreFocus.current = true;
    content.current?.focus({ preventScroll: true });
    return true;
  }
  // The pinned DropdownMenu forwards this focus hook to its underlying Menu.
  const hoverFocus = {
    onOpenAutoFocus(event: Event) {
      if (menu.current().fromHover) {
        restoreFocus.current = false;
        event.preventDefault();
      }
    },
  };
  return <SlidingNav label="Primary navigation" className="desktop-nav" active={open || active?.label || ""}>
    {visibleDesktopNav.map(({ label, href, items }) => <div key={label} className="desktop-nav-group"
      data-sliding-active={(open ? open === label : active?.label === label) || undefined}>
      <Menu.Root modal={false} open={open === label} onOpenChange={(next) => {
        if (next) {
          restoreFocus.current = true;
          menu.choose(label);
        } else menu.dismiss(label);
      }}>
        <Menu.Trigger className="desktop-nav-trigger" aria-label={`${label} destinations`}
          aria-current={pathname === href && label !== "More" ? "page" : undefined}
          onPointerEnter={(event) => { if (finePointer(event.pointerType)) menu.enter(label); }}
          onPointerLeave={(event) => { if (finePointer(event.pointerType)) menu.leave(); }}
          onPointerDown={(event) => {
            if (event.button === 0 && !event.ctrlKey && selectOpenMenu(label)) event.preventDefault();
          }}
          onKeyDown={(event) => {
            if (["Enter", " ", "ArrowDown"].includes(event.key) && selectOpenMenu(label)) event.preventDefault();
            if (event.key === "Escape") menu.dismiss(label);
          }}>
          <span>{label}</span><Icon name="chevron" size={14} />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="site-menu site-menu--sections glass-float desktop-section-menu" align={label === "More" ? "end" : "start"} sideOffset={5} collisionPadding={12}
            ref={open === label ? content : null}
            data-switching={open && open !== label ? "" : undefined}
            onPointerEnter={(event) => { if (finePointer(event.pointerType) && menu.current().group === label) menu.cancel(); }}
            onPointerLeave={(event) => { if (finePointer(event.pointerType) && menu.current().group === label) menu.leave(); }}
            {...hoverFocus}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                restoreFocus.current = true;
                menu.dismiss(label);
              } else if (menu.current().fromHover) {
                restoreFocus.current = true;
                menu.choose(label);
              }
            }}
            onCloseAutoFocus={(event) => {
              if (!restoreFocus.current || menu.current().group) event.preventDefault();
            }}
            onInteractOutside={(event) => {
              if (event.detail.originalEvent.type === "pointerdown" && event.target instanceof Element
                && event.target.closest(".desktop-nav-trigger")) event.preventDefault();
            }}>
            <Menu.Label className="site-menu-label">{label}</Menu.Label>
            {items.map((item) => <Menu.Item key={item.href} asChild>
              <Link className="site-menu-item site-menu-item--section" href={item.href} prefetch={false}
                aria-current={pathname === item.href ? "page" : undefined}>
                {item.icon && <span className="site-menu-icon"><Icon name={item.icon} size={16} /></span>}
                <span><span className="block font-medium">{item.label}</span>
                  {item.hint && <span className="site-menu-hint">{item.hint}</span>}</span>
              </Link>
            </Menu.Item>)}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </div>)}
  </SlidingNav>;
}

export function AppShell({ theme, reducedGlass = false, viewer = guest, children }: {
  theme: Theme; reducedGlass?: boolean; viewer?: ShellViewer; children: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const layout = siteLayout(pathname);
  const staffWorkspace = layout === "staff";
  const staffControls = viewer.signedIn && viewer.staff;
  const libraryWorkspace = pathname === "/library" || routeIsWithin(pathname, "/library/collections");
  const appearance = useThemeAppearance(theme, reducedGlass);
  const install = usePwaInstall();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [staffCollapsed, setStaffCollapsed] = useState(false);
  const [staffOpen, setStaffOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const wordmark = useRef<HTMLAnchorElement>(null);
  const sheetId = useId();

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 60rem)");
    function closeDesktop(event: MediaQueryListEvent) { if (event.matches) setSheetOpen(false); }
    desktop.addEventListener("change", closeDesktop);
    return () => desktop.removeEventListener("change", closeDesktop);
  }, []);

  function openSheet(button: HTMLButtonElement | null) {
    opener.current = button;
    setSheetOpen(true);
  }

  const mobileItems = mobileNav.map((item) => ({ ...item, active: item.families.some((family) => routeIsWithin(pathname, family)) }));
  const moreActive = !mobileItems.some(({ active }) => active);
  const currentCard = desktopNav.find(({ items }) => items.some(({ href }) => pathname === href)) ??
    desktopNav.find(({ families }) => families.some((route) => routeIsWithin(pathname, route)));
  const menuGroups = [...mobileMenuNav, { label: "Account", items: accountNav(viewer) }, { label: "Information", items: legalNav }];
  const search = <SearchDialog directoryShortcut={!libraryWorkspace} signedIn={viewer.signedIn}
    archiveFirst={routeIsWithin(pathname, "/archive") || routeIsWithin(pathname, "/culture")} />;
  const desktopTools = <>
    {search}
    <Link href={quickSaveHref} className="button button--primary site-header-save" prefetch={false} aria-label="Save a link">
      <Icon name="plus" size={16} /><span>Save</span>
    </Link>
    <ThemeToggle dark={appearance.dark} onToggle={appearance.toggle} />
    <AccountMenu viewer={viewer} appearance={appearance} />
  </>;

  return <ThemeAppearanceContext value={appearance}>
    <StaffRailContext value={{ collapsed: staffCollapsed, headerControls: staffControls, open: staffOpen, setOpen: setStaffOpen }}>
    <div data-layout={layout} className={`site-frame ${staffWorkspace ? "site-frame--staff" : "site-frame--public"}`}>
    <a className="skip-link sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2" href="#main-content">Skip to content</a>
    <header className={staffWorkspace ? "site-header" : "site-header site-header--mobile glass-float"}>
      <div className="shell site-header-row">
        <Link className="wordmark" ref={wordmark} href="/" aria-label="NetLore home">
          <Brand />
        </Link>
        {staffWorkspace && <Link href="/admin" className="staff-badge" prefetch={false}>Admin</Link>}
        {staffWorkspace && staffControls && <>
          <IconButton id="staff-rail-toggle" icon="sidebar" className="staff-desktop-toggle"
            label={staffCollapsed ? "Expand staff sidebar" : "Collapse staff sidebar"}
            aria-controls="staff-sidebar" aria-expanded={!staffCollapsed} onClick={() => setStaffCollapsed(!staffCollapsed)} />
          <IconButton id="staff-drawer-toggle" icon="menu" className="staff-mobile-toggle" label="Open staff navigation"
            aria-haspopup="dialog" aria-expanded={staffOpen} aria-controls={staffOpen ? "staff-nav-drawer" : undefined}
            onClick={() => setStaffOpen(true)} />
        </>}
        <div className={`site-header-tools${staffWorkspace ? " site-header-tools--staff" : ""}`}>
          {!staffWorkspace && search}
          <ThemeToggle dark={appearance.dark} onToggle={appearance.toggle} />
          {staffWorkspace && <>
            <AccountMenu viewer={viewer} appearance={appearance} staff />
            <Link href="/account" className="button button--ghost staff-exit" aria-label="Exit staff console" title="Exit staff console">
              <Icon name="exit" size={17} /><span>Exit console</span>
            </Link>
          </>}
        </div>
      </div>
    </header>
    {!staffWorkspace && <header className="site-public-header">
      <div className="shell site-header-fit">
        <div className="site-desktop-bar glass-float">
          <Link className="wordmark" href="/" aria-label="NetLore home"><Brand /></Link>
          <DesktopNavigation pathname={pathname} />
          <div className="site-header-tools">{desktopTools}</div>
        </div>
        <CardNav className="site-card-nav site-desktop-compact" ariaLabel="Primary navigation" theme={appearance.dark ? "dark" : "light"}
          linkComponent={Link} logo={<span className="wordmark"><Brand /></span>} logoHref="/" logoAlt="NetLore home"
          routeKey={pathname} intro={false} cardHeight={0} maxWidth={1600} menuLabel={false} surface="glass"
          items={desktopNav.map((group) => ({
            label: group.label, current: group === currentCard,
            links: group.items.map(({ label, href }) => ({ label, href, current: pathname === href })),
          }))} actions={desktopTools} />
      </div>
    </header>}
    <main className="shell site-main" data-layout={layout} id="main-content" tabIndex={-1}>{children}</main>
    {!staffWorkspace && <>
      <footer className="site-footer"><nav className="shell site-legal-links" aria-label="Legal links">
        <Link href="/" className="wordmark" aria-label="NetLore home"><Brand compact /></Link>
        <InstallApp install={install} />
        {[docsNav, ...legalNav].map((item) => <Link key={item.href} href={item.href} prefetch={false}>{item.label}</Link>)}
      </nav></footer>
      <nav className="mobile-bar glass-float" aria-label="Mobile navigation">
        {mobileItems.map(({ href, label, icon, active }) => <Link key={href} href={href} prefetch={false}
          className={`mobile-action${href === quickSaveHref ? " mobile-save" : ""}`} data-active={active || undefined}
          aria-current={pathname === href ? "page" : undefined}><span><Icon name={icon} size={19} /></span><span>{label}</span></Link>)}
        <button type="button" className="mobile-action" aria-haspopup="dialog" aria-controls={sheetOpen ? sheetId : undefined}
          aria-expanded={sheetOpen} data-active={moreActive || undefined} onClick={(event) => openSheet(event.currentTarget)}>
          <span><Icon name="more" size={19} />{viewer.signedIn && viewer.unread && <span className="mobile-unread"><span className="sr-only">Unread notifications</span></span>}</span>
          <span>More</span>
        </button>
      </nav>
      <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content id={sheetId} className="dialog-panel site-sheet site-sheet--navigation" onCloseAutoFocus={(event) => {
            event.preventDefault();
            const previous = opener.current;
            if (previous?.isConnected && previous.getClientRects().length > 0) previous.focus();
            else wordmark.current?.focus();
          }}>
            <div className="site-sheet-title flex items-center justify-between gap-2">
              <Dialog.Title className="text-section font-semibold">NetLore menu</Dialog.Title>
              <Dialog.Close asChild><IconButton icon="close" label="Close navigation menu" /></Dialog.Close>
            </div>
            <Dialog.Description className="sr-only">Site links, account links, and appearance settings.</Dialog.Description>
            {menuGroups.map(({ label, items }) => <section key={label} className="sheet-group sheet-group--tiles">
              <h3 className="sheet-label">{label}</h3>
              <ul className="site-sheet-links" role="list">
                {items.map((item) => <li key={item.href}><Link href={item.href} prefetch={false}
                  aria-current={pathname === item.href ? "page" : undefined} onNavigate={() => setSheetOpen(false)}>
                  {item.icon && <Icon name={item.icon} size={16} />}<span>{item.label}</span>
                </Link></li>)}
              </ul>
            </section>)}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <InstallApp install={install} />
              {viewer.signedIn && <AuthForm mode="logout" formClassName="site-menu-auth" />}
              <Button kind="ghost" onClick={appearance.system} disabled={appearance.preference === "system"}>Use system appearance</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>}
    </div></StaffRailContext></ThemeAppearanceContext>;
}

