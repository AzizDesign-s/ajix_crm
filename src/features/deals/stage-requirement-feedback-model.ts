const messages = {
  "Link an active contact you can access before entering this stage.": "missing",
  "Deal stage entry is unavailable for your access.": "restricted",
  "Enter a positive deal value before entering this stage.": "positiveValue",
  "Enter an expected close date before entering this stage.": "closeDate",
  "Link an active company you can access before entering this stage.": "missingCompany",
  "Your role cannot move deals into this stage.": "roleNotAllowed",
} as const;

export function dealStageMessageKey(message: string) {
  return Object.hasOwn(messages, message) ? messages[message as keyof typeof messages] : null;
}
