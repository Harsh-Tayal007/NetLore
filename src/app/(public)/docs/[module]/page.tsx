import Link from "next/link";
import { notFound } from "next/navigation";
import { docFor, docOrder, docs } from "../../../../content/docs";
import { Disclosure } from "../../../../components/ui/disclosure";
import { PageHeader } from "../../../../components/ui/page-header";
import { directoryMetadata } from "../../../../modules/directory/pages";
import { ArticleContents } from "../article-contents";
import { articleTop } from "../article-position";
import { DocSection } from "../doc-section";
import { ModuleNav } from "../module-nav";

type Props = { params: Promise<{ module: string }> };

export function generateStaticParams() {
  return docs.map(({ slug }) => ({ module: slug }));
}

export async function generateMetadata({ params }: Props) {
  const { module } = await params;
  const doc = docFor(module);
  if (!doc) notFound();
  return directoryMetadata(`/docs/${doc.slug}`, doc.title, doc.summary);
}

export default async function DocsModule({ params }: Props) {
  const { module } = await params;
  const doc = docFor(module);
  if (!doc) notFound();
  const index = docOrder.indexOf(doc.slug);
  const previous = docFor(docOrder[index - 1] ?? "");
  const next = docFor(docOrder[index + 1] ?? "");
  return <div className="handbook-layout">
    <aside className="handbook-modules"><ModuleNav current={doc.slug} /></aside>
    <div className="handbook-heading space-y-3" id={articleTop} tabIndex={-1}>
      <div className="doc-modules-compact"><Disclosure label="Browse documentation"><ModuleNav current={doc.slug} /></Disclosure></div>
      <PageHeader title={doc.title} editorial description={doc.summary} />
    </div>
    <ArticleContents key={doc.slug} path={`/docs/${doc.slug}`} items={doc.sections.map(({ id, title }) => ({ id, title }))} />
    <article id="handbook-article" className="handbook-article space-y-4">
      {doc.sections.map((item, sectionIndex) => <DocSection key={item.id} item={item} slug={doc.slug} number={sectionIndex + 1} />)}
      <nav aria-label="Adjacent documentation" className="doc-article-end">
        {previous && <Link className="button" href={`/docs/${previous.slug}`}>Previous · {previous.title}</Link>}
        {next && <Link className="button" href={`/docs/${next.slug}`}>Next · {next.title}</Link>}
        <a className="button button--ghost" href={`#${articleTop}`}>Back to top</a>
      </nav>
    </article>
  </div>;
}
