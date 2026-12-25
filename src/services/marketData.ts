import { HISTORICAL_LABELS, HISTORICAL_PRICES_BY_FUND } from '../data/historicalPrices';

export interface MarketSeriesDataset {
  labels: string[]; // e.g. ["Dec '21", ..., "Nov '26"]
  pricesByFund: Record<string, number[]>;
  dailyPricesByFund?: Record<string, Record<string, number>>; // YYYY-MM-DD -> NAV
  liveFundIds?: string[]; // fund IDs whose monthly series came from live MFAPI (already net of TER)
  source: 'live-delayed' | 'offline-fallback';
  lastUpdatedDate: string; // e.g. "27-11-2026"
  fetchedAt: number;
}

const MFAPI_SCHEMES: Record<string, string> = {
  'hdfc-flexi-cap': '118955',
  'invesco-smallcap': '145137',
  'nifty-50': '120716',
  'midcap-150': '147622',
  'flexi-cap': '122639',
  'gold-etf': '119788',
  'liquid-debt': '119800',
};

const CACHE_KEY = 'paper-finance-market-cache-v2';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

function formatMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1, 1);
  return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
}

async function fetchMfapiMonthly(
  schemeCode: string,
): Promise<{
  byMonth: Map<string, number>;
  byDate: Record<string, number>;
  latestDate: string;
}> {
  const res = await fetch(`https://api.mfapi.in/mf/${schemeCode}`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`MFAPI HTTP ${res.status}`);

  const json = (await res.json()) as {
    data?: Array<{ date: string; nav: string }>;
  };
  const rows = json.data ?? [];
  if (rows.length === 0) throw new Error('Empty MFAPI data');

  // MFAPI returns newest first: DD-MM-YYYY
  const byMonth = new Map<string, number>();
  const byDate: Record<string, number> = {};

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const [dd, mm, yyyy] = row.date.split('-');
    if (!dd || !mm || !yyyy) continue;
    const nav = Number(row.nav);
    if (Number.isNaN(nav) || nav <= 0) continue;

    const monthKey = `${yyyy}-${mm}`;
    if (!byMonth.has(monthKey)) {
      byMonth.set(monthKey, nav);
    }
    // Keep ~2.5 years of daily NAVs (~650 trading days) for accurate date-picker backfills
    if (i < 650) {
      byDate[`${yyyy}-${mm}-${dd}`] = nav;
    }
  }

  return { byMonth, byDate, latestDate: rows[0].date };
}

async function fetchSp500Monthly(): Promise<Map<string, number>> {
  const res = await fetch('/api/yf/v8/finance/chart/%5EGSPC?range=5y&interval=1mo', {
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`Yahoo HTTP ${res.status}`);

  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: { quote?: Array<{ close?: Array<number | null> }> };
      }>;
    };
  };

  const result = json.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const byMonth = new Map<string, number>();

  timestamps.forEach((ts, idx) => {
    const close = closes[idx];
    if (typeof close === 'number' && !Number.isNaN(close) && close > 0) {
      const key = formatMonthKey(new Date(ts * 1000));
      byMonth.set(key, Number(close.toFixed(2)));
    }
  });

  if (byMonth.size < 12) throw new Error('Insufficient S&P 500 points');
  return byMonth;
}

export function getOfflineFallbackDataset(): MarketSeriesDataset {
  return {
    labels: HISTORICAL_LABELS,
    pricesByFund: HISTORICAL_PRICES_BY_FUND,
    source: 'offline-fallback',
    lastUpdatedDate: 'Dec 2025 (Offline)',
    fetchedAt: Date.now(),
  };
}

