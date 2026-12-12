import Link from "next/link";
import type { ReactNode } from "react";
import { topicFor, type TopicKey } from "../../content/docs";
import { Disclosure } from "./disclosure";

export function DocHelp({ topic, label = "How this works", children }: { topic: TopicKey; label?: string; children?: ReactNode }) {
  const doc = topicFor(topic);
  return <Disclosure label={label}>
    {children ?? <p>{doc.summary}</p>}
    <Link href={doc.href} scroll={false} className="inline-flex min-h-touch items-center text-link underline">Read the docs</Link>
  </Disclosure>;
}
