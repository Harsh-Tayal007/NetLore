"use client";

import { Button } from "../components/ui/button";
import { PageMessage } from "../components/ui/page-message";

export default function PageError({ retry }: { retry: () => void }) {
  return <PageMessage title="Page unavailable" description="NetLore couldn’t load this page."
    action={<Button kind="primary" onClick={retry}>Try again</Button>} />;
}
