"use client";

import { useRef, useState } from "react";
import { ReactFlow, type Edge, type Node, type ReactFlowInstance } from "@xyflow/react";
import "@xyflow/react/style.css";
import { Button } from "../../../components/ui/button";
import { GraphCanvasTools } from "../../../components/ui/graph-canvas-tools";
import { Icon } from "../../../components/ui/icon";
import { reportTargets } from "../../../modules/moderation/input";
import { graphIcons, graphId, graphPositions, type PublicGraph } from "../../../modules/public-graph/model";

export default function GraphCanvas({ data, grouped, selected, center, select }: {
  data: PublicGraph; grouped: boolean; selected: string; center?: string; select: (id: string) => void;
}) {
  const [minimap, setMinimap] = useState(true);
  const flow = useRef<ReactFlowInstance>(null);
  const positions = graphPositions(data.nodes, grouped, center);
  const nodes: Node[] = data.nodes.map((node) => {
    const id = graphId(node);
    return { id, position: positions[id], selected: selected === id,
      ariaLabel: `${reportTargets[node.kind].label}: ${node.title}`,
      className: `orbit-node public-graph-node graph-kind-${node.kind}`,
      data: { label: <><small><Icon name={graphIcons[node.kind]} size={14} />{reportTargets[node.kind].label}</small><span>{node.title}</span></> } };
  });
  const edges: Edge[] = data.edges.map(({ source, target, relation }) => ({
    id: `${source}:${target}:${relation}`, source, target,
    className: selected && (source === selected || target === selected) ? "orbit-edge-active" : undefined,
  }));
  return <div className="min-w-0 space-y-2">
    <div className="flex flex-wrap gap-2">
      <Button onClick={() => { void flow.current?.fitView(); }}>Fit graph</Button>
      <Button disabled={!positions[selected]} onClick={() => { void flow.current?.fitView({ nodes: [{ id: selected }], maxZoom: 1.1 }); }}>Center selection</Button>
      <Button aria-pressed={minimap} onClick={() => setMinimap(!minimap)}>Minimap</Button>
    </div>
    <div className="orbit-canvas public-graph-canvas" aria-label="Interactive public knowledge graph" role="region">
      <ReactFlow nodes={nodes} edges={edges} onInit={(instance) => { flow.current = instance; }}
        onNodeClick={(_event, node) => select(node.id)} onNodesChange={(changes) => {
          const change = changes.getByType("select").find((item) => item.selected);
          if (change) select(change.id);
        }} nodesConnectable={false} nodesDraggable={false} edgesReconnectable={false} edgesFocusable={false}
        deleteKeyCode={null} zoomOnScroll={false} preventScrolling={false} minZoom={0.1} fitView>
        <GraphCanvasTools minimap={minimap} minimapClass="public-graph-minimap" />
      </ReactFlow>
    </div>
  </div>;
}
