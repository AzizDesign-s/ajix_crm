"use client";

import { Send, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/feedback";
import { FormField } from "@/components/ui/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Select, type Option } from "@/components/ui/select";
import { useAction } from "@/hooks/use-action";
import { deleteEmailTemplate, sendCrmEmail } from "./actions";

const VARIABLES = ["first_name", "last_name", "full_name", "company", "sender_name", "organization"];

export function ComposeEmail({
  templates,
  recipients,
  emailConfigured,
  canSend,
}: {
  templates: { id: string; name: string; subject: string; body: string }[];
  recipients: (Option & { email: string; kind: "lead" | "contact" })[];
  emailConfigured: boolean;
  canSend: boolean;
}) {
  const t = useTranslations("communication");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [to, setTo] = useState("");
  const [recipient, setRecipient] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [templateId, setTemplateId] = useState("");
  const selected = recipients.find((r) => r.value === recipient);

  return (
    <Card>
      <CardHeader title={t("compose")} />
      <CardBody className="space-y-4">
        {!emailConfigured ? <Alert tone="warning">{t("emailNotConfigured")}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={tc("name")}>
            <Select
              value={recipient}
              onChange={(e) => {
                setRecipient(e.target.value);
                const r = recipients.find((x) => x.value === e.target.value);
                if (r) setTo(r.email);
              }}
              options={recipients}
              placeholder="—"
            />
          </FormField>
          <FormField label={t("to")} required>
            <Input type="email" value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" />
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
          <FormField
            label={t("body")}
            required
            className="sm:col-span-2"
            hint={`${t("variablesHint")} ${VARIABLES.map((v) => `{{${v}}}`).join(" ")}`}
          >
            <Textarea rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
          </FormField>
        </div>
        <div className="flex justify-end">
          <Button
            disabled={!canSend || !to || !subject || !body}
            loading={pending}
            onClick={() =>
              void run(
                () =>
                  sendCrmEmail({
                    to,
                    subject,
                    body,
                    template_id: templateId || null,
                    lead_id: selected?.kind === "lead" ? selected.value.slice(2) : null,
                    contact_id: selected?.kind === "contact" ? selected.value.slice(2) : null,
                  }),
                {
                  onSuccess: () => {
                    setBody("");
                    setSubject("");
                  },
                },
              )
            }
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
      onClick={() => window.confirm(tc("areYouSure")) && void run(() => deleteEmailTemplate(id))}
    >
      <Trash2 />
    </Button>
  );
}
