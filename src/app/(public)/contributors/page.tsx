import type { Metadata } from "next";
import Link from "next/link";
import { isGeneratedHandle } from "../../../components/profile-handle";
import { Avatar } from "../../../components/ui/avatar";
import { Card } from "../../../components/ui/card";
import { DocHelp } from "../../../components/ui/doc-help";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { StatusMark } from "../../../components/ui/status-mark";
import { contributorHandle } from "../../../modules/contributors/input";
import { applicationsOpen, listPublicContributors } from "../../../modules/contributors/repository";
import { directoryMetadata } from "../../../modules/directory/pages";
import { getAuthRuntime } from "../../../modules/platform/auth/runtime";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ after?: string }> }): Promise<Metadata> {
  return directoryMetadata("/contributors","Contributors","Browse public contributors credited for published directory revisions.",(await searchParams).after !== undefined);
}

export default async function Contributors({ searchParams }: { searchParams: Promise<{ after?: string }> }) {
  const after = contributorHandle.safeParse((await searchParams).after).data;
  const runtime = getAuthRuntime();
  const data = runtime && await Promise.all([listPublicContributors(runtime.db,after),applicationsOpen(runtime.pool)]).catch(() => null);
  return <section className="contributor-index space-y-5">
    <PageHeader title="Contributors" description="People credited for published directory revisions."
      info={<InfoTip topic="contributors.overview" />} />
    {data ? <>
      <div className="contributor-index-actions flex flex-wrap items-center gap-3">
        <span>Contributor applications</span>
        <StatusMark status={data[1] ? "available" : "unavailable"} label={data[1] ? "Open" : "Closed"} />
        {data[1] && <Link href="/contributors/apply" className="button button--primary" prefetch={false}>Apply to contribute</Link>}
      </div>
      {data[0].rows.length ? <ul className="grid gap-3 lg:grid-cols-2">
        {data[0].rows.map((row) => <li key={row.handle}>
          <Card className="contributor-tile flex h-full items-start gap-3">
            <Avatar name={row.displayName} />
            <div className="min-w-0">
              <Link className="record-title-link inline-flex min-h-touch items-center font-medium" href={`/u/${row.handle}`}>{row.displayName}</Link>
              {!isGeneratedHandle(row.handle) && <p className="font-mono text-meta text-ink-muted">@{row.handle}</p>}
              <p className="text-meta text-ink-muted">{row.total} credited {row.total === 1 ? "revision" : "revisions"}</p>
            </div>
          </Card>
        </li>)}
      </ul> : <p>No public contributors have credited revisions yet.</p>}
      {data[0].next && <Link href={`/contributors?after=${data[0].next}`} className="button">Next page</Link>}
    </> : <p>Contributors are temporarily unavailable.</p>}
    <DocHelp topic="contributors.credits" label="How credits work" />
    <Link href="/suggestions" className="inline-flex min-h-touch items-center text-link underline" prefetch={false}>Suggest an improvement</Link>
  </section>;
}
