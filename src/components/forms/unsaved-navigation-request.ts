/** In-app commands may ask mounted dirty forms before leaving. No state or user data persists here. */
export const unsavedNavigationEvent = "ajix-before-unsaved-navigation";
export type UnsavedNavigationRequest = { proceed: () => void };
export function requestUnsavedNavigation(proceed: () => void) {
  const request = new CustomEvent<UnsavedNavigationRequest>(unsavedNavigationEvent, {
    cancelable: true,
    detail: { proceed },
  });
  if (window.dispatchEvent(request)) proceed();
}
