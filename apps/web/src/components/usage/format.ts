/** How Usage writes money and counts. */
export const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
export const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Small spend keeps its cents' fractions, so a cheap day doesn't read as free. */
export function usd(amount: number): string {
  return amount > 0 && amount < 1 ? `$${amount.toFixed(3)}` : dollars.format(amount);
}
