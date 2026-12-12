import type { MetadataRoute } from "next";
import { docs } from "../content/docs";
import { tools } from "./(public)/tools/catalog";
import { networkToolsAvailable } from "./(public)/tools/network-runtime";
import { canonicalUrl, loadDirectoryPaths } from "../modules/directory/pages";
import { networkTools } from "../modules/tools/network-report";
import { loadArchivePaths } from "../modules/archive/pages";
import { loadFandomPaths } from "../modules/fandoms/pages";
import { creatorPaths } from "../modules/creators/repository";
import { packPaths } from "../modules/starter-packs/repository";
import { getAuthRuntime } from "../modules/platform/auth/runtime";
import { lostPaths } from "../modules/lost/repository";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const runtime = getAuthRuntime();
  const [directory, inspectionsReady, archive, fandoms, creators, packs, lost] = await Promise.all([
    loadDirectoryPaths(), networkToolsAvailable(), loadArchivePaths(), loadFandomPaths(), runtime ? creatorPaths(runtime.pool).catch(() => []) : [],
    runtime ? packPaths(runtime.pool).catch(() => []) : [],
    runtime ? lostPaths(runtime.pool).catch(() => []) : [],
  ]);
  const paths = ["/", "/discover", "/contributors", "/fandoms", "/creators", "/starter-packs", "/lost-and-found",
    "/tools", "/docs", "/community-guidelines", "/contact", "/licenses", ...docs.map(({ slug }) => `/docs/${slug}`),
    ...Object.keys(tools).map((slug) => `/tools/${slug}`),
    ...(inspectionsReady ? Object.keys(networkTools).map((slug) => `/tools/${slug}`) : []), ...archive, ...fandoms, ...creators, ...packs, ...lost, ...directory];
  return [...new Set(paths)].slice(0, 50_000).map((path) => ({ url: canonicalUrl(path).href }));
}
