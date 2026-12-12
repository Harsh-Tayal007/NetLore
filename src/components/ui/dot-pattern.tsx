import { useId } from "react";

// Adapted from Magic UI Dot Pattern. See docs/licenses/magic-ui-LICENSE.md.
export function DotPattern() {
  const id = useId();

  return <svg className="dot-pattern" aria-hidden="true" focusable="false">
    <defs>
      <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="1" fill="currentColor" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>;
}
