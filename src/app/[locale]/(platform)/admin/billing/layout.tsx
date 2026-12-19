import type { ReactNode } from "react";
import { OptimusCommercialScreen } from "@/features/platform/optimus-commercial-ui";

export default function CommercialLayout({ children }: { children: ReactNode }) {
  return <OptimusCommercialScreen>{children}</OptimusCommercialScreen>;
}
