"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "../../components/ui/button";

export function StaffSubmit({ children, disabled, ...props }: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return <Button {...props} type="submit" disabled={disabled || pending}>{pending ? "Working…" : children}</Button>;
}
