import { notFound, redirect } from "next/navigation";
import { Card } from "../../../../../components/ui/card";
import { PageHeader } from "../../../../../components/ui/page-header";
import { currentWatcher } from "../../../../../modules/directory/watch-session";
import { mutualId } from "../../../../../modules/mutuals/input";
import { readMutual } from "../../../../../modules/mutuals/repository";
import { MutualForm } from "../../contact-form";
import { MutualBack, MutualIdentity, MutualPrivacy } from "../../workspace";

export default async function EditMutual({ params }: PageProps<"/mutuals/[id]/edit">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const id = mutualId.safeParse((await params).id).data;
  if (!id) notFound();
  const data = await readMutual(viewer.db, viewer.userId, id);
  if (!data) notFound();
  return <section className="space-y-4">
    <MutualBack href={"/mutuals/" + id}>Back to contact</MutualBack>
    <PageHeader title="Edit contact" />
    <MutualPrivacy />
    <Card>
      <MutualForm submit="Save changes">
        <input type="hidden" name="mode" value="edit" />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="version" value={data.contact.version} />
        <MutualIdentity details={data.contact} />
      </MutualForm>
    </Card>
  </section>;
}

