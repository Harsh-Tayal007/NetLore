import type { JSX as ReactJSX } from "react";

// dnd-kit core 6.3.1 declares these two types under the pre-React-19 global name.
declare global {
  namespace JSX {
    type Element = ReactJSX.Element;
    type IntrinsicElements = ReactJSX.IntrinsicElements;
  }
}
