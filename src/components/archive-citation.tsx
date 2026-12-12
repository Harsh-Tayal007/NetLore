import Link from "next/link";
import { Icon } from "./ui/icon";

export function archiveSourceId(number: number) {
  return `archive-source-${number}`;
}

export function ArchiveCitation({ number, slug }: { number: number | null; slug?: string }) {
  if (number === null) return null;
  const target = `#${archiveSourceId(number)}`;
  return slug
    ? <Link className="text-link underline" href={`/archive/${slug}${target}`} prefetch={false}>Source {number}</Link>
    : <a className="text-link underline" href={target}>Source {number}</a>;
}

export function ArchiveSourceLink({ href, label }: { href: string; label: string }) {
  return <a className="text-link underline" href={href} rel="noreferrer"><span>{label}</span><Icon name="external" size={14} className="external-link-icon" /></a>;
}
