import { z } from "zod";
import { directorySlug, readDirectoryFilters } from "../directory/input";
import { fandomAppearance } from "./appearance";
import { communityName, communityNames, normalizedCommunityName } from "../community-names";

const reserved = new Set(["admin", "category", "categories", "manage", "new", "search", "tag", "tags"]);
export const fandomSlug = directorySlug.refine((value) => !reserved.has(value));
export const fandomRevision = z.string().regex(/^[1-9][0-9]{0,9}$/).transform(Number).pipe(z.number().max(2147483647));
const text = (limit: number) => z.string().trim().min(1).max(limit);
const aliases = (value: FormDataEntryValue | null) => String(value ?? "").split(",").filter((alias) => alias.trim());
export const fandomEditInput = z.object({
  title: communityName(100), summary: text(300), introduction: text(3000), category: directorySlug,
  aliases: communityNames(80, 8).refine((names) => names.every((name) => !reserved.has(normalizedCommunityName(name)))),
  tags: z.array(directorySlug).max(10), appearance: fandomAppearance.optional(),
});

export function readFandomFilters(params: { q?: string | string[]; after?: string | string[]; category?: string | string[]; tag?: string | string[] }) {
  return { ...readDirectoryFilters(params), category: directorySlug.safeParse(params.category).data, tag: directorySlug.safeParse(params.tag).data };
}

export function readFandomEdit(form: FormData) {
  const fields = Object.keys(fandomAppearance.shape);
  const appearance = fields.some((key) => form.has(key)) ? Object.fromEntries(fields.map((key) => [key, form.get(key)])) : undefined;
  return fandomEditInput.safeParse({
    title: form.get("title"), summary: form.get("summary"), introduction: form.get("introduction"), category: form.get("category"),
    aliases: aliases(form.get("aliases")), tags: form.getAll("tags"), appearance,
  });
}

const kind = z.enum(["resource", "archive"]);
const operations = z.enum(["category", "tag", "tag_alias", "create", "edit", "publish", "withdraw", "assign", "revoke", "propose", "approve", "remove"]);
export function readFandomMutation(form: FormData) {
  const operation = operations.safeParse(form.get("operation")).data;
  if (!operation) return;
  const isTerm = operation === "category" || operation === "tag" || operation === "tag_alias";
  const rawSlug = form.get("slug");
  const slug = (isTerm ? directorySlug : fandomSlug).safeParse(
    typeof rawSlug === "string" && (operation === "create" || isTerm) ? rawSlug.trim().toLowerCase().replace(/\s+/g, "-") : rawSlug,
  ).data;
  if (!slug) return;
  const expected = isTerm || operation === "create" ? null : fandomRevision.safeParse(form.get("expected")).data;
  if (expected === undefined) return;
  let payload: Record<string, unknown> = {};
  if (operation === "create" || operation === "edit") {
    const edit = readFandomEdit(form);
    if (!edit.success) return;
    payload = { ...edit.data, aliases: edit.data.aliases.filter((name) => normalizedCommunityName(name) !== slug) };
  } else if (isTerm) {
    const name = communityName(60).safeParse(form.get("name")).data;
    if (!name) return;
    payload = { name };
  } else if (operation === "assign" || operation === "revoke") {
    const handle = z.string().trim().min(1).max(80).safeParse(form.get("handle")).data;
    if (!handle) return;
    payload = { handle };
  } else if (operation === "propose" || operation === "approve" || operation === "remove") {
    const type = kind.safeParse(form.get("kind")).data;
    if (!type) return;
    if (operation === "propose") {
      const reference = directorySlug.safeParse(form.get("reference")).data;
      if (!reference) return;
      payload = { kind: type, reference, spoiler: form.get("spoiler") === "on" };
    } else {
      const id = z.uuid().safeParse(form.get("id")).data;
      const token = z.uuid().safeParse(form.get("token")).data;
      if (!id || !token) return;
      payload = { kind: type, id, token };
    }
  }
  return { operation, slug, expected, payload };
}

export function fandomHref(query?: string, category?: string, after?: string, tag?: string) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (category) params.set("category", category);
  if (tag) params.set("tag", tag);
  if (after) params.set("after", after);
  return params.size ? "/fandoms?" + params.toString() : "/fandoms";
}

export const fandomSection = z.enum(["overview", "explore", "resources", "archive", "creators"]);
export type FandomSection = z.infer<typeof fandomSection>;

export function fandomSectionHref(slug: string, section: FandomSection, after?: string) {
  const params = new URLSearchParams();
  if (section !== "overview") params.set("view", section);
  if (after) params.set("after", after);
  return "/fandoms/" + slug + (params.size ? "?" + params.toString() : "");
}

export function fandomFollowingHref(after?: string) {
  return "/fandoms?" + new URLSearchParams(after ? { view: "following", after } : { view: "following" });
}
