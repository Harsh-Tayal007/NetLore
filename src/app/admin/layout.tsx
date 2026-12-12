import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { PageHeader } from "../../components/ui/page-header";
import { currentStaff } from "./session";
import { staffGroups } from "./staff-links";
import { StaffWorkspace } from "./staff-navigation";

export const metadata: Metadata = { title: "Staff console | NetLore", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const staff = await currentStaff();
  if (staff.state === "anonymous") redirect("/login");
  if (staff.state === "denied") notFound();
  if (staff.state === "unavailable") return <div className="staff-content">
    <PageHeader title="Staff console" description="Staff access is temporarily unavailable." />
  </div>;
  return <StaffWorkspace groups={staffGroups(staff.role)} role={staff.role}>{children}</StaffWorkspace>;
}