export async function loadDelayedMarketData(forceRefresh = false): Promise<MarketSeriesDataset> {
  if (!forceRefresh) {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as MarketSeriesDataset;
        if (
          cached.source === 'live-delayed' &&
          Date.now() - cached.fetchedAt < CACHE_TTL_MS &&
          Array.isArray(cached.labels) &&
          cached.labels.length >= 12
        ) {
          return cached;
        }
      }
    } catch {
      // Ignore cache read errors
    }
  }

  try {
    const mfEntries = await Promise.allSettled(
      Object.entries(MFAPI_SCHEMES).map(async ([fundId, code]) => ({
        fundId,
        ...(await fetchMfapiMonthly(code)),
      })),
    );

    // Yahoo Finance proxy (/api/yf) is only wired up in Vite dev server.
    // In static production builds without a server proxy, skip the request to avoid 404 noise.
    const sp500Res = import.meta.env.DEV
      ? await fetchSp500Monthly().catch(() => null)
      : null;

    const fundMaps = new Map<string, Map<string, number>>();
    const dailyPricesByFund: Record<string, Record<string, number>> = {};
    const liveFundIds: string[] = [];
    let latestDate = '';

    for (const entry of mfEntries) {
      if (entry.status === 'fulfilled') {
        fundMaps.set(entry.value.fundId, entry.value.byMonth);
        dailyPricesByFund[entry.value.fundId] = entry.value.byDate;
        liveFundIds.push(entry.value.fundId);
        if (!latestDate) latestDate = entry.value.latestDate;
      }
    }

    if (sp500Res) {
      fundMaps.set('sp-500', sp500Res);
    }

    // Need at least 3 live funds to use live-delayed timeline
    if (fundMaps.size < 3) {
      return getOfflineFallbackDataset();
    }

    // Build last 60 month keys ending at the latest month in Nifty 50 (or current month)
    const niftyMap = fundMaps.get('nifty-50');
    const allKeys = Array.from(
      (niftyMap ?? fundMaps.values().next().value!).keys(),
    ).sort();
    const monthKeys = allKeys.slice(-60);
    const labels = monthKeys.map(formatMonthLabel);

    const pricesByFund: Record<string, number[]> = {};
    for (const fundId of Object.keys(HISTORICAL_PRICES_BY_FUND)) {
      const map = fundMaps.get(fundId);
      if (map && map.size >= 12) {
        let lastKnown = HISTORICAL_PRICES_BY_FUND[fundId][0] ?? 100;
        pricesByFund[fundId] = monthKeys.map((k, idx) => {
          const v = map.get(k);
          if (typeof v === 'number') {
            lastKnown = v;
            return v;
          }
          return idx === 0
            ? (HISTORICAL_PRICES_BY_FUND[fundId][0] ?? lastKnown)
            : lastKnown;
        });
      } else {
        // Fallback for any single fund (e.g., S&P 500 if static build without Vite proxy)
        pricesByFund[fundId] = HISTORICAL_PRICES_BY_FUND[fundId].slice(-monthKeys.length);
      }
    }

    const dataset: MarketSeriesDataset = {
      labels,
      pricesByFund,
      dailyPricesByFund,
      liveFundIds,
      source: 'live-delayed',
      lastUpdatedDate: latestDate || labels[labels.length - 1],
      fetchedAt: Date.now(),
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(dataset));
    } catch {
      // Ignore storage quota errors
    }

    return dataset;
  } catch {
    return getOfflineFallbackDataset();
  }
}

/**
 * Looks up the NAV/price for a specific YYYY-MM-DD date (walking back up to 10 days
 * for weekends/holidays), falling back to the monthly series or latest price.
 */
export function getPriceOnOrBeforeDate(
  marketData: MarketSeriesDataset,
  fundId: string,
  isoDate: string,
  fallbackPrice: number,
): number {
  const dailyMap = marketData.dailyPricesByFund?.[fundId];
  if (dailyMap && isoDate) {
    if (typeof dailyMap[isoDate] === 'number') return dailyMap[isoDate];

    // Walk back up to 10 days for weekends/market holidays (in local calendar date, avoiding UTC shift)
    const base = new Date(`${isoDate}T00:00:00`);
    if (!Number.isNaN(base.getTime())) {
      for (let d = 1; d <= 10; d++) {
        const prev = new Date(base);
        prev.setDate(base.getDate() - d);
        const key = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}-${String(prev.getDate()).padStart(2, '0')}`;
        if (typeof dailyMap[key] === 'number') return dailyMap[key];
      }
    }
  }

  // Fallback to monthly label match (handles both "Jul '26" and "Jul 26")
  const parsed = new Date(`${isoDate}T00:00:00`);
  const monthlySeries = marketData.pricesByFund[fundId];
  if (!Number.isNaN(parsed.getTime()) && monthlySeries && monthlySeries.length > 0) {
    const targetMonth = parsed.toLocaleDateString('en-US', { month: 'short' }).toLowerCase();
    const targetYear = String(parsed.getFullYear()).slice(-2);
    const idx = marketData.labels.findIndex((lbl) => {
      const normalized = lbl.replace(/'/g, '').trim().toLowerCase();
      return normalized === `${targetMonth} ${targetYear}`;
    });
    if (idx !== -1 && typeof monthlySeries[idx] === 'number') {
      return monthlySeries[idx];
    }
    return monthlySeries[monthlySeries.length - 1];
  }

  return fallbackPrice;
}
