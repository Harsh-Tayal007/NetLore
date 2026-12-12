"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { ReactFlow, type Node } from "@xyflow/react";
import "@xyflow/react/style.css";
import { Button } from "../../../../components/ui/button";
import { GraphCanvasTools } from "../../../../components/ui/graph-canvas-tools";
import type { OrbitGraph, OrbitKind, OrbitNode } from "../../../../modules/mutuals/orbit";
import { selectOrbitBookmark, selectOrbitContact } from "../../../mutual-actions";

const labels: Record<OrbitKind,string> = {
  owner: "Owner", contact: "Contact", account: "Account", circle: "Circle", fandom: "Fandom", tag: "Personal tag",
  bookmark: "Bookmark", creator: "Public creator", memory: "Observation",
};
const views = { orbit: null, fandoms: "fandom", circles: "circle", discovery: "bookmark", interests: "tag", memory: "memory" } as const;
const viewLabels = { orbit: "My Orbit", fandoms: "Fandom map", circles: "Circles", discovery: "Discovery map",
  interests: "Interest map", memory: "Memory map" };
const relationLabels = { unknown: "Unknown", following: "Following", mutual: "Mutual", former: "Former mutual" };
type Position = Node["position"];

function positions(nodes: OrbitNode[], grouped: boolean) {
  const result = new Map<string, Position>([["owner",{ x:0,y:0 }]]);
  const leaves = nodes.filter(({kind})=>kind!=="owner");
  const contacts = leaves.filter(({kind})=>kind==="contact");
  const references = leaves.filter(({kind})=>kind!=="contact");
  if (grouped) {
    Object.keys(labels).slice(1).forEach((kind,column) => leaves.filter((row)=>row.kind===kind).forEach((row,index) =>
      result.set(row.id, { x:(column+1)*225, y:index*78 })));
  } else {
    [contacts,references].forEach((ring,index) => ring.forEach((row,i) => {
      const offset = i*2*Math.PI/Math.max(1,ring.length);
      const radius = Math.max(index ? 740 : 320,ring.length*(index ? 26 : 32));
      result.set(row.id,{x: Math.cos(offset)*radius,y: Math.sin(offset)*radius});
    }));
  }
  return result;
}

