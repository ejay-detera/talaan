import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getToastSnapshot, subscribeToasts, toast } from "../toast";

describe("toast store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    toast.clear();
  });

  afterEach(() => {
    toast.clear();
    vi.useRealTimers();
  });

  it("emits success, error, warning, and info toasts and notifies subscribers", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToasts(listener);

    toast.success("Saved item");
    toast.error("Failed to save");
    toast.warning("Missing email");
    toast.info("Copied to clipboard");

    const snap = getToastSnapshot();
    expect(snap).toHaveLength(4);
    expect(snap.map((t) => t.variant)).toEqual(["success", "error", "warning", "info"]);
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
  });

  it("auto-dismisses success/info after 4000ms and warning/error after 6000ms", () => {
    toast.success("Done");
    toast.error("Broken");

    vi.advanceTimersByTime(4001);
    expect(getToastSnapshot().map((t) => t.message)).toEqual(["Broken"]);

    vi.advanceTimersByTime(2000);
    expect(getToastSnapshot()).toHaveLength(0);
  });

  it("caps active stack at 4 toasts and supports manual dismiss", () => {
    toast.info("One");
    toast.info("Two");
    toast.info("Three");
    toast.info("Four");
    const idFive = toast.info("Five");

    const snap = getToastSnapshot();
    expect(snap).toHaveLength(4);
    expect(snap.map((t) => t.message)).toEqual(["Two", "Three", "Four", "Five"]);

    toast.dismiss(idFive);
    expect(getToastSnapshot()).toHaveLength(3);
  });

  it("suppresses identical message+variant duplicates within 1000ms", () => {
    toast.success("Saved item");
    toast.success("Saved item");
    expect(getToastSnapshot()).toHaveLength(1);

    vi.advanceTimersByTime(1100);
    toast.success("Saved item");
    expect(getToastSnapshot()).toHaveLength(2);
  });
});
