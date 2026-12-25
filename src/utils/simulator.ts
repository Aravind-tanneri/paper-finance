import { HISTORICAL_LABELS, HISTORICAL_PRICES_BY_FUND } from '../data/historicalPrices';
import type { MarketSeriesDataset } from '../services/marketData';
import type {
  Fund,
  FundHoldingSnapshot,
  MonthlySnapshot,
  ProjectionMilestone,
  SipPlan,
} from '../types/sip';

/**
 * Computes annualized XIRR (%) from dated cashflows (negative = invested, positive = current value).
 * Returns null if span < 15 days or no valid root exists.
 */
export function calculateXirr(
  cashflows: Array<{ amount: number; date: Date }>,
): number | null {
  if (cashflows.length < 2) return null;

  const sorted = [...cashflows].sort((a, b) => a.date.getTime() - b.date.getTime());
  const t0 = sorted[0].date.getTime();
  const tEnd = sorted[sorted.length - 1].date.getTime();
  const spanDays = (tEnd - t0) / (1000 * 60 * 60 * 24);
  if (spanDays < 15) return null;

  const hasNeg = sorted.some((c) => c.amount < 0);
  const hasPos = sorted.some((c) => c.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const years = sorted.map((c) => (c.date.getTime() - t0) / (1000 * 60 * 60 * 24 * 365));

  const npv = (rate: number): number => {
    const base = 1 + rate;
    if (base <= 0) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (let i = 0; i < sorted.length; i++) {
      sum += sorted[i].amount / Math.pow(base, years[i]);
    }
    return sum;
  };

  // Bisection on [-0.95, 5.0] (-95% to +500% p.a.) for guaranteed stability
  let low = -0.95;
  let high = 5.0;
  let fLow = npv(low);
  let fHigh = npv(high);
  if (fLow * fHigh > 0) return null;

  for (let iter = 0; iter < 60; iter++) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-6) return mid * 100;
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }

  return ((low + high) / 2) * 100;
}

const MONTH_ABBR_TO_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Parses a month label like "Dec '21" or "Nov '26" into a Date (1st of that month).
 * Returns null if the label cannot be parsed.
 */
export function parseMonthLabel(label: string): Date | null {
  const match = /^([A-Za-z]{3})\s+'?(\d{2})$/.exec(label.trim());
  if (!match) return null;
  const monthIdx = MONTH_ABBR_TO_INDEX[match[1].toLowerCase()];
  if (monthIdx === undefined) return null;
  const year = 2000 + Number(match[2]);
  return new Date(year, monthIdx, 1);
}

/**
 * Returns gross & net (after expense ratio) monthly price series
 * starting from `startMonthIdx`.
 * If `alreadyNetOfTer` is true (e.g. live MFAPI NAVs, which are already published net of TER),
 * no additional expense ratio drag is subtracted so fees are not double-counted.
 */
function getHistoricalPriceSlice(
  fund: Fund,
  startMonthIdx: number,
  months: number,
  pricesByFund: Record<string, number[]>,
  alreadyNetOfTer = false,
): { grossPrices: number[]; netPrices: number[] } {
  const series = pricesByFund[fund.id] ?? HISTORICAL_PRICES_BY_FUND[fund.id];
  const monthlyExpense = alreadyNetOfTer ? 0 : fund.expenseRatio / 100 / 12;

  if (!series || series.length === 0) {
    return { grossPrices: [fund.initialNav], netPrices: [fund.initialNav] };
  }

  const safeStart = Math.max(0, Math.min(series.length - 1, startMonthIdx));
  const grossPrices: number[] = [series[safeStart]];
  const netPrices: number[] = [series[safeStart]];

  for (let m = 1; m <= months; m++) {
    const idx = Math.min(series.length - 1, safeStart + m - 1);
    const grossPrice = series[idx];
    // Apply cumulative monthly expense ratio drag only when source prices are gross of TER
    const netPrice =
      monthlyExpense > 0 ? grossPrice * Math.pow(1 - monthlyExpense, m) : grossPrice;
    grossPrices.push(grossPrice);
    netPrices.push(netPrice);
  }

  return { grossPrices, netPrices };
}

