import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DocHelp } from "../../../../components/ui/doc-help";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { loadPublicResource } from "../../../../modules/directory/pages";
import { currentDirectoryViewer } from "../../../../modules/editorial/viewer";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { ProposalForm } from "./proposal-form";

export const metadata: Metadata = { title: "Submit a resource | NetLore", robots: { index: false, follow: false } };

export default async function SubmitPage({ searchParams }: { searchParams: Promise<{ resource?: string }> }) {
  const { resource } = await searchParams;
  const viewer = await currentDirectoryViewer();
  const record = typeof resource === "string" ? await loadPublicResource(resource) : null;
  if (typeof resource === "string" && record === null) notFound();
  const categories = viewer?.canPropose
    ? await getAuthRuntime()?.db.selectFrom("directory_category").select("slug").orderBy("slug").limit(12).execute().catch(() => [])
    : [];
  return <div className="max-w-reading space-y-4">
    <Link href={record ? `/resources/${record.slug}` : "/discover"} className="text-link underline">{record ? "Back to resource" : "Discover"}</Link>
    <PageHeader title={record ? "Suggest an edit" : "Submit a resource"}
      info={<InfoTip topic={record ? "discover.review-and-revisions" : "discover.submitting"} />} />
    {typeof resource === "string" && record === undefined ? <p>The resource could not be loaded.</p>
      : !viewer ? <p><Link href="/login" className="text-link underline">Sign in</Link> to submit a proposal.</p>
      : !viewer.canPropose ? <p>Submission requires a verified email or an authorized staff role.</p>
      : <>
        <p>An independent reviewer checks your proposed changes and sources before publication.</p>
        <ProposalForm key={record ? `${record.id}:${record.revision}` : "new"} requestKey={randomUUID()} categorySlugs={categories?.map(({ slug }) => slug) ?? []} record={record ? {
          id: record.id, revision: record.revision, slug: record.slug, title: record.title, canonicalUrl: record.canonicalUrl,
          description: record.description, categories: record.categories.map(({ slug }) => slug).join(", "), claims: record.claims,
          alternatives: record.alternatives.map(({ slug, reason }) => ({ slug, reason })),
        } : null} />
      </>}
    <DocHelp topic="discover.review-and-revisions" />
  </div>;
}
