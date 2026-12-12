import type { Metadata } from "next";
import { canonicalUrl, directoryMetadata } from "../directory/pages";
import { shareCardPath, shareLayouts, shareRecordPath, type ShareKey } from "./model";

export function sharedRecordMetadata(record: ShareKey, title: string, description: string, noindex = false): Metadata {
  const path = shareRecordPath(record);
  const image = canonicalUrl(shareCardPath(record,"landscape","dark"));
  return {
    ...directoryMetadata(path,title,description,noindex),
    openGraph: { type:"website", siteName:"NetLore", title, description, url:canonicalUrl(path),
      images:[{ url:image,...shareLayouts.landscape,alt:`${title} on NetLore`,type:"image/png" }] },
    twitter: { card:"summary_large_image",title,description,images:[{ url:image,alt:`${title} on NetLore` }] },
  };
}
