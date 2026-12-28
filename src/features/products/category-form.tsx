"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Card, CardBody } from "@/components/ui/card";
import { createProductCategory } from "./category-action";

export function ProductCategoryForm() {
  const t = useTranslations("workspaceProductCategories");
  const [name, setName] = useState("");
  const [busy, start] = useTransition();
  const [result, setResult] = useState<"invalid" | "duplicate" | "failed" | "saved">();
  return (
    <Card>
      <CardBody>
        <Disclosure label={t("title")} className="-m-2">
          <div className="px-2 pb-2">
            <p className="mb-2 text-sm text-muted">{t("description")}</p>
            <form
              action={() =>
                start(async () => {
                  setResult(undefined);
                  try {
                    const outcome = await createProductCategory(name);
                    setResult(outcome);
                    if (outcome === "saved") setName("");
                  } catch {
                    setResult("failed");
                  }
                })
              }
            >
              <fieldset disabled={busy} className="flex flex-wrap items-end gap-2">
                <label className="min-w-48 flex-1 text-sm">
                  {t("name")}
                  <Input
                    name="name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setResult(undefined);
                    }}
                    maxLength={100}
                    required
                    dir="auto"
                  />
                </label>
                <Button type="submit" disabled={busy || !name.trim()}>
                  {t("create")}
                </Button>
              </fieldset>
              {result ? (
                <p role="status" className="mt-2 text-sm">
                  {t(result)}
                </p>
              ) : null}
            </form>
          </div>
        </Disclosure>
      </CardBody>
    </Card>
  );
}
