import { readFileSync } from "node:fs";
import { parse, type Container } from "postcss";
import { expect, test } from "vitest";
import { accentColors } from "../src/modules/fandoms/appearance";

const stylesheet = parse(readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8"));

function declarations(container: Container, selector: string) {
  const rule = container.nodes?.find((node) => node.type === "rule" && node.selector === selector);
  if (rule?.type !== "rule") throw new Error(`Missing token rule ${selector}`);
  return Object.fromEntries(
    rule.nodes.flatMap((node) => node.type === "decl" ? [[node.prop, node.value]] : []),
  );
}

function luminance(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Invalid contrast color ${color}`);
  const linear = [1, 3, 5].map((offset) => {
    const value = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function ratio(foreground: string, background: string) {
  const [first, second] = [luminance(foreground), luminance(background)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function blend(color: string, surface: string, opacity: number) {
  const channels = [1, 3, 5].map((offset) => {
    const tint = Number.parseInt(color.slice(offset, offset + 2), 16);
    const base = Number.parseInt(surface.slice(offset, offset + 2), 16);
    return Math.round(base + (tint - base) * opacity).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

function composite(tint: string, under: string) {
  const [red, green, blue, alpha] = (tint.match(/[\d.]+/g) ?? []).map(Number);
  if (!Number.isFinite(alpha)) throw new Error(`Invalid glass tint ${tint}`);
  const hex = "#" + [red, green, blue].map((channel) => channel.toString(16).padStart(2, "0")).join("");
  return blend(hex, under, alpha);
}

const light = declarations(stylesheet, ':root,\n[data-theme="light"]');
const dark = declarations(stylesheet, '[data-theme="dark"]');
const darkColors = declarations(stylesheet, ":root");

test("fandom accents remain readable on both themed identity surfaces", () => {
  const workspaces = readFileSync(new URL("../src/styles/workspaces.css", import.meta.url), "utf8");
  expect(workspaces).toContain("var(--nl-ink) 76%");
  expect(workspaces).toContain("var(--nl-surface) 88%");
  const customExtremes = Array.from({ length: 8 }, (_, index) =>
    "#" + [4, 2, 1].map((channel) => index & channel ? "ff" : "00").join(""));
  for (const color of [...Object.values(accentColors), ...customExtremes]) {
    for (const [ink, surface] of [[light["--nl-ink"], light["--nl-surface"]], [darkColors["--nl-dark-ink"], darkColors["--nl-dark-surface"]]]) {
      const foreground = blend(color, ink, .24);
      expect(ratio(foreground, blend(color, surface, .12)), color).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test.each([
  { name: "light", get: (key: string) => {
    const token = light[`--nl-${key}`];
    const alias = token?.match(/^var\((--[\w-]+)\)$/)?.[1];
    return alias ? light[alias] : token;
  } },
  {
    name: "dark",
    get: (key: string) => {
      const alias = dark[`--nl-${key}`]?.match(/^var\((--[\w-]+)\)$/)?.[1];
      if (!alias) throw new Error(`Missing dark token ${key}`);
      return darkColors[alias];
    },
  },
])("$name text and control tokens meet WCAG contrast thresholds", ({ get }) => {
  for (const surface of ["bg", "surface", "surface-2", "sidebar", "accent-tint"]) {
    for (const text of ["ink", "ink-muted", "accent", "ok", "warn", "bad"]) {
      expect(ratio(get(text), get(surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const boundary of ["control-border", "accent"]) {
      expect(ratio(get(boundary), get(surface)), `${boundary} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  }
  expect(ratio(get("on-accent"), get("accent"))).toBeGreaterThanOrEqual(4.5);
  expect(ratio(get("on-accent"), get("accent-hover"))).toBeGreaterThanOrEqual(4.5);
  for (const surface of [blend(get("surface-2"), get("surface"), .28), blend(get("warn-soft"), get("surface"), .05)]) {
    for (const text of ["ink", "ink-muted", "accent"]) {
      expect(ratio(get(text), surface), `Liquid surface ${text}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio(get("control-border"), surface)).toBeGreaterThanOrEqual(3);
  }
  for (const tone of ["ok", "warn", "bad", "info"]) {
    expect(ratio(get(tone), get(`${tone}-soft`)), `${tone} label on soft surface`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(get("ink"), get(`${tone}-soft`)), `text on ${tone} callout`).toBeGreaterThanOrEqual(4.5);
  }
  expect(ratio(get("disabled"), get("surface-2"))).toBeGreaterThanOrEqual(4.5);
  const decoration = [
    { tint: "accent", surface: "surface-2", token: "--nl-dot-opacity" },
    { tint: "glow", surface: "surface", token: "--nl-spotlight-opacity" },
  ];
  for (const { tint, surface, token } of decoration) {
    const peak = blend(get(tint), get(surface), Number.parseFloat(darkColors[token]) / 100);
    for (const text of ["ink", "ink-muted", "accent"]) {
      expect(ratio(get(text), peak), `${text} on ${token}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  for (const blob of ["ambient-blue", "ambient-teal", "ambient-lower"]) {
    const canvas = composite(get(blob), get("bg"));
    for (const surface of [canvas, ...["panel-tint", "float-tint", "tile-tint"].map((tint) => composite(get(tint), canvas))]) {
      for (const text of ["ink", "ink-muted", "accent"]) {
        expect(ratio(get(text), surface), `${text} over ${blob} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(get("control-border"), surface), `control over ${blob} on ${surface}`).toBeGreaterThanOrEqual(3);
    }
  }
});

test("system dark mode uses the same tokens as an explicit dark theme", () => {
  const media = stylesheet.nodes.find((node) =>
    node.type === "atrule" && node.name === "media" && node.params === "(prefers-color-scheme: dark)",
  );
  if (media?.type !== "atrule") throw new Error("Missing system dark mode media query");
  expect(declarations(media, ':root:where([data-theme="system"], :not([data-theme]))')).toEqual(dark);
});

test.each(["light", "dark"])("the supplied %s NetLore mark keeps its two contrasting node colors", (theme) => {
  const asset = readFileSync(new URL(`../public/branding/mark-${theme}.svg`, import.meta.url), "utf8");
  const background = asset.match(/<rect\b[^>]*fill="([^"]+)"/)?.[1];
  const stroke = asset.match(/<path\b[^>]*stroke="([^"]+)"/)?.[1];
  const dot = [...asset.matchAll(/<circle\b[^>]*fill="([^"]+)"/g)].at(-1)?.[1];
  if (!background || !stroke || !dot) throw new Error("Missing NetLore mark colors");

  expect(dot).toBe("#FFC857");
  expect(ratio(stroke, background)).toBeGreaterThanOrEqual(4.5);
  expect(ratio(dot, background)).toBeGreaterThanOrEqual(3);
});
