import { join } from "node:path";
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
  PHASE_PRODUCTION_SERVER,
} from "next/constants";
import { createValidFileMatcher } from "next/dist/server/lib/find-page-file";
import { expect, test } from "vitest";
import config from "../next.config";

test("Next's page matcher only discovers the styleguide in development", () => {
  const appDir = join(process.cwd(), "src", "app");
  const styleguide = join(appDir, "(public)", "styleguide", "page.dev.tsx");
  const home = join(appDir, "(public)", "page.tsx");
  const devMatcher = createValidFileMatcher(config(PHASE_DEVELOPMENT_SERVER).pageExtensions!, appDir);
  expect(devMatcher.isAppRouterPage(styleguide)).toBe(true);
  expect(devMatcher.isAppRouterPage(home)).toBe(true);

  for (const phase of [PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER]) {
    const matcher = createValidFileMatcher(config(phase).pageExtensions!, appDir);
    expect(matcher.isAppRouterPage(styleguide)).toBe(false);
    expect(matcher.isAppRouterPage(home)).toBe(true);
  }
});
