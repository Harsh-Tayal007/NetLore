import { isIP } from "node:net";
import { normalizePrivateUrl } from "../../shared/private-url";
import { shareKey } from "./model";

const paths: Record<string, string> = {
  resources: "resource", archive: "archive", fandoms: "fandom", creators: "creator",
  "starter-packs": "pack", "lost-and-found": "lost",
};
const sensitiveKey = /^(?:.*(?:token|password|credential|signature|secret).*|key|apikey|auth|authorization|sig|session(?:id)?|code|jwt|oauth.*|xamz.*|xgoog.*|sas)$/i;
const sensitivePath = /\/(?:invite|reset-password|verify-email|oauth|token|secret|session|magic-link|sign-in)(?:\/|$)/i;
export function privateShareText(value: string) {
  return /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:password|secret|bearer|session[_ -]?token|api[_ -]?key)\s*[:=]\s*\S+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/i.test(value);
}

export function shareBookmarkUrl(value: string, origin: string) {
  const checked = normalizePrivateUrl(value, false);
  if (!checked) return null;
  const url = new URL(value);
  const names = [...url.searchParams.keys(), ...new URLSearchParams(url.hash.slice(1).replace(/^.*\?/, "")).keys()];
  if (names.some((name) => sensitiveKey.test(name.replace(/[^a-z0-9]/gi, "")))) return null;
  let decodedPath: string;
  try { decodedPath = decodeURIComponent(url.pathname); } catch { return null; }
  if (sensitivePath.test(decodedPath)) return null;
  if (url.origin === origin) {
    const [, section, key, extra] = url.pathname.split("/");
    const record = !extra && section && Object.hasOwn(paths, section) ? shareKey(paths[section], key) : null;
    return record ? { url: value, ref: `${record.kind}:${record.key}` } : null;
  }
  const host = url.hostname.replace(/\.$/, "").replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /\.(?:localhost|local|lan|internal|test|home|onion|invalid)$/i.test(host)) return null;
  return { url: value };
}
