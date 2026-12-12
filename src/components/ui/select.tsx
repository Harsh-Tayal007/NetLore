import type { ComponentProps } from "react";

export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return <select className={`input select ${className}`} {...props} />;
}
