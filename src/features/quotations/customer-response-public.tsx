"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
export function CustomerQuotationResponse() {
  const t = useTranslations("quotationCustomerLink");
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
  return (
    <Card className="w-full max-w-lg">
      <CardHeader title={t("publicTitle")} description={t("publicHelp")} />
      <CardBody className="space-y-3">
        {result ? (
          <p role="status">{t(result)}</p>
        ) : summary ? (
          <>
            <p>
              <bdi>{summary.quote_number}</bdi>
              {" · "}
              {t("version", { n: summary.version_no })}
            </p>
            {!decision ? (
              <div className="flex gap-2">
                <Button onClick={() => setDecision("accepted")}>{t("accepted")}</Button>
                <Button variant="outline" onClick={() => setDecision("declined")}>
                  {t("declined")}
                </Button>
              </div>
            ) : (
              <>
                <p>{t("confirmDecision", { decision: t(decision) })}</p>
                <div className="flex gap-2">
                  <Button disabled={pending} onClick={() => send(decision)}>
                    {t("confirm")}
                  </Button>
                  <Button variant="outline" disabled={pending} onClick={() => setDecision(null)}>
                    {t("back")}
                  </Button>
                </div>
              </>
            )}
          </>
        ) : (
          <Button disabled={pending} onClick={() => send("preview")}>
            {t("open")}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
