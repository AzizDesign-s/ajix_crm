export function validDisplayName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim();
  const chars = Array.from(name);
  if (chars.length === 0 || chars.length > 100) return null;
  if (
    chars.some((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || (code >= 127 && code <= 159);
    })
  )
    return null;
  return name;
}
