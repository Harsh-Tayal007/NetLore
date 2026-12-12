"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { topicFor, type TopicKey } from "../../content/docs";
import { Icon } from "./icon";

function placeNearTrigger(panel: HTMLDivElement, trigger: HTMLButtonElement) {
  const gap = 6;
  const inset = 12;
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft ?? 0;
  const top = viewport?.offsetTop ?? 0;
  const right = left + (viewport?.width ?? window.innerWidth);
  const bottom = top + (viewport?.height ?? window.innerHeight);
  const button = trigger.getBoundingClientRect();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.max(1, Math.min(23 * rem, right - left - 2 * inset));
  panel.style.setProperty("--help-width", `${width}px`);
  const above = button.top - top - inset - gap;
  const below = bottom - button.bottom - inset - gap;
  const fitBelow = below >= panel.scrollHeight || below >= above;
  const room = Math.max(1, fitBelow ? below : above);
  const height = Math.min(panel.scrollHeight + 2, room);
  const x = Math.max(left + inset, Math.min(button.left, right - width - inset));
  const y = Math.max(top + inset, Math.min(fitBelow ? button.bottom + gap : button.top - gap - height, bottom - inset - height));
  panel.style.setProperty("--help-x", `${x}px`);
  panel.style.setProperty("--help-y", `${y}px`);
  panel.style.setProperty("--help-room", `${room}px`);
}

export function InfoTip({ topic, label }: { topic: TopicKey; label?: string }) {
  const doc = topicFor(topic);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pinned = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!expanded) return;
    const viewport = window.visualViewport;
    let frame = 0;
    function measure() {
      if (panel.current && trigger.current) placeNearTrigger(panel.current, trigger.current);
    }
    function queue() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    }
    measure();
    document.addEventListener("scroll", queue, { capture: true, passive: true });
    window.addEventListener("resize", queue);
    viewport?.addEventListener("resize", queue);
    viewport?.addEventListener("scroll", queue);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("scroll", queue, true);
      window.removeEventListener("resize", queue);
      viewport?.removeEventListener("resize", queue);
      viewport?.removeEventListener("scroll", queue);
    };
  }, [expanded]);

  function show(keepOpen: boolean) {
    const content = panel.current;
    const source = trigger.current;
    if (!content || !source) return;
    if (typeof content.showPopover !== "function") {
      if (keepOpen) window.location.assign(doc.href);
      return;
    }
    pinned.current = keepOpen;
    if (!content.matches(":popover-open")) content.showPopover({ source });
    placeNearTrigger(content, source);
    if (keepOpen) content.focus({ preventScroll: true });
  }

  function schedule(open: boolean) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const content = panel.current;
      if (pinned.current || !content) return;
      if (open) show(false);
      else if (!content.contains(document.activeElement)) content.hidePopover?.();
    }, 150);
  }

  return <>
    <button ref={trigger} type="button" className="info-button" popoverTarget={id} aria-label={`About ${label ?? doc.title}`}
      aria-haspopup="dialog" aria-expanded={expanded}
      onPointerEnter={(event) => { if (event.pointerType === "mouse") schedule(true); }}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") schedule(false); }}
      onClick={(event) => {
        event.preventDefault();
        clearTimeout(timer.current);
        const content = panel.current;
        if (!content) return;
        if (pinned.current && content.matches(":popover-open")) {
          content.hidePopover();
        } else {
          show(true);
        }
      }}>
      <Icon name="info" size={16} />
    </button>
    <div ref={panel} id={id} popover="auto" role="dialog" tabIndex={-1}
      aria-labelledby={`${id}-title`} aria-describedby={`${id}-summary`} className="info-popover" data-tone={doc.tone ?? "info"}
      onBeforeToggle={(event) => {
        if (event.newState === "closed") {
          clearTimeout(timer.current);
          pinned.current = false;
        }
      }}
      onToggle={(event) => setExpanded(event.currentTarget.matches(":popover-open"))}
      onFocus={() => clearTimeout(timer.current)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) schedule(false);
      }}
      onPointerEnter={() => clearTimeout(timer.current)}
      onPointerLeave={(event) => { if (event.pointerType === "mouse") schedule(false); }}>
      <p id={`${id}-title`} className="info-popover-title">{doc.title}</p>
      <p id={`${id}-summary`}>{doc.summary}</p>
      {doc.body[0] && doc.body[0] !== doc.summary && <p className="line-clamp-3 text-meta text-ink-muted">{doc.body[0]}</p>}
      {doc.formulas && <code className="info-popover-formula">{doc.formulas[0].detail}</code>}
      {doc.example && <p className="line-clamp-2 text-meta text-ink-muted">{doc.example}</p>}
      {doc.limits && <p className="line-clamp-2 text-meta text-ink-muted">{doc.limits[0]}</p>}
      <Link href={doc.href} scroll={false} className="button button--ghost info-popover-link" onNavigate={() => panel.current?.hidePopover?.()}>
        How this works
      </Link>
    </div>
  </>;
}
