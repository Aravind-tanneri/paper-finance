export type Currency = 'INR' | 'USD';

export type FundCategory =
  | 'Large Cap Index'
  | 'US Equity Index'
  | 'Midcap Index'
  | 'Small Cap'
  | 'Flexi Cap'
  | 'Gold ETF'
  | 'Debt / Liquid';

export interface Fund {
  id: string;
  name: string;
  ticker: string;
  category: FundCategory;
  expectedCagr: number; // annual % e.g. 12.5
  volatility: number; // annual std dev % e.g. 15
  expenseRatio: number; // annual % e.g. 0.20
  exitLoadPct: number; // % if redeemed within 1 year
  stampDutyPct: number; // % on purchase (0.005% standard in India)
  initialNav: number;
  color: string;
  description: string;
}

export interface SipPlan {
  id: string;
  fundId: string;
  monthlyAmount: number;
  stepUpPct: number; // annual % increase on SIP amount
  enabled: boolean;
}

export interface PaperTransaction {
  id: string;
  date: string; // YYYY-MM-DD
  fundId: string;
  amount: number;
  priceAtBuy: number;
  stampDuty: number;
  units: number;
}

export interface FundHoldingSnapshot {
  fundId: string;
  invested: number;
  value: number;
  units: number;
  nav: number;
  expenseDrag: number;
  stampDuty: number;
}

export interface MonthlySnapshot {
  monthIndex: number; // 0 = start, 1 = month 1, etc.
  label: string;
  monthlyContribution: number;
  totalInvested: number;
  portfolioValue: number;
  grossValue: number; // before expense ratio drag
  gain: number;
  returnPct: number;
  cumulativeExpenseDrag: number;
  cumulativeStampDuty: number;
  holdings: Record<string, FundHoldingSnapshot>;
}

export interface ProjectionMilestone {
  years: 1 | 2 | 3 | 5 | 7 | 10;
  months: number;
  totalInvested: number;
  netValue: number;
  grossValue: number;
  estimatedGain: number;
  totalCosts: number;
  expenseDrag: number;
  stampDuty: number;
  exitLoadEstimate: number;
  stcgTax: number;
  ltcgTax: number;
  taxEstimate: number;
  postTaxValue: number;
  inflationAdjustedValue: number;
  netReturnPct: number;
}
