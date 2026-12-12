"use client";

import { useEffect, useRef, useState } from "react";
import { accentColors, appearanceOptions, communityIcons, customAccent, fandomAccentStyle, fandomAppearance, type FandomAppearance } from "../modules/fandoms/appearance";
import { FandomArtwork, FandomEmblem, FandomIdentity } from "./fandom-identity";

const label = (value: string) => value === "auto" ? "Automatic" : value.replaceAll("-", " ");
const iconLabel = (value: string) => Object.hasOwn(communityIcons, value) ? communityIcons[value as keyof typeof communityIcons][0] : label(value);

export function FandomAppearanceFields({ initial, seed, category }: { initial: FandomAppearance; seed: string; category: string }) {
  const [appearance, setAppearance] = useState(initial);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [iconQuery, setIconQuery] = useState("");
  const [hex, setHex] = useState(customAccent.test(initial.accent) ? initial.accent : accentColors.sky);
  const [monogram, setMonogram] = useState(initial.icon.startsWith("text:") ? initial.icon.slice(5) : "");
  const studio = useRef<HTMLFieldSetElement>(null);
  const [title, setTitle] = useState("");
  useEffect(() => {
    const titleField = studio.current?.form?.elements.namedItem("title");
    if (!(titleField instanceof HTMLInputElement)) return;
    function updateTitle(event: Event) {
      if (event.currentTarget instanceof HTMLInputElement) setTitle(event.currentTarget.value);
    }
    titleField.addEventListener("input", updateTitle);
    const frame = requestAnimationFrame(() => setTitle(titleField.value));
    return () => {
      cancelAnimationFrame(frame);
      titleField.removeEventListener("input", updateTitle);
    };
  }, []);
  const fields = ["accent", "banner", "icon", "pattern"] as const;

  function choose(field: typeof fields[number], value: string) {
    const result = fandomAppearance.safeParse({ ...appearance, [field]: value });
    if (result.success) setAppearance(result.data);
  }

  return <fieldset className="space-y-3" ref={studio}>
    <legend className="font-semibold">Appearance Studio</legend>
    <div className="flex flex-wrap gap-2">
      {(["light", "dark"] as const).map((value) => <button type="button" className="button capitalize" key={value} aria-pressed={theme === value} onClick={() => setTheme(value)}>{value} preview</button>)}
    </div>
    <div className="fandom-theme-preview" data-theme={theme}>
      <FandomIdentity title={title.trim() || "Community name"} description="" seed={seed} category={category} appearance={appearance}
        actions={<span className="button fandom-preview-control">Follow</span>}>
        <span className="fandom-preview-tag">Example tag</span>
      </FandomIdentity>
    </div>
    {fields.map((field) => <details key={field} className="space-y-3">
      <summary className="cursor-pointer capitalize">{field}</summary>
      <input type="hidden" name={field} value={appearance[field]} />
      {field === "icon" && <label className="grid gap-1">Find an icon
        <input className="input" type="search" value={iconQuery} onChange={(event) => setIconQuery(event.target.value)} />
      </label>}
      <div className="fandom-option-grid">
        {appearanceOptions[field].filter((value) => field !== "icon" || iconLabel(value).toLowerCase().includes(iconQuery.trim().toLowerCase())).map((value) => (
          <button type="button" className="button fandom-option" key={value} aria-pressed={appearance[field] === value} onClick={() => choose(field, value)}>
            {field === "accent" && <span className="fandom-swatch" style={fandomAccentStyle(value)} aria-hidden="true" />}
            {field === "icon" && <FandomEmblem icon={value} category={category} />}
            {(field === "banner" || field === "pattern") && <FandomArtwork seed={seed} category={category} appearance={{ ...appearance, [field]: value }} />}
            {field === "icon" ? iconLabel(value) : label(value)}
          </button>
        ))}
      </div>
      {field === "accent" && <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Custom color
          <input type="color" value={hex.length === 7 && customAccent.test(hex) ? hex : accentColors.sky} onChange={(event) => { setHex(event.target.value); choose("accent", event.target.value); }} />
        </label>
        <label className="grid gap-1">Custom HEX
          <input className="input" value={hex} onChange={(event) => { setHex(event.target.value); choose("accent", event.target.value); }} aria-invalid={hex.length !== 7 || !customAccent.test(hex)} />
        </label>
        {(hex.length !== 7 || !customAccent.test(hex)) && <p className="text-meta text-ink-muted">Enter a six-digit HEX color.</p>}
      </div>}
      {field === "icon" && <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">Text monogram
          <input className="input" value={monogram} onChange={(event) => setMonogram(event.target.value)} />
        </label>
        <button className="button" type="button" aria-pressed={appearance.icon === "text:" + monogram} disabled={!fandomAppearance.shape.icon.safeParse("text:" + monogram).success} onClick={() => choose("icon", "text:" + monogram)}>Use monogram</button>
      </div>}
    </details>)}
    <p className="text-meta text-ink-muted">Appearance becomes public after independent publication.</p>
  </fieldset>;
}