/**
 * Simulates monthly SIP execution against real historical monthly prices
 * from `startMonthIdx` for `months` installments.
 */
export function simulateSipTimeline(
  sips: SipPlan[],
  funds: Fund[],
  months: number,
  startMonthIdx = 0,
  marketData?: MarketSeriesDataset,
): MonthlySnapshot[] {
  const labels = marketData?.labels ?? HISTORICAL_LABELS;
  const pricesByFund = marketData?.pricesByFund ?? HISTORICAL_PRICES_BY_FUND;
  const maxAvailable = Math.max(1, labels.length - startMonthIdx);
  const clampedMonths = Math.max(1, Math.min(maxAvailable, months));
  const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
  const fundMap = new Map(funds.map((f) => [f.id, f]));

  const liveFundSet = new Set(marketData?.liveFundIds ?? []);
  const priceSeriesByFund = new Map<string, { grossPrices: number[]; netPrices: number[] }>();
  for (const fund of funds) {
    const alreadyNetOfTer =
      marketData?.source === 'live-delayed' && liveFundSet.has(fund.id);
    priceSeriesByFund.set(
      fund.id,
      getHistoricalPriceSlice(
        fund,
        startMonthIdx,
        clampedMonths,
        pricesByFund,
        alreadyNetOfTer,
      ),
    );
  }

  const fundState = new Map<
    string,
    { invested: number; netUnits: number; grossUnits: number; stampDuty: number }
  >();
  for (const fund of funds) {
    fundState.set(fund.id, { invested: 0, netUnits: 0, grossUnits: 0, stampDuty: 0 });
  }

  const snapshots: MonthlySnapshot[] = [];

  for (let m = 0; m <= clampedMonths; m++) {
    let monthlyContribution = 0;

    if (m > 0) {
      const yearIndex = Math.floor((m - 1) / 12);
      for (const sip of activeSips) {
        const fund = fundMap.get(sip.fundId);
        const series = priceSeriesByFund.get(sip.fundId);
        const state = fundState.get(sip.fundId);
        if (!fund || !series || !state) continue;

        const steppedAmount = sip.monthlyAmount * Math.pow(1 + sip.stepUpPct / 100, yearIndex);
        const stampDuty = steppedAmount * (fund.stampDutyPct / 100);
        const netInvestedForUnits = steppedAmount - stampDuty;

        const netPrice = series.netPrices[m];
        const grossPrice = series.grossPrices[m];

        state.invested += steppedAmount;
        state.stampDuty += stampDuty;
        state.netUnits += netInvestedForUnits / netPrice;
        state.grossUnits += steppedAmount / grossPrice;

        monthlyContribution += steppedAmount;
      }
    }

    let totalInvested = 0;
    let portfolioValue = 0;
    let grossValue = 0;
    let cumulativeStampDuty = 0;
    const holdings: Record<string, FundHoldingSnapshot> = {};

    for (const fund of funds) {
      const state = fundState.get(fund.id)!;
      const series = priceSeriesByFund.get(fund.id)!;
      const netPrice = series.netPrices[m];
      const grossPrice = series.grossPrices[m];

      const value = state.netUnits * netPrice;
      const grossVal = state.grossUnits * grossPrice;

      totalInvested += state.invested;
      portfolioValue += value;
      grossValue += grossVal;
      cumulativeStampDuty += state.stampDuty;

      if (state.invested > 0) {
        holdings[fund.id] = {
          fundId: fund.id,
          invested: state.invested,
          value,
          units: state.netUnits,
          nav: netPrice,
          expenseDrag: Math.max(0, grossVal - value - state.stampDuty),
          stampDuty: state.stampDuty,
        };
      }
    }

    const gain = portfolioValue - totalInvested;
    const returnPct = totalInvested > 0 ? (gain / totalInvested) * 100 : 0;
    const cumulativeExpenseDrag = Math.max(0, grossValue - portfolioValue - cumulativeStampDuty);
    const labelIdx = Math.min(labels.length - 1, startMonthIdx + Math.max(0, m - 1));

    snapshots.push({
      monthIndex: m,
      label: m === 0 ? 'Start' : labels[labelIdx],
      monthlyContribution,
      totalInvested,
      portfolioValue,
      grossValue,
      gain,
      returnPct,
      cumulativeExpenseDrag,
      cumulativeStampDuty,
      holdings,
    });
  }

  return snapshots;
}

