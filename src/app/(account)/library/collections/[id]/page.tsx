import { LibraryScreen, type LibrarySearchParams } from "../../library-screen";

export default async function CollectionPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: LibrarySearchParams;
}) {
  return <LibraryScreen collectionId={(await params).id} searchParams={searchParams} />;
}
