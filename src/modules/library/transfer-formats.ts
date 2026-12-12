import { parse as parseCsv } from "csv-parse/browser/esm/sync";
import { parse as parseHtml, type DefaultTreeAdapterTypes } from "parse5";
import { normalizePrivateUrl } from "../../shared/private-url";
import { parseTags } from "./input";
import {
  blankBookmark, emptyBundle, formats, invalidTransfer, MAX_DEPTH, MAX_FILE_BYTES, MAX_ROWS, validateBundle,
  type TransferBookmark, type TransferBundle, type TransferFormat, type TransferResult,
} from "./transfer-data";

function tagReferences(bundle: TransferBundle, index: Map<string, string>, value: string) {
  const tags = parseTags(value);
  if (!tags) throw new ImportFormatError("A bookmark contains invalid tags or more than 20 tags.");
  return tags.map(({ name, normalizedName }) => {
    const existing = index.get(normalizedName);
    if (existing) return existing;
    const id = `tag-${index.size + 1}`;
    index.set(normalizedName, id);
    bundle.tags.push({ id, name });
    return id;
  });
}

class ImportFormatError extends Error {}

function readCsv(source: string) {
  const [header, ...rows] = parseCsv(source, {
    bom: true, skip_empty_lines: true, to: MAX_ROWS + 2, max_record_size: 65_536,
  }) as string[][];
  if (rows.length > MAX_ROWS) throw new ImportFormatError("CSV is limited to 5,000 bookmarks.");
  const fields = header?.map((name) => name.trim().toLowerCase()) ?? [];
  if (!fields.includes("url") || new Set(fields).size !== fields.length) {
    throw new ImportFormatError("CSV requires a URL column and unique column names.");
  }
  const bundle = emptyBundle();
  const tags = new Map<string, string>();
  bundle.bookmarks = rows.map((row, index) => {
    const field = (name: string) => row[fields.indexOf(name)] ?? "";
    const saved = field("saved_at");
    const date = saved && new Date(saved);
    if (date && !Number.isFinite(date.getTime())) throw new ImportFormatError(`Invalid saved_at in CSV row ${index + 2}.`);
    return {
      ...blankBookmark(field("url").trim()), title: field("title") || null, note: field("note") || null,
      savedAt: date ? date.toISOString() : null, tagIds: tagReferences(bundle, tags, field("tags")),
    };
  });
  return bundle;
}

type Element = DefaultTreeAdapterTypes.Element;
type Node = DefaultTreeAdapterTypes.Node;
function elements(parent: DefaultTreeAdapterTypes.ParentNode): Element[] {
  return parent.childNodes.filter((node): node is Element => "tagName" in node);
}

