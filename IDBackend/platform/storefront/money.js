// Whole-paise money. Rates arrive from MIS in rupees with at most two
// decimals; everything after that is integer arithmetic.

export const toPaise = (rupees) => {
  const n = Number(rupees);
  if (!Number.isFinite(n) || Math.abs(n) > 1e11) throw new RangeError('Amount out of range.');
  return Math.round(n * 100);
};
export const toRupees = (paise) => paise / 100;
/** a × b ÷ c for whole numbers, rounded half up, without losing precision. */
export function mulDiv(a, b, c) {
  const n = BigInt(a) * BigInt(b), d = BigInt(c);
  const q = (n * 2n + (n < 0n ? -d : d)) / (d * 2n);
  return Number(q);
}
/** Percentages are stored in basis points: 18% = 1800. */
export const percentOf = (paise, basisPoints) => mulDiv(paise, basisPoints, 10000);
export const formatInr = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', {
  minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2,
});
