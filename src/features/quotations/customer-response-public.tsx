"use client";
import { Check, CheckCircle2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { PublicSplit } from "@/components/layouts/public-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";

export function CustomerQuotationResponse() {
  const t = useTranslations("quotationCustomerLink");
  const tq = useTranslations("quotations");
  const [token, setToken] = useState("");
  const [summary, setSummary] = useState<{ quote_number: string; version_no: number } | null>(null);
  const [decision, setDecision] = useState<"accepted" | "declined" | null>(null);
  const [result, setResult] = useState<"failed" | "done" | null>(null);
  const [pending, start] = useTransition();
  function send(intent: "preview" | "accepted" | "declined") {
    const bearer = intent === "preview" ? window.location.hash.slice(1) : token;
    if (!/^[a-f0-9]{64}$/.test(bearer)) {
      setResult("failed");
      return;
    }
    start(async () => {
      try {
        const response = await fetch("/api/quotation-response", {
          method: "POST",
          credentials: "omit",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: bearer, intent }),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (data.ok !== true) throw new Error();
        if (intent === "preview" && typeof data.quote_number === "string" && Number.isInteger(data.version_no)) {
          setSummary({ quote_number: data.quote_number, version_no: data.version_no });
          setToken(bearer);
          window.history.replaceState(null, "", window.location.pathname);
        } else if (intent !== "preview") {
          setResult("done");
          setToken("");
          setSummary(null);
        }
      } catch {
        setResult("failed");
        setToken("");
        setSummary(null);
        window.history.replaceState(null, "", window.location.pathname);
      }
    });
  }
  const step = result === "done" ? 3 : decision ? 2 : summary ? 1 : 0;
  return (
    <PublicSplit
      mood={result === "done" ? "done" : result === "failed" ? "alert" : "greet"}
      title={t("publicTitle")}
      body={t("publicHelp")}
      steps={[t("steps.open"), t("steps.decide"), t("steps.confirm")]}
      current={step}
    >
      <Card className="grid content-center">
        <CardBody className="space-y-5 p-6 sm:p-8">
          {result === "done" ? (
            <div role="status" className="space-y-2">
              <CheckCircle2 className="size-10 text-success" aria-hidden />
              <h2 className="text-xl font-semibold">{t("done")}</h2>
              {decision ? (
                <Badge tone={decision === "accepted" ? "green" : "slate"}>{tq(`customer.${decision}`)}</Badge>
              ) : null}
              <p className="text-sm text-muted">{t("doneHelp")}</p>
            </div>
          ) : result === "failed" ? (
            <Alert tone="danger" title={t("failed")}>
              {t("failedHelp")}
            </Alert>
          ) : summary ? (
            <>
              <div>
                <p className="text-sm text-muted">{t("quotation")}</p>
                <p className="mt-1 text-2xl font-semibold wrap-anywhere">
                  <bdi>{summary.quote_number}</bdi>
                </p>
                <p className="mt-1 text-sm text-muted">{t("version", { n: summary.version_no })}</p>
              </div>
              {!decision ? (
                <div className="grid gap-3">
                  <Button size="lg" onClick={() => setDecision("accepted")}>
                    <Check aria-hidden />
                    {t("accepted")}
                  </Button>
                  <Button size="lg" variant="outline" onClick={() => setDecision("declined")}>
                    <X aria-hidden />
                    {t("declined")}
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <Alert tone="info">{t("confirmDecision", { decision: t(decision) })}</Alert>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Button size="lg" loading={pending} onClick={() => send(decision)}>
                      {t("confirm")}
                    </Button>
                    <Button size="lg" variant="outline" disabled={pending} onClick={() => setDecision(null)}>
                      {t("back")}
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <h2 className="text-xl font-semibold">{t("openTitle")}</h2>
                <p className="mt-1 text-sm text-muted">{t("openHelp")}</p>
              </div>
              <Button size="lg" className="w-full" loading={pending} onClick={() => send("preview")}>
                {t("open")}
              </Button>
            </>
          )}
        </CardBody>
      </Card>
    </PublicSplit>
  );
}
