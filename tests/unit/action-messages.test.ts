import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { actionMessage, hasActionMessage } from "@/lib/action-messages";

const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? files(join(folder, entry.name))
      : /\.tsx?$/.test(entry.name)
        ? [join(folder, entry.name)]
        : [],
  );

/** The fixed texts an expression can produce; `${…}` counts as one number. */
function texts(node: ts.Expression | undefined): string[] {
  if (!node) return [];
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isTemplateExpression(node))
    return [node.head.text + node.templateSpans.map((span) => "{n}" + span.literal.text).join("")];
  if (ts.isConditionalExpression(node)) return [...texts(node.whenTrue), ...texts(node.whenFalse)];
  return [];
}

describe("server action messages in Arabic", () => {
  it("translates every fixed message an action can return", { timeout: 30_000 }, () => {
    const found = new Set<string>();
    for (const file of files("src")) {
      const source = readFileSync(file, "utf8");
      if (!/runAction|ActionError/.test(source)) continue;
      const visit = (node: ts.Node): void => {
        if (ts.isNewExpression(node) && node.expression.getText() === "ActionError")
          texts(node.arguments?.[0]).forEach((text) => found.add(text));
        if (ts.isCallExpression(node) && node.expression.getText() === "runAction")
          texts(node.arguments[1]).forEach((text) => found.add(text));
        ts.forEachChild(node, visit);
      };
      visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true));
    }
    expect(found.size).toBeGreaterThan(150);
    expect([...found].filter((text) => !hasActionMessage(text))).toEqual([]);
  });

  it("translates every reason the database gives for not switching a workflow on", () => {
    // Only the newest definition counts; earlier wordings are no longer raised.
    const body = readdirSync("supabase/migrations")
      .sort()
      .flatMap((file) => [
        ...readFileSync(join("supabase/migrations", file), "utf8").matchAll(
          /function private\.capture_workspace_generic_automation_activation\(\)([\s\S]*?)\n(?:end;?\s*)?\$/gi,
        ),
      ])
      .filter((match) => match[1]!.includes("private.forbid("))
      .at(-1)?.[1];
    const found = new Set([...(body ?? "").matchAll(/private\.forbid\(\s*'([^']+)'/g)].map((match) => match[1]!));
    expect(found.size).toBeGreaterThan(3);
    expect([...found].filter((text) => !hasActionMessage(text))).toEqual([]);
  });

  it("changes only Arabic pages and keeps numbers and unknown texts", () => {
    expect(actionMessage("Role saved", "en")).toBe("Role saved");
    expect(actionMessage("Role saved", "ar")).toBe("تم حفظ الدور");
    expect(
      actionMessage("All 25 seats are in use. Upgrade the subscription or deactivate a user first.", "ar"),
    ).toContain("(25)");
    expect(actionMessage("A rule from the database.", "ar")).toBe("A rule from the database.");
  });
});