export interface ExistingFundPosition {
  invested: number;
  currentValue: number;
}

/**
 * Smooth expected-CAGR projection for 1Y, 2Y, 3Y, 5Y, 7Y, 10Y horizons.
 * Optionally includes existing portfolio positions that continue compounding.
 */
export function calculateProjections(
  sips: SipPlan[],
  funds: Fund[],
  horizons: Array<1 | 2 | 3 | 5 | 7 | 10> = [1, 2, 3, 5, 7, 10],
  existingByFund?: Record<string, ExistingFundPosition>,
): ProjectionMilestone[] {
  const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
  const fundMap = new Map(funds.map((f) => [f.id, f]));

  return horizons.map((years) => {
    const months = years * 12;
    let totalInvested = 0;
    let grossValue = 0;
    let netValue = 0;
    let stampDuty = 0;
    let exitLoadEstimate = 0;

    const sipByFund = new Map<string, SipPlan[]>();
    for (const sip of activeSips) {
      const list = sipByFund.get(sip.fundId) ?? [];
      list.push(sip);
      sipByFund.set(sip.fundId, list);
    }

    const allFundIds = new Set<string>([
      ...sipByFund.keys(),
      ...Object.keys(existingByFund ?? {}),
    ]);

    for (const fundId of allFundIds) {
      const fund = fundMap.get(fundId);
      if (!fund) continue;

      const monthlyGrossRate = Math.pow(1 + fund.expectedCagr / 100, 1 / 12) - 1;
      const monthlyNetRate =
        Math.pow(1 + (fund.expectedCagr - fund.expenseRatio) / 100, 1 / 12) - 1;

      const existing = existingByFund?.[fundId];
      let fundNetVal = existing?.currentValue ?? 0;
      let fundGrossVal = existing?.currentValue ?? 0;
      let fundInvested = existing?.invested ?? 0;
      let fundStamp = 0;
      const fundSips = sipByFund.get(fundId) ?? [];

      for (let m = 1; m <= months; m++) {
        const yearIndex = Math.floor((m - 1) / 12);
        let monthlyAmt = 0;
        for (const sip of fundSips) {
          monthlyAmt += sip.monthlyAmount * Math.pow(1 + sip.stepUpPct / 100, yearIndex);
        }
        const duty = monthlyAmt * (fund.stampDutyPct / 100);
        const netAmt = monthlyAmt - duty;

        fundInvested += monthlyAmt;
        fundStamp += duty;
        fundGrossVal = (fundGrossVal + monthlyAmt) * (1 + monthlyGrossRate);
        fundNetVal = (fundNetVal + netAmt) * (1 + monthlyNetRate);
      }

      totalInvested += fundInvested;
      grossValue += fundGrossVal;
      netValue += fundNetVal;
      stampDuty += fundStamp;

      if (years === 1 && fund.exitLoadPct > 0) {
        exitLoadEstimate += fundNetVal * (fund.exitLoadPct / 100);
      }
    }

    const expenseDrag = Math.max(0, grossValue - netValue - stampDuty);
    const totalCosts = expenseDrag + stampDuty + exitLoadEstimate;
    const postTaxValue = netValue - exitLoadEstimate;
    const inflationAdjustedValue = netValue / Math.pow(1.06, years);
    const estimatedGain = netValue - totalInvested;
    const netReturnPct = totalInvested > 0 ? (estimatedGain / totalInvested) * 100 : 0;

    return {
      years,
      months,
      totalInvested,
      netValue,
      grossValue,
      estimatedGain,
      totalCosts,
      expenseDrag,
      stampDuty,
      exitLoadEstimate,
      stcgTax: 0,
      ltcgTax: 0,
      taxEstimate: 0,
      postTaxValue,
      inflationAdjustedValue,
      netReturnPct,
    };
  });
}