function elementText(element: Element, stopAtList = false) {
  const stack: Node[] = [element];
  const chunks: string[] = [];
  while (stack.length) {
    const node = stack.pop()!;
    if ("value" in node) chunks.push(node.value);
    if ("tagName" in node && (node.tagName === "script" || node.tagName === "style" || (stopAtList && node.tagName === "dl"))) continue;
    if ("childNodes" in node) for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  return chunks.join("").trim();
}

function readHtml(source: string) {
  const document = parseHtml(source, { scriptingEnabled: false });
  const html = elements(document).find((node) => node.tagName === "html");
  const body = html && elements(html).find((node) => node.tagName === "body");
  const lists = body && elements(body).filter((node) => node.tagName === "dl");
  if (!lists?.length) throw new ImportFormatError("A Netscape bookmark list is required.");
  const bundle = emptyBundle();
  const tags = new Map<string, string>();

  function readList(list: Element, parentId: string | null, depth: number) {
    if (depth > MAX_DEPTH + 1) throw new ImportFormatError("HTML folders are limited to eight levels.");
    let folder: string | null = null;
    let lastBookmark: TransferBookmark | undefined;
    let folderPosition = 0;
    let bookmarkPosition = 0;
    for (const child of elements(list)) {
      if (child.tagName === "dd") {
        if (lastBookmark) lastBookmark.note = elementText(child, true) || null;
        for (const nested of elements(child).filter((node) => node.tagName === "dl")) readList(nested, folder ?? parentId, depth + 1);
        continue;
      }
      if (child.tagName === "dl") {
        readList(child, folder ?? parentId, depth + 1);
        folder = null;
        continue;
      }
      if (child.tagName !== "dt") continue;
      folder = null;
      lastBookmark = undefined;
      for (const item of elements(child)) {
        const attrs = new Map(item.attrs.map(({ name, value }) => [name, value]));
        if (item.tagName === "h3") {
          if (bundle.collections.length >= MAX_ROWS || depth > MAX_DEPTH) throw new ImportFormatError("HTML folders are limited to 5,000 folders and eight levels.");
          folder = `folder-${bundle.collections.length + 1}`;
          bundle.collections.push({ id: folder, parentId, title: elementText(item), position: folderPosition++, createdAt: null });
        }
        if (item.tagName === "dl") readList(item, folder ?? parentId, depth + 1);
        if (item.tagName !== "a") continue;
        if (bundle.bookmarks.length >= MAX_ROWS) throw new ImportFormatError("HTML is limited to 5,000 bookmarks.");
        const addDate = attrs.get("add_date") ?? "";
        const saved = /^\d{1,12}$/.test(addDate) ? new Date(Number(addDate) * 1000) : null;
        lastBookmark = {
          ...blankBookmark((attrs.get("href") ?? "").trim()), title: elementText(item) || null,
          savedAt: saved && saved.getUTCFullYear() <= 9999 ? saved.toISOString() : null,
          memberships: parentId ? [{ collectionId: parentId, position: bookmarkPosition++ }] : [],
          tagIds: tagReferences(bundle, tags, attrs.get("tags") ?? ""),
        };
        bundle.bookmarks.push(lastBookmark);
      }
    }
  }

  for (const list of lists) readList(list, null, 1);
  return bundle;
}

export function parseTransfer(source: string, format: TransferFormat): TransferResult {
  if (new TextEncoder().encode(source).length > MAX_FILE_BYTES) return invalidTransfer("Files must be at most 5 MiB.");
  try {
    const data: unknown = format === "json" ? JSON.parse(source) : format === "csv" ? readCsv(source) : readHtml(source);
    return validateBundle(data);
  } catch (error) {
    return invalidTransfer(error instanceof ImportFormatError ? error.message : `The ${formats[format]} file is malformed.`);
  }
}

export function duplicateGroups(bundle: TransferBundle) {
  const counts = new Map<string, number>();
  for (const { originalUrl } of bundle.bookmarks) {
    const url = normalizePrivateUrl(originalUrl)!.normalizedUrl;
    counts.set(url, (counts.get(url) ?? 0) + 1);
  }
  return [...counts].filter(([, count]) => count > 1).map(([url, count]) => ({ url, count }));
}

function csvCell(value: string) {
  const checked = value.normalize("NFKC");
  const guard = /^[\t\r\n]/.test(checked) || /^[=+\-@]/.test(checked.trimStart()) ? "'" : "";
  return `"${guard}${value.replace(/"/g, '""')}"`;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export class ExportLimit extends Error {}

export function serializeTransfer(bundle: TransferBundle, format: TransferFormat) {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let size = 0;
  function append(part: string) {
    size += encoder.encode(part).length;
    if (size > MAX_FILE_BYTES) throw new ExportLimit("The output exceeds 5 MiB.");
    parts.push(part);
  }

  if (format === "json") {
    append('{"schemaVersion":1');
    for (const field of ["bookmarks", "tags", "collections"] as const) {
      append(`,"${field}":[`);
      bundle[field].forEach((record, index) => append(`${index ? "," : ""}${JSON.stringify(record)}`));
      append("]");
    }
    append("}");
    return parts.join("");
  }
  const tags = new Map(bundle.tags.map(({ id, name }) => [id, name]));
  const tagList = (row: TransferBookmark) => row.tagIds.map((id) => tags.get(id) ?? "").join(",");
  if (format === "csv") {
    append("url,title,note,tags,saved_at\r\n");
    for (const row of bundle.bookmarks) {
      const cells = [row.originalUrl, row.title ?? "", row.note ?? "", tagList(row), row.savedAt ?? ""];
      append(cells.map(csvCell).join(",") + "\r\n");
    }
    return parts.join("");
  }
  const folders = new Map<string | null, TransferBundle["collections"]>();
  const links = new Map<string | null, { row: TransferBookmark; position: number }[]>();
  for (const folder of bundle.collections) {
    if (!folders.has(folder.parentId)) folders.set(folder.parentId, []);
    folders.get(folder.parentId)!.push(folder);
  }
  let linkCount = 0;
  function addLink(id: string | null, row: TransferBookmark, position: number) {
    if (++linkCount > MAX_ROWS) throw new ExportLimit("Multiple folder memberships expand this HTML export beyond 5,000 rows. Choose JSON or CSV.");
    if (!links.has(id)) links.set(id, []);
    links.get(id)!.push({ row, position });
  }
  for (const row of bundle.bookmarks) {
    if (!row.memberships.length) addLink(null, row, 0);
    for (const { collectionId, position } of row.memberships) addLink(collectionId, row, position);
  }
  append('<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n');
  function writeList(id: string | null) {
    append("<DL><p>\n");
    for (const folder of (folders.get(id) ?? []).sort((a, b) => a.position - b.position)) {
      append(`<DT><H3>${escapeHtml(folder.title)}</H3>\n`);
      writeList(folder.id);
    }
    for (const { row } of (links.get(id) ?? []).sort((a, b) => a.position - b.position)) {
      const date = row.savedAt ? ` ADD_DATE="${Math.floor(Date.parse(row.savedAt) / 1000)}"` : "";
      const names = tagList(row);
      const tagAttribute = names ? ` TAGS="${escapeHtml(names)}"` : "";
      append(`<DT><A HREF="${escapeHtml(row.originalUrl)}"${date}${tagAttribute}>${escapeHtml(row.title ?? "")}</A>\n`);
      if (row.note) append(`<DD>${escapeHtml(row.note)}\n`);
    }
    append("</DL><p>\n");
  }
  writeList(null);
  return parts.join("");
}
