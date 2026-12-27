/** The catalog key of an English action or validation message, such as thisFieldIsRequired. */
export const messageKey = (text: string) =>
  text
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((word, index) => (index ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word.toLowerCase()))
    .join("")
    .slice(0, 48);
