import { blankBookmark, emptyBundle, formats, transferFormat } from "../../../modules/library/transfer-data";
import { serializeTransfer } from "../../../modules/library/transfer-formats";
import { archiveLookup,campaignLink,extractLinks,normalizeProfile,replaceParameters,toolUrl,utmKeys } from "../../../modules/tools/local-links";
import { base64Text,compareLines,convertCase,formatJson,urlCodec,type DiffLine } from "../../../modules/tools/local-text";
import { qrGeometry, qrSvg } from "../../../shared/qr";
import type { BrowserToolSlug } from "./catalog";

type Values = Record<string,string>;
type Field = { name:string;label:string;limit:number;type?:"text"|"url"|"textarea";choices?:Record<string,string>;initial?:string;required?:boolean };
export type BrowserResult = {
  text: string; name: string; note?: string; fileText?: string; save?: string[]; lookup?: string;
  qr?: ReturnType<typeof qrGeometry>; diff?: DiffLine[];
};
type Configuration = { fields:Field[]; example:Values; run:(values:Values)=>BrowserResult };
const text = (label: string, limit = 16000, name = "text"): Field => ({ name,label,limit,type:"textarea" });
const url = (label = "URL", limit = 4096): Field => ({ name:"url",label,limit,type:"url",required:true });
const choice = (label: string, choices: Record<string,string>, initial: string, name = "mode"): Field =>
  ({ name,label,choices,initial,limit:24 });
const output = (value: string,name: string): BrowserResult => ({ text:value,name });

function linkOutput(value: string | null, why: string): BrowserResult {
  if (!value) throw new Error(why);
  return { text:value,name:"netlore-link.txt",save:[value] };
}

export const browserToolConfig: Record<BrowserToolSlug,Configuration> = {
  "url-codec": {
    fields:[choice("Operation",{ encode:"Encode component",decode:"Decode component",form:"Decode form value (+ as space)" },"encode"),text("Text or URL component")],
    example:{ text:"café & notes" },
    run:({ text,mode })=>output(urlCodec(text,mode),"url-component.txt"),
  },
  "url-parameters": {
    fields:[url(),text("Parameters, one name=value per line",24000,"parameters")],
    example:{ url:"https://example.com/?tag=archive&tag=fandom#references",parameters:"tag=archive\ntag=web" },
    run:({ url,parameters })=>linkOutput(replaceParameters(url,parameters),"Enter a valid HTTP or HTTPS URL and up to 100 name=value lines. The result must fit within 4 KiB."),
  },
  "utm-builder": {
    fields:[url(),...utmKeys.map((name,index): Field=>({ name,label:["Source","Medium","Campaign","Term","Content"][index],limit:120,required:index<3 }))],
    example:{ url:"https://example.com/resources?view=grid",utm_source:"newsletter",utm_medium:"email",utm_campaign:"spring" },
    run:(values)=>linkOutput(campaignLink(values.url,utmKeys.map((key)=>values[key])),"Enter a valid URL plus source, medium, and campaign. The result must fit within 4 KiB."),
  },
  "qr-generator": {
    fields:[url("URL to encode")],example:{ url:"https://example.com/records" },
    run:({ url })=> {
      const link = toolUrl(url);
      const encoded = link ? new URL(link).href : "";
      if (!encoded || encoded.length>1000) throw new Error("Enter a valid HTTP or HTTPS URL of at most 1,000 encoded characters.");
      const qr = qrGeometry(encoded);
      return { text:encoded,qr,fileText:qrSvg(qr),name:"netlore-link-qr.svg",save:[encoded] };
    },
  },
  "profile-url-normalizer": {
    fields:[url("Public profile URL")],example:{ url:"https://twitter.com/Example?lang=en" },
    run:({ url })=>linkOutput(normalizeProfile(url),"Enter a supported standalone profile URL from X, GitHub, YouTube, Instagram, or Bluesky."),
  },
  "archive-lookup": {
    fields:[url("Public URL to look up")],example:{ url:"https://example.com/" },
    run:({ url })=>{
      const lookup = archiveLookup(url);
      if (!lookup) throw new Error("Enter an absolute HTTP or HTTPS URL on a public hostname.");
      return { text:lookup,lookup,name:"archive-lookup.txt" };
    },
  },
  "bulk-link-extractor": {
    fields:[text("Paste text containing HTTP or HTTPS links",80000),choice("Tracking parameters",{ remove:"Remove known tracking values",keep:"Keep all parameters" },"remove","tracking"),
      choice("Export format",{ txt:"Plain text",md:"Markdown links",...formats },"txt")],
    example:{ text:"See https://example.com/guide and https://example.com/guide?utm_source=mail. Other reference: https://example.org/" },
    run:({ text,mode,tracking })=>{
      const { urls,duplicates,truncated } = extractLinks(text,tracking==="remove");
      const plain = urls.join("\n");
      const format = transferFormat.safeParse(mode).data;
      const fileText = format ? serializeTransfer({ ...emptyBundle(),bookmarks:urls.map(blankBookmark) },format)
        : mode === "md" ? urls.map((link)=>`- <${link.replace(/[<>]/gu,(char)=>char==="<" ? "%3C" : "%3E")}>`).join("\n") : plain;
      return { text:plain,fileText,name:`netlore-links.${mode}`,save:urls,
        note:`${urls.length} distinct links · ${duplicates} repeats${truncated ? " · limit reached" : ""}` };
    },
  },
  "json-formatter": {
    fields:[choice("Indentation",{ "2":"Two spaces","4":"Four spaces","0":"Minify" },"2"),text("JSON",80000)],
    example:{ text:'{"id":9007199254740993,"links":["https://example.com/"]}' },
    run:({ text,mode })=>({ text:formatJson(text,Number(mode)),name:"formatted.json",note:"Valid JSON." }),
  },
  "base64-codec": {
    fields:[choice("Operation",{ encode:"Encode Base64",decode:"Decode Base64","encode-url":"Encode Base64URL","decode-url":"Decode Base64URL" },"encode"),text("Text or encoded value")],
    example:{ text:"こんにちは, NetLore" },
    run:({ text,mode })=>output(base64Text(text,mode),"base64-result.txt"),
  },
  "unicode-text": {
    fields:[choice("Operation",{ inspect:"Inspect code points",upper:"UPPER CASE",lower:"lower case",title:"Title Case",nfc:"Normalize NFC",nfd:"Normalize NFD" },"inspect"),text("Text")],
    example:{ text:"Café / Cafe\u0301 / 銀魂" },
    run:({ text,mode })=>output(convertCase(text,mode),"unicode-result.txt"),
  },
  "text-diff": {
    fields:[text("Original text",30000,"before"),text("Comparison text",30000,"after")],
    example:{ before:"Project guide\nStatus: draft\nSources",after:"Project guide\nStatus: published\nSources" },
    run:({ before,after })=>{
      const diff = compareLines(before,after);
      if (!diff) throw new Error("Use at most 300 lines per side.");
      const changes = diff.filter(({ kind })=>kind!=="same").length;
      const rows = diff.map(({ kind,text })=>`${kind==="removed" ? "-" : kind==="added" ? "+" : " "} ${text}`);
      return { text:rows.join("\n"),diff,name:"line-comparison.txt",note:changes ? `${changes} changed lines` : "No differences." };
    },
  },
};
