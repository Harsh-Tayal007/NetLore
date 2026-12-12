import { mkdir, readFile, writeFile } from "node:fs/promises";
import { URL } from "node:url";
import { parseFragment, serializeOuter } from "parse5";
import sharp from "sharp";

const root = new URL("../", import.meta.url);
const source = new URL("branding/NetLore_Branding_Assets/", root);
const allowed = new Set(["svg", "title", "rect", "path", "circle", "mask"]);
const attributes = new Set([
  "xmlns", "viewBox", "width", "height", "role", "aria-label", "rx", "fill", "stroke", "stroke-width",
  "stroke-linecap", "stroke-linejoin", "stroke-opacity", "x", "y", "d", "cx", "cy", "r", "id", "mask",
]);

function reviewedSvg(svg) {
  const node = parseFragment(svg).childNodes.find((item) => item.nodeName === "svg");
  if (!node) throw new Error("Brand artwork is missing the SVG element.");
  function verify(item) {
    if (!allowed.has(item.tagName)) throw new Error(`Unexpected SVG element ${item.tagName}`);
    item.attrs = item.attrs.filter(({ name }) => name !== "xmlns:c2pa");
    for (const { name, value } of item.attrs) {
      if (!attributes.has(name) || (/url\(/i.test(value) && !(name === "mask" && /^url\(#[\w-]+\)$/.test(value)))) {
        throw new Error(`Unexpected SVG attribute ${name}`);
      }
    }
    item.childNodes = item.childNodes.filter(({ nodeName }) => !["metadata", "#comment"].includes(nodeName));
    for (const child of item.childNodes) {
      if (child.nodeName !== "#text") verify(child);
      else if (item.tagName !== "title" && child.value.trim()) throw new Error("Unexpected text in SVG artwork.");
    }
  }
  verify(node);
  return serializeOuter(node);
}

const publicBrand = new URL("public/branding/", root);
await mkdir(publicBrand, { recursive: true });
for (const [name, folder] of [
  ["wordmark-light", "originals"], ["wordmark-dark", "originals"], ["wordmark-adaptive", "originals"],
  ["mark-light", "reconstructed"], ["mark-dark", "reconstructed"], ["mark-monochrome", "reconstructed"],
  ["favicon", "reconstructed"],
]) {
  const derivative = reviewedSvg(await readFile(new URL(`${folder}/${name}.svg`, source), "utf8"));
  await writeFile(new URL(`${name}.svg`, publicBrand), derivative + "\n");
}

const mark = await readFile(new URL("mark-light.svg", publicBrand));
const smallMark = await readFile(new URL("favicon.svg", publicBrand));
await writeFile(new URL("src/app/icon.svg", root), smallMark);
for (const size of [32, 192, 512]) {
  const icon = await sharp(size === 32 ? smallMark : mark).resize(size, size).png().toBuffer();
  await writeFile(new URL(`public/pwa/icon-${size}.png`, root), icon);
}
const safeMark = await sharp(mark).resize(352, 352).png().toBuffer();
const maskable = await sharp({ create: { width: 512, height: 512, channels: 4, background: "#2F54C0" } })
  .composite([{ input: safeMark, gravity: "center" }]).png().toBuffer();
await writeFile(new URL("public/pwa/icon-maskable.png", root), maskable);
