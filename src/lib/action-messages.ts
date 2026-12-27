import ar from "@/messages/ar.json";
import en from "@/messages/en.json";

const arabic = new Map(
  Object.entries(en.actionMessages).map(([key, text]) => [
    text,
    ar.actionMessages[key as keyof typeof ar.actionMessages],
  ]),
);

/** Whether a message written in English has a translation. A single number may be written as {n}. */
export const hasActionMessage = (text: string) => arabic.has(text) || arabic.has(text.replace(/\d+/, "{n}"));

/**
 * Server actions and shared validation write their messages in English. This returns the reader's
 * wording, or the original text when it has none (such as a rule raised by the database).
 */
export function actionMessage(text: string, locale: string): string {
  if (locale !== "ar") return text;
  const exact = arabic.get(text);
  if (exact) return exact;
  const number = /\d+/.exec(text)?.[0];
  return number ? (arabic.get(text.replace(number, "{n}"))?.replace("{n}", number) ?? text) : text;
}
