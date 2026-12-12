export function urlCodec(input: string, mode: string) {
  if (mode === "encode") return encodeURIComponent(input);
  return decodeURIComponent(mode === "form" ? input.replace(/\+/gu," ") : input);
}

function base64Bytes(bytes: Uint8Array) {
  let result = "";
  for (let index=0; index<bytes.length; index+=8192) result += String.fromCharCode(...bytes.subarray(index,index+8192));
  return btoa(result);
}

export function base64Text(input: string, mode: string) {
  if (mode.startsWith("encode")) {
    if (/\p{Cs}/u.test(input)) throw new Error("Enter well-formed Unicode text.");
    const encoded = base64Bytes(new TextEncoder().encode(input));
    return mode === "encode-url" ? encoded.replace(/\+/gu,"-").replace(/\//gu,"_").replace(/=+$/u,"") : encoded;
  }
  const clean = input.replace(/[\t\r\n ]/gu,"");
  const alphabet = mode === "decode-url" ? /^[A-Za-z0-9_-]*={0,2}$/u : /^[A-Za-z0-9+/]*={0,2}$/u;
  if (!alphabet.test(clean) || (clean.includes("=") && clean.length%4 !== 0)) throw new Error("Enter valid Base64 for the selected alphabet.");
  const standard = clean.replace(/-/gu,"+").replace(/_/gu,"/");
  const decoded = atob(standard);
  if (btoa(decoded).replace(/=+$/u,"") !== standard.replace(/=+$/u,"")) throw new Error("Invalid Base64 padding bits.");
  return new TextDecoder("utf-8",{ fatal:true,ignoreBOM:true }).decode(Uint8Array.from(decoded,(char)=>char.charCodeAt(0)));
}

export function formatJson(source: string, indentation: number) {
  JSON.parse(source);
  const tokens = source.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/gu) ?? [];
  if (!indentation) return tokens.join("");
  let depth = 0;
  const line = () => "\n" + " ".repeat(depth*indentation);
  return tokens.map((token,index)=>{
    const previous = tokens[index-1];
    const next = tokens[index+1];
    if (token === "{" || token === "[") {
      if (++depth>50) throw new Error("Pretty printing supports up to 50 nesting levels.");
      return token + ((token === "{" ? next === "}" : next === "]") ? "" : line());
    }
    if (token === "}" || token === "]") {
      depth--;
      return ((token === "}" ? previous === "{" : previous === "[") ? "" : line())+token;
    }
    if (token === ",") return token+line();
    return token === ":" ? ": " : token;
  }).join("");
}

export function convertCase(value: string, mode: string) {
  if (mode === "upper") return value.toUpperCase();
  if (mode === "lower") return value.toLowerCase();
  if (mode === "title") return value.toLowerCase().replace(/\p{L}[\p{L}\p{M}\p{N}'’]*/gu,(word)=>word.replace(/^\p{L}/u,(char)=>char.toUpperCase()));
  if (mode === "nfc" || mode === "nfd") return value.normalize(mode === "nfc" ? "NFC" : "NFD");
  let count = 0;
  const rows: string[] = [];
  for (const char of value) {
    if (count++ < 512) {
      const code = char.codePointAt(0)!.toString(16).toUpperCase().padStart(4,"0");
      const display = /[\p{White_Space}\p{Cf}\p{Cc}\p{Cs}]/u.test(char) ? "" : `  ${char}`;
      rows.push(`U+${code}${display}`);
    }
  }
  return `${count} code points${count>512 ? " (first 512 shown)" : ""}\n${rows.join("\n")}`;
}

export type DiffLine = { kind:"same"|"removed"|"added"; text:string };

export function compareLines(before: string, after: string): DiffLine[] | null {
  const left = before ? before.split(/\r\n|\r|\n/u) : [];
  const right = after ? after.split(/\r\n|\r|\n/u) : [];
  if (left.length > 300 || right.length > 300) return null;
  const width = right.length+1;
  const lengths = new Uint16Array((left.length+1)*width);
  for (let row=left.length-1;row>=0;row--) {
    for (let col=right.length-1;col>=0;col--) {
      const i = row*width+col;
      lengths[i] = left[row] === right[col] ? lengths[i+width+1]+1 : Math.max(lengths[i+width],lengths[i+1]);
    }
  }
  const changes: DiffLine[] = [];
  let row = 0;
  let col = 0;
  while (row<left.length || col<right.length) {
    if (row<left.length && col<right.length && left[row]===right[col]) {
      changes.push({ kind:"same",text:left[row++] });
      col++;
    } else if (row<left.length && (col===right.length || lengths[(row+1)*width+col]>=lengths[row*width+col+1])) {
      changes.push({ kind:"removed",text:left[row++] });
    } else changes.push({ kind:"added",text:right[col++] });
  }
  return changes;
}
