import { expect, it } from "vitest";
import { developmentSchemaReadiness } from "@/features/shell/development-schema-readiness";
it("distinguishes definite missing and mismatching schemas from unknown errors", () => {
  expect(developmentSchemaReadiness(null, "PGRST202")).toBe("pending");
  expect(developmentSchemaReadiness(null, "42883")).toBe("pending");
  expect(developmentSchemaReadiness(null, "42501")).toBe("unknown");
  expect(developmentSchemaReadiness(null, "")).toBe("unknown");
  expect(developmentSchemaReadiness(true)).toBe("ready");
  expect(developmentSchemaReadiness(false)).toBe("mismatch");
  expect(developmentSchemaReadiness(false, "42501")).toBe("unknown");
  expect(developmentSchemaReadiness(true, "42501")).toBe("unknown");
});
