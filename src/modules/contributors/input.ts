import { z } from "zod";
import { directoryUrl } from "../directory/input";

export const contributorHandle = z.string().regex(/^[A-Za-z0-9_]{3,30}$/);
const text = (max: number) => z.string().trim().max(max).refine((value) => !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value));
const bounded = (max: number) => text(max).refine((value) => value.length > 0);
const profile = z.object({ visibility: z.enum(["private","public"]), bio: text(500) });
const application = z.object({ motivation: bounded(1200), expertise: bounded(600), links: z.array(z.string().max(2048)).max(3) });
const suggestion = z.object({ title: bounded(140), body: bounded(2000) });
const applicationDecision = z.object({ decision: z.enum(["approved","declined"]), reason: bounded(500) });

export function memberInput(form: FormData) {
  const action = z.enum(["profile","accept","apply","suggest"]).safeParse(form.get("action")).data;
  if (action === "profile") {
    const payload = profile.safeParse({ visibility: form.get("visibility"), bio: form.get("bio") }).data;
    return payload && { action, id: null, payload };
  }
  if (action === "accept") {
    const id = z.uuid().safeParse(form.get("id")).data;
    return id ? { action, id, payload: null } : undefined;
  }
  if (action === "apply") {
    const payload = application.safeParse({ motivation: form.get("motivation"), expertise: form.get("expertise"),
      links: form.getAll("link").filter((value) => value !== ""),
    }).data;
    if (!payload) return;
    const links = payload.links.map((url) => directoryUrl(url.trim())?.href);
    if (links.some((url) => !url)) return;
    return { action, id: null, payload: { ...payload, links } };
  }
  if (action === "suggest") {
    const payload = suggestion.safeParse({ title: form.get("title"), body: form.get("body") }).data;
    return payload && { action, id: null, payload };
  }
}

export function staffInput(form: FormData) {
  const action = z.enum(["flag","invite","revoke_invite","application","revoke_credit","respond"]).safeParse(form.get("action")).data;
  if (action === "flag") {
    const enabled = z.enum(["true","false"]).safeParse(form.get("enabled")).data;
    return enabled ? { action, id: null, payload: { enabled } } : undefined;
  }
  if (action === "invite") {
    const handle = contributorHandle.safeParse(form.get("handle")).data;
    return handle ? { action, id: null, payload: { handle } } : undefined;
  }
  const id = z.uuid().safeParse(form.get("id")).data;
  if (!action || !id) return;
  if (action === "application") {
    const payload = applicationDecision.safeParse({ decision: form.get("decision"), reason: form.get("reason") }).data;
    return payload && { action, id, payload };
  }
  if (action === "respond") {
    const response = bounded(1000).safeParse(form.get("response")).data;
    return response ? { action, id, payload: { response } } : undefined;
  }
  return { action, id, payload: null };
}
