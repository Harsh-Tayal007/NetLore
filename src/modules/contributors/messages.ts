import { editorialMessage } from "../editorial/messages";

export function contributorMessage(outcome: unknown, success = "Saved.") {
  if (outcome === "ok") return success;
  if (outcome === "closed") return "Contributor applications are closed.";
  if (outcome === "unchanged") return "This request is already on record.";
  if (outcome === "already_staff") return "This profile already has a staff role.";
  if (outcome === "rate_limited") return "You have reached the submission limit. Try again later.";
  return editorialMessage(outcome);
}
