/** Which browser choices belong in a person's account copy. Table and menu choices are kept only for this person here. */
const shared = /^(theme|ajix-ui|ajix-appearance-[a-z]{2,20})$/;
const personal = /^ajix-(workspace-favorites|workspace-navigation-order|record-columns|record-widths-v1):.{1,255}$/;
export const formatChoice = "ajix-formats";
export const displayCopyLimit = { keys: 60, value: 8000, total: 60_000 };

export const isCopiedChoice = (key: string, org: string, user: string) =>
  shared.test(key) || (personal.test(key) && key.includes(org) && key.includes(user));

type Reader = Pick<Storage, "getItem" | "length" | "key">;
export function collectDisplayChoices(storage: Reader, formats: string, org: string, user: string) {
  const choices: Record<string, string> = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    const value = key && isCopiedChoice(key, org, user) ? storage.getItem(key) : null;
    if (key && value && value.length <= displayCopyLimit.value) choices[key] = value;
  }
  if (formats) choices[formatChoice] = formats;
  return choices;
}

/** Only known keys for this person and workspace are ever written back, whatever the copy contains. */
export function restorableChoices(copy: Record<string, string>, org: string, user: string) {
  return Object.entries(copy).filter(([key]) => isCopiedChoice(key, org, user));
}
