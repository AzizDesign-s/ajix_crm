export const COMPANY_CLASSIFICATION_SAMPLE_LIMIT = 500;
export type CompanyClassificationField = "industry" | "segment";

export function validCompanyClassification(field: CompanyClassificationField, value: string) {
  return (
    value.length <= (field === "industry" ? 120 : 80) &&
    value.trim() === value &&
    /^[\p{L}\p{M}\p{N} .&'@+/_-]+$/u.test(value)
  );
}

export function companyClassificationChoices(rows: readonly { industry: string | null; segment: string | null }[]) {
  const sample = rows.slice(0, COMPANY_CLASSIFICATION_SAMPLE_LIMIT);
  const choices = (field: CompanyClassificationField) =>
    [
      ...new Set(
        sample.flatMap((row) => {
          const value = row[field];
          return typeof value === "string" && validCompanyClassification(field, value) ? [value] : [];
        }),
      ),
    ]
      .sort((a, b) => a.localeCompare(b))
      .map((value) => ({ value, label: value }));
  return {
    industry: choices("industry"),
    segment: choices("segment"),
    limited: rows.length > COMPANY_CLASSIFICATION_SAMPLE_LIMIT,
  };
}
