import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ContributorIdentity } from "../../../../components/contributor-identity";
import { ContributionActivity } from "../../../../components/contribution-activity";
import { Card } from "../../../../components/ui/card";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { Timeline } from "../../../../components/ui/timeline";
import { contributorHandle } from "../../../../modules/contributors/input";
import { contributionWindow } from "../../../../modules/contributors/contribution-window";
import { creditNames, readPublicContributor } from "../../../../modules/contributors/repository";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";

type Props = { params: Promise<{ handle: string }>; searchParams?: Promise<{ weeks?: string | string[] }> };
const loadProfile = cache(async (handle: string, from: string, through: string) => {
  if (!contributorHandle.safeParse(handle).success) return null;
  try {
    const db = getAuthRuntime()?.db;
    return db && await readPublicContributor(db, handle, { from, through });
  } catch { return undefined; }
});

export async function generateMetadata({ params, searchParams }: Props) {
  const weeks = (await searchParams)?.weeks;
  const { from, through } = contributionWindow(weeks);
  const profile = await loadProfile((await params).handle, from, through);
  if (profile === null) notFound();
  if (!profile) return { title: "Profile unavailable | NetLore", robots: { index: false } };
  return directoryMetadata(`/u/${profile.handle}`, profile.displayName, `Published directory contributions by ${profile.displayName}.`, weeks !== undefined);
}

export default async function ContributorProfile({ params, searchParams }: Props) {
  const period = contributionWindow((await searchParams)?.weeks);
  const profile = await loadProfile((await params).handle, period.from, period.through);
  if (profile === null) notFound();
  if (!profile) return <Card className="space-y-3">
    <PageHeader title="Profile unavailable" description="This profile is temporarily unavailable." />
    <Link href="/contributors" className="button">Browse contributors</Link>
  </Card>;
  const types = [{ label: "Accepted proposals", count: profile.submissions }, { label: "Approvals", count: profile.reviews }];
  const totalCredits = profile.submissions + profile.reviews;
  return <article className="profile-workspace space-y-5">
    <Link href="/contributors" className="record-title-link inline-flex min-h-touch items-center">Back to contributors</Link>
    <ContributorIdentity name={profile.displayName} handle={profile.handle} bio={profile.bio}
      label={profile.total ? "Directory contributor" : "NetLore member"} />
    <div className="profile-workspace-grid">
    <div className="space-y-4">
      {profile.activity
        ? <ContributionActivity path={`/u/${profile.handle}`} weeks={period.weeks} days={period.days} activity={profile.activity} />
        : <p className="text-ink-muted">Contribution activity is temporarily unavailable.</p>}
    <section className="profile-activity space-y-3" aria-labelledby="recent-credits">
      <SectionHeader id="recent-credits" title="Recent published credits" />
      {profile.credits.length ? <Timeline items={profile.credits.map((item) => ({
        id: `${item.slug}:${item.revision}:${item.type}`, title: `${creditNames[item.type]} · Revision ${item.revision}`,
        at: item.awardedAt.toISOString(), icon: item.type === "review" ? "check" : "docs",
        description: <Link className="record-title-link wrap-anywhere" href={`/resources/${item.slug}`}>{item.title}</Link>,
      }))} /> : <p>No published credits yet.</p>}
    </section>
    </div>
    <aside className="profile-activity space-y-3" aria-labelledby="contribution-counts">
      <SectionHeader id="contribution-counts" title="Contribution totals" />
      <dl className="profile-credit-totals">
        <div><dt>Credited revisions</dt><dd>{profile.total}</dd></div>
        {types.map(({ label, count }) => <div key={label}>
          <dt>{label}</dt><dd>{count}</dd>
          {totalCredits > 0 && <meter min={0} max={totalCredits} value={count} aria-label={`${label} share of published credits`} />}
        </div>)}
      </dl>
    </aside>
    </div>
  </article>;
}
