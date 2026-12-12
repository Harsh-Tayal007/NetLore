import { Children, type CSSProperties, type ReactNode } from "react";

// Adapted from Magic UI Orbiting Circles. See docs/licenses/magic-ui-LICENSE.md.
export function OrbitingCircles({ children, inner = false }: { children: ReactNode; inner?: boolean }) {
  const count = Children.count(children);
  return <div className="orbiting-circles" data-inner={inner || undefined}>
    <svg className="orbit-track" width="100%" height="100%" aria-hidden="true" focusable="false">
      <circle cx="50%" cy="50%" fill="none" />
    </svg>
    {Children.map(children, (child, index) => <span className="orbiting-node" style={{
      "--orbit-angle": `${(360 / count) * index + (inner ? 44 : 20)}deg`,
    } as CSSProperties}>{child}</span>)}
  </div>;
}
