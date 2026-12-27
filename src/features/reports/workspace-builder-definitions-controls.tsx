"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { builderCopy, builderPath, type Dataset, type Metric } from "./workspace-custom-report-builder-model";
import { builderDefinitionCopy, type BuilderDefinition } from "./workspace-builder-definitions-model";
import { changeBuilderDefinition } from "./workspace-builder-definitions-action";
export function BuilderDefinitionsControls({
  definitions,
  current,
  selected,
  locale,
}: {
  definitions: BuilderDefinition[] | null;
  current?: { dataset: Dataset; metrics: Metric[]; start: string; end: string };
  selected?: string;
  locale: string;
}) {
  const router = useRouter();
  const c = builderDefinitionCopy(locale),
    b = builderCopy(locale);
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState("");
  const [renaming, setRenaming] = useState<string>();
  const store = async (payload: object) => {
    const result = await changeBuilderDefinition(payload).catch(() => "failed" as const);
    setNotice(c[result]);
    if (result === "saved" || result === "renamed" || result === "deleted") {
      setRenaming(undefined);
      router.refresh();
    }
    return result === "deleted";
  };
  return (
    <Card className="mt-4">
      <CardHeader title={c.title} description={c.description} />
      <CardBody className="space-y-3">
        {current && definitions ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = new FormData(event.currentTarget).get("definitionName");
              start(async () => {
                await store({ intent: "save", name, ...current });
              });
            }}
          >
            <label className="space-y-1 text-sm">
              <span>{c.name}</span>
              <Input required name="definitionName" maxLength={50} disabled={pending} />
            </label>
            <Button size="sm" type="submit" disabled={pending}>
              {c.save}
            </Button>
          </form>
        ) : null}
        <p role="status" className={notice ? "text-sm" : "sr-only"}>
          {notice}
        </p>
        {!definitions ? (
          <p className="text-sm text-muted">{c.unavailable}</p>
        ) : !definitions.length ? (
          <p className="text-sm text-muted">{c.noDefinitions}</p>
        ) : (
          <ul className="divide-y divide-border">
            {definitions.map((d) => (
              <li className="space-y-2 py-3" key={d.id}>
                <p className="text-sm font-semibold break-words" dir="auto">
                  {d.name}
                </p>
                <p className="text-xs text-muted">
                  {b.datasets[d.dataset]} ·{" "}
                  <bdi>
                    {d.start_date} – {d.end_date}
                  </bdi>
                </p>
                {renaming === d.id ? (
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const name = new FormData(event.currentTarget).get("newName");
                      start(async () => {
                        await store({ intent: "rename", id: d.id, name });
                      });
                    }}
                  >
                    <label className="space-y-1 text-sm">
                      <span>{c.name}</span>
                      <Input required name="newName" defaultValue={d.name} maxLength={50} disabled={pending} />
                    </label>
                    <Button size="sm" type="submit" disabled={pending}>
                      {c.rename}
                    </Button>
                    <Button size="sm" type="button" variant="outline" onClick={() => setRenaming(undefined)}>
                      {c.cancel}
                    </Button>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={builderPath + "?saved=" + d.id}
                      aria-current={d.id === selected ? "page" : undefined}
                      className={buttonClass("outline", "sm")}
                    >
                      {c.open}
                    </Link>
                    <Button size="sm" variant="outline" onClick={() => setRenaming(d.id)}>
                      {c.rename}
                    </Button>
                    <ConfirmDialog
                      trigger={
                        <Button size="sm" variant="danger-outline">
                          {c.remove}
                        </Button>
                      }
                      destructive
                      title={c.remove}
                      body={c.confirm}
                      confirmLabel={c.remove}
                      cancelLabel={c.cancel}
                      onConfirm={() => store({ intent: "delete", id: d.id })}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
