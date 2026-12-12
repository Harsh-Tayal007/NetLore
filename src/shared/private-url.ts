export const MAX_URL_BYTES = 4096;

const trackingKeys = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
  "gclid", "dclid", "fbclid", "msclkid", "mc_cid", "mc_eid",
]);
const signatureKeys = new Set(["sig", "signature", "x-amz-signature", "x-goog-signature", "x-ms-signature"]);

function queryKey(part: string) {
  const raw = part.split("=", 1)[0];
  try {
    return decodeURIComponent(raw.replace(/\+/g, " "));
  } catch {
    return raw;
  }
}

function cleanQuery(query: string) {
  if (!query) return "";
  const parts = query.slice(1).split("&");
  if (parts.some((part) => signatureKeys.has(queryKey(part).toLowerCase()))) return query;
  const filtered = parts.filter((part) => !trackingKeys.has(queryKey(part)));
  if (filtered.length === parts.length) return query;
  return filtered.some(Boolean) ? `?${filtered.join("&")}` : "";
}

export function normalizePrivateUrl(originalUrl: string, stripTracking = true) {
  if (originalUrl.length > MAX_URL_BYTES || new TextEncoder().encode(originalUrl).length > MAX_URL_BYTES) return null;
  if (/[\s\p{Cc}\\]/u.test(originalUrl)) return null;
  const parts = /^(https?):\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(originalUrl);
  if (!parts || parts[2].includes("@") || parts[2].endsWith(":")) return null;
  try {
    const parsed = new URL(originalUrl);
    if (!parsed.hostname || parsed.hostname.length > 254) return null;
    const query = parts[4] ?? "";
    const normalizedUrl = `${parsed.protocol}//${parsed.host}${parts[3] || "/"}${stripTracking ? cleanQuery(query) : query}${parts[5] ?? ""}`;
    if (new TextEncoder().encode(normalizedUrl).length > MAX_URL_BYTES) return null;
    return { originalUrl, normalizedUrl, host: parsed.hostname };
  } catch {
    return null;
  }
}
