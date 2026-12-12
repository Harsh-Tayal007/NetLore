import { notFound } from "next/navigation";
import { directoryMetadata, loadDirectorySearch, type DirectorySearchParams } from "../../../../modules/directory/pages";
import { DirectoryList, DirectoryUnavailable } from "../../directory-list";

type Props = { params: Promise<{ slug: string }>; searchParams: DirectorySearchParams };

export async function generateMetadata({ params, searchParams }: Props) {
  const { slug } = await params;
  const { page, isSearch } = await loadDirectorySearch(searchParams, slug);
  if (page === null) notFound();
  if (!page?.category) return { title: "Directory temporarily unavailable | NetLore", robots: { index: false } };
  return directoryMetadata(`/categories/${page.category.slug}`, page.category.name, `Published resources in ${page.category.name}.`, isSearch);
}

export default async function Category({ params, searchParams }: Props) {
  const { slug } = await params;
  const { page, filters, view } = await loadDirectorySearch(searchParams, slug);
  if (page === null) notFound();
  if (!page?.category) return <DirectoryUnavailable />;
  return <DirectoryList page={page} title={page.category.name} path={`/categories/${page.category.slug}`} filters={filters} view={view} />;
}
