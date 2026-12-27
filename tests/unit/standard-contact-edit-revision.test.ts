import type { ReactElement } from "react";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
const { recordForm, saveContact, select, maybeSingle, ctx } = vi.hoisted(() => ({
  recordForm: vi.fn(),
  saveContact: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  select: vi.fn(),
  maybeSingle: vi.fn(),
  ctx: { organization: { id: "qa-org" }, role: { is_superuser: true }, fieldPermissions: [] },
}));
vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("@/lib/auth/workspace", () => ({ requirePermission: async () => ctx }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: (columns: string) => {
        select(columns);
        return {
          eq() {
            return this;
          },
          is() {
            return this;
          },
          maybeSingle,
        };
      },
    }),
  }),
}));
vi.mock("@/features/contacts/actions", () => ({ saveContact }));
vi.mock("@/features/contacts/form", () => ({ contactFormSections: async () => [] }));
vi.mock("@/features/crm/workspace-directory-frame", () => ({
  WorkspaceDirectoryFrame: ({ children }: { children: ReactElement }) => children,
}));
vi.mock("@/components/forms/record-form", () => ({
  RecordForm: (p: unknown) => {
    recordForm(p);
    return null;
  },
}));
vi.mock("@/lib/actions", () => ({ ActionError: Error, unwrap: vi.fn() }));
import EditContact from "@/app/[locale]/(workspace)/app/contacts/[id]/edit/page";

const id = "90b143d8-f82b-4d52-8e99-56ad34511ff8";
const actual = "2026-12-22T11:00:00.123456+00:00";
beforeEach(() => {
  vi.clearAllMocks();
  maybeSingle.mockResolvedValue({
    data: { id, full_name: "Fixture", updated_at: actual, emails: [], phones: [] },
    error: null,
  });
});
describe("standard contact edit form binding", () => {
  it("loads no raw custom fields and passes the server-loaded revision separately from form values", async () => {
    await act(async () => {
      renderToStaticMarkup(await EditContact({ params: Promise.resolve({ locale: "en", id }) }));
    });
    const selected = select.mock.calls[0]?.[0] as string;
    expect(selected.split(",")).toContain("updated_at");
    expect(selected).not.toContain("custom_fields");
    const props = recordForm.mock.calls[0]?.[0] as {
      action: (values: Record<string, unknown>) => Promise<unknown>;
      defaultValues: Record<string, unknown>;
    };
    expect(props.defaultValues.updated_at).toBeUndefined();
    const values = { first_name: "Updated", updated_at: "forged" };
    await props.action(values);
    expect(saveContact).toHaveBeenCalledExactlyOnceWith(values, id, actual);
  });
});
