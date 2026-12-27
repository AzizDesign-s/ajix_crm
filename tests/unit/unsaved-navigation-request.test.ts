import { afterEach, expect, test, vi } from "vitest";
import {
  requestUnsavedNavigation,
  unsavedNavigationEvent,
  type UnsavedNavigationRequest,
} from "@/components/forms/unsaved-navigation-request";
afterEach(() => vi.unstubAllGlobals());
test("executes directly when no dirty form handles the request", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  const proceed = vi.fn();
  requestUnsavedNavigation(proceed);
  expect(proceed).toHaveBeenCalledExactlyOnceWith();
});
test("leaves a captured action unexecuted until the guard confirms it", () => {
  const target = new EventTarget();
  vi.stubGlobal("window", target);
  const proceed = vi.fn();
  let captured: (() => void) | undefined;
  target.addEventListener(unsavedNavigationEvent, (ev) => {
    ev.preventDefault();
    captured = (ev as CustomEvent<UnsavedNavigationRequest>).detail.proceed;
  });
  requestUnsavedNavigation(proceed);
  expect(proceed).not.toHaveBeenCalled();
  captured?.();
  expect(proceed).toHaveBeenCalledExactlyOnceWith();
});
