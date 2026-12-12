"use client";

import { useEffect, useState } from "react";

export function RewindYearRail({ years }: { years: string[] }) {
  const [active,setActive] = useState(years[0]);
  useEffect(() => {
    const headings = years.map((year) => document.getElementById(`rewind-${year}`));
    let frame = 0;
    function update() {
      frame = 0;
      let next = years[0];
      for (const [index,heading] of headings.entries()) {
        if (heading && heading.getBoundingClientRect().top <= 150) next = years[index];
      }
      setActive(next);
    }
    function queue() { if (!frame) frame = window.requestAnimationFrame(update); }
    queue();
    window.addEventListener("scroll",queue,{ passive:true });
    window.addEventListener("resize",queue);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll",queue);
      window.removeEventListener("resize",queue);
    };
  },[years]);

  return <nav className="rewind-years glass-tile" aria-label="Jump to a year">
    <p className="font-semibold">Years on this page</p>
    <ul>{years.map((year) => <li key={year}><a className="chip" href={`#rewind-${year}`}
      onClick={() => setActive(year)} aria-current={active === year ? "location" : undefined}>{year}</a></li>)}</ul>
  </nav>;
}
