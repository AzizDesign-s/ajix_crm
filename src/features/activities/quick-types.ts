import { ACTIVITY_TYPES } from "@/config/site";

/** The activity type requested by a quick-create link, or undefined for the standard form. */
export function requestedActivityType(value: string | undefined | null) {
  return ACTIVITY_TYPES.find((type) => type === value);
}
