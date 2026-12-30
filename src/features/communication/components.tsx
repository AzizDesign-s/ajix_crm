"use client";

import { Send, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { ComposeEmailPreview } from "./compose-email-preview";
import { deleteEmailTemplate, sendCrmEmail } from "./actions";

const VARIABLES = ["first_name", "last_name", "full_name", "company", "sender_name", "organization"];

export function ComposeEmail({
  templates,
  recipients,
  emailConfigured,
  canSend,
  initialRecipient = "",
}: {
  templates: { id: string; name: string; subject: string; body: string }[];
  recipients: (Option & { email: string; kind: "lead" | "contact" })[];
  emailConfigured: boolean;
  canSend: boolean;
  initialRecipient?: string;
}) {
  const t = useTranslations("communication");
  const tc = useTranslations("common");
  const message = useRef<HTMLTextAreaElement>(null);
  const { run, pending } = useAction();
  const insert = (field: string) => {
    const box = message.current;
    const from = box?.selectionStart ?? body.length;
    const to = box?.selectionEnd ?? from;
    setBody(body.slice(0, from) + field + body.slice(to));
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(from + field.length, from + field.length);
    });
  };
  const [manualAddress, setManualAddress] = useState("");
  const [recipient, setRecipient] = useState(
    recipients.some((r) => r.value === initialRecipient) ? initialRecipient : "",
  );
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState("");
  const selected = recipients.find((r) => r.value === recipient);
  const to = selected?.email ?? manualAddress;
  const submission = useRef<{ draft: string; id: string } | null>(null);

  return (
    <Card>
      <CardHeader title={t("compose")} />
      <CardBody className="space-y-4">
        {!emailConfigured ? <Alert tone="warning">{t("emailNotConfigured")}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t("recipient")}>
            <Select
              value={recipient}
              onChange={(e) => {
                setRecipient(e.target.value);
                setManualAddress("");
              }}
              options={recipients}
              placeholder={t("manualRecipient")}
            />
          </FormField>
          <FormField label={t("to")} hint={selected ? t("linkedAddress") : t("manualAddress")} required>
            <Input
              type="email"
              value={to}
              onChange={(e) => setManualAddress(e.target.value)}
              readOnly={Boolean(selected)}
              dir="ltr"
            />
          </FormField>
          <FormField label={t("template")}>
            <Select
              value={templateId}
              onChange={(e) => {
                setTemplateId(e.target.value);
                const tpl = templates.find((x) => x.id === e.target.value);
                if (tpl) {
                  setSubject(tpl.subject);
                  setBody(tpl.body);
                }
              }}
              options={templates.map((x) => ({ value: x.id, label: x.name }))}
              placeholder="—"
            />
          </FormField>
          <FormField label={t("subject")} required>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </FormField>
          <div className="space-y-2 sm:col-span-2">
            <FormField label={t("body")} required>
              <Textarea ref={message} rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
            </FormField>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-muted">{t("variablesHint")}</span>
              {VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  dir="ltr"
                  aria-label={t("insertVariable", { field: `{{${v}}}` })}
                  onClick={() => insert(`{{${v}}}`)}
                  className="min-h-7 cursor-pointer rounded-md border border-border bg-surface-muted px-2 text-xs text-muted transition-colors hover:border-border-strong hover:text-foreground"
                >
                  {`{{${v}}}`}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <ComposeEmailPreview to={to} subject={subject} body={body} />
          <Button
            disabled={!canSend || !to || !subject || !body}
            loading={pending}
            onClick={() => {
              const payload = {
                to,
                subject,
                body,
                template_id: templateId || null,
                lead_id: selected?.kind === "lead" ? selected.value.slice(2) : null,
                contact_id: selected?.kind === "contact" ? selected.value.slice(2) : null,
              };
              const fingerprint = JSON.stringify(payload);
              if (submission.current?.draft !== fingerprint) {
                submission.current = { draft: fingerprint, id: crypto.randomUUID() };
              }
              const requestId = submission.current.id;
              void run(() => sendCrmEmail({ ...payload, request_id: requestId }), {
                successMessage: t("providerAccepted"),
                onSuccess: () => {
                  submission.current = null;
                  setBody("");
                  setSubject("");
                },
              });
            }}
          >
            <Send />
            {tc("send")}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

export function DeleteTemplateButton({ id }: { id: string }) {
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label={tc("delete")}
      disabled={pending}
      onClick={() =>
        window.confirm(`${tc("areYouSure")} ${tc("cannotUndo")}`) && void run(() => deleteEmailTemplate(id))
      }
    >
      <Trash2 />
    </Button>
  );
}
