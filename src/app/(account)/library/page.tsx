import { LibraryScreen, type LibrarySearchParams } from "./library-screen";

export default function LibraryPage({ searchParams }: { searchParams: LibrarySearchParams }) {
  return <LibraryScreen searchParams={searchParams} />;
}
