import Link from "next/link";
import { Card } from "../../../../components/ui/card";
import { InfoTip } from "../../../../components/ui/info-tip";
import { editorialMessage } from "../../../../modules/editorial/messages";
import { currentDirectoryViewer } from "../../../../modules/editorial/viewer";
import { reportHref } from "../../../../modules/moderation/input";
import { resourceFeedback } from "../../editorial-actions";

export async function Feedback({ slug, score, outcome }: { slug: string; score: number; outcome?: string }) {
  const viewer = await currentDirectoryViewer(slug);
  const status = editorialMessage(outcome);
  return <Card as="section" id="community" className="space-y-3" aria-labelledby="community-heading">
    <div className="flex items-center gap-2"><h2 id="community-heading" className="text-section font-semibold">Community</h2>
      <InfoTip topic="discover.voting" /></div>
    <p>Vote score {score}</p>
    <div className="flex flex-wrap gap-3">
      <Link href={reportHref("resource",slug)} className="inline-flex min-h-touch items-center text-link underline" prefetch={false}>Report an issue</Link>
      <Link href={`/rights?resource=${slug}`} className="inline-flex min-h-touch items-center text-link underline" prefetch={false}>Rights request</Link>
    </div>
    {status && <p role="status">{status}</p>}
    {!viewer ? <p id="resource-vote"><Link href="/login" className="text-link underline">Sign in</Link> to vote or report an issue.</p> : <>
      {viewer.verified ? <form id="resource-vote" action={resourceFeedback} className="space-y-2">
        <input type="hidden" name="slug" value={slug} /><input type="hidden" name="action" value="vote" />
        <p>Your vote {viewer.vote === 1 ? "is helpful" : viewer.vote === -1 ? "is unhelpful" : "is unset"}.</p>
        <div className="flex flex-wrap gap-2">
          <button className="button" name="vote" value="1" type="submit">Helpful</button>
          <button className="button" name="vote" value="-1" type="submit">Unhelpful</button>
          {!!viewer.vote && <button className="button" name="vote" value="0" type="submit">Remove vote</button>}
        </div>
      </form> : <p id="resource-vote">Voting requires a verified email.</p>}
      <div className="flex flex-wrap gap-3">
        {viewer.canPropose && <Link href={`/discover/submit?resource=${slug}`} prefetch={false} className="inline-flex min-h-touch items-center text-link underline">Suggest an edit</Link>}
        {viewer.canManage && <Link href={`/admin/resources/${slug}`} prefetch={false} className="inline-flex min-h-touch items-center text-link underline">Manage revisions</Link>}
      </div>
    </>}
  </Card>;
}
