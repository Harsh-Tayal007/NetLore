import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EmptyState } from "../../../components/ui/empty-state";
import { fandomSlug } from "../../../modules/fandoms/input";
import { fandomStaff, listFandomManagement } from "../../../modules/fandoms/repository";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { FandomManagementIndex } from "./workspace";

export default async function AdminFandoms({ searchParams }: PageProps<"/admin/fandoms">) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  const canManage = canManagePlatform(staff.role);
  if (!canManage && staff.role !== "editor") notFound();
  const query = await searchParams;
  const after = fandomSlug.safeParse(query.after).data;
  const mode = z.enum(["create", "taxonomy"]).safeParse(query.mode).data;
  if (mode === "taxonomy" && !canManage) notFound();
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 120) : "";
  const state = z.enum(["draft", "published", "withdrawn"]).safeParse(query.state).data;
  const category = z.string().regex(/^[a-z0-9-]{1,80}$/).safeParse(query.category).data;
  const [data, list] = await Promise.all([
    fandomStaff(staff.settings.pool, staff.sessionId, null, null, false).catch(() => null),
    mode ? null : listFandomManagement(staff.settings.pool, staff.sessionId, search, state, category, after).catch(() => null),
  ]);
  return data && (mode || list) ? <div className="space-y-4">
    {!mode && <div className="flex flex-wrap gap-2">
      {canManage && <BatchReviewLink module="fandoms" />}
      <Link className="button" href="/admin/reviews#pending-associations">Pending associations</Link>
    </div>}
    <FandomManagementIndex data={{ ...data, rows: list?.rows ?? [] }} canCreate canManage={canManage}
      mode={mode} count={list?.count} search={search} state={state} category={category} after={after} outcome={query.outcome} />
  </div>
    : <EmptyState message="Fandom management is temporarily unavailable." />;
}
