import { expect, test } from "vitest";
import { docs, topicFor, type TopicKey } from "../src/content/docs";
import { tools } from "../src/app/(public)/tools/catalog";

test("each help topic resolves to an individual documentation section", () => {
  const urls = new Set();
  for (const { slug, sections } of docs) {
    for (const section of sections) {
      const topic = topicFor(`${slug}.${section.id}` as TopicKey);
      expect(topic.href).toBe(`/docs/${slug}#${section.id}`);
      expect(urls.has(topic.href)).toBe(false);
      expect(topic.summary).toBe(section.summary);
      expect(topic.body.join(" ")).toMatch(/\S/);
      expect(topic.privacy).toMatch(/\S/);
      urls.add(topic.href);
    }
  }
  expect(docs.find(({ slug }) => slug === "tools")?.sections.slice(1).map(({ id }) => id))
    .toEqual([...Object.keys(tools), "network-observations"]);
  expect(topicFor("archive.publishing").href).toBe("/docs/archive#publishing");
});
