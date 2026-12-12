import type { Metadata } from "next";
import { DetailDialog } from "../../../components/ui/detail-dialog";
import { Button } from "../../../components/ui/button";
import { Disclosure } from "../../../components/ui/disclosure";
import { Field } from "../../../components/ui/field";
import { PageHeader } from "../../../components/ui/page-header";
import { EmptyState } from "../../../components/ui/empty-state";
import { StatusMark } from "../../../components/ui/status-mark";

export const metadata: Metadata = { title: "Styleguide | NetLore" };

const sampleUrl =
  "https://example.com/references/a-very-long-internet-catalogue-record-with-a-path-that-must-wrap-on-small-screens";

function RecordDetails() {
  return (
    <dl className="space-y-3">
      <div className="space-y-1">
        <dt className="text-meta font-medium">Source URL</dt>
        <dd className="font-mono text-evidence wrap-anywhere">{sampleUrl}</dd>
      </div>
      <div className="space-y-1">
        <dt className="text-meta font-medium">Hindi type sample</dt>
        <dd lang="hi">इंटरनेट की कहानियाँ और संदर्भ।</dd>
      </div>
    </dl>
  );
}

const specimens = [
  { theme: "light", title: "Light" },
  { theme: "dark", title: "Dark" },
] as const;

export default function Styleguide() {
  return (
    <div className="space-y-8">
      <PageHeader title="Styleguide" description="Development fixtures for the catalogue." />
      {specimens.map(({ theme, title }) => (
        <section
          className="space-y-4 border border-rule bg-paper p-4 text-ink sm:p-6"
          data-theme={theme}
          key={theme}
        >
          <h2 className="text-section font-semibold">{title}</h2>
          <ul className="divide-y divide-rule border-y border-rule">
            <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <div>
                <span className="block text-row font-semibold">Example record</span>
                <span className="font-mono text-evidence text-ink-muted">example.com</span>
              </div>
              <StatusMark status="unknown" />
            </li>
          </ul>
          <div className="space-y-3 bg-surface p-4">
            <h3 className="text-subhead font-semibold">Record details</h3>
            <RecordDetails />
            <DetailDialog
              trigger="Open details"
              title="Example record"
              description="Sample details for the styleguide."
              theme={theme}
            >
              <RecordDetails />
            </DetailDialog>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Status samples" role="group">
            <StatusMark status="available" />
            <StatusMark status="review" />
            <StatusMark status="unavailable" />
          </div>
          <Disclosure label="Control samples">
            <div className="max-w-sm space-y-3">
              <Field label="Reference title"><input className="input" defaultValue="Example record" /></Field>
              <div className="flex flex-wrap gap-2"><Button kind="primary">Primary</Button><Button kind="danger">Destructive</Button></div>
            </div>
          </Disclosure>
          <EmptyState message="No references have been added." />
        </section>
      ))}
    </div>
  );
}
