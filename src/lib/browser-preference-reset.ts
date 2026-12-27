const exact = new Set(["theme", "ajix-ui"]);
const prefixes = [
  "ajix-appearance-",
  "ajix-workspace-favorites:",
  "ajix-workspace-navigation-order:",
  "ajix-record-columns:",
  "ajix-record-widths-v1:",
  "ajix-table-columns:",
  "ajix-workspace-dashboard:",
];
/** Display choices only. Unsaved drafts and saved named views are work, not preferences, and are kept. */
export const isResettablePreference = (key: string) =>
  exact.has(key) || prefixes.some((prefix) => key.startsWith(prefix));
