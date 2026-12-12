import { Card } from "../../components/ui/card";
import { RecommendationList } from "../../components/recommendation-list";
import { currentContributor } from "../../modules/contributors/session";
import { getAuthRuntime } from "../../modules/platform/auth/runtime";
import { ownerRecommendations, publicRecommendations } from "../../modules/recommendations/repository";
import { RecommendationControls } from "./recommendation-controls";

export async function HomeRecommendations() {
  const runtime = getAuthRuntime();
  if (!runtime) return null;
  const session = await currentContributor();
  const owner = session ? await ownerRecommendations(runtime.db, session.userId).catch(() => null) : null;
  const records = owner?.records ?? await publicRecommendations(runtime.db).catch(() => []);
  if (!records.length && !owner) return null;
  return <Card as="section" className="experience-panel min-w-0 space-y-2" aria-labelledby="home-recommendations">
    <h2 id="home-recommendations" className="home-section-title">{owner?.preference.personalized ? "For you" : "Suggested discoveries"}</h2>
    {owner ? <RecommendationControls records={records} personalized={owner.preference.personalized} hasDismissed={owner.preference.dismissed.length > 0} />
      : <RecommendationList records={records} />}
  </Card>;
}
