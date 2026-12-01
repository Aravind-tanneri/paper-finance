import { useState } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { MarketSeriesDataset } from '../services/marketData';
import type { Currency, Fund, MonthlySnapshot, PaperTransaction, SipPlan } from '../types/sip';
import { formatMoney, formatPct } from '../utils/format';
import type { ExistingFundPosition } from '../utils/simulator';

interface AllocationBreakdownProps {
  mode: 'paper' | 'backtest';
  sips: SipPlan[];
  funds: Fund[];
  transactions: PaperTransaction[];
  marketData: MarketSeriesDataset;
  backtestLatest: MonthlySnapshot;
  existingByFund?: Record<string, ExistingFundPosition>;
  currency: Currency;
}

interface AllocationItem {
  fundId: string;
  name: string;
  ticker: string;
  category: string;
  color: string;
  amount: number;
  invested: number;
  sharePct: number;
  returnPct: number | null;
}

type HorizonOption = 'now' | 1 | 3 | 5 | 7 | 10;
const HORIZON_OPTIONS: HorizonOption[] = ['now', 1, 3, 5, 7, 10];

export function AllocationBreakdown({
  mode,
  sips,
  funds,
  transactions,
  marketData,
  backtestLatest,
  existingByFund,
  currency,
}: AllocationBreakdownProps) {
  const [horizon, setHorizon] = useState<HorizonOption>('now');
  const fundMap = new Map(funds.map((f) => [f.id, f]));
  const items: AllocationItem[] = [];
  let subtitle = '';
  let centerLabel = '';

  if (horizon !== 'now') {
    const months = horizon * 12;
    const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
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

    const rawProjected: Array<{ fund: Fund; value: number; invested: number }> = [];
    for (const fundId of allFundIds) {
      const fund = fundMap.get(fundId);
      if (!fund) continue;

      const monthlyNetRate =
        Math.pow(1 + (fund.expectedCagr - fund.expenseRatio) / 100, 1 / 12) - 1;
      const existing = existingByFund?.[fundId];
      let val = existing?.currentValue ?? 0;
      let inv = existing?.invested ?? 0;
      const fundSips = sipByFund.get(fundId) ?? [];

      for (let m = 1; m <= months; m++) {
        const yearIndex = Math.floor((m - 1) / 12);
        let monthlyAmt = 0;
        for (const sip of fundSips) {
          monthlyAmt += sip.monthlyAmount * Math.pow(1 + sip.stepUpPct / 100, yearIndex);
        }
        const netAmt = monthlyAmt * (1 - fund.stampDutyPct / 100);
        inv += monthlyAmt;
        val = (val + netAmt) * (1 + monthlyNetRate);
      }

      if (val > 0) {
        rawProjected.push({ fund, value: val, invested: inv });
      }
    }

    const totalProjected = rawProjected.reduce((s, r) => s + r.value, 0);
    subtitle = `Projected ${horizon}Y fund weights (net of TER${
      existingByFund ? ', including current portfolio' : ''
    })`;
    centerLabel = `${horizon}Y Projected`;

    for (const r of rawProjected) {
      const gain = r.value - r.invested;
      items.push({
        fundId: r.fund.id,
        name: r.fund.name,
        ticker: r.fund.ticker,
        category: r.fund.category,
        color: r.fund.color,
        amount: r.value,
        invested: r.invested,
        sharePct: totalProjected > 0 ? (r.value / totalProjected) * 100 : 0,
        returnPct: r.invested > 0 ? (gain / r.invested) * 100 : null,
      });
    }
  } else if (mode === 'backtest') {
    const holdings = Object.values(backtestLatest.holdings);
    const totalVal = holdings.reduce((s, h) => s + h.value, 0);
    subtitle = `Backtested portfolio weight at Month ${backtestLatest.monthIndex} (${backtestLatest.label})`;
    centerLabel = 'Backtest Value';

    for (const h of holdings) {
      const fund = fundMap.get(h.fundId);
      if (!fund || h.value <= 0) continue;
      const gain = h.value - h.invested;
      items.push({
        fundId: fund.id,
        name: fund.name,
        ticker: fund.ticker,
        category: fund.category,
        color: fund.color,
        amount: h.value,
        invested: h.invested,
        sharePct: totalVal > 0 ? (h.value / totalVal) * 100 : 0,
        returnPct: h.invested > 0 ? (gain / h.invested) * 100 : null,
      });
    }
  } else if (transactions.length > 0) {
    const byFund = new Map<string, { units: number; invested: number }>();
    for (const tx of transactions) {
      const prev = byFund.get(tx.fundId) ?? { units: 0, invested: 0 };
      prev.units += tx.units;
      prev.invested += tx.amount;
      byFund.set(tx.fundId, prev);
    }

    const rawRows: Array<{ fund: Fund; value: number; invested: number }> = [];
    for (const [fundId, agg] of byFund.entries()) {
      const fund = fundMap.get(fundId);
      if (!fund) continue;
      const series = marketData.pricesByFund[fundId];
      const latestPrice =
        series && series.length > 0 ? series[series.length - 1] : fund.initialNav;
      rawRows.push({ fund, value: agg.units * latestPrice, invested: agg.invested });
    }

    const totalVal = rawRows.reduce((s, r) => s + r.value, 0);
    subtitle = `Current paper portfolio split across ${rawRows.length} ${
      rawRows.length === 1 ? 'fund' : 'funds'
    }`;
    centerLabel = 'Paper Value';

    for (const r of rawRows) {
      const gain = r.value - r.invested;
      items.push({
        fundId: r.fund.id,
        name: r.fund.name,
        ticker: r.fund.ticker,
        category: r.fund.category,
        color: r.fund.color,
        amount: r.value,
        invested: r.invested,
        sharePct: totalVal > 0 ? (r.value / totalVal) * 100 : 0,
        returnPct: r.invested > 0 ? (gain / r.invested) * 100 : null,
      });
    }
  } else {
    const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
    const byFund = new Map<string, number>();
    for (const sip of activeSips) {
      byFund.set(sip.fundId, (byFund.get(sip.fundId) ?? 0) + sip.monthlyAmount);
    }
    const totalSip = Array.from(byFund.values()).reduce((s, v) => s + v, 0);
    subtitle = 'Planned monthly SIP split (log an order above to track live weights)';
    centerLabel = 'Monthly SIP';

    for (const [fundId, amt] of byFund.entries()) {
      const fund = fundMap.get(fundId);
      if (!fund) continue;
      items.push({
        fundId: fund.id,
        name: fund.name,
        ticker: fund.ticker,
        category: fund.category,
        color: fund.color,
        amount: amt,
        invested: amt,
        sharePct: totalSip > 0 ? (amt / totalSip) * 100 : 0,
        returnPct: null,
      });
    }
  }

  items.sort((a, b) => b.amount - a.amount);
  const totalAmount = items.reduce((s, i) => s + i.amount, 0);

  if (items.length === 0) return null;

  return (
    <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
      <div className="flex flex-col gap-3 border-b border-paper-300/70 pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink-900">Fund-Wise Portfolio Allocation</h2>
          <p className="text-xs text-ink-600">{subtitle}</p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
          {HORIZON_OPTIONS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setHorizon(opt)}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                horizon === opt
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt === 'now' ? 'Now' : `${opt}Y`}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 items-center gap-6 md:grid-cols-12">
        {/* Donut Chart */}
        <div className="relative h-52 md:col-span-4">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={items}
                dataKey="amount"
                nameKey="name"
                innerRadius={56}
                outerRadius={82}
                paddingAngle={2}
                stroke="none"
              >
                {items.map((item) => (
                  <Cell key={item.fundId} fill={item.color} />
                ))}
              </Pie>
              <Tooltip
                formatter={(val, _name, props) => {
                  const pct = (props?.payload as AllocationItem | undefined)?.sharePct ?? 0;
                  return [`${formatMoney(Number(val), currency)} (${pct.toFixed(1)}%)`, 'Amount'];
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] font-medium text-ink-600">{centerLabel}</span>
            <span className="text-sm font-bold text-ink-900 tabular-nums">
              {formatMoney(totalAmount, currency, true)}
            </span>
          </div>
        </div>

        {/* Fund Breakdown List */}
        <div className="space-y-3 md:col-span-8">
          {items.map((item) => (
            <div
              key={item.fundId}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="text-sm font-semibold text-ink-900">{item.name}</span>
                  <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-medium text-ink-600">
                    {item.category}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs tabular-nums">
                  <span className="font-bold text-ink-900">
                    {formatMoney(item.amount, currency)}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-ink-600">
                    {item.sharePct.toFixed(1)}%
                  </span>
                </div>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, item.sharePct)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>

              {item.returnPct !== null && (
                <div className="mt-2 flex items-center justify-between text-[11px] text-ink-600 tabular-nums">
                  <span>Invested: {formatMoney(item.invested, currency)}</span>
                  <span
                    className={`font-semibold ${
                      item.returnPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    Return: {formatPct(item.returnPct)}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
