import "server-only";
import { cache } from "react";

/** A single server request timestamp, shared by deal aging components. */
export const dealAgeRequestTime = cache(() => Date.now());
