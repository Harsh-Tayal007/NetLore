import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { StatCard } from "../src/components/ui/stat-card";

test("stat cards distinguish a measured zero, an unavailable value, and loading", () => {
  const zero = renderToStaticMarkup(<StatCard title="Pending proposals" value={0} />);
  const missing = renderToStaticMarkup(<StatCard title="Pending proposals" value={null} />);
  const loading = renderToStaticMarkup(<StatCard title="Pending proposals" value={0} loading />);

  expect(zero).toMatch(/>0<\/p>/);
  expect(missing).toContain("Unavailable");
  expect(loading).toContain("Loading pending proposals");
  expect(loading).not.toMatch(/>0<\/p>/);
});

test("long metric text and the supplied comparison are rendered in full", () => {
  const value = "12345678901234567890";
  const markup = renderToStaticMarkup(<StatCard title="Count" value={value}
    change={{ value: "4", comparison: "since yesterday", direction: "positive" }} />);
  expect(markup).toContain(value);
  expect(markup).toContain("since yesterday");
});
