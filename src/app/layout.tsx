import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "../components/app-shell";
import { loadShellViewer } from "../components/site-shell-data";
import { glassCookie, readTheme, themeChrome, themeCookie } from "../components/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "NetLore",
  description: "A reference for the web.",
  appleWebApp: { capable: true, title: "NetLore" },
  icons: { apple: "/pwa/icon-192.png?v=glass3" },
};

export async function generateViewport(): Promise<Viewport> {
  const theme = readTheme((await cookies()).get(themeCookie)?.value);
  return { viewportFit:"cover", themeColor: theme==="system" ? [
    { media:"(prefers-color-scheme: light)", color:themeChrome.light },
    { media:"(prefers-color-scheme: dark)", color:themeChrome.dark },
  ] : themeChrome[theme] };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [preferences, viewer] = await Promise.all([cookies(), loadShellViewer()]);
  const theme = readTheme(preferences.get(themeCookie)?.value);
  const reduced = preferences.get(glassCookie)?.value === "off";

  return (
    <html lang="en" data-theme={theme} data-glass={reduced ? "off" : undefined}>
      <body className="min-h-screen bg-paper font-sans text-body text-ink">
        <AppShell theme={theme} reducedGlass={reduced} viewer={viewer}>{children}</AppShell>
      </body>
    </html>
  );
}
