import { directoryMetadata, loadDirectorySearch, type DirectorySearchParams } from "../../../modules/directory/pages";
import { DirectoryList, DirectoryUnavailable } from "../directory-list";

type Props = { searchParams: DirectorySearchParams };
const description = "Browse NetLore's directory of published web resources and their sources.";

export async function generateMetadata({ searchParams }: Props) {
  const { page, isSearch } = await loadDirectorySearch(searchParams);
  return directoryMetadata("/discover", "Discover", description, isSearch || !page);
}

export default async function Discover({ searchParams }: Props) {
  const { page, filters, view } = await loadDirectorySearch(searchParams);
  if (!page) return <DirectoryUnavailable />;
  return <DirectoryList page={page} title="Discover" path="/discover" filters={filters} view={view} />;
}
