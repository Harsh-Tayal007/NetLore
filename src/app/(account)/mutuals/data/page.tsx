import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { MutualBack, MutualPrivacy } from "../workspace";
import { ImportMutuals } from "./transfer-form";

export default async function MutualDataPage() {
  if (!await currentWatcher()) redirect("/login");
  return <section className="space-y-4">
    <MutualBack />
    <PageHeader title="Mutuals import and export" />
    <MutualPrivacy />
    <Card className="space-y-2">
      <h2 className="text-section font-display font-semibold">Download Mutuals JSON</h2>
      <p>This file contains private notes and relationships. Keep it somewhere private.</p>
      <p>Verify an authenticator from <Link href="/account/security" className="record-title-link">Account security</Link> within five minutes of downloading.</p>
      <form method="post" action="/mutuals/data/export"><Button type="submit">Download JSON</Button></form>
    </Card>
    <Card className="space-y-2">
      <h2 className="text-section font-display font-semibold">Import a Mutuals archive</h2>
      <p>Preview a NetLore Mutuals JSON file up to 512 KiB. Contacts with matching record IDs stay as they are.</p>
      <ImportMutuals />
    </Card>
  </section>;
}
