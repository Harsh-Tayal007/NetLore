import Link from "next/link";
import { redirect } from "next/navigation";
import { approveExtension, revokeExtension } from "../../../extension-actions";
import { PageHeader } from "../../../../components/ui/page-header";
import { Card } from "../../../../components/ui/card";
import { currentContributor } from "../../../../modules/contributors/session";
import { challengeInput, extensionOrigin } from "../../../../modules/extension/access";

type Connection = { id: string; approvedAt: string; activatedAt: string | null; expiresAt: string | null };
const notices: Record<string,string> = {
  ok: "Approved. Return to the extension and choose Complete connection.",
  revoked: "Extension access revoked.", limit: "Connection limit reached. Revoke an unused connection or try again later.",
  denied: "The connection change was refused.", conflict: "This connection code has already been used.", unavailable: "Connections are temporarily unavailable.",
};
export default async function ExtensionSettings({ searchParams }: PageProps<"/account/extensions">) {
  const session = await currentContributor();
  if (!session) redirect("/login");
  const params = await searchParams;
  const challenge = challengeInput.safeParse(params.challenge).data;
  const enabled = extensionOrigin.safeParse(process.env.NETLORE_EXTENSION_ORIGIN).success;
  const data = await session.runtime.pool.query<{ result: Connection[] }>(
    "SELECT public.extension_grants($1) AS result",[session.id]).catch(() => null);
  return <section className="space-y-4">
    <Link className="record-title-link" href="/account">Account</Link>
    <PageHeader title="Browser extension" description="Manage access to save links and list your collection names." />
    {typeof params.outcome==="string" && Object.hasOwn(notices,params.outcome) && <p role="status">{notices[params.outcome]}</p>}
    {!enabled && <p>Extension pairing is unavailable on this instance.</p>}
    {enabled && challenge && <Card><form className="space-y-2" action={approveExtension}>
      <p>Approve only a connection you just started from your own NetLore extension.</p>
      <input type="hidden" name="challenge" value={challenge} />
      <button type="submit" className="button button--primary">Approve extension access</button>
    </form></Card>}
    {!data ? <p>Connections are temporarily unavailable.</p> : data.rows[0].result.length ? <Card>
      <ul className="record-list">{data.rows[0].result.map((connection) => <li className="record-row" key={connection.id}>
        <p>{connection.expiresAt ? "Expires "+connection.expiresAt.slice(0,10) : "Awaiting connection"}</p>
        <form action={revokeExtension}><input type="hidden" name="id" value={connection.id} /><button className="button">Revoke access</button></form>
      </li>)}</ul>
    </Card> : <p>No active connections.</p>}
  </section>;
}
