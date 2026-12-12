export const browserToolCatalog = {
  "url-codec": { title:"URL encoder and decoder",description:"Encode URL components or decode percent escapes and form values.",
    method:"Applies standard component encoding or decoding. Form decoding reads a plus sign as a space.", example:"Decode hello%20world to hello world.", limits:"Up to 16,000 characters. Malformed percent escapes are rejected." },
  "url-parameters": { title:"URL parameter editor",description:"Load, reorder, add, and remove query parameters, including repeated keys.",
    method:"Load an existing query as editable name=value lines, then rebuild it in the same order. The fragment is preserved.", example:"Enter tag=archive and tag=fandom on separate lines to keep both values.", limits:"Up to 100 parameters and a 4 KiB HTTP or HTTPS result. Editing a signed query can invalidate its signature." },
  "utm-builder": { title:"UTM campaign builder",description:"Create a campaign URL with source, medium, campaign, term, and content.",
    method:"Replaces the campaign fields while retaining other query values and the fragment.", example:"Use newsletter as source, email as medium, and spring as campaign.", limits:"Source, medium, and campaign are required. Editing a signed query can invalidate its signature." },
  "qr-generator": { title:"URL QR code generator",description:"Generate a scannable QR code from a link and download it as SVG.",
    method:"Encodes the URL locally with medium error correction and a four-module quiet zone.", example:"Generate a code for a public NetLore record to open it on another device.", limits:"HTTP and HTTPS URLs up to 1,000 encoded characters. Check the address before sharing the code." },
  "profile-url-normalizer": { title:"Social profile URL normalizer",description:"Standardize public profile URLs from X, GitHub, YouTube, Instagram, and Bluesky.",
    method:"Checks recognized profile paths and strips queries and fragments. The result is an address, with no account lookup.", example:"https://twitter.com/Example?lang=en becomes https://x.com/example.", limits:"Only supported standalone profile URL patterns are accepted. Posts, invites, and arbitrary redirect URLs are excluded." },
  "archive-lookup": { title:"Public archive lookup links",description:"Prepare a Wayback Machine calendar link for a public URL.",
    method:"Builds the calendar address locally after dropping the query string and fragment. Opening it sends the cleaned URL to the Internet Archive.", example:"Look up https://example.com/ to open the capture calendar for that address.", limits:"Use public URLs. This tool does not check whether a snapshot exists or fetch any content." },
  "bulk-link-extractor": { title:"Bulk link extractor and export",description:"Extract and deduplicate URLs from pasted text, then export a link list or bookmark file.",
    method:"Collects HTTP and HTTPS links in first-seen order. Optionally drops known tracking parameters. Exports reuse the bookmark converter formats.", example:"Paste a message containing repeated URLs and download just the distinct links.", limits:"Up to 80,000 input characters and 250 distinct links. Surrounding text punctuation is stripped. No links are visited." },
  "json-formatter": { title:"JSON formatter and validator",description:"Validate, indent, or minify pasted JSON while preserving numbers and key order.",
    method:"Checks JSON syntax and reformats source tokens without rounding large numbers.", example:"Pretty print a JSON export containing a 64-bit record ID.", limits:"Up to 80,000 characters. Pretty printing supports 50 nesting levels. Duplicate keys remain in the output." },
  "base64-codec": { title:"Base64 text encoder and decoder",description:"Convert UTF-8 text to standard Base64 or Base64URL and back.",
    method:"Encodes UTF-8 bytes and rejects decoded bytes that are invalid UTF-8.", example:"Hello becomes SGVsbG8= in standard Base64.", limits:"Up to 16,000 input characters. Handles text, with no binary file upload." },
  "unicode-text": { title:"Text case and Unicode inspector",description:"Convert text case, normalize Unicode, or inspect code points.",
    method:"Uses Unicode case mapping and NFC or NFD normalization. Inspection lists code points in input order.", example:"Inspect é and e plus a combining accent to compare their code points.", limits:"Up to 16,000 characters. Inspection shows the first 512 code points and the total." },
  "text-diff": { title:"Text difference checker",description:"Compare two texts line by line and see insertions and deletions.",
    method:"Aligns unchanged lines and marks deletions and additions. Whitespace within a line matters.", example:"Compare a saved description with a proposed correction.", limits:"Up to 30,000 characters and 300 lines per side. CRLF and LF are treated as equivalent line separators." },
} as const;

