import Link from "next/link";
import type { ReactNode } from "react";
import { Brand } from "../../components/brand";
import type { TopicKey } from "../../content/docs";
import { Card } from "../../components/ui/card";
import { InfoTip } from "../../components/ui/info-tip";
import { PageHeader } from "../../components/ui/page-header";

export function AuthPage({ title, topic = "account.overview", children }: { title: string; topic?: TopicKey; children: ReactNode }) {
  return <Card as="section" className="mx-auto w-full max-w-auth space-y-5">
    <Link href="/" className="inline-flex min-h-touch items-center" aria-label="NetLore home"><Brand /></Link>
    <PageHeader title={title} info={<InfoTip topic={topic} />} />
    {children}
  </Card>;
}
