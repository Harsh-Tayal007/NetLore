export type TimeInput = "iso" | "seconds" | "milliseconds" | "snowflake";

export function snowflakeId(input: string) {
  const text = input.trim();
  if (/^\d{1,19}$/u.test(text)) return text;
  if (text.length > 4096) return null;
  try {
    const url = new URL(text);
    if (!/^https?:$/u.test(url.protocol) || url.username || url.password || url.port ||
      !["x.com","twitter.com","www.x.com","www.twitter.com","mobile.twitter.com"].includes(url.hostname)) return null;
    return /^\/(?:[a-zA-Z0-9_]{1,15}\/status|i\/(?:web\/)?status)\/(\d{1,19})(?:\/)?$/u.exec(url.pathname)?.[1] ?? null;
  } catch { return null; }
}

export function convertTime(input: string, kind: TimeInput): Date | null {
  const text = input.trim();
  if (kind === "iso") {
    const fields = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(text);
    if (!fields) return null;
    const year = Number(fields[1]);
    const month = Number(fields[2]);
    const day = Number(fields[3]);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (month < 1 || month > 12 || day < 1 || day > days[month - 1]) return null;
    return new Date(text);
  }
  const numeric = kind === "snowflake" ? snowflakeId(text) : /^-?\d{1,19}$/.test(text) ? text : null;
  if (!numeric) return null;
  const value = BigInt(numeric);
  let milliseconds = value;
  if (kind === "snowflake") {
    if (value <= BigInt(0) || value > BigInt("9223372036854775807")) return null;
    milliseconds = (value >> BigInt(22)) + BigInt(1288834974657);
  } else if (kind === "seconds") {
    milliseconds *= BigInt(1000);
  }
  const result = new Date(Number(milliseconds));
  return Number.isFinite(result.getTime()) ? result : null;
}
