import Link from "next/link";
import { fandomsForRecord } from "../modules/fandoms/repository";
import { getAuthRuntime } from "../modules/platform/auth/runtime";
import { SectionHeader } from "./ui/section-header";

export async function FandomRecordLinks({ kind, slug }: { kind: "resource" | "archive"; slug: string }) {
  const runtime = getAuthRuntime();
  const entries = runtime ? await fandomsForRecord(runtime.pool, kind, slug).catch(() => []) : [];
  if (!entries.length) return null;
  return <section className="space-y-2" aria-label="Related fandoms">
    <SectionHeader title="Related fandoms" />
    <ul className="flex flex-wrap gap-2" role="list">
      {entries.map((entry) => <li key={entry.slug}><Link className="directory-tab" href={"/fandoms/" + entry.slug} prefetch={false}>{entry.title}</Link></li>)}
    </ul>
  </section>;
}
