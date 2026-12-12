import { afterEach, expect, test, vi } from "vitest";
import { desktopMenuHover } from "../src/components/desktop-menu-hover";

afterEach(() => vi.useRealTimers());

test("hover uses a shared position, waits before opening, and allows travel across the gap", () => {
  vi.useFakeTimers();
  const change = vi.fn();
  const menu = desktopMenuHover(change);
  menu.enter("Discover");
  vi.advanceTimersByTime(119);
  expect(change).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(menu.current()).toEqual({ group: "Discover", fromHover: true });
  menu.leave();
  vi.advanceTimersByTime(180);
  menu.cancel();
  vi.advanceTimersByTime(100);
  expect(change).toHaveBeenCalledTimes(1);
  menu.leave();
  menu.enter("Archive");
  vi.advanceTimersByTime(120);
  menu.dismiss("Discover");
  expect(menu.current().group).toBe("Archive");
  menu.leave();
  vi.advanceTimersByTime(200);
  expect(change.mock.calls).toEqual([["Discover", true], ["Archive", true], ["", false]]);
});

test("quick passes never open a menu and explicit dismissal cancels pending hover", () => {
  vi.useFakeTimers();
  const change = vi.fn();
  const menu = desktopMenuHover(change);
  menu.enter("Tools");
  menu.leave();
  vi.runAllTimers();
  expect(change).not.toHaveBeenCalled();
  menu.choose("Library");
  menu.leave();
  menu.enter("More");
  vi.runAllTimers();
  expect(menu.current().group).toBe("Library");
  menu.dismiss("Library");
  vi.runAllTimers();
  expect(menu.current().group).toBe("");
});
