"use client";
import { useTranslations } from "next-intl";
import { Card, CardHeader, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { saveDiscountApproval } from "./discount-approval-action";
export function DiscountApprovalSettings({ threshold, writable }: { threshold: string | null; writable: boolean }) {
  const t = useTranslations("quotationDiscountApproval");
  const { run, pending } = useAction();
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("threshold");
            void run(() => saveDiscountApproval(typeof value === "string" ? value : null));
          }}
        >
          <Input
            key={threshold ?? "off"}
            aria-label={t("title")}
            name="threshold"
            type="number"
            step="0.01"
            min="0.01"
            max="100"
            defaultValue={threshold ?? ""}
            placeholder={t("off")}
            disabled={!writable}
            className="max-w-40"
          />
          {writable ? (
            <Button type="submit" size="sm" loading={pending}>
              {t("save")}
            </Button>
          ) : null}
        </form>
      </CardBody>
    </Card>
  );
}
