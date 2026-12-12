import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Prototype terms | NetLore", robots: { index: false } };

export default function PrototypeTerms() {
  return <article className="max-w-reading space-y-5">
    <h1 className="text-page font-semibold">Prototype terms</h1>
    <p className="font-medium">Local evaluation only. Public terms require owner and legal approval.</p>
    <p>When proposing a directory entry, use original descriptions and supply sources you can share. Keep private bookmark notes and personal information out of submissions intended for publication.</p>
    <p>Independent reviewers decide which proposals become public. Staff can hide published records after reviewing a rights request. Eligible users can appeal a decision through the same workflow.</p>
    <p>Editorial collections, charts and historical observations describe their cited sources and dates. They do not measure live platform activity. Source material remains subject to its owners’ rights.</p>
    <div className="flex flex-wrap gap-4">
      <Link className="text-link underline" href="/rights">Rights requests</Link>
      <Link className="text-link underline" href="/privacy">Privacy notice</Link>
      <Link className="text-link underline" href="/community-guidelines">Community guidelines</Link>
    </div>
  </article>;
}