export default function OrbitWorkspace({ data, focus }: { data: OrbitGraph; focus?: string }) {
  const [mode,setMode] = useState<keyof typeof views>("orbit");
  const [grouped,setGrouped] = useState(false);
  const [list,setList] = useState(false);
  const [selected,setSelected] = useState("");
  const [platform,setPlatform] = useState("");
  const [reference,setReference] = useState("");
  const [status,setStatus] = useState("");
  const [type,setType] = useState("");
  const [needle,setNeedle] = useState("");
  const [focusOnly,setFocusOnly] = useState(false);
  const [positionsOverride,setPositionsOverride] = useState<Record<string,Position>>({});
  const [collapsed,setCollapsed] = useState<string[]>([]);
  const [details,setDetails] = useState<Awaited<ReturnType<typeof selectOrbitContact>>>(null);
  const [savedLink,setSavedLink] = useState<Awaited<ReturnType<typeof selectOrbitBookmark>>>(null);
  const [pending,startTransition] = useTransition();
  const latest = useRef("");
  const graph = useRef<{ fit: () => void; center: (point: Position) => void } | null>(null);
  const region = useRef<HTMLDivElement>(null);
  const placement = positions(data.nodes,grouped);
  const modeKind = views[mode];
  const permittedContacts = new Set(data.nodes.filter((node) => node.kind==="contact"
    && (!platform || data.edges.some((edge)=>edge.source===node.id && data.nodes.find((candidate)=>candidate.id===edge.target)?.platform===platform))
    && (!reference || data.edges.some((edge)=>edge.source===node.id && edge.target===reference))
    && (!status || node.status===status)).map(({id})=>id));
  const visible = new Set<string>(["owner"]);
  for (const edge of data.edges) {
    if (!permittedContacts.has(edge.source)) continue;
    if (modeKind && edge.kind !== modeKind) continue;
    visible.add(edge.source);
    visible.add(edge.target);
  }
  if (!modeKind) for (const contact of permittedContacts) visible.add(contact);
  const nearby = new Set([selected,...data.edges.filter((edge)=>edge.source===selected || edge.target===selected).flatMap((edge)=>[edge.source,edge.target])]);
  const shown = data.nodes.filter((node) => visible.has(node.id) && (!type || ["owner","contact",type].includes(node.kind))
    && (!grouped || !collapsed.includes(node.kind))
    && (!focusOnly || nearby.has(node.id)));
  const included = new Set(shown.map(({id})=>id));
  const active = data.nodes.find(({id})=>id===selected);
  const matching = shown.filter((node)=>node.kind!=="owner" && node.label.normalize("NFC").toLowerCase().includes(needle.trim().normalize("NFC").toLowerCase()));

  function select(id: string, center = false) {
    const node = data.nodes.find((row)=>row.id===id);
    if (!node) return;
    latest.current = id;
    setSelected(id);
    setDetails(null);
    setSavedLink(null);
    if (center) {
      const point = positionsOverride[id] ?? placement.get(id);
      if (point) graph.current?.center(point);
    }
    if (node.contact) startTransition(async () => {
      const result = await selectOrbitContact(node.contact!);
      if (latest.current===id) setDetails(result);
    });
    if (node.kind === "bookmark") startTransition(async () => {
      const result = await selectOrbitBookmark(node.id.slice("bookmark:".length));
      if (latest.current===id) setSavedLink(result);
    });
  }

  return <div className="orbit-workspace space-y-3" ref={region}>
    <div className="archive-filterbar orbit-controls">
      <label>Map<select className="input" value={mode} onChange={(event)=>setMode(event.target.value as keyof typeof views)}>
        {Object.entries(viewLabels).map(([key,title])=><option value={key} key={key}>{title}</option>)}
      </select></label>
      <Button aria-pressed={grouped} onClick={()=>{setGrouped(!grouped);setPositionsOverride({});}}>Grouped</Button>
      <Button aria-pressed={list} onClick={()=>setList(!list)}>{list ? "Show graph" : "Show list"}</Button>
      {focus && <Link className="button" href="/mutuals/orbit">All contacts</Link>}
      {selected && <Button aria-pressed={focusOnly} onClick={()=>setFocusOnly(!focusOnly)}>Focus selection</Button>}
    </div>
    <details className="orbit-controls space-y-2">
      <summary className="cursor-pointer">Search and filters</summary>
      <div className="archive-filterbar">
        <form className="archive-filterbar" onSubmit={(event)=>{event.preventDefault(); if(matching[0]) select(matching[0].id,true);}}>
          <label>Find node<input type="search" className="input" value={needle} onChange={(event)=>setNeedle(event.target.value)} /></label>
          <Button type="submit" disabled={!matching.length}>Focus match</Button>
        </form>
        <label>Platform<select className="input" value={platform} onChange={(event)=>setPlatform(event.target.value)}>
          <option value="">All</option>{[...new Set(data.nodes.flatMap((row)=>row.platform?[row.platform]:[]))].map((value)=><option key={value}>{value}</option>)}
        </select></label>
        <label>Circle or fandom<select className="input" value={reference} onChange={(event)=>setReference(event.target.value)}>
          <option value="">All</option>{data.nodes.filter((node)=>node.kind==="circle"||node.kind==="fandom").map((node)=><option key={node.id} value={node.id}>{node.label}</option>)}
        </select></label>
        <label>Relationship<select className="input" value={status} onChange={(event)=>setStatus(event.target.value)}>
          <option value="">All</option>{Object.entries(relationLabels).map(([v,l])=><option value={v} key={v}>{l}</option>)}
        </select></label>
        <label>Node type<select className="input" value={type} onChange={(event)=>setType(event.target.value)}>
          <option value="">All</option>{Object.entries(labels).slice(2).map(([v,l])=><option value={v} key={v}>{l}</option>)}
        </select></label>
      </div>
    </details>
    {grouped && <details className="orbit-controls">
      <summary>Reference groups</summary>
      <div className="flex flex-wrap gap-2">{Object.entries(labels).slice(2).map(([kind,label])=>
        <Button key={kind} aria-pressed={!collapsed.includes(kind)} onClick={()=>setCollapsed((prev)=>prev.includes(kind)
          ? prev.filter((value)=>value!==kind) : [...prev,kind])}>{label}</Button>)}</div>
    </details>}
    {data.truncated && <p className="text-meta text-ink-muted">Showing a bounded set of recent contacts and references. Open a contact’s map for its direct links.</p>}
    {data.nodes.length <= 1 && <p>Save a contact in Mutuals to start your map.</p>}
    {list ? <ul className="record-list">{(needle.trim()?matching:shown).map((node)=><li className="record-row" key={node.id}>
      <Button onClick={()=>select(node.id)}>{node.label}</Button><span>{labels[node.kind]}</span>
    </li>)}</ul> : <div className="orbit-canvas" aria-label="Interactive Mutuals graph">
      <ReactFlow
        key={String(grouped)}
        nodes={shown.map((node)=>({ id:node.id, position:positionsOverride[node.id] ?? placement.get(node.id) ?? {x:0,y:0},
          data:{label:<span><small>{labels[node.kind]}</small><span>{node.label}</span></span>},
          className:"orbit-node orbit-node--"+node.kind, selected:selected===node.id }))}
        edges={data.edges.filter((edge)=>included.has(edge.source)&&included.has(edge.target))
          .map((edge)=>({...edge,className:selected===edge.source||selected===edge.target?"orbit-edge-active":undefined}))}
        onInit={(instance)=>{graph.current={
          fit: () => { void instance.fitView(); },
          center: ({x,y}) => { void instance.setCenter(x+65,y+24,{ zoom: 1, duration: 0 }); },
        };}}
        onNodeClick={(_event,node)=>select(node.id)}
        onNodeDragStop={(_event,node)=>setPositionsOverride((previous)=>({...previous,[node.id]:node.position}))}
        nodesConnectable={false} edgesReconnectable={false} zoomOnScroll={false} preventScrolling={false} fitView>
        <GraphCanvasTools />
      </ReactFlow>
      <div className="orbit-canvas-buttons flex gap-2">
        <Button onClick={()=>graph.current?.fit()}>Fit</Button>
        <Button onClick={()=>{setPositionsOverride({});requestAnimationFrame(()=>graph.current?.fit());}}>Reset</Button>
        <Button onClick={()=>{if(document.fullscreenElement) void document.exitFullscreen(); else void region.current?.requestFullscreen?.();}}>Fullscreen</Button>
      </div>
    </div>}
    <details className="orbit-controls"><summary>Legend</summary><p>{Object.values(labels).join(" · ")}</p>
      <p>Connections show saved contacts and their recorded references.</p>
    </details>
    {active && <aside className="orbit-controls space-y-2" aria-label="Selected node details">
      <h2 className="text-section font-display font-semibold">{active.label}</h2><p>{labels[active.kind]}</p>
      {pending && <p role="status">Loading details…</p>}
      {details && <>
        {details.recognition && <p>{details.recognition}</p>}
        {details.notes && <p className="whitespace-pre-wrap">{details.notes}</p>}
        {details.accounts.length > 0 && <p>Accounts: {details.accounts.join(" · ")}</p>}
        {details.history.length > 0 && <p>Previously recorded: {details.history.join(" · ")}</p>}
        {details.circles.length > 0 && <p>Circles: {details.circles.join(" · ")}</p>}
        {details.fandoms.length > 0 && <p>Fandoms: {details.fandoms.join(" · ")}</p>}
        {details.bookmarks.length > 0 && <p>Bookmarks: {details.bookmarks.join(" · ")}</p>}
      </>}
      {savedLink && <>
        <a className="record-title-link wrap-anywhere" href={savedLink.original_url} rel="noreferrer">{savedLink.title ?? savedLink.original_url}</a>
        {savedLink.note && <p className="whitespace-pre-wrap">{savedLink.note}</p>}
      </>}
      {!active.contact && active.kind !== "owner" && <ul className="record-list">{data.edges.filter((row)=>row.target===active.id)
        .flatMap((row)=>data.nodes.filter((node)=>node.id===row.source && node.contact))
        .map((node)=><li key={node.id}><Link className="record-title-link" href={"/mutuals/" + node.contact}>{node.label}</Link></li>)}</ul>}
      {active.contact && <div className="flex flex-wrap gap-2"><Link className="button" href={"/mutuals/" + active.contact}>Open contact</Link>
        <Link className="button" href={"/mutuals/orbit?focus=" + active.contact}>Expand this contact</Link></div>}
    </aside>}
  </div>;
}
