import "server-only";
import { getTranslations } from "next-intl/server";
import { ActionError } from "@/lib/actions";
import { dealStageMessageKey } from "./stage-requirement-feedback-model";

export async function withStageRequirementMessage<T>(work: () => T | Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ActionError) {
      const key = dealStageMessageKey(error.message);
      if (key) {
        const t = await getTranslations("pipelineStageContact");
        throw new ActionError(t(key), error.code, error.fieldErrors);
      }
    }
    throw error;
  }
}
