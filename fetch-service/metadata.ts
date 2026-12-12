import type { DefaultTreeAdapterTypes } from "parse5" with { "resolution-mode": "import" };

export const metadataBytes = 64 * 1024;

function plainText(value: string, limit: number) {
  const text = value
    .replace(/\p{C}/gu, " ")
    .replace(/(?:https?:\/\/|\/\/)[^\s<>"']+/gi, "[URL]")
    .replace(/\s+/gu, " ")
    .trim();
  return [...text].slice(0, limit).join("") || null;
}

function element(node: DefaultTreeAdapterTypes.ChildNode): node is DefaultTreeAdapterTypes.Element {
  return "tagName" in node;
}

export async function inspectMetadata(headers: string[] | undefined, sample: Buffer) {
  const mediaType = headers?.length === 1 ? headers[0].split(";", 1)[0].trim().toLowerCase() : "";
  const contentType = /^[a-z0-9][a-z0-9.+-]{0,47}\/[a-z0-9][a-z0-9.+-]{0,47}$/.test(mediaType) ? mediaType : null;
  if (contentType !== "text/html" || !sample.length) return { contentType, title: null, description: null };

  const { parse } = await import("parse5");
  const doc = parse(sample.toString("utf8"), { scriptingEnabled: false });
  const head = doc.childNodes.filter(element).find((node) => node.tagName === "html")
    ?.childNodes.filter(element).find((node) => node.tagName === "head");
  const tags = head?.childNodes.filter(element) ?? [];
  const title = tags.find((tag) => tag.tagName === "title")?.childNodes
    .map((node) => "value" in node ? node.value : "").join("") ?? "";
  const description = tags.find((tag) => tag.tagName === "meta" &&
    tag.attrs.some(({ name, value }) => name === "name" && value.toLowerCase() === "description"))
    ?.attrs.find(({ name }) => name === "content")?.value ?? "";
  return { contentType, title: plainText(title, 160), description: plainText(description, 360) };
}
