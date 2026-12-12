import type { MetadataRoute } from "next";
import { themeChrome } from "../components/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "NetLore", short_name: "NetLore", description: "Discover and save useful links and explore internet culture.",
    start_url: "/", scope: "/", display: "standalone", theme_color: themeChrome.dark, background_color: themeChrome.dark,
    icons: [
      { src: "/pwa/icon-192.png?v=glass3", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png?v=glass3", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-maskable.png?v=glass3", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
