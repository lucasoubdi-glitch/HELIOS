const enUsIntegerFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const enUsDecimalFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats a numeric monetary amount using the Honor-style convention:
 * - Currency prefix "FCFA" placed before the amount
 * - en-US thousands separator (",") and decimal separator (".")
 * - No spaces between digit groups (e.g. "FCFA 1,152,000")
 */
export function formatCurrency(amount: number | string | null | undefined): string {
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const abs = Math.abs(safe);
  const hasDecimals = Math.abs(abs - Math.round(abs)) > 1e-6;
  const formattedNumber = hasDecimals
    ? enUsDecimalFormatter.format(abs)
    : enUsIntegerFormatter.format(Math.round(abs));

  return safe < 0 ? `-FCFA ${formattedNumber}` : `FCFA ${formattedNumber}`;
}

export const formatFCFA = formatCurrency;
