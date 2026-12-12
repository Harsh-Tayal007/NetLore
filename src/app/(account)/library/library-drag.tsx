"use client";

import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor,
  useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../../components/ui/icon";
import { dropLabel, finishPaperDrop, isSourceFolder, resolveLibraryDrop, type CollectionHierarchy, type DragSource, type DropOperation, type DropTarget } from "../../../modules/library/hierarchy";
import type { FolderPaperDrag } from "../../../../vendor/react-bits/folder";

type PaperDrag = (event: FolderPaperDrag, paper?: DragSource) => "reinsert" | void;
const DragScope = createContext<{
  tree: CollectionHierarchy; source: DragSource | null; busy: boolean; paperTarget: string | null; onPaperDrag: PaperDrag;
} | null>(null);
export function useLibraryDrag() {
  const context = useContext(DragScope);
  if (!context) throw new Error("Library drag context is missing.");
  return context;
}

function paperDropTarget(x: number, y: number): { key: string; target: DropTarget } | null {
  const zone = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-library-zone]");
  const kind = zone?.dataset.target;
  const id = zone?.dataset.targetId;
  if (!zone || !kind) return null;
  const key = zone.dataset.libraryZone!;
  if (kind === "root") return { key, target: { kind } };
  if (id && (kind === "inside" || kind === "before" || kind === "after")) return { key, target: { kind, id } };
  return null;
}

const collision: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) {
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((item) => {
      const rect = args.droppableRects.get(item.id);
      return item.data.current?.allowed && rect?.width && rect.height;
    }) });
  }
  const hits = pointerWithin(args);
  const edge = hits.find(({ id }) => {
    const target = args.droppableContainers.find((container) => container.id === id)?.data.current?.target as DropTarget | undefined;
    return target?.kind === "before" || target?.kind === "after";
  });
  return edge ? [edge] : hits;
};

const keyboardCoordinates: KeyboardCoordinateGetter = (event, { context }) => {
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code) || !context.collisionRect) return;
  event.preventDefault();
  const rect = context.collisionRect;
  const horizontal = event.code === "ArrowLeft" || event.code === "ArrowRight";
  const sign = event.code === "ArrowLeft" || event.code === "ArrowUp" ? -1 : 1;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  let closest: { distance: number; x: number; y: number } | undefined;
  for (const item of context.droppableContainers.getEnabled()) {
    if (!item.data.current?.allowed || item.id === context.over?.id) continue;
    const target = context.droppableRects.get(item.id);
    if (!target?.width || !target.height) continue;
    const targetX = target.left + target.width / 2;
    const targetY = target.top + target.height / 2;
    const primary = (horizontal ? targetX - x : targetY - y) * sign;
    if (primary <= 2) continue;
    const cross = Math.abs(horizontal ? targetY - y : targetX - x);
    const distance = primary + cross * 2;
    if (!closest || distance < closest.distance) closest = { distance, x: targetX - rect.width / 2, y: targetY - rect.height / 2 };
  }
  return closest && { x: closest.x, y: closest.y };
};

