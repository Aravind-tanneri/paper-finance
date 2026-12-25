import { describe, expect, it } from 'vitest';
import { getPriceOnOrBeforeDate, type MarketSeriesDataset } from './marketData';

const DATASET: MarketSeriesDataset = {
  labels: ["Jan '25", "Feb '25", "Mar '25"],
  pricesByFund: {
    'hdfc-flexi-cap': [1800, 1850, 1900],
  },
  dailyPricesByFund: {
    'hdfc-flexi-cap': {
      '2025-03-07': 1895.5, // Friday
      '2025-03-10': 1902.25, // Monday
    },
  },
  liveFundIds: ['hdfc-flexi-cap'],
  source: 'live-delayed',
  lastUpdatedDate: '10-03-2025',
  fetchedAt: Date.now(),
};

describe('getPriceOnOrBeforeDate', () => {
  it('returns the exact NAV when available', () => {
    expect(getPriceOnOrBeforeDate(DATASET, 'hdfc-flexi-cap', '2025-03-10', 100)).toBe(1902.25);
  });

  it('walks back over weekends/holidays to the prior trading day NAV', () => {
    expect(getPriceOnOrBeforeDate(DATASET, 'hdfc-flexi-cap', '2025-03-09', 100)).toBe(1895.5);
  });

  it('falls back to the monthly series when no daily NAV is in range', () => {
    expect(getPriceOnOrBeforeDate(DATASET, 'hdfc-flexi-cap', '2025-02-15', 100)).toBe(1850);
  });

  it('returns fallbackPrice when the fund has no series at all', () => {
    expect(getPriceOnOrBeforeDate(DATASET, 'unknown-fund', '2025-03-10', 123.45)).toBe(123.45);
  });
});
