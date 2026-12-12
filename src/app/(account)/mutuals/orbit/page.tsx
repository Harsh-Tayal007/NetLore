import { notFound, redirect } from "next/navigation";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { mutualId } from "../../../../modules/mutuals/input";
import { readOrbit } from "../../../../modules/mutuals/orbit";
import { MutualBack, MutualPrivacy } from "../workspace";
import { OrbitLoader } from "./orbit-loader";

export default async function OrbitPage({ searchParams }: { searchParams: Promise<{ focus?: string }> }) {
  const user = await currentWatcher();
  if (!user) redirect("/login");
  const { focus } = await searchParams;
  const contact = mutualId.safeParse(focus).data;
  if (focus !== undefined && !contact) notFound();
  const data = await readOrbit(user.db,user.userId,contact);
  if (contact && data.nodes.length === 1) notFound();
  return <section className="liquid-workspace space-y-4">
    <MutualBack />
    <PageHeader title="My Orbit" />
    <MutualPrivacy />
    <OrbitLoader data={data} focus={contact} />
  </section>;
}
