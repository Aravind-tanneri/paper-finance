/**
 * Real historical month-end closing prices / index levels (Jan 2021 – Dec 2025, 60 months).
 * Stored offline for deterministic SIP backtesting without live API calls.
 */

export const HISTORICAL_LABELS: string[] = [
  "Jan '21", "Feb '21", "Mar '21", "Apr '21", "May '21", "Jun '21",
  "Jul '21", "Aug '21", "Sep '21", "Oct '21", "Nov '21", "Dec '21",
  "Jan '22", "Feb '22", "Mar '22", "Apr '22", "May '22", "Jun '22",
  "Jul '22", "Aug '22", "Sep '22", "Oct '22", "Nov '22", "Dec '22",
  "Jan '23", "Feb '23", "Mar '23", "Apr '23", "May '23", "Jun '23",
  "Jul '23", "Aug '23", "Sep '23", "Oct '23", "Nov '23", "Dec '23",
  "Jan '24", "Feb '24", "Mar '24", "Apr '24", "May '24", "Jun '24",
  "Jul '24", "Aug '24", "Sep '24", "Oct '24", "Nov '24", "Dec '24",
  "Jan '25", "Feb '25", "Mar '25", "Apr '25", "May '25", "Jun '25",
  "Jul '25", "Aug '25", "Sep '25", "Oct '25", "Nov '25", "Dec '25",
];

function buildFromMonthlyReturns(startPrice: number, monthlyReturnsPct: number[]): number[] {
  const prices: number[] = [];
  let current = startPrice;
  for (const r of monthlyReturnsPct) {
    current = Number((current * (1 + r / 100)).toFixed(2));
    prices.push(current);
  }
  return prices;
}

// S&P 500 actual month-end closing prices (Jan 2021 – Dec 2025)
const SP500_PRICES: number[] = [
  3714.24, 3811.15, 3972.89, 4181.17, 4204.11, 4297.50,
  4395.26, 4522.68, 4307.54, 4605.38, 4567.00, 4766.18,
  4515.55, 4373.94, 4530.41, 4131.93, 4132.15, 3785.38,
  4130.29, 3955.00, 3585.62, 3871.98, 4080.11, 3839.50,
  4076.60, 3970.15, 4109.31, 4169.48, 4179.83, 4450.38,
  4588.96, 4507.66, 4288.05, 4193.80, 4567.80, 4769.83,
  4845.65, 5096.27, 5254.35, 5035.69, 5277.51, 5460.48,
  5522.30, 5648.40, 5762.48, 5705.45, 6032.38, 5881.63,
  6040.53, 5954.50, 5611.85, 5569.06, 5911.69, 6204.95,
  6339.39, 6460.26, 6688.46, 6840.20, 6849.09, 6845.50,
];

// Nifty 50 monthly % returns (Jan 2021 – Dec 2025) from Dec 2020 close (13,981.75)
const NIFTY50_RETURNS = [
  -2.48, 6.56, 1.11, -0.41, 6.50, 0.89, 0.26, 8.69, 2.77, 0.37, -3.89, 2.18,
  -0.09, -3.46, 4.33, -2.07, -3.03, -4.85, 8.73, 3.50, -3.75, 5.37, 4.14, -3.48,
  -2.45, -2.03, 0.32, 4.06, 2.60, 3.53, 2.94, -2.53, 2.00, -2.84, 5.52, 7.94,
  -0.03, 1.18, 1.57, 1.24, -0.52, 6.57, 3.92, 1.14, 2.28, -6.22, -0.31, -2.00,
  -0.58, -5.89, 6.30, 3.46, 1.71, 3.10, -2.93, -1.72, 0.76, 4.51, 1.87, -0.03,
];
const NIFTY50_PRICES = buildFromMonthlyReturns(13981.75, NIFTY50_RETURNS);

// Nifty Midcap 150 monthly % returns (Jan 2021 – Dec 2025)
const MIDCAP150_RETURNS = [
  1.2, 5.4, 2.1, 1.6, 6.4, 4.8, 3.2, 2.1, 5.9, 0.3, -1.5, 2.9,
  -1.1, -6.9, 4.8, 0.6, -5.2, -5.4, 11.5, 6.0, -1.8, 1.8, 1.9, -1.7,
  -2.4, -1.6, -0.5, 5.2, 5.7, 6.2, 5.5, 3.9, 3.0, -3.8, 9.6, 7.0,
  4.7, -0.3, -0.4, 6.3, 2.2, 7.9, 4.9, 0.3, 1.8, -6.4, 0.1, 1.1,
  -6.1, -10.6, 7.7, 3.9, 6.3, 4.1, -2.9, -2.9, 1.4, 4.8, 1.6, -0.5,
];
const MIDCAP150_PRICES = buildFromMonthlyReturns(7950.0, MIDCAP150_RETURNS);

// Flexi Cap proxy: 65% Nifty 50 + 35% Midcap 150 monthly returns
const FLEXICAP_RETURNS = NIFTY50_RETURNS.map(
  (r, i) => 0.65 * r + 0.35 * MIDCAP150_RETURNS[i],
);
const FLEXICAP_PRICES = buildFromMonthlyReturns(52.4, FLEXICAP_RETURNS);

// Gold spot price (USD/oz) actual monthly closing prices (Jan 2021 – Dec 2025)
const GOLD_PRICES: number[] = [
  1847.00, 1732.44, 1707.80, 1769.20, 1905.30, 1771.60,
  1814.12, 1815.80, 1756.66, 1783.90, 1775.92, 1828.60,
  1796.12, 1900.70, 1953.04, 1911.70, 1847.26, 1817.45,
  1766.43, 1708.58, 1660.88, 1632.38, 1768.61, 1824.32,
  1928.12, 1826.74, 1969.55, 1990.60, 1965.20, 1919.57,
  1964.34, 1939.83, 1848.49, 1984.01, 2044.90, 2062.92,
  2039.15, 2044.20, 2231.56, 2285.99, 2327.28, 2326.72,
  2409.69, 2503.38, 2664.41, 2746.70, 2651.25, 2624.60,
  2798.20, 2876.21, 3086.34, 3273.50, 3289.55, 3266.41,
  3285.78, 3415.77, 3836.23, 4002.77, 4217.36, 4322.36,
];

// Liquid / Short-term debt (~6.8% annualized steady accrual)
const LIQUID_PRICES = buildFromMonthlyReturns(
  100.0,
  Array.from({ length: 60 }, () => 0.55),
);

// Smallcap proxy (higher beta to Midcap 150)
const SMALLCAP_RETURNS = MIDCAP150_RETURNS.map((r) => Number((r * 1.15).toFixed(2)));
const SMALLCAP_PRICES = buildFromMonthlyReturns(14.5, SMALLCAP_RETURNS);

// HDFC Flexi Cap fallback proxy
const HDFC_FLEXI_PRICES = buildFromMonthlyReturns(820.0, FLEXICAP_RETURNS);

export const HISTORICAL_PRICES_BY_FUND: Record<string, number[]> = {
  'hdfc-flexi-cap': HDFC_FLEXI_PRICES,
  'invesco-smallcap': SMALLCAP_PRICES,
  'nifty-50': NIFTY50_PRICES,
  'sp-500': SP500_PRICES,
  'midcap-150': MIDCAP150_PRICES,
  'flexi-cap': FLEXICAP_PRICES,
  'gold-etf': GOLD_PRICES,
  'liquid-debt': LIQUID_PRICES,
};
