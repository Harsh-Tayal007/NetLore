import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { LibraryWorkspace } from "../src/app/(account)/library/workspace";
import type { CollectionDto } from "../src/modules/library/types";
import Folder from "../vendor/react-bits/folder";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
vi.mock("../src/app/(account)/library/actions", () => ({}));

const collections: CollectionDto[] = [
  { id: "top", parentId: null, title: "Top folder", position: 0, itemCount: 1 },
  { id: "other", parentId: null, title: "Other folder", position: 1, itemCount: 0 },
  { id: "child", parentId: "top", title: "Immediate child", position: 0, itemCount: 0 },
  { id: "grandchild", parentId: "child", title: "Deep descendant", position: 0, itemCount: 0 },
];

function render(current?: CollectionDto) {
  const html = renderToStaticMarkup(<LibraryWorkspace current={current} collections={collections} invalidCursor={false}
    initialPage={{ bookmarks: [], nextCursor: null }} total={1} />);
  const shelf = html.match(/<section[^>]*aria-labelledby="library-collections"[\s\S]*?<\/section>/)?.[0] ?? "";
  return { html, shelf };
}

test("the actual Library shelf renders only the current level, with breadcrumbs to the parent", () => {
  const root = render();
  expect(root.shelf).toContain("Top folder");
  expect(root.shelf).toContain("Other folder");
  expect(root.shelf).toContain("1 bookmark · 1 subfolder");
  expect(root.shelf).not.toContain("folder-preview-paper");
  expect(root.shelf).not.toContain("library-interactive-folder");
  expect(root.shelf).not.toContain('href="/library/collections/child"');

  const nested = render(collections[2]);
  expect(nested.shelf).toContain("Deep descendant");
  expect(nested.shelf).not.toContain("Other folder");
  const breadcrumbs = nested.html.match(/<nav[^>]*aria-label="Collection path"[\s\S]*?<\/nav>/)?.[0];
  expect(breadcrumbs).toContain('href="/library/collections/top"');
  expect(breadcrumbs).toContain('aria-current="page" title="Immediate child"');
});

test("the native flap has a stable artwork size and explicit empty items suppress demo papers", () => {
  const empty = renderToStaticMarkup(<Folder items={[]} />);
  expect(empty).toContain("--folder-w:224px;--folder-h:176px;--folder-tab-h:20px");
  expect(empty).not.toContain("data-folder-item=");
  const preview = renderToStaticMarkup(<Folder open items={[{ title: "Private bookmark" }]} />);
  expect(preview).toContain('data-folder-item="0"');
  expect(preview).toContain("Private bookmark");
  expect(preview).toContain("data-folder-item-trigger");
  expect(preview).not.toContain('data-folder-item="1"');
});
