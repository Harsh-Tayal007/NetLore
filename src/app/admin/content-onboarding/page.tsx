import { redirect } from "next/navigation";

export default async function PreviousContentOnboarding({ searchParams }: PageProps<"/admin/content-onboarding">) {
  const input = await searchParams;
  const params = new URLSearchParams();
  for (const key of ["module", "q", "page", "batch"] as const) {
    if (typeof input[key] === "string") params.set(key, input[key]);
  }
  params.set("view", input.view === "review" ? "review" : "import");
  redirect("/admin/content?" + params);
}
