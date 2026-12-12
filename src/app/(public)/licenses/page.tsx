import { directoryMetadata } from "../../../modules/directory/pages";

export const metadata = directoryMetadata("/licenses", "Third-party licenses", "License and attribution notices for NetLore software and fonts.");

export default function Licenses() {
  return <article className="max-w-reading space-y-5">
    <h1 className="text-page font-semibold">Third-party licenses</h1>
    <p>NetLore includes components from React Bits, shadcn/ui, Magic UI and Radix, as well as React Flow, dnd-kit and local fonts. Individual terms are included in the distribution notices.</p>
    <p>React Bits components are integrated into NetLore under their MIT and Commons Clause terms. The notices identify separate terms for GSAP and the SIL Open Font License fonts.</p>
    <a className="text-link underline" href="/licenses/notices" download>Download third-party notices</a>
  </article>;
}
