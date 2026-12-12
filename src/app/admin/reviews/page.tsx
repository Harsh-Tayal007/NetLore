import { notFound } from "next/navigation";
import { EmptyState } from "../../../components/ui/empty-state";
import { InfoTip } from "../../../components/ui/info-tip";
import { PageHeader } from "../../../components/ui/page-header";
import { editorialMessage } from "../../../modules/editorial/messages";
import { BatchReviewLink } from "../content-onboarding/review-link";
import { currentStaff } from "../session";
import { canManagePlatform } from "../staff-links";
import { StaffNotice } from "../staff-panels";
import { ReviewQueue, reviewFilter, type ReviewQuery } from "./review-queue";

export default async function Reviews({ searchParams }: { searchParams: Promise<ReviewQuery> }) {
  const staff = await currentStaff();
  if (staff.state !== "ready") return null;
  if (staff.role === "moderator") notFound();
  const params = await searchParams;
  const message = editorialMessage(params.outcome);
  return <div className="space-y-4">
    <PageHeader title="Review queue" info={<InfoTip topic="staff.review-queue" />}
      actions={canManagePlatform(staff.role) && <BatchReviewLink module="resources" />} />
    {message && <StaffNotice announce>{message}</StaffNotice>}
    <div className="staff-review-workspace">
      <ReviewQueue staff={staff} filter={reviewFilter(params)} />
      <div className="staff-review-placeholder"><EmptyState message="Choose a proposal to compare revisions and review its evidence." /></div>
    </div>
  </div>;
}
