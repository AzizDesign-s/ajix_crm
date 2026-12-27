"use client";

import { useFormatLocale } from "@/components/format-locale";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/utils";
import {
  loadDirectSubmissionStatus,
  loadQuotationSubmissionStatus,
  recoverQuotationSubmission,
} from "./submission-status-actions";
import type { SubmissionStatusRow, SubmissionStatusResult } from "./submission-status-model";

type Props = { workspaceId: string; timezone: string } & (
  | { scope: "direct" }
  | { scope: "quotation"; quoteId: string; versionId: string; linkedAddress: string | null; manual: boolean }
);

export function SubmissionStatusPanel(props: Props) {
  const t = useTranslations("submissionStatus");
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [manualAddress, setManualAddress] = useState("");
  const [rows, setRows] = useState<SubmissionStatusRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recovered, setRecovered] = useState(false);
  const quoteArgs =
    props.scope === "quotation"
      ? {
          workspaceId: props.workspaceId,
          quoteId: props.quoteId,
          versionId: props.versionId,
          to: props.manual ? manualAddress : (props.linkedAddress ?? ""),
          manual: props.manual,
        }
      : null;
  const canLookup = quoteArgs === null || quoteArgs.to.trim().length > 0;
  const apply = (result: SubmissionStatusResult) => {
    if (result.ok) {
      setRows(result.rows);
      setError(null);
    } else {
      setRows(null);
      setError(result.error);
    }
  };
  const lookup = async () => {
    try {
      apply(
        quoteArgs
          ? await loadQuotationSubmissionStatus(quoteArgs)
          : await loadDirectSubmissionStatus(props.workspaceId),
      );
    } catch {
      setRows(null);
      setError(t("unavailable"));
    }
  };
  return (
    <Card>
      <CardHeader title={t("title")} description={t("description")} />
      <CardBody className="space-y-3">
        {props.scope === "quotation" && props.manual ? (
          <FormField label={t("originalAddress")} hint={t("originalAddressHint")}>
            <Input
              type="email"
              dir="ltr"
              autoComplete="off"
              value={manualAddress}
              disabled={pending}
              onChange={(e) => {
                setManualAddress(e.target.value);
                setRows(null);
                setError(null);
                setRecovered(false);
              }}
            />
          </FormField>
        ) : null}
        <Button
          variant="outline"
          type="button"
          loading={pending}
          disabled={pending || !canLookup}
          onClick={() =>
            start(async () => {
              setRecovered(false);
              setError(null);
              await lookup();
            })
          }
        >
          {t("check")}
        </Button>
        {!canLookup && props.scope === "quotation" && !props.manual ? (
          <Alert tone="warning">{t("unavailable")}</Alert>
        ) : null}
        {error ? <Alert tone="warning">{error}</Alert> : null}
        {recovered ? <Alert tone="success">{t("recovered")}</Alert> : null}
        <div aria-live="polite" aria-busy={pending}>
          {rows !== null && rows.length === 0 ? <p className="text-sm text-muted">{t("empty")}</p> : null}
          {rows && rows.length ? (
            <ul className="divide-y divide-border">
              {rows.map((row) => (
                <li key={row.attemptId} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusBadge
                      status={
                        row.state === "unknown" || row.state === "accepted_untracked"
                          ? "pending"
                          : row.state === "accepted" || row.state === "tracked"
                            ? "succeeded"
                            : "not_configured"
                      }
                      label={t(`state.${row.state}`)}
                    />
                    <time dateTime={row.createdAt} className="text-xs text-muted">
                      {formatDateTime(row.createdAt, formatLocale, props.timezone)}
                    </time>
                  </div>
                  <p className="text-xs text-muted">
                    {t(`kind.${row.kind}`)} · {t("reference")} <bdi className="break-all">{row.attemptId}</bdi>
                  </p>
                  {row.state === "unknown" ? <p className="text-sm text-warning">{t("unknownHelp")}</p> : null}
                  {row.state === "accepted_untracked" && quoteArgs ? (
                    <div className="space-y-2">
                      <p className="text-sm text-muted">{t("recoveryHelp")}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            setError(null);
                            setRecovered(false);
                            try {
                              const result = await recoverQuotationSubmission({
                                ...quoteArgs,
                                attemptId: row.attemptId,
                              });
                              if (!result.ok) {
                                setError(result.error);
                                return;
                              }
                              setRecovered(true);
                              await lookup();
                              router.refresh();
                            } catch {
                              setError(t("recoveryUnavailable"));
                            }
                          })
                        }
                      >
                        {t("recover")}
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </CardBody>
    </Card>
  );
}
