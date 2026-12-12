import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Privacy notice | NetLore", robots: { index: false } };

export default function PrivacyNotice() {
  return <article className="max-w-reading space-y-5">
    <h1 className="text-page font-semibold">Privacy notice</h1>
    <p className="font-medium">Local prototype notice. A public privacy policy requires owner and legal approval.</p>
    <section className="space-y-2"><h2 className="text-section font-semibold">What NetLore stores</h2>
      <p>NetLore stores account details, sign-in records, bookmarks, collections, Mutuals, identity history, reminders, and recommendation preferences. Your Library, Mutuals and My Orbit are private to your account. Reports, proposals, and rights requests are handled through restricted workflows.</p>
      <p>Public profiles are opt-in. Your profile can display your name, handle, bio, and credits for published revisions.</p>
      <p>Collection sharing creates a revocable, unlisted link. You choose the bookmark URLs or published NetLore records and review the snapshot before creating the link. Titles, collection names, notes and tags are included only when selected. Anyone with the link can view the snapshot. Revocation cannot remove copies someone already saved.</p>
    </section>
    <section className="space-y-2"><h2 className="text-section font-semibold">Your account data</h2>
      <p>Use Account data to download your archive or delete your account. Both actions require a fresh authenticator code. After deletion, published editorial history and restricted audit records can remain. Restored backups must replay account deletions before serving traffic.</p>
      <Link className="text-link underline" href="/account/data">Account data</Link>
    </section>
    <section className="space-y-2"><h2 className="text-section font-semibold">Browser tools and rights requests</h2>
      <p>Browser-local tools process inputs in the current tab. An explicit Library save sends the selected URL to your account. Public monitoring checks authorized published URLs through an isolated fetch service when configured. External links lead to sites governed by their own policies.</p>
      <Link className="text-link underline" href="/rights">Rights requests</Link>
    </section>
  </article>;
}
