import { z } from "zod";

type Issue = {
  code?: string;
  origin?: string;
  expected?: string;
  input?: unknown;
  maximum?: unknown;
  minimum?: unknown;
};

/** Plain wording for checks without their own message, in place of the library's technical text. */
export function issueText(issue: Issue): string | undefined {
  switch (issue.code) {
    case "too_big":
      if (issue.origin === "string") return `Use ${String(issue.maximum)} characters or fewer`;
      return issue.origin === "number" || issue.origin === "int"
        ? `Must be ${String(issue.maximum)} or less`
        : "Choose fewer items";
    case "too_small":
      if (issue.origin === "string") return `Use at least ${String(issue.minimum)} characters`;
      return issue.origin === "number" || issue.origin === "int"
        ? `Must be ${String(issue.minimum)} or more`
        : "Choose more items";
    case "invalid_type":
      if (issue.input === undefined || issue.input === null || issue.input === "") return "This field is required";
      if (issue.expected === "int") return "Enter a whole number";
      return issue.expected === "number" ? "Enter a valid number" : "Enter a valid value";
    case "not_multiple_of":
      return "Use no more than two decimal places";
    case "invalid_value":
      return "Choose a valid option";
    case "invalid_format":
      return "Enter a valid value";
    default:
      return undefined;
  }
}

z.config({ customError: (issue) => issueText(issue as Issue) });
