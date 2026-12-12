import Link from "next/link";
import { productionContact } from "../../../modules/platform/release/contact";
import { directoryMetadata } from "../../../modules/directory/pages";

export const metadata = directoryMetadata("/contact", "Contact", "Contact NetLore about records, privacy, or rights.");

export default function Contact() {
  const email = productionContact(process.env.NETLORE_CONTACT_EMAIL);
  return <article className="max-w-reading space-y-5">
    <h1 className="text-page font-semibold">Contact</h1>
    {email ? <p>For operator, privacy, and rights inquiries, email <a className="text-link underline" href={`mailto:${email}`}>{email}</a>.</p>
      : <p>A public operator contact is awaiting configuration.</p>}
    <p>Signed-in users can use <Link className="text-link underline" href="/rights">Rights requests</Link> to report a record or appeal an eligible decision.</p>
  </article>;
}
