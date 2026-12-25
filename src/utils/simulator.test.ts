import { describe, expect, it } from 'vitest';
import type { MarketSeriesDataset } from '../services/marketData';
import type { Fund, SipPlan } from '../types/sip';
import {
  calculateProjections,
  calculateXirr,
  parseMonthLabel,
  simulateSipTimeline,
} from './simulator';

const MOCK_FUND: Fund = {
  id: 'test-fund',
  name: 'Test Equity Fund',
  ticker: 'TESTEQ',
  category: 'Flexi Cap',
  expectedCagr: 12,
  volatility: 15,
  expenseRatio: 1.2,
  exitLoadPct: 1.0,
  stampDutyPct: 0.005,
  initialNav: 100,
  color: '#059669',
  description: 'Fund used for unit tests',
};

describe('calculateXirr', () => {
  it('computes ~10% p.a. for a simple 1-year lump sum investment', () => {
    const rate = calculateXirr([
      { amount: -10000, date: new Date('2024-01-01') },
      { amount: 11000, date: new Date('2024-12-31') },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeCloseTo(10.0, 1);
  });

  it('matches known multi-cashflow SIP return closely', () => {
    // Three equal monthly investments of 1000 returning 3100 after ~90 days total
    const rate = calculateXirr([
      { amount: -1000, date: new Date('2025-01-01') },
      { amount: -1000, date: new Date('2025-02-01') },
      { amount: -1000, date: new Date('2025-03-01') },
      { amount: 3300, date: new Date('2025-07-01') },
    ]);
    expect(rate).not.toBeNull();
    expect(rate!).toBeGreaterThan(25);
    expect(rate!).toBeLessThan(35);
  });

  it('returns null when span is under 15 days', () => {
    expect(
      calculateXirr([
        { amount: -1000, date: new Date('2025-01-01') },
        { amount: 1050, date: new Date('2025-01-10') },
      ]),
    ).toBeNull();
  });

  it('returns null when cashflows are all negative or fewer than 2 entries', () => {
    expect(calculateXirr([{ amount: -1000, date: new Date('2025-01-01') }])).toBeNull();
    expect(
      calculateXirr([
        { amount: -1000, date: new Date('2025-01-01') },
        { amount: -1000, date: new Date('2025-06-01') },
      ]),
    ).toBeNull();
  });
});

describe('parseMonthLabel', () => {
  it('parses standard month labels', () => {
    const d1 = parseMonthLabel("Dec '21");
    expect(d1?.getFullYear()).toBe(2021);
    expect(d1?.getMonth()).toBe(11);

    const d2 = parseMonthLabel("Jan '26");
    expect(d2?.getFullYear()).toBe(2026);
    expect(d2?.getMonth()).toBe(0);
  });

  it('returns null for malformed labels', () => {
    expect(parseMonthLabel('Start')).toBeNull();
    expect(parseMonthLabel('2025-01')).toBeNull();
    expect(parseMonthLabel("Foo '24")).toBeNull();
  });
});

describe('simulateSipTimeline', () => {
  const sip: SipPlan = {
    id: 'sip-1',
    fundId: MOCK_FUND.id,
    monthlyAmount: 10000,
    stepUpPct: 0,
    enabled: true,
  };

  it('does NOT double-count TER when live MFAPI NAVs are already net of TER', () => {
    const liveData: MarketSeriesDataset = {
      labels: ["Jan '25", "Feb '25", "Mar '25"],
      pricesByFund: { [MOCK_FUND.id]: [100, 100, 100] },
      liveFundIds: [MOCK_FUND.id],
      source: 'live-delayed',
      lastUpdatedDate: '01-03-2025',
      fetchedAt: Date.now(),
    };

    const snaps = simulateSipTimeline([sip], [MOCK_FUND], 3, 0, liveData);
    const last = snaps[snaps.length - 1];
    expect(last.totalInvested).toBe(30000);
    expect(last.cumulativeExpenseDrag).toBe(0);
    expect(last.portfolioValue).toBeCloseTo(30000 - last.cumulativeStampDuty, 2);
  });

  it('applies TER drag on offline-fallback (gross) series', () => {
    const offlineData: MarketSeriesDataset = {
      labels: ["Jan '25", "Feb '25", "Mar '25"],
      pricesByFund: { [MOCK_FUND.id]: [100, 100, 100] },
      source: 'offline-fallback',
      lastUpdatedDate: 'Offline',
      fetchedAt: Date.now(),
    };

    const snaps = simulateSipTimeline([sip], [MOCK_FUND], 3, 0, offlineData);
    const last = snaps[snaps.length - 1];
    expect(last.cumulativeExpenseDrag).toBeGreaterThan(0);
    expect(last.portfolioValue).toBeLessThan(30000);
  });

  it('applies annual step-up starting from month 13', () => {
    const steppedSip: SipPlan = { ...sip, stepUpPct: 10 };
    const flatData: MarketSeriesDataset = {
      labels: Array.from({ length: 14 }, (_, i) => `M${i}`),
      pricesByFund: { [MOCK_FUND.id]: Array(14).fill(100) },
      liveFundIds: [MOCK_FUND.id],
      source: 'live-delayed',
      lastUpdatedDate: 'test',
      fetchedAt: Date.now(),
    };

    const snaps = simulateSipTimeline([steppedSip], [MOCK_FUND], 13, 0, flatData);
    expect(snaps[12].monthlyContribution).toBe(10000);
    expect(snaps[13].monthlyContribution).toBeCloseTo(11000, 2);
  });
});

describe('calculateProjections', () => {
  const sip: SipPlan = {
    id: 'sip-1',
    fundId: MOCK_FUND.id,
    monthlyAmount: 10000,
    stepUpPct: 0,
    enabled: true,
  };

  it('projects 1Y–10Y milestones net of TER, stamp duty, 1Y exit load, and 6% inflation', () => {
    const results = calculateProjections([sip], [MOCK_FUND], [1, 5, 10]);
    expect(results).toHaveLength(3);

    const oneYear = results[0];
    expect(oneYear.totalInvested).toBe(120000);
    expect(oneYear.exitLoadEstimate).toBeGreaterThan(0);
    expect(oneYear.inflationAdjustedValue).toBeCloseTo(oneYear.netValue / 1.06, 2);

    const fiveYear = results[1];
    expect(fiveYear.totalInvested).toBe(600000);
    expect(fiveYear.exitLoadEstimate).toBe(0);
    expect(fiveYear.netValue).toBeGreaterThan(fiveYear.totalInvested);
    expect(fiveYear.grossValue).toBeGreaterThan(fiveYear.netValue);
  });

  it('compounds existing portfolio positions alongside ongoing SIPs', () => {
    const withoutExisting = calculateProjections([sip], [MOCK_FUND], [1])[0];
    const withExisting = calculateProjections([sip], [MOCK_FUND], [1], {
      [MOCK_FUND.id]: { invested: 50000, currentValue: 60000 },
    })[0];

    expect(withExisting.totalInvested).toBe(withoutExisting.totalInvested + 50000);
    expect(withExisting.netValue).toBeGreaterThan(withoutExisting.netValue + 60000);
  });
});
