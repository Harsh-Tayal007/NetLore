"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { contributorSession } from "../modules/contributors/session";
import { directorySlug } from "../modules/directory/input";
import { changeRecommendationPreference, type PreferenceChange } from "../modules/recommendations/repository";
import { searchKinds } from "../modules/search/input";

export async function updateRecommendations(_: string, form: FormData) {
  const session = await contributorSession(await headers(), true);
  if (!session) return "Sign in to change your recommendations.";
  const action = form.get("recommendation");
  let change: PreferenceChange;
  if (action === "enable" || action === "disable" || action === "reset") {
    change = { intent: action };
  } else if (typeof action === "string" && action.length < 110) {
    const [intent, kind, slug, extra] = action.split(":", 4);
    const type = searchKinds.find((value) => value === kind);
    const record = directorySlug.safeParse(slug);
    if (intent !== "dismiss" || extra !== undefined || !type || !record.success) return "This recommendation is invalid.";
    change = { intent, record: { kind: type, slug: record.data } };
  } else {
    return "Choose a recommendation preference.";
  }
  try {
    if (!await changeRecommendationPreference(session.runtime.db, session.userId, change)) {
      revalidatePath("/");
      return "That record is no longer published.";
    }
    revalidatePath("/");
    return change.intent === "dismiss" ? "Recommendation dismissed." : "Recommendation preferences updated.";
  } catch {
    return "Recommendation preferences are temporarily unavailable.";
  }
}
