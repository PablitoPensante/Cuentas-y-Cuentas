export const MAX_COP_AMOUNT = 999_999_999_999;

const copInteger = new Intl.NumberFormat("es-CO", {
  maximumFractionDigits: 0,
  useGrouping: true,
});

export function formatCopInput(value: number | null): string {
  return value === null ? "" : copInteger.format(value);
}

export function parseCopInput(
  rawValue: string,
  allowNegative = false,
): number | null {
  const digits = rawValue.replace(/\D/g, "");
  if (!digits) return null;

  const magnitude = Number(digits);
  if (!Number.isSafeInteger(magnitude)) return null;

  return allowNegative && rawValue.includes("-") ? -magnitude : magnitude;
}
