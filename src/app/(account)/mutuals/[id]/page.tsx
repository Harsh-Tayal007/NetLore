import type { ReactNode } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Button } from "../../../../components/ui/button";
import { Card } from "../../../../components/ui/card";
import { Disclosure } from "../../../../components/ui/disclosure";
import { PageHeader } from "../../../../components/ui/page-header";
import { SectionHeader } from "../../../../components/ui/section-header";
import { SpotlightCard } from "../../../../components/ui/spotlight-card";
import { currentWatcher } from "../../../../modules/directory/watch-session";
import { mutualId, relationshipLabels } from "../../../../modules/mutuals/input";
import { mutualOptions, readMutual, readMutualHistory } from "../../../../modules/mutuals/repository";
import { changeMutual } from "../../../mutual-actions";
import { MutualAccountFields, MutualBack, MutualOutcome, MutualPrivacy, platformLabels } from "../workspace";
import { MutualRecordPicker } from "../record-picker";
import { MemoryTimeline } from "./memory-timeline";
import { ContactReminders } from "./contact-reminders";
import { readContactReminders } from "../../../../modules/mutuals/reminders";

type Kind = "circle" | "fandom" | "tag" | "bookmark" | "creator";

function Hidden({ fields }: { fields: Record<string,string> }) {
  return Object.entries(fields).map(([key, value]) => <input type="hidden" name={key} value={value} key={key} />);
}

function References({ contact, title, kind, rows }: {
  contact: string; title: string; kind: Kind; rows: { id: string; content: ReactNode }[];
}) {
  return <Card as="section" className="space-y-2" id={kind}>
    <SectionHeader title={title} />
    {rows.length ? <ul className="record-list">{rows.map(({ id, content }) => <li key={id} className="record-row">
      <div className="wrap-anywhere">{content}</div>
      <form action={changeMutual}>
        <Hidden fields={{ id: contact, operation: "detach", kind, target: id }} />
        <Button kind="ghost" type="submit" aria-label={"Remove " + kind + " reference"}>Remove</Button>
      </form>
    </li>)}</ul> : <p className="text-meta text-ink-muted">None attached.</p>}
  </Card>;
}

