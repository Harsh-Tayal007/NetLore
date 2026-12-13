"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { reportReviewInput, revertInput, reviewInput } from "../../modules/editorial/input";
import { editorialResult, reviewDetail } from "../../modules/editorial/repository";
import { staffSession } from "./session";

async function actionStaff() {
  const request = await headers();
  const staff = await staffSession(request);
  if (staff.state !== "ready" || request.get("origin") !== staff.settings.origin) return null;
  return staff;
}

export async function reviewResource(form: FormData) {
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) redirect("/admin/reviews?outcome=invalid");
  const staff = await actionStaff();
  const decision = form.get("decision");
  const base = form.get("base");
  if (decision === "approve" && form.get("confirm") !== "yes") redirect(`/admin/reviews/${id.data}?outcome=invalid`);
  let reason = form.get("reason") ?? "";
  if (staff && decision === "approve" && base === "1" && typeof reason === "string" && !reason.trim()) {
    const draft = await reviewDetail(staff.settings.pool, staff.sessionId, id.data);
    reason = draft?.automaticReason ?? "";
  }
  const input = reviewInput.safeParse({ id: id.data, base, decision, reason });
  const outcome = !staff ? "denied" : input.success ? await editorialResult(staff.settings.pool,
    "SELECT public.editorial_review($1,$2,$3,$4,$5) AS result", [staff.sessionId, id.data, input.data.base, input.data.decision, input.data.reason]) : "invalid";
  if (outcome === "published") {
    revalidatePath("/discover");
    revalidatePath("/resources/[slug]", "page");
    revalidatePath("/categories/[slug]", "page");
    revalidatePath("/sitemap.xml");
    revalidatePath("/contributors");
    revalidatePath("/u/[handle]", "page");
  }
  redirect(`/admin/reviews/${id.data}?outcome=${outcome}`);
}

export async function reviewReport(form: FormData) {
  const staff = await actionStaff();
  const input = reportReviewInput.safeParse({ id: form.get("id"), state: form.get("state") });
  const outcome = !staff ? "denied" : input.success ? await editorialResult(staff.settings.pool,
    "SELECT public.editorial_report_review($1,$2,$3) AS result", [staff.sessionId, input.data.id, input.data.state]) : "invalid";
  redirect(`/admin/reports?outcome=${outcome}`);
}

export async function requestRevert(form: FormData) {
  const staff = await actionStaff();
  const input = revertInput.safeParse({ target: form.get("target"), base: form.get("base"), key: form.get("key"), revert: form.get("revert"), slug: form.get("slug") });
  if (!input.success) redirect("/admin/resources?outcome=invalid");
  const outcome = !staff ? "denied" : await editorialResult(staff.settings.pool,
    "SELECT public.editorial_submit($1,$2,$3,$4,NULL,$5) AS result", [staff.sessionId, input.data.target, input.data.base, input.data.key, input.data.revert]);
  redirect(`/admin/resources/${input.data.slug}?outcome=${outcome}`);
}
