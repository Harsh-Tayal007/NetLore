import type { PlatformContext } from "../../modules/platform/access";
import type { IconName } from "../../components/ui/icon";

type Role = Exclude<PlatformContext["staff_role"], "member">;

export function canManagePlatform(role: Role) {
  return role === "owner" || role === "admin";
}

type StaffLink = { href: string; label: string; icon: IconName; children?: StaffLink[] };

export function staffGroups(role: Role) {
  const workspace: StaffLink[] = [{ href: "/admin", label: "Overview", icon: "home" }];
  const content: StaffLink[] = [];
  const administration: StaffLink[] = [{ href: "/admin#system-health", label: "System health", icon: "activity" }];
  if (role !== "moderator") {
    workspace.push({ href: "/admin/content", label: "Content Studio", icon: "grid", children: [
      { href: "/admin/resources", label: "Resources", icon: "discover" },
      { href: "/admin/fandoms", label: "Fandoms", icon: "chat" },
      { href: "/admin/archive", label: "Archive", icon: "docs" },
      { href: "/admin/creators", label: "Creators", icon: "account" },
      { href: "/admin/starter-packs", label: "Starter packs", icon: "layers" },
    ] });
    content.push({ href: "/admin/reviews", label: "Review queue", icon: "docs" });
  }
  if (role !== "editor") content.push({ href: "/admin/reports", label: "Reports", icon: "flag" });
  if (canManagePlatform(role)) {
    content.push({ href: "/admin/lost-and-found", label: "Lost & Found", icon: "search" });
    workspace.push({ href: "/admin/settings#staff-audit", label: "Recent activity", icon: "activity" });
    content.push({ href: "/admin/contributors", label: "Contributors", icon: "account" },
      { href: "/admin/rights", label: "Rights requests", icon: "shield" });
    administration.unshift({ href: "/admin/operations", label: "Operations", icon: "activity" },
      { href: "/admin/users", label: "Users and roles", icon: "account" },
      { href: "/admin/settings", label: "Settings", icon: "settings" });
  }
  if (role === "moderator") content.push({ href: "/admin/contributors?tab=suggestions", label: "Suggestions", icon: "docs" });
  return [{ label: "Workspace", items: workspace }, { label: "Content", items: content },
    { label: "Administration", items: administration }];
}

export function staffLinks(role: Role) {
  return staffGroups(role).flatMap(({ items }) => items.flatMap((item) => [item, ...(item.children ?? [])]));
}
