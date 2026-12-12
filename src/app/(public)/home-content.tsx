import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "../../components/ui/card";
import { primaryNav } from "../../components/site-nav";
import { Icon } from "../../components/ui/icon";
import { Rail } from "../../components/ui/rail";
import { monogram } from "../../components/ui/monogram";
import { archiveKinds } from "../../modules/archive/input";
import type { ArchiveListing, NotableEntry } from "../../modules/archive/repository";
import type { DirectoryPage } from "../../modules/directory/repository";
import { CategoryLink } from "./directory-list";
import { HomeModules } from "./home-modules";
import { PublicSearchForm } from "./public-search-form";
import { EntryCard } from "./resource-card";
import { ToolIndex } from "./tools/tool-index";

export function HomeContent({ directory, recent, archive, notable, recommendations }: {
  directory: DirectoryPage | null | undefined;
  recent?: DirectoryPage["items"];
  archive?: ArchiveListing[];
  notable?: NotableEntry[];
  recommendations?: ReactNode;
}) {
  const highlights = directory?.items.slice(0, 2) ?? [];
  const stack = (recent?.length ? recent : directory?.items)?.slice(0,3) ?? [];
  const recentlyPublished = recent?.filter(({ id, publishedAt }) => publishedAt && !highlights.some((item) => item.id === id)).slice(0, 4) ?? [];
  return <div className="home-discovery">
    <section className="home-hero glass home-glass-hero" data-stack={stack.length > 0 || undefined} aria-labelledby="home-title">
      <div className="home-hero-copy">
        <h1 id="home-title" className="font-display">Your corner of the internet.</h1>
        <p>Find useful websites, save your own links, and explore the stories behind internet culture.</p>
        <PublicSearchForm className="home-search space-y-1" />
        <nav aria-label="Get started" className="flex flex-wrap gap-2">
          <Link href="/discover" className="button button--primary">Browse the directory</Link>
          <Link href="/library" prefetch={false} className="button">Open your library</Link>
        </nav>
      </div>
      {stack.length > 0 && <ul className="home-entry-stack" aria-label="Published discoveries">
        {stack.map(({id,slug,title,host}) => <li key={id}><Link href={`/resources/${slug}`} prefetch={false}
          className="home-stack-entry glass-tile interactive-surface">
          <span className="entry-monogram" aria-hidden="true">{monogram(title)}</span>
          <span className="min-w-0"><strong className="block wrap-anywhere">{title}</strong><span className="text-meta text-ink-muted wrap-anywhere">{host}</span></span>
          <Icon name="arrow" size={17} className="shrink-0" />
        </Link></li>)}
      </ul>}
    </section>
    {recommendations}
    <div className="home-content-grid">
      <Card as="section" variant="interactive" className="space-y-2" aria-labelledby="home-communities">
        <h2 id="home-communities" className="home-section-title">Community discovery</h2>
        <ul className="divide-y divide-rule">
          {primaryNav[0].items.filter(({ href }) => ["/fandoms","/creators","/starter-packs"].includes(href)).map(({ href,label,hint }) =>
            <li key={href}><Link className="home-recent-link" href={href}><span className="font-medium">{label}</span>
              <span className="text-meta text-ink-muted">{hint}</span></Link></li>)}
        </ul>
      </Card>
      <Card as="section" variant="interactive" className="space-y-2" aria-labelledby="home-personal">
        <h2 id="home-personal" className="home-section-title">Personal workspace</h2>
        <ul className="divide-y divide-rule">
          {primaryNav[2].items.filter(({ href }) => ["/mutuals","/mutuals/orbit"].includes(href)).map(({ href,label,hint }) =>
            <li key={href}><Link className="home-recent-link" href={href} prefetch={false}><span className="font-medium">{label}</span>
              <span className="text-meta text-ink-muted">{hint}</span></Link></li>)}
        </ul>
      </Card>
    </div>
    <HomeModules />
    {directory?.categories.length ? <Rail label="Browse by category">
        {directory.categories.map(({ slug, name }) => <CategoryLink key={slug} slug={slug} name={name}
          href={`/categories/${slug}`} count={directory.categoryCounts?.[slug]} />)}
    </Rail> : null}
    <div className="home-content-grid">
      <section className="min-w-0 space-y-3" aria-labelledby="directory-highlights">
        <div className="home-section-heading">
          <h2 id="directory-highlights" className="home-section-title">Directory highlights</h2>
          <Link className="record-title-link" href="/discover">All resources <Icon name="arrow" size={15} /></Link>
        </div>
        {highlights.length ? <ul className="home-highlight-grid" role="list">
          {highlights.map((resource, index) => <li key={resource.id}><EntryCard resource={resource} heading="h3" featured={index === 0} /></li>)}
        </ul> : <p className="text-ink-muted">{directory ? "There are no published resources yet." : "The directory is temporarily unavailable."}</p>}
      </section>
      {recentlyPublished.length > 0 && <section className="min-w-0 space-y-3" aria-labelledby="home-recent">
        <div className="home-section-heading">
          <h2 id="home-recent" className="home-section-title">Recently published</h2>
          <Link className="record-title-link" href="/discover?sort=recent">View latest <Icon name="arrow" size={15} /></Link>
        </div>
        <Card className="home-recent">
          <ul className="divide-y divide-rule" role="list">{recentlyPublished.map((resource) => <li key={resource.id}>
            <Link className="home-recent-link" href={`/resources/${resource.slug}`}>
              <div className="min-w-0"><span className="font-medium">{resource.title}</span><span className="block text-meta text-ink-muted">{resource.host}</span></div>
              {resource.publishedAt && <time dateTime={resource.publishedAt} className="text-meta text-ink-muted">{resource.publishedAt.slice(0, 10)}</time>}
            </Link>
          </li>)}</ul>
        </Card>
      </section>}
    </div>
    {(!!archive?.length || !!notable?.length) && <div className="home-content-grid">
      {!!archive?.length && <section className="space-y-3" aria-labelledby="home-archive">
        <div className="home-section-heading">
          <h2 id="home-archive" className="home-section-title">From the Archive</h2>
          <Link href="/archive" className="record-title-link">All entries <Icon name="arrow" size={15} /></Link>
        </div>
        <ul className="home-archive-grid" role="list">{archive.slice(0, 3).map((entry) => <li key={entry.slug}>
          <Link className="home-archive-entry" href={`/archive/${entry.slug}`}>
            <span className="text-meta text-ink-muted">{archiveKinds[entry.kind]}</span>
            <h3 className="font-display text-subhead font-semibold">{entry.title}</h3>
            <p className="text-meta">{entry.summary}</p>
          </Link>
        </li>)}</ul>
      </section>}
      {!!notable?.length && <section className="space-y-3" aria-labelledby="home-notable">
        <div className="home-section-heading">
          <h2 id="home-notable" className="home-section-title">Hall of Fame</h2>
          <Link href="/culture/hall-of-fame" className="record-title-link">Rankings <Icon name="arrow" size={15} /></Link>
        </div>
        <Card><ol className="divide-y divide-rule">{notable.slice(0, 3).map((entry) => <li key={entry.slug}>
          <Link href={`/archive/${entry.slug}`} className="home-recent-link">
            <span className="font-medium">{entry.title}</span><span className="text-meta text-ink-muted">{entry.score} NetLore score</span>
          </Link>
        </li>)}</ol></Card>
      </section>}
    </div>}
    <section className="space-y-3" aria-labelledby="home-tools">
      <div className="home-section-heading">
        <h2 id="home-tools" className="home-section-title">Featured utilities</h2>
        <Link href="/tools" className="record-title-link">All tools <Icon name="arrow" size={15} /></Link>
      </div>
      <ToolIndex slugs={["url-cleaner", "bookmark-converter", "timestamp-converter", "ratio-calculator"]} />
    </section>
  </div>;
}

