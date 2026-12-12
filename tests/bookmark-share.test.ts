import { expect,test } from "vitest";
import { shareBookmarkUrl, privateShareText } from "../src/modules/sharing/bookmark-input";

const origin = "http://127.0.0.1:3000";

test.each([
  "https://example.org/file?X-Amz-Signature=dummy", "https://example.org/?%74oken=dummy",
  "https://example.org/#access_token=dummy", "https://example.org/reset-password/fixture",
  "https://user:pass@example.org", "http://127.0.0.1:8080/", "https://service.internal/",
  origin + "/account/security", origin + "/shared/example",
])("rejects sensitive or private destinations", (url) => {
  expect(shareBookmarkUrl(url,origin)).toBeNull();
});

test("keeps valid URLs unchanged and marks NetLore published routes for withdrawal filtering", () => {
  const url = "https://example.org/path?article=4&sort=plain#reading";
  expect(shareBookmarkUrl(url,origin)).toEqual({url});
  expect(shareBookmarkUrl(origin+"/resources/mdn-web-docs#community",origin)).toEqual({
    url:origin+"/resources/mdn-web-docs#community",ref:"resource:mdn-web-docs",
  });
  expect(privateShareText("Reach me at member@example.test")).toBe(true);
  expect(privateShareText("API key: dummy-fixture")).toBe(true);
  expect(privateShareText("Research notes")).toBe(false);
});
