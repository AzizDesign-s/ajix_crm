"use client";

import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Option } from "@/components/ui/select";
import { ActivityForm } from "@/features/activities/components";

/** Records a call that already happened. It goes straight into the call history. */
export function LogCall({ owners }: { owners: Option[] }) {
  const t = useTranslations("activities");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Phone />
        {t("logCall")}
      </Button>
      {open ? (
        <ActivityForm open onOpenChange={setOpen} owners={owners} defaults={{ type: "call", status: "completed" }} />
      ) : null}
    </>
  );
}
