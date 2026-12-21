import { z } from "zod";
export const provisioningDelivery = z.enum(["link", "email"]);
export type ProvisioningDelivery = z.infer<typeof provisioningDelivery>;
export type ProvisioningDeliveryResult = "link" | "sent" | "not_configured" | "failed";
export async function deliverProvisioningInvite(
  mode: ProvisioningDelivery,
  send: () => Promise<Exclude<ProvisioningDeliveryResult, "link">>,
): Promise<ProvisioningDeliveryResult> {
  if (mode === "link") return "link";
  try {
    return await send();
  } catch {
    return "failed";
  }
}
