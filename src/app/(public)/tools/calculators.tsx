"use client";

import { useState } from "react";
import { Button } from "../../../components/ui/button";
import { compareCounts, engagementRate, readCount, type EngagementBasis } from "../../../modules/tools/local-calculators";
import { ResultValue } from "./result-value";
import { ToolWorkspace } from "./tool-workspace";

const formatter = new Intl.NumberFormat(undefined,{ maximumSignificantDigits: 8 });
const display = (value: number | null, suffix = "") => value === null ? "Undefined" : `${formatter.format(value)}${suffix}`;

export function Calculator({ kind }: { kind: "ratio" | "engagement" }) {
  const [numerator,setNumerator] = useState("");
  const [denominator,setDenominator] = useState("");
  const [basis,setBasis] = useState<EngagementBasis>("followers");
  const [evaluated,setEvaluated] = useState(false);
  const top = readCount(numerator);
  const bottom = readCount(denominator);
  const invalid = top === null || (bottom === null && denominator.trim() !== "");
  const ratio = evaluated && !invalid && compareCounts(top,bottom);
  const engagement = evaluated && !invalid ? engagementRate(top,bottom) : null;
  const scale = Math.max(top ?? 0, bottom ?? 0, 1);
  return <ToolWorkspace form={
    <form method="post" className="grid gap-3" onSubmit={(event) => { event.preventDefault(); setEvaluated(true); }}>
      <label className="field"><span className="field-label">{kind === "ratio" ? "Compared count" : "Total interactions"}</span>
        <input className="input" inputMode="numeric" autoComplete="off" maxLength={15} value={numerator} aria-describedby="count-hint"
          onChange={(event) => { setNumerator(event.currentTarget.value); setEvaluated(false); }} />
      </label>
      {kind === "engagement" && <label className="field"><span className="field-label">Rate denominator</span>
        <select className="input" value={basis} onChange={(event) => { setBasis(event.currentTarget.value === "impressions" ? "impressions" : "followers"); setEvaluated(false); }}>
          <option value="followers">Followers</option><option value="impressions">Impressions</option>
        </select>
      </label>}
      <label className="field"><span className="field-label">{kind === "ratio" ? "Reference count" : basis === "followers" ? "Follower count" : "Impression count"}</span>
        <input className="input" inputMode="numeric" autoComplete="off" maxLength={15} value={denominator} aria-describedby="count-hint"
          onChange={(event) => { setDenominator(event.currentTarget.value); setEvaluated(false); }} />
      </label>
      <p id="count-hint" className="text-meta text-ink-muted">Use whole numbers of up to 15 digits.</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit">Calculate {kind === "ratio" ? "ratio" : "engagement rate"}</Button>
        <Button kind="ghost" onClick={() => {
          setNumerator(kind === "ratio" ? "120" : "50");
          setDenominator(kind === "ratio" ? "80" : "1000");
          setBasis("impressions");
          setEvaluated(false);
        }}>Try an example</Button>
      </div>
    </form>}>
    <div aria-live="polite">
      {!evaluated && <p className="text-ink-muted">Enter your counts and calculate to see results.</p>}
      {evaluated && invalid && <p>Enter the first count and use whole numbers of up to 15 digits.</p>}
      {evaluated && !invalid && (kind === "ratio" && ratio ? <div className="space-y-3">
        {top !== null && bottom !== null && <div className="ratio-meters">
          <label><span>Compared <strong>{display(top)}</strong></span><meter min={0} max={scale} value={top} /></label>
          <label><span>Reference <strong>{display(bottom)}</strong></span><meter min={0} max={scale} value={bottom} /></label>
        </div>}
        <dl className="utility-comparison">
          <ResultValue label="Difference (compared − reference)" value={ratio.delta?.toLocaleString() ?? "Undefined"} />
          <ResultValue label="Multiplier (compared ÷ reference)" value={display(ratio.multiplier,"×")} />
        </dl>
        {bottom === 0 && <p className="text-meta text-ink-muted">A zero reference makes the multiplier undefined.</p>}
        {bottom === null && <p className="text-meta text-ink-muted">Enter a reference to compare the counts.</p>}
      </div> : <dl className="utility-comparison"><ResultValue label={`Engagement by ${basis}`} value={display(engagement,"%")} /></dl>)}
    </div>
  </ToolWorkspace>;
}