export default async function MutualDetail({ params, searchParams }: PageProps<"/mutuals/[id]">) {
  const viewer = await currentWatcher();
  if (!viewer) redirect("/login");
  const id = mutualId.safeParse((await params).id).data;
  if (!id) notFound();
  const query = await searchParams;
  const data = await readMutual(viewer.db, viewer.userId, id);
  if (!data) notFound();
  const memoryAfter = mutualId.safeParse(query.memoryAfter).data;
  const [options, memory, reminders] = await Promise.all([
    mutualOptions(viewer.db, viewer.userId, "").catch(() => null),
    readMutualHistory(viewer.db, viewer.userId, id, memoryAfter),
    readContactReminders(viewer.db, viewer.userId, id),
  ]);
  const { contact } = data;
  const name = contact.nickname || contact.display_name || "Contact";
  const firstLetter = [...name][0];
  const facts = [
    ["Known display name", contact.nickname ? contact.display_name : null], ["Recognition cue", contact.recognition],
    ["Avatar description", contact.avatar_description], ["Private notes", contact.notes], ["Why you followed", contact.follow_reason], ["How you found them", contact.discovery],
    ["First followed", contact.followed_on], ["Mutual since", contact.mutual_since],
  ];

  return <article className="space-y-4">
    <MutualBack />
    <nav className="archive-filterbar" aria-label="Contact sections">
      {Object.entries({ overview: "Overview", memory: "Memory timeline", accounts: "Accounts", circle: "Circles", bookmark: "Bookmarks", fandom: "Fandoms", reminders: "Reminders" })
        .map(([section, label]) => <a key={section} className="button button--ghost" href={"#" + section}>{label}</a>)}
    </nav>
    <MutualOutcome outcome={query.outcome} />
    <SpotlightCard as="section" className="space-y-3" id="overview">
      <div className="grid size-12 place-items-center rounded-md bg-accent-tint text-accent font-semibold" aria-hidden="true">{firstLetter}</div>
      <PageHeader title={name} description={relationshipLabels[contact.relationship] + (contact.favorite ? " · Favorite" : "")}
        actions={<><Link className="button" href={"/mutuals/" + id + "/edit"}>Edit contact</Link>
          <Link className="button" href={"/mutuals/orbit?focus=" + id}>View in My Orbit</Link></>} />
      <MutualPrivacy />
      <form action={changeMutual}>
        <Hidden fields={{ id, operation: contact.archived_at ? "restore" : "archive" }} />
        <Button type="submit" kind="ghost">{contact.archived_at ? "Restore contact" : "Archive contact"}</Button>
      </form>
      <dl className="grid gap-3 sm:grid-cols-2">{facts.map(([label, value]) => value && <div key={label}>
        <dt className="font-semibold">{label}</dt><dd className="whitespace-pre-wrap wrap-anywhere">{value}</dd>
      </div>)}</dl>
    </SpotlightCard>

    <MemoryTimeline contact={id} identity={name} currentHandle={data.accounts[0]?.handle} items={memory} bookmarks={data.bookmarks} after={memoryAfter} />
    <Card as="section" className="space-y-3" id="accounts">
      <SectionHeader title="Public account references" />
      <p className="text-meta text-ink-muted">Record accounts you know. NetLore never checks profiles or fetches avatars.</p>
      {data.accounts.length ? <ul className="record-list">{data.accounts.map((account) => <li className="space-y-2 border-t border-rule py-3" key={account.id}>
        <p className="text-meta text-ink-muted">{platformLabels[account.platform]}{account.is_primary && " · Primary"}{account.label && " · " + account.label}</p>
        {account.url ? <a className="record-title-link wrap-anywhere" href={account.url} rel="noreferrer">{account.handle ?? account.url}</a>
          : <p>{account.handle}</p>}
        <Disclosure label="Edit account reference">
          <form className="space-y-2" action={changeMutual}>
            <Hidden fields={{ id, target: account.id, operation: "account" }} />
            <MutualAccountFields account={account} />
            <Button type="submit">Save account</Button>
          </form>
        </Disclosure>
        <form action={changeMutual}>
          <Hidden fields={{ id, target: account.id, operation: "remove_account" }} />
          <Button type="submit" kind="ghost">Remove account reference</Button>
        </form>
      </li>)}</ul> : <p className="text-meta text-ink-muted">No accounts recorded.</p>}
      <Disclosure label="Add account">
        <form className="space-y-2" action={changeMutual}>
          <Hidden fields={{ id, operation: "account" }} />
          <MutualAccountFields />
          <Button type="submit">Add account</Button>
        </form>
      </Disclosure>
    </Card>

    <div className="grid gap-3 sm:grid-cols-2">
      <References contact={id} title="Circles" kind="circle" rows={data.circles.map((circle) => ({
        id: circle.id, content: <Link className="record-title-link" href={"/mutuals?circle=" + circle.id}>{circle.name}</Link>,
      }))} />
      <References contact={id} title="Personal tags" kind="tag" rows={data.tags.map((tag) => ({ id: tag.id, content: tag.name }))} />
      <References contact={id} title="Fandoms" kind="fandom" rows={data.fandoms.map((row) => ({
        id: row.fandom_id, content: row.slug ? <Link className="record-title-link" href={"/fandoms/" + row.slug}>{row.title}</Link> : "Unavailable fandom",
      }))} />
      <References contact={id} title="Public creator reference" kind="creator" rows={contact.creator_slug ? [{
        id: contact.creator_slug, content: data.creator ? <Link className="record-title-link" href={"/creators/" + data.creator.slug}>{data.creator.title}</Link> : "Unavailable creator",
      }] : []} />
      <References contact={id} title="Library bookmarks" kind="bookmark" rows={data.bookmarks.map((row) => ({
        id: row.id, content: <a className="record-title-link" href={row.original_url} rel="noreferrer">{row.title ?? row.original_url}</a>,
      }))} />
    </div>

    <Card as="section" className="space-y-3">
      <SectionHeader title="Attach a record" />
      <MutualRecordPicker id={id} initial={options} excluded={{
        circle: data.circles.map(({ id }) => id), fandom: data.fandoms.flatMap(({ slug }) => slug ? [slug] : []),
        creator: contact.creator_slug ? [contact.creator_slug] : [], bookmark: data.bookmarks.map(({ id }) => id),
      }} />
      <form className="archive-filterbar" action={changeMutual}>
        <Hidden fields={{ id, kind: "tag", operation: "attach" }} />
        <label>Personal tag<input className="input" name="target" maxLength={120} required /></label>
        <Button type="submit">Add tag</Button>
      </form>
    </Card>

    <ContactReminders contact={id} items={reminders} archived={Boolean(contact.archived_at)} />
    <Disclosure label="Delete contact">
      <form className="space-y-2" action={changeMutual}>
        <Hidden fields={{ id, operation: "delete" }} />
        <p>This removes the contact and its private associations. Your Library bookmarks and circles remain.</p>
        <Button type="submit" kind="danger">Confirm contact deletion</Button>
      </form>
    </Disclosure>
  </article>;
}

