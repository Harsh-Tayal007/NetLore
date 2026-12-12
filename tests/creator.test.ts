import { expect,test } from "vitest";
import { creatorAccountUrl,parseCreatorForm } from "../src/modules/creators/input";
import { topicFor } from "../src/content/docs";

test("creator account links accept normalized profile URLs and reject post or unrelated hosts", () => {
  expect(creatorAccountUrl("x","https://www.x.com/Example/?refer=test")).toBe("https://x.com/example");
  expect(creatorAccountUrl("x","https://x.com/example/status/12")).toBeNull();
  expect(creatorAccountUrl("youtube","https://youtube.com/watch?v=123")).toBeNull();
  expect(creatorAccountUrl("github","https://github.com.example.org/person")).toBeNull();
  expect(creatorAccountUrl("bluesky","https://bsky.app/profile/example.bsky.social")).toBe("https://bsky.app/profile/example.bsky.social");
});

test("draft form requires evidence and handbook topic resolves", () => {
  expect(parseCreatorForm(new FormData())).toHaveProperty("error");
  expect(topicFor("creators.discovery").href).toBe("/docs/creators#discovery");
});
