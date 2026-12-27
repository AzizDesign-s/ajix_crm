export function selectSingleAttachment<T>(
  files: ArrayLike<T>,
): { kind: "none" } | { kind: "multiple" } | { kind: "selected"; file: T } {
  if (files.length === 0) return { kind: "none" };
  if (files.length !== 1) return { kind: "multiple" };
  const file = files[0];
  return file === undefined ? { kind: "none" } : { kind: "selected", file };
}
