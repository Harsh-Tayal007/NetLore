import { loadArchiveList, loadNotableArchive } from "../../modules/archive/pages";
import { canonicalUrl, directoryMetadata, loadDirectoryPage } from "../../modules/directory/pages";
import { HomeContent } from "./home-content";
import { HomeRecommendations } from "./home-recommendations";

export const dynamic = "force-dynamic";
const description = "Find useful web resources, explore internet culture, and organize your private bookmark Library.";
export const metadata = { ...directoryMetadata("/", "NetLore", description), title: "NetLore" };

export default async function Home() {
  const [directory, recent, archive, notable] = await Promise.all([
    loadDirectoryPage("", undefined, undefined, "directory", true),
    loadDirectoryPage("", undefined, undefined, "recent"),
    loadArchiveList(null),
    loadNotableArchive(10),
  ]);
  const site = JSON.stringify({ "@context": "https://schema.org", "@type": "WebSite", name: "NetLore",
    url: canonicalUrl("/").href, description }).replace(/</g, "\\u003c");
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: site }} />
    <HomeContent directory={directory} recent={recent?.items} archive={archive?.items} notable={notable} recommendations={<HomeRecommendations />} />
  </>;
}
