import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "../../../components/ui/page-header";
import { currentWatcher } from "../../../modules/directory/watch-session";
import { mutualId } from "../../../modules/mutuals/input";
import { listMutuals } from "../../../modules/mutuals/repository";
import { MutualOutcome, MutualPrivacy } from "./workspace";
import { MutualList } from "./mutual-list";

export default async function MutualsPage({ searchParams }: PageProps<"/mutuals">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const params = await searchParams;
  const circle = mutualId.safeParse(params.circle).data;
  const filters = { query: "", circle, fandom: undefined, platform: undefined, tag: undefined, sort: "recent" as const, favorite: false, after: undefined, archived: false };
  const data = await listMutuals(viewer.db, viewer.userId, filters).catch(() => null);

  return <section className="liquid-workspace space-y-4">
    <PageHeader title="Mutuals" actions={<><Link className="button button--primary" href="/mutuals/new">Quick add</Link>
      <Link className="button" href="/mutuals/circles">Manage circles</Link>
      <Link className="button" href="/mutuals/orbit">My Orbit</Link>
      <Link className="button" href="/mutuals/data">Import and export</Link></>} />
    <MutualPrivacy />
    <MutualOutcome outcome={params.outcome} />
    <MutualList initial={{ data, filters }} />
  </section>;
}

