"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Button } from "../../../components/ui/button";
import { Icon } from "../../../components/ui/icon";
import { reportTargets } from "../../../modules/moderation/input";
import { graphBase, graphHref, graphIcons, graphId, maxGraphBranches, type GraphKey, type GraphRelation, type PublicGraph } from "../../../modules/public-graph/model";
import { searchKinds, type SearchKind } from "../../../modules/search/input";

const GraphCanvas = dynamic(() => import("./graph-canvas"), { ssr: false, loading: () => <p className="orbit-canvas p-3" role="status">Loading graph…</p> });
const narrowScreen = "(width < 40rem)";
function subscribe(notify: () => void) {
  const media = window.matchMedia(narrowScreen);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

const relationLabels: Record<GraphRelation, string> = {
  "fandom-link": "Fandom association", "creator-link": "Creator association", "pack-item": "Starter pack item",
  "pack-fandom": "Fandom starter pack", alternative: "Resource alternative",
};

export function GraphExplorer({ data, branches }: { data: PublicGraph; branches: GraphKey[] }) {
  const narrow = useSyncExternalStore(subscribe, () => window.matchMedia(narrowScreen).matches, () => true);
  const [view, setView] = useState<"list" | "graph">();
  const [layout, setLayout] = useState("radial");
  const [kind, setKind] = useState<SearchKind | "">("");
  const [selected, setSelected] = useState(() => branches[0] ? graphId(branches[0]) : "");
  const list = view ? view === "list" : narrow;
  const nodes = data.nodes.filter((node) => !kind || node.kind === kind);
  const included = new Map(nodes.map((node) => [graphId(node), node]));
  const edges = data.edges.filter((edge) => included.has(edge.source) && included.has(edge.target));
  const active = included.get(selected);
  const expanded = branches.map(graphId);
  const connections = data.edges.filter(({ source, target }) => source === selected || target === selected);
  const allNodes = new Map(data.nodes.map((node) => [graphId(node), node]));

  return <section className="space-y-3" aria-label="Public graph explorer">
    <div className="archive-filterbar glass-filterbar">
      <label>Show node type<select className="input" value={kind} onChange={(event) => setKind(searchKinds.find((type) => type === event.target.value) ?? "")}>
        <option value="">All node types</option>
        {searchKinds.map((type) => <option key={type} value={type}>{reportTargets[type].label}</option>)}
      </select></label>
      {!list && <label>Layout<select className="input" value={layout} onChange={(event) => setLayout(event.target.value)}>
        <option value="radial">Radial</option><option value="grouped">Grouped by type</option>
      </select></label>}
      <Button onClick={() => setView(list ? "graph" : "list")}>{list ? "Show graph" : "Show list"}</Button>
      {branches.length > 0 && <Link className="button" href={graphBase}>Graph overview</Link>}
    </div>
    {branches.length > 1 && <div className="flex flex-wrap items-center gap-2">
      <span className="text-meta text-ink-muted">Expanded clusters</span>
      {branches.slice(1).map((branch) => <Link key={graphId(branch)} className="button button--ghost"
        href={graphHref(branches.filter((key) => graphId(key) !== graphId(branch)))}>
        Collapse {allNodes.get(graphId(branch))?.title ?? "unavailable cluster"}
      </Link>)}
    </div>}
    <p className="text-meta text-ink-muted" role="status">{nodes.length} records and {edges.length} relationships shown.</p>
    <div className="public-graph-grid">
      {!nodes.length ? <p className="orbit-controls">No records of this type in this view.</p> : list
        ? <ul className="record-list orbit-controls" aria-label="Published records in this view">{nodes.map((node) => <li className="record-row" key={graphId(node)}>
          <Button aria-pressed={selected === graphId(node)} onClick={() => setSelected(graphId(node))}>
            <Icon name={graphIcons[node.kind]} size={16} />{node.title}
          </Button>
          <span className="text-meta text-ink-muted">{reportTargets[node.kind].label}</span>
        </li>)}</ul>
        : <GraphCanvas key={layout + kind} data={{ nodes, edges }} grouped={layout === "grouped"} selected={selected}
          center={branches[0] && included.has(expanded[0]) ? expanded[0] : undefined} select={setSelected} />}
      <aside className="orbit-controls space-y-3" aria-label="Selected record details">
        {active ? <>
          <div aria-live="polite">
            <p className="text-meta text-ink-muted">{reportTargets[active.kind].label}</p>
            <h2 className="text-section font-semibold">{active.title}</h2>
            <p>{active.description}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="button" href={reportTargets[active.kind].publicPath + active.slug}>Open record</Link>
            {selected !== expanded[0] && <Link className="button" href={graphHref([active])}>Focus cluster</Link>}
            {!!branches.length && !expanded.includes(selected) && branches.length < maxGraphBranches &&
              <Link className="button" href={graphHref([...branches, active])}>Expand cluster</Link>}
          </div>
          {connections.length > 0 && <>
            <h3 className="font-semibold">Editorial relationships in this view</h3>
            <ul className="record-list">{connections.map((edge) => {
              const peer = allNodes.get(edge.source === selected ? edge.target : edge.source);
              return peer && <li key={`${edge.source}:${edge.target}:${edge.relation}`}>
                <Link className="record-title-link" href={graphHref([peer])}>{peer.title}</Link>
                <span className="block text-meta text-ink-muted">{relationLabels[edge.relation]}</span>
              </li>;
            })}</ul>
          </>}
          {connections.length === 0 && <p className="text-meta text-ink-muted">No editorial relationships shown for this record.</p>}
        </> : <p>Select a record to see its details and explore its cluster.</p>}
      </aside>
    </div>
    <p className="text-meta text-ink-muted">The overview samples up to four records per type. A focused view shows up to twelve direct neighbors per cluster, with up to three expanded clusters.</p>
  </section>;
}
