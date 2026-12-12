import type { IconName } from "./ui/icon";

const categories: Record<string, IconName> = {
  all: "grid", "anime-manga": "sparkles", "art-animation": "palette", blogs: "edit",
  communities: "group", databases: "database", design: "shapes", education: "docs",
  "internet-culture": "activity", language: "chat", "novel-comics": "library", "open-source": "split",
  preservation: "archive", privacy: "shield", research: "search", "web-development": "code",
  "web-standards": "check", wiki: "globe",
};

export function categoryIdentity(slug: string) {
  const icon = Object.hasOwn(categories, slug) ? categories[slug] : "folder";
  return { icon };
}
