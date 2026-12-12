"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Disclosure } from "../../../components/ui/disclosure";
import { activeSection, articleTop, readArticleAnchor } from "./article-position";

export function ArticleContents({ path, items }: { path: string; items: { id: string; title: string }[] }) {
  const [active, setActive] = useState<string | undefined>(items[0]?.id);
  const [progress, setProgress] = useState(0);
  const reselect = useRef<() => void>(undefined);

  useEffect(() => {
    const article = document.getElementById("handbook-article");
    const ids = items.map(({ id }) => id);
    const sections = ids.flatMap((id) => {
      const node = document.getElementById(id);
      return article?.contains(node) && node ? [node] : [];
    });
    if (!article || sections.length === 0) return;
    const articleBounds = () => article.getBoundingClientRect();

    let line = 0;
    let observer: IntersectionObserver | undefined;
    let scrollFrame = 0;
    let anchorFrame = 0;
    let atEnd = false;
    let highlightTimer: ReturnType<typeof setTimeout>;
    let highlighted: HTMLElement | undefined;

    function updateActive() {
      setActive(activeSection(sections.map((node) => ({ id: node.id, top: node.getBoundingClientRect().top })), line + 2, atEnd));
    }

    function measureProgress() {
      const bounds = articleBounds();
      const travel = Math.max(1, bounds.height - (window.innerHeight - line));
      setProgress(Math.round(Math.min(1, Math.max(0, (line - bounds.top) / travel)) * 100));
      const reachedEnd = window.scrollY > 0 && bounds.bottom <= window.innerHeight
        && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      if (!observer || reachedEnd !== atEnd) {
        atEnd = reachedEnd;
        updateActive();
      }
    }

    function refreshObserver() {
      const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      line = Math.min(Math.round(padding), window.innerHeight - 1);
      observer?.disconnect();
      if (typeof IntersectionObserver !== "undefined") {
        const below = Math.max(0, window.innerHeight - line - 2);
        observer = new IntersectionObserver(updateActive, { rootMargin: `-${line}px 0px -${below}px 0px` });
        for (const section of sections) observer.observe(section);
      }
      measureProgress();
      updateActive();
    }

    function onScroll() {
      cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(measureProgress);
    }

    function followAnchor(smooth: boolean) {
      cancelAnimationFrame(anchorFrame);
      anchorFrame = requestAnimationFrame(() => {
        if (window.location.pathname.replace(/\/$/, "") !== path) return;
        const id = readArticleAnchor(window.location.hash, ids);
        if (!id) return;
        const target = id === articleTop ? document.getElementById(articleTop) : sections.find((node) => node.id === id);
        if (!target) return;
        clearTimeout(highlightTimer);
        highlighted?.removeAttribute("data-highlighted");
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ block: "start", behavior: smooth && !reduceMotion ? "smooth" : "instant" });
        target.focus({ preventScroll: true });
        if (id !== articleTop) {
          setActive(id);
          highlighted = target;
          target.setAttribute("data-highlighted", "");
          highlightTimer = setTimeout(() => target.removeAttribute("data-highlighted"), 1800);
        }
      });
    }

    const onHash = () => followAnchor(false);
    reselect.current = () => followAnchor(true);
    refreshObserver();
    followAnchor(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", refreshObserver);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(scrollFrame);
      cancelAnimationFrame(anchorFrame);
      clearTimeout(highlightTimer);
      highlighted?.removeAttribute("data-highlighted");
      reselect.current = undefined;
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", refreshObserver);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onHash);
    };
  }, [items, path]);

  function select(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!reselect.current) return;
    event.preventDefault();
    const hash = event.currentTarget.hash;
    event.currentTarget.closest("details")?.removeAttribute("open");
    if (window.location.hash !== hash) window.history.pushState(null, "", hash);
    reselect.current();
  }

  const links = <ol className="doc-contents-list">{items.map(({ id, title }, index) => <li key={id}>
    <a href={`#${id}`} onClick={select} aria-current={id === active ? "location" : undefined} className="doc-contents-link">
      <span aria-hidden="true" className="doc-section-number">{String(index + 1).padStart(2, "0")}</span>
      {title}
    </a>
  </li>)}</ol>;
  return <nav className="handbook-contents" aria-label="On this page">
    <div className="doc-contents-compact"><Disclosure label="On this page">{links}</Disclosure></div>
    <div className="doc-contents-rail">
      <p className="doc-nav-label">On this page</p>
      <progress aria-label="Article reading progress" value={progress} max={100} />
      {links}
      <a href={`#${articleTop}`} onClick={select} className="doc-module-link">Back to top</a>
    </div>
  </nav>;
}
