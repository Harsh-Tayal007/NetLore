import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { ProposalStepAction } from "../src/app/(public)/discover/submit/proposal-form";

vi.mock("../src/app/(public)/editorial-actions", () => ({ submitProposal: vi.fn() }));

test("Continue cancels native activation before changing steps and never becomes the submit button", () => {
  const submit = ProposalStepAction({ step: 2, pending: false, move: vi.fn() });
  expect(renderToStaticMarkup(submit)).toContain('type="submit">Submit for review');
  for (const step of [0, 1]) {
    const click = new Event("click", { cancelable: true });
    const move = vi.fn(() => expect(click.defaultPrevented).toBe(true));
    const next = ProposalStepAction({ step, pending: false, move });
    expect(renderToStaticMarkup(next)).toContain('type="button">Continue');
    expect(next.key).not.toBe(submit.key);
    next.props.onClick(click);
    expect(move).toHaveBeenCalledExactlyOnceWith(step + 1);
  }
});
