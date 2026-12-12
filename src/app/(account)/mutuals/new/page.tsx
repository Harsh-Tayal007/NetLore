import { redirect } from "next/navigation";
import { z } from "zod";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { mutualOptions } from "../../../../modules/mutuals/repository";
import { MutualForm } from "../contact-form";
import { MutualAccountFields, MutualBack, MutualIdentity, MutualPrivacy } from "../workspace";

export default async function NewMutual({ searchParams }: PageProps<"/mutuals/new">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const query = z.string().trim().max(120).safeParse((await searchParams).q).data ?? "";
  const options = await mutualOptions(viewer.db, viewer.userId, query).catch(() => null);
  return <section className="space-y-4">
    <MutualBack />
    <PageHeader title="Add a mutual" />
    <MutualPrivacy />
    <Card className="space-y-3">
      <details>
        <summary className="cursor-pointer">Find a published fandom first</summary>
        <form action="/mutuals/new" className="archive-filterbar">
          <label>Fandom name or slug<input className="input" type="search" name="q" maxLength={120} defaultValue={query} /></label>
          <button className="button" type="submit">Find fandom</button>
        </form>
      </details>
      <MutualForm submit="Save contact">
        <input type="hidden" name="mode" value="create" />
        <MutualAccountFields quick />
        <details className="space-y-2">
          <summary className="cursor-pointer">Name, recognition and organization</summary>
          <MutualIdentity quick />
        {options && options.fandoms.length > 0 && <label className="grid gap-1">Fandom<select className="input" name="fandom">
          <option value="">Choose later</option>{options.fandoms.map((row) => <option key={row.slug} value={row.slug}>{row.title}</option>)}
        </select></label>}
          {!!options?.circles.length && <label className="grid gap-1">Circle<select className="input" name="circle">
            <option value="">Choose later</option>{options.circles.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
          </select></label>}
        </details>
      </MutualForm>
    </Card>
  </section>;
}

