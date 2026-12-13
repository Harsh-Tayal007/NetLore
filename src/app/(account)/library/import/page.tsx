import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "../../../../components/ui/card";
import { DocHelp } from "../../../../components/ui/doc-help";
import { InfoTip } from "../../../../components/ui/info-tip";
import { PageHeader } from "../../../../components/ui/page-header";
import { formats, transferFormat, transferMiB } from "../../../../modules/library/transfer-data";
import { getAuthRuntime } from "../../../../modules/platform/auth/runtime";
import { ImportForm } from "./import-form";

export default async function LibraryTransferPage() {
  const runtime = getAuthRuntime();
  if (!runtime) redirect("/login");
  const session = await runtime.auth.api.getSession({ headers: await headers() }).catch(() => undefined);
  if (session === null) redirect("/login");
  return <div className="space-y-7">
    <Link href="/library" className="inline-flex min-h-touch items-center text-link underline">Back to Library</Link>
    <PageHeader title="Import and export" info={<InfoTip topic="library.import-export" />} />
    {session ? <div className="library-transfer-grid">
      <Card as="section" className="space-y-3" aria-labelledby="import-heading">
        <h2 id="import-heading" className="text-section font-semibold">Import bookmarks</h2>
        <p>Preview a UTF-8 file up to {transferMiB()} MiB and 5,000 bookmarks. Folders can be eight levels deep.</p>
        <ImportForm limitMiB={transferMiB()} />
        <DocHelp topic="library.import-export" label="Formats, limits, and privacy" />
      </Card>
      <Card as="section" variant="subtle" className="space-y-3" aria-labelledby="export-heading">
        <h2 id="export-heading" className="text-section font-semibold">Export your library</h2>
        <p>Exports include your private bookmarks. Store the file somewhere you trust.</p>
        <p>Use NetLore JSON to keep your notes, tags, folder memberships, order, and timestamps. CSV flattens folders and guards formula-like cells. Bookmark HTML duplicates links filed in multiple folders, rounds saved dates to seconds, and may lose notes or tags in other apps.</p>
        <ul className="flex flex-wrap gap-4">
          {transferFormat.options.map((format) => <li key={format}><a href={`/library/export?format=${format}`}
            className="button">Download {formats[format]}</a></li>)}
        </ul>
      </Card>
    </div> : <p>Your library is temporarily unavailable.</p>}
  </div>;
}
