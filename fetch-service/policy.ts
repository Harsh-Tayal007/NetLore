import { BlockList, isIP } from "node:net";
import { FetchFailure, maxUrlBytes } from "./contract";

// Conservatively deny special-purpose ranges, including globally reachable exceptions.
const ipv4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["168.63.129.16", 32], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.31.196.0", 24],
  ["192.52.193.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["192.175.48.0", 24],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) ipv4.addSubnet(address, prefix, "ipv4");

const ipv6Global = new BlockList();
ipv6Global.addSubnet("2000::", 3, "ipv6");
const ipv6Special = new BlockList();
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["2620:4f:8000::", 48], ["3fff::", 20],
] as const) ipv6Special.addSubnet(address, prefix, "ipv6");

export type PinnedAddress = { address: string; family: 4 | 6 };

export function publicAddress(address: string): PinnedAddress {
  const family = isIP(address);
  if (family === 4 && !ipv4.check(address, "ipv4")) return { address, family };
  if (family === 6 && !address.includes("%") && ipv6Global.check(address, "ipv6") && !ipv6Special.check(address, "ipv6")) {
    return { address, family };
  }
  throw new FetchFailure("forbidden_destination");
}

const dnsHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const blockedSuffixes = ["localhost", "test", "invalid", "example", "local", "internal", "onion", "home.arpa",
  "x.com", "twitter.com", "t.co", "twimg.com"];

export function targetUrl(input: string, base?: URL): URL {
  if (!input || Buffer.byteLength(input) > maxUrlBytes || /[\\\s\p{Cc}]/u.test(input)) {
    throw new FetchFailure("invalid_url");
  }
  const scheme = /^[a-z][a-z0-9+.-]*:/i.exec(input);
  const authority = /^(?:https?:)?\/\/([^/?#]+)/i.exec(input);
  if ((!base || scheme || input.startsWith("//")) && (!authority || (!base && !scheme))) {
    throw new FetchFailure("invalid_url");
  }
  const rawHost = authority?.[1].match(/^(\[[^\]]+\]|[^:@%]+)(?::([0-9]+))?$/);
  if (authority && (!rawHost || authority[1].includes("@"))) throw new FetchFailure("invalid_url");

  let url: URL;
  try { url = new URL(input, base); }
  catch { throw new FetchFailure("invalid_url"); }
  if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password ||
      (rawHost?.[2] && rawHost[2] !== (url.protocol === "https:" ? "443" : "80"))) {
    throw new FetchFailure("invalid_url");
  }
  const host = url.hostname.replace(/\.$/, "");
  const literal = host.startsWith("[") ? host.slice(1, -1) : host;
  if (isIP(literal)) {
    if (rawHost && rawHost[1].toLowerCase() !== host) throw new FetchFailure("invalid_url");
    publicAddress(literal);
  } else if (host.length > 253 || !dnsHost.test(host) ||
      blockedSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw new FetchFailure("forbidden_destination");
  }
  url.hostname = host;
  url.hash = "";
  if (Buffer.byteLength(url.href) > maxUrlBytes) throw new FetchFailure("invalid_url");
  return url;
}
