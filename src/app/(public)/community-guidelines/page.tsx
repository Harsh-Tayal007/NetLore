import Link from "next/link";
import { directoryMetadata } from "../../../modules/directory/pages";

export const metadata = directoryMetadata("/community-guidelines", "Community guidelines", "Submission, moderation and appeal guidelines for NetLore.");

export default function CommunityGuidelines() {
  return <article className="max-w-reading space-y-5">
    <h1 className="text-page font-semibold">Community guidelines</h1>
    <p>Write original descriptions and cite public sources. Explain what a source establishes and flag uncertainty, spoilers, or missing context where relevant.</p>
    <p>Keep private contact details, credentials, harassment, spam, and material you lack permission to share out of public submissions. Never post a private workspace export as evidence.</p>
    <p>Staff can request a correction, remove a record from public view, or review an appeal. Keep reports specific and use only the evidence needed to explain the issue.</p>
    <Link className="text-link underline" href="/rights">Rights requests and appeals</Link>
  </article>;
}
