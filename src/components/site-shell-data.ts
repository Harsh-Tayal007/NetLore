import "server-only";
import { headers } from "next/headers";
import { hasUnreadNotifications } from "../modules/directory/watchlist";
import { platformContext } from "../modules/platform/access";
import { getAuthRuntime, localRegistrationOpen } from "../modules/platform/auth/runtime";
import type { ShellViewer } from "./site-nav";

export async function loadShellViewer(): Promise<ShellViewer> {
  try {
    const settings = getAuthRuntime();
    if (settings) {
      const session = await settings.auth.api.getSession({ headers: await headers() });
      if (session) {
        const [context,unread] = await Promise.all([
          platformContext(settings.pool, session.session.id).catch(() => null),
          hasUnreadNotifications(settings.db,session.user.id).catch(() => false),
        ]);
        return { signedIn: true, name: session.user.name, staff: Boolean(context && context.staff_role !== "member"), unread };
      }
      return { signedIn: false, registrationOpen: await localRegistrationOpen(settings) };
    }
  } catch { /* Navigation stays usable while identity services are unavailable. */ }
  return { signedIn: false, registrationOpen: false };
}

