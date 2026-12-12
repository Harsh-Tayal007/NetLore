import { canonicalUrl } from "../modules/directory/pages";
import { shareRecordPath, type ShareKey } from "../modules/sharing/model";
import { ShareDialog } from "./share-dialog";

export function PublishedShare({ record, title }: { record: ShareKey; title: string }) {
  return <ShareDialog record={record} title={title} url={canonicalUrl(shareRecordPath(record)).href} />;
}