export function LibraryDrag({ tree, busy, onDrop, onFeedback, onExpand, children }: {
  tree: CollectionHierarchy; busy: boolean; onDrop: (operation: DropOperation) => void;
  onFeedback: (message: string) => void; onExpand: (id: string) => void; children: ReactNode;
}) {
  const id = useId();
  const [source, setSource] = useState<DragSource | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const [paperHover, setPaperHover] = useState<{ key: string; target: DropTarget } | null>(null);
  const [paperSource, setPaperSource] = useState<DragSource | null>(null);
  const paperInHand = useRef<DragSource | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 240, tolerance: 7 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates, scrollBehavior: "auto",
      keyboardCodes: { start: ["Space", "Enter"], end: ["Space", "Enter"], cancel: ["Escape", "Tab"] },
    }),
  );
  const activeSource = paperSource ?? source;
  const activeTarget = paperSource ? paperHover?.target : target;
  const hoverFolder = activeTarget?.kind === "inside" ? activeTarget.id : null;
  const canExpand = Boolean(activeSource && hoverFolder && activeTarget && tree.children(hoverFolder).length && resolveLibraryDrop(tree, activeSource, activeTarget).ok);
  useEffect(() => {
    if (!canExpand || !hoverFolder) return;
    const timer = window.setTimeout(() => onExpand(hoverFolder), 650);
    return () => window.clearTimeout(timer);
  }, [hoverFolder, canExpand, onExpand]);

  function clear() { setSource(null); setTarget(null); }
  function commitDrop(item: DragSource, destination: DropTarget) {
    if (isSourceFolder(item, destination)) return;
    const result = resolveLibraryDrop(tree, item, destination);
    if (result.ok) onDrop(result.operation);
    else onFeedback(result.reason);
  }

  const onPaperDrag: PaperDrag = (event, paper) => {
    if (event.phase === "start" && !busy && !source && paper) {
      paperInHand.current = paper;
      setPaperSource(paper);
    }
    const item = paperInHand.current;
    if (!item) return "reinsert";
    if (event.phase === "start" || event.phase === "move") {
      const hit = paperDropTarget(event.clientX, event.clientY);
      setPaperHover((previous) => previous?.key === hit?.key ? previous : hit);
      return;
    }

    paperInHand.current = null;
    setPaperSource(null);
    setPaperHover(null);
    const cancelled = event.phase === "cancel" || busy;
    const hit = cancelled ? null : paperDropTarget(event.clientX, event.clientY);
    const result = finishPaperDrop(tree, item, hit?.target ?? null, cancelled);
    if (result.kind === "visual") return;
    if (result.kind === "move") onDrop(result.operation);
    if (result.kind === "reject") onFeedback(result.reason);
    return "reinsert";
  };

  return <DragScope value={{ tree, source: activeSource, busy: busy || Boolean(paperSource), paperTarget: paperHover?.key ?? null, onPaperDrag }}>
    <DndContext id={id} sensors={sensors} collisionDetection={collision}
      accessibility={{
        screenReaderInstructions: { draggable: "Press Space to pick up, arrow keys to choose a destination, Space to drop, or Escape to cancel. The action menu also offers a destination picker." },
        announcements: {
          onDragStart({ active }) { return `Picked up ${(active.data.current?.source as DragSource | undefined)?.label ?? "item"}.`; },
          onDragOver({ active, over }) {
            const item = active.data.current?.source as DragSource | undefined;
            const dest = over?.data.current?.target as DropTarget | undefined;
            if (!item || !dest) return "No drop destination.";
            if (isSourceFolder(item, dest)) return "Source collection.";
            const result = resolveLibraryDrop(tree, item, dest);
            return result.ok ? dropLabel(tree, dest) : result.reason;
          },
          onDragEnd({ over }) { return over ? "Drag ended." : "Drag canceled."; },
          onDragCancel() { return "Drag canceled."; },
        },
      }}
      onDragStart={({ active }) => setSource(active.data.current?.source as DragSource | undefined ?? null)}
      onDragOver={({ over }) => setTarget(over?.data.current?.target as DropTarget | undefined ?? null)}
      onDragCancel={clear}
      onDragEnd={({ active, over, activatorEvent, delta }) => {
        clear();
        if (activatorEvent instanceof KeyboardEvent && delta.x === 0 && delta.y === 0) return;
        const item = active.data.current?.source as DragSource | undefined;
        const dest = over?.data.current?.target as DropTarget | undefined;
        if (!item || !dest || busy) return;
        commitDrop(item, dest);
      }}>
      {children}
      <DragOverlay dropAnimation={null} zIndex={80} style={{ pointerEvents: "none" }}>
        {source && <div className="library-drag-preview">
          <Icon name={source.kind === "folder" ? "folder" : "bookmark"} size={17} />
          <div className="min-w-0">
            <span className="block font-medium">{source.label}</span>
            {source.kind === "bookmarks" && <span className="block text-meta text-ink-muted">
              {source.from ? "Move from this folder" : "Add to a folder"}
            </span>}
          </div>
        </div>}
      </DragOverlay>
    </DndContext>
  </DragScope>;
}

export function LibraryDragHandle({ source, className = "" }: { source: DragSource; className?: string }) {
  const id = useId();
  const { busy } = useLibraryDrag();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id, data: { source }, disabled: busy });
  return <button type="button" className={`icon-button library-drag-handle ${className}`} disabled={busy}
    ref={(node) => { setNodeRef(node); setActivatorNodeRef(node); }} title={`Drag ${source.label}`}
    data-dragging={isDragging || undefined} aria-label={`Drag ${source.label}`} {...attributes} {...listeners}>
    <svg viewBox="0 0 16 20" width="16" height="20" fill="currentColor" aria-hidden="true">
      {[5, 10, 15].map((y) => <g key={y}><circle cx={6} cy={y} r="1.15" /><circle cx={10} cy={y} r="1.15" /></g>)}
    </svg>
  </button>;
}

export function LibraryDropZone({ target, className = "", children }: { target: DropTarget; className?: string; children?: ReactNode }) {
  const id = useId();
  const { source, tree, busy, paperTarget } = useLibraryDrag();
  const result = source && !isSourceFolder(source, target) ? resolveLibraryDrop(tree, source, target) : null;
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !source || busy, data: { target, allowed: result?.ok === true } });
  const hovered = isOver || paperTarget === id;
  return <div ref={setNodeRef} className={`library-drop-zone ${className}`} data-library-zone={id} data-target={target.kind}
    data-target-id={target.kind === "root" ? undefined : target.id}
    data-available={result?.ok || undefined} data-drop-state={hovered && result ? (result.ok ? "ready" : "rejected") : undefined}>
    {children}
    {hovered && result && <span className="library-drop-label" aria-hidden="true">
      {result.ok ? dropLabel(tree, target) : result.reason}
    </span>}
  </div>;
}

export function FolderDropZones({ id, children }: { id: string; children: ReactNode }) {
  const { source } = useLibraryDrag();
  return <div className="library-folder-zones">
    <LibraryDropZone target={{ kind: "inside", id }}>{children}</LibraryDropZone>
    {source?.kind === "folder" && <>
      <LibraryDropZone target={{ kind: "before", id }} className="library-drop-edge"><span aria-hidden="true">Before</span></LibraryDropZone>
      <LibraryDropZone target={{ kind: "after", id }} className="library-drop-edge"><span aria-hidden="true">After</span></LibraryDropZone>
    </>}
  </div>;
}
