"use client";

import { createContext } from "react";

export const StaffRailContext = createContext<{
  collapsed: boolean;
  headerControls: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
} | null>(null);
