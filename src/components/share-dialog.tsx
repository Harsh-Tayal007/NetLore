"use client";

import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { shareCardPath,shareLayouts,socialShareLinks,type CardTheme,type ShareKey,type ShareLayout } from "../modules/sharing/model";
import { Button } from "./ui/button";
import { CopyButton } from "./ui/copy-button";
import { DetailDialog } from "./ui/detail-dialog";
import { Field } from "./ui/field";
import { Icon } from "./ui/icon";

const noChanges = () => () => {};

function CardPreview({ source, width, height }: { source: string; width: number; height: number }) {
  const [failed, setFailed] = useState(false);
  return failed ? <p role="status">The share card is unavailable.</p> : <Image src={source} unoptimized
    width={width} height={height} alt="Preview of the NetLore share card" className="mx-auto h-auto max-h-72 w-auto max-w-full rounded-control object-contain"
    onError={() => setFailed(true)} />;
}

export function ShareDialog({ record,title,url }: { record: ShareKey; title: string; url: string }) {
  const [layout, setLayout] = useState<ShareLayout>("landscape");
  const [theme, setTheme] = useState<CardTheme>("dark");
  const [message, setMessage] = useState("");
  const canShare = useSyncExternalStore(noChanges,() => typeof navigator.share==="function",() => false);
  const source = shareCardPath(record,layout,theme);

  async function share() {
    try {
      await navigator.share({ title,url });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage("Device sharing is unavailable. You can copy the link instead.");
    }
  }

  return <DetailDialog trigger={<><Icon name="share" size={16} />Share</>} triggerClassName="button button--ghost button--compact" title="Share this record" description={title}>
    <div className="grid gap-2">
      <Field label="Published link"><input type="url" className="input w-full" readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <CopyButton label="link" value={url} text="Copy link" />
        {canShare && <Button onClick={() => void share()}>Share via device</Button>}
        {socialShareLinks(title,url).map(({ href,label }) => <a key={label} className="button button--ghost" href={href}
          target={label==="Email" ? undefined : "_blank"} rel="noreferrer">{label}</a>)}
      </div>
      {message && <p role="status" className="text-meta text-ink-muted">{message}</p>}
    </div>
    <div className="space-y-2 border-t border-rule pt-3">
      <h3 className="text-subhead font-semibold">Share card</h3>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Layout"><select className="input w-full" value={layout} onChange={(event) => setLayout(event.target.value as ShareLayout)}>
          <option value="compact">Compact</option><option value="square">Square</option><option value="landscape">Landscape</option>
        </select></Field>
        <Field label="Theme"><select className="input w-full" value={theme} onChange={(event) => setTheme(event.target.value as CardTheme)}>
          <option value="light">Light</option><option value="dark">Dark</option>
        </select></Field>
      </div>
      <CardPreview key={source} source={source} {...shareLayouts[layout]} />
      <a download className="button button--primary" href={shareCardPath(record,layout,theme,true)}>Download PNG</a>
    </div>
  </DetailDialog>;
}
