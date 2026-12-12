import Link from "next/link";
import { Card } from "../../../components/ui/card";
import { InfoTip } from "../../../components/ui/info-tip";
import { SectionHeader } from "../../../components/ui/section-header";
import { loadArchiveVote } from "../../../modules/archive/pages";
import { hallOfFamePath } from "../../../modules/archive/rankings";
import { voteOnNotablePost } from "../editorial-actions";
import { ArchiveVoteButtons } from "./vote-buttons";

const messages: Record<string, string> = {
  ok: "Your vote has been saved.",
  denied: "Sign in to vote.",
  verification_required: "Verify your email before voting.",
  conflict: "The published revision changed. Review this revision before voting.",
  rate_limited: "Too many votes. Try again in a minute.",
  unavailable: "The vote could not be saved.",
  invalid: "Choose a valid vote and try again.",
};

export async function NotableVote({ slug, revision, outcome }: { slug: string; revision: number; outcome: unknown }) {
  const feedback = typeof outcome === "string" && Object.hasOwn(messages, outcome) ? messages[outcome] : undefined;
  const state = await loadArchiveVote(slug, revision);
  return <Card as="section" id="notable-votes" aria-labelledby="notable-vote-heading" className="space-y-3">
    <SectionHeader id="notable-vote-heading" title="NetLore votes" action={<InfoTip topic="archive.notable-posts" />} />
    {feedback && <p role="status">{feedback}</p>}
    {state ? <>
      <p>Vote score {state.score}</p>
      {!state.signedIn ? <p><Link href="/login" className="text-link underline">Sign in</Link> to vote.</p>
        : !state.verified ? <p><Link href="/account/verify" className="text-link underline">Verify your email</Link> to vote.</p>
        : <form action={voteOnNotablePost} className="space-y-2">
          <input name="slug" type="hidden" value={slug} />
          <input name="revision" type="hidden" value={revision} />
          <ArchiveVoteButtons vote={state.vote} />
        </form>}
    </> : <p className="text-ink-muted">Votes are temporarily unavailable.</p>}
    <Link href={hallOfFamePath} className="text-link underline">View the Hall of Fame</Link>
  </Card>;
}