export type BrowserToolSlug = keyof typeof browserToolCatalog;
export function isBrowserTool(slug: string): slug is BrowserToolSlug { return Object.hasOwn(browserToolCatalog,slug); }

export const tools = {
  "url-cleaner": {
    title: "URL cleaner",
    description: "Clean an HTTP or HTTPS URL and compare the original with the normalized result.",
    method: "Normalizes the scheme and host and removes the default port. The optional tracking filter removes known parameters such as utm_source while retaining the remaining query order and fragment.",
    example: "With tracking removal enabled, https://Example.com/?utm_source=mail&issue=2 becomes https://example.com/?issue=2.",
    limits: "Accepts absolute HTTP and HTTPS URLs up to 4 KiB. Known signature parameters protect the query from tracking removal. The tool does not follow redirects or open the address.",
  },
  "bookmark-converter": {
    title: "Bookmark converter",
    description: "Convert a bookmark file between Netscape bookmark HTML, CSV, and NetLore JSON.",
    method: "Reads the file using the selected format, validates its fields, and prepares a downloadable file entirely in this tab.",
    example: "Choose Netscape bookmark HTML as input and CSV as output to open the links in a spreadsheet.",
    limits: "Up to 5 MiB, 5,000 bookmark rows, and eight folder levels. JSON preserves the full structure it receives. CSV flattens folders and escapes formula-like text. HTML may repeat links in different folders and rounds timestamps to seconds.",
  },
  "duplicate-bookmarks": {
    title: "Duplicate bookmark finder",
    description: "Group duplicate bookmarks in an HTML, CSV, or NetLore JSON file without changing it.",
    method: "Groups rows when their normalized HTTP or HTTPS URLs match exactly. Normalization preserves paths, fragments, and query order after removing known tracking parameters.",
    example: "https://example.com/ and https://example.com/?utm_source=mail appear in one group of two bookmarks.",
    limits: "Up to 5 MiB and 5,000 bookmark rows. Pages that only match after a redirect or with a different query order are treated as distinct. No rows are deleted.",
  },
  "timestamp-converter": {
    title: "Timestamp converter",
    description: "Compare UTC and local time from an ISO timestamp, Unix timestamp, X post URL, or Snowflake ID.",
    method: "ISO input requires an explicit offset. Unix input uses the unit you select. The tool extracts the numeric ID from a recognized X status URL, then shifts the positive 63-bit ID right by 22 bits and adds the Snowflake epoch using BigInt.",
    example: "Unix seconds 0 gives 1970-01-01T00:00:00.000Z in UTC.",
    limits: "Local time uses your device time zone. Decoding an ID reveals its encoded timestamp and does not establish whether a post exists.",
  },
  "ratio-calculator": {
    title: "Ratio calculator",
    description: "Compare two counts and get their difference and multiplier.",
    method: "Subtract the reference from the compared count for the difference. Divide the compared count by the reference for the multiplier.",
    example: "Comparing 120 with a reference of 80 gives a difference of 40 and a multiplier of 1.5×.",
    limits: "Enter nonnegative whole numbers of up to 15 digits. A zero reference gives an undefined multiplier. A missing reference leaves both results undefined.",
  },
  "engagement-calculator": {
    title: "Engagement calculator",
    description: "Calculate an engagement percentage from your own interaction, follower, or impression counts.",
    method: "Divide total interactions by followers or impressions, then multiply by 100. For comparisons, use counts from the same time period and the same denominator type.",
    example: "50 interactions across 1,000 impressions give an impression-based engagement rate of 5%.",
    limits: "Enter nonnegative whole numbers of up to 15 digits. A missing or zero denominator gives an undefined rate. This tool uses the counts you enter and does not look up account data.",
  },
  ...browserToolCatalog,
} as const;

export type ToolSlug = keyof typeof tools;
export const bookmarkOutputTools = new Set<ToolSlug>(["url-cleaner","url-parameters","utm-builder","qr-generator","profile-url-normalizer","bulk-link-extractor"]);

export function isToolSlug(value: string): value is ToolSlug {
  return Object.hasOwn(tools, value);
}
