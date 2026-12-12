"use server";

import { headers } from "next/headers";
import { contributorSession } from "../modules/contributors/session";
import { personalSearch } from "../modules/search/input";
import { searchPersonal } from "../modules/search/personal";
import { searchPublic } from "../modules/search/public";

type Result = { error?: string; personal?: Awaited<ReturnType<typeof searchPersonal>>; public?: Awaited<ReturnType<typeof searchPublic>>["rows"] };
export async function searchMyWorkspace(_: Result, form: FormData): Promise<Result> {
  const session = await contributorSession(await headers(),true);
  if (!session) return { error:"Sign in again to search your workspace." };
  const parsed = personalSearch.safeParse(Object.fromEntries(form)).data;
  if (!parsed) return { error:"Check the search terms and filters." };
  try {
    const [personal,publicRows] = await Promise.all([
      searchPersonal(session.runtime.db,session.userId,parsed),
      parsed.scope==="all" ? searchPublic(session.runtime.pool,{ q:parsed.q,page:1 }) : null,
    ]);
    return { personal,public:publicRows?.rows };
  } catch { return { error:"Search is temporarily unavailable." }; }
}
