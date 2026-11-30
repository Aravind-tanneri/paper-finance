import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import type { Currency, MonthlySnapshot } from '../types/sip';
import { formatMoney, formatPct } from '../utils/format';

interface PerformanceChartProps {
  snapshots: MonthlySnapshot[];
  labels: string[];
  monthsSimulated: number;
  startMonthIdx: number;
  onChangeMonths: (months: number) => void;
  onChangeStartMonth: (startIdx: number) => void;
  currency: Currency;
}

export function PerformanceChart({
  snapshots,
  labels,
  monthsSimulated,
  startMonthIdx,
  onChangeMonths,
  onChangeStartMonth,
  currency,
}: PerformanceChartProps) {
  const maxMonths = Math.max(1, labels.length - startMonthIdx);
  const clampedMonths = Math.min(monthsSimulated, maxMonths);
  const elapsedMonths = Math.max(0, clampedMonths - 1);

  const chartData = snapshots.slice(1).map((s) => ({
    label: s.label,
    monthIndex: s.monthIndex,
    invested: Math.round(s.totalInvested),
    value: Math.round(s.portfolioValue),
    gain: Math.round(s.gain),
    returnPct: s.returnPct,
    costs: Math.round(s.cumulativeExpenseDrag + s.cumulativeStampDuty),
  }));

  // Volatility & drawdown stats from the simulated curve
  let peakValue = 0;
  let maxDrawdownPct = 0;
  let maxDrawdownAmt = 0;
  let bestMonth = { label: '-', pct: -Infinity };
  let worstMonth = { label: '-', pct: Infinity };
  let monthsInRed = 0;

  for (let i = 1; i < snapshots.length; i++) {
    const curr = snapshots[i];
    const prev = snapshots[i - 1];

    if (curr.portfolioValue > peakValue) {
      peakValue = curr.portfolioValue;
    }
    if (peakValue > 0) {
      const ddAmt = peakValue - curr.portfolioValue;
      const ddPct = (ddAmt / peakValue) * 100;
      if (ddPct > maxDrawdownPct) {
        maxDrawdownPct = ddPct;
        maxDrawdownAmt = ddAmt;
      }
    }

    if (curr.gain < -curr.cumulativeStampDuty) {
      monthsInRed++;
    }

    if (prev.portfolioValue > 0) {
      const marketValueChange =
        curr.portfolioValue - prev.portfolioValue - curr.monthlyContribution;
      const monthlyPct = (marketValueChange / prev.portfolioValue) * 100;
      if (monthlyPct > bestMonth.pct) bestMonth = { label: curr.label, pct: monthlyPct };
      if (monthlyPct < worstMonth.pct) worstMonth = { label: curr.label, pct: monthlyPct };
    }
  }

  return (
    <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
      <div className="flex flex-col gap-4 border-b border-paper-300/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink-900">
            Historical SIP Performance (Real Monthly Prices)
          </h2>
          <p className="text-xs text-ink-600">
            Backtested on real month-end NAVs &amp; index closes ({labels[0]} – {labels[labels.length - 1]})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeMonths(Math.min(maxMonths, monthsSimulated + 1))}
            className="rounded-lg border border-paper-300 bg-paper-100 px-2.5 py-1.5 text-xs font-medium text-ink-900 transition hover:bg-paper-200"
          >
            +1M
          </button>
          <button
            type="button"
            onClick={() => onChangeMonths(Math.min(maxMonths, monthsSimulated + 6))}
            className="rounded-lg border border-paper-300 bg-paper-100 px-2.5 py-1.5 text-xs font-medium text-ink-900 transition hover:bg-paper-200"
          >
            +6M
          </button>
          <button
            type="button"
            onClick={() => onChangeMonths(Math.min(maxMonths, monthsSimulated + 12))}
            className="rounded-lg border border-emerald-600 bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            +1Y
          </button>
          <button
            type="button"
            onClick={() => onChangeMonths(Math.min(maxMonths, 13))}
            title="Reset to 12 months elapsed (1Y)"
            className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-100 px-2.5 py-1.5 text-xs font-medium text-ink-600 transition hover:bg-paper-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            1Y
          </button>
        </div>
      </div>

      {/* Start month + duration slider */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2.5 text-xs text-ink-600 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
          <label className="flex items-center gap-1.5">
            <span className="font-medium">Start:</span>
            <select
              value={startMonthIdx}
              onChange={(e) => onChangeStartMonth(Number(e.target.value))}
              className="rounded-md border border-paper-300 bg-paper-100 px-2 py-1 text-xs font-medium text-ink-900 focus:border-paper-400 focus:outline-none"
            >
              {labels.slice(0, Math.max(1, labels.length - 1)).map((lbl, idx) => (
                <option key={lbl} value={idx}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <span className="shrink-0 font-medium">Duration:</span>
            <input
              type="range"
              min={1}
              max={maxMonths}
              value={clampedMonths}
              onChange={(e) => onChangeMonths(Number(e.target.value))}
              aria-label="Duration elapsed"
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#D4A373] sm:w-44 sm:flex-none"
            />
            <span className="shrink-0 whitespace-nowrap font-semibold text-ink-900 tabular-nums">
              {elapsedMonths}m{elapsedMonths >= 12 ? ` (${(elapsedMonths / 12).toFixed(1)}y)` : ''}
            </span>
            <div className="inline-flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={monthsSimulated <= 1}
                onClick={() => onChangeMonths(Math.max(1, monthsSimulated - 1))}
                title="Previous month"
                className="inline-flex items-center rounded-md border border-paper-300 bg-paper-100 p-1.5 text-ink-900 transition hover:bg-paper-200 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={monthsSimulated >= maxMonths}
                onClick={() => onChangeMonths(Math.min(maxMonths, monthsSimulated + 1))}
                title="Advance 1 month"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-600 bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Next Month
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-ink-600">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" />
            Portfolio Value
          </span>
          <span className="inline-flex items-center gap-1.5 text-ink-600">
            <span className="h-2.5 w-2.5 rounded-full bg-[#94A3B8]" />
            Total Invested
          </span>
        </div>
      </div>

      <div className="mt-4 h-72 w-full sm:h-80">
        {chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-ink-400">
            Enable at least one SIP to view performance.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="portfolioGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#475569' }}
                tickLine={false}
                axisLine={false}
                minTickGap={24}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                axisLine={false}
                width={68}
                tickFormatter={(val: number) => formatMoney(val, currency, true)}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const point = payload[0].payload as (typeof chartData)[number];
                  return (
                    <div className="rounded-lg border border-paper-300 bg-paper-50 p-3 text-xs shadow-md">
                      <div className="font-semibold text-ink-900">
                        {point.label} (Month {point.monthIndex})
                      </div>
                      <div className="mt-1.5 space-y-1 tabular-nums">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-600">Portfolio Value</span>
                          <span className="font-semibold text-paper-600">
                            {formatMoney(point.value, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-600">Total Invested</span>
                          <span className="font-medium text-ink-900">
                            {formatMoney(point.invested, currency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 border-t border-paper-300/60 pt-1">
                          <span className="text-ink-600">Net Gain</span>
                          <span
                            className={`font-semibold ${
                              point.gain >= 0 ? 'text-[#4D7C0F]' : 'text-rose-700'
                            }`}
                          >
                            {formatMoney(point.gain, currency)} ({formatPct(point.returnPct)})
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-ink-600">Rough Costs</span>
                          <span className="text-paper-600">{formatMoney(point.costs, currency)}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="invested"
                stroke="#94A3B8"
                strokeWidth={1.75}
                strokeDasharray="4 4"
                fill="transparent"
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#2563EB"
                strokeWidth={2.25}
                fill="url(#portfolioGrad)"
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {chartData.length > 1 && (
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-paper-300/70 pt-4 sm:grid-cols-4">
          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
            <div className="text-[11px] font-medium text-ink-600">Max Drawdown</div>
            <div className="mt-0.5 text-sm font-semibold text-rose-700 tabular-nums">
              -{maxDrawdownPct.toFixed(1)}%
            </div>
            <div className="text-[11px] text-ink-600 tabular-nums">
              -{formatMoney(maxDrawdownAmt, currency)} from peak
            </div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
            <div className="text-[11px] font-medium text-ink-600">Worst Month</div>
            <div
              className={`mt-0.5 text-sm font-semibold tabular-nums ${
                Number.isFinite(worstMonth.pct) && worstMonth.pct >= 0
                  ? 'text-emerald-700'
                  : 'text-rose-700'
              }`}
            >
              {Number.isFinite(worstMonth.pct) ? formatPct(worstMonth.pct) : '—'}
            </div>
            <div className="text-[11px] text-ink-600">{worstMonth.label}</div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
            <div className="text-[11px] font-medium text-ink-600">Best Month</div>
            <div
              className={`mt-0.5 text-sm font-semibold tabular-nums ${
                Number.isFinite(bestMonth.pct) && bestMonth.pct < 0
                  ? 'text-rose-700'
                  : 'text-emerald-700'
              }`}
            >
              {Number.isFinite(bestMonth.pct) ? formatPct(bestMonth.pct) : '—'}
            </div>
            <div className="text-[11px] text-ink-600">{bestMonth.label}</div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
            <div className="text-[11px] font-medium text-ink-600">Months Below Invested</div>
            <div className="mt-0.5 text-sm font-semibold text-ink-900 tabular-nums">
              {monthsInRed} / {chartData.length}
            </div>
            <div className="text-[11px] text-ink-600">Months in the red</div>
          </div>
        </div>
      )}
    </section>
  );
}
