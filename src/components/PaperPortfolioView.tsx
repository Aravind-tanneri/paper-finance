import { useState } from 'react';
import { CheckCircle2, PlusCircle, Trash2 } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getPriceOnOrBeforeDate, type MarketSeriesDataset } from '../services/marketData';
import type { Currency, Fund, PaperTransaction, SipPlan } from '../types/sip';
import { formatMoney, formatPct } from '../utils/format';
import { calculateXirr } from '../utils/simulator';

interface PaperPortfolioViewProps {
  sips: SipPlan[];
  funds: Fund[];
  transactions: PaperTransaction[];
  marketData: MarketSeriesDataset;
  currency: Currency;
  onExecuteMonthlySip: (date: string) => void;
  onRemoveTransaction: (id: string) => void;
  onClearTransactions: () => void;
}

export function PaperPortfolioView({
  sips,
  funds,
  transactions,
  marketData,
  currency,
  onExecuteMonthlySip,
  onRemoveTransaction,
  onClearTransactions,
}: PaperPortfolioViewProps) {
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const fundMap = new Map(funds.map((f) => [f.id, f]));
  const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
  const monthlyTotal = activeSips.reduce((sum, s) => sum + s.monthlyAmount, 0);

  // Latest delayed price per fund
  const latestPriceByFund = new Map<string, number>();
  for (const fund of funds) {
    const series = marketData.pricesByFund[fund.id];
    const latest = series && series.length > 0 ? series[series.length - 1] : fund.initialNav;
    latestPriceByFund.set(fund.id, latest);
  }

  // Aggregate holdings from paper transactions
  const holdingsMap = new Map<
    string,
    { fundId: string; units: number; invested: number; stampDuty: number }
  >();

  let totalInvested = 0;
  let totalStampDuty = 0;

  for (const tx of transactions) {
    totalInvested += tx.amount;
    totalStampDuty += tx.stampDuty;
    const prev = holdingsMap.get(tx.fundId) ?? {
      fundId: tx.fundId,
      units: 0,
      invested: 0,
      stampDuty: 0,
    };
    prev.units += tx.units;
    prev.invested += tx.amount;
    prev.stampDuty += tx.stampDuty;
    holdingsMap.set(tx.fundId, prev);
  }

  let currentValue = 0;
  for (const h of holdingsMap.values()) {
    const latestPrice = latestPriceByFund.get(h.fundId) ?? 0;
    currentValue += h.units * latestPrice;
  }

  const totalGain = currentValue - totalInvested;
  const returnPct = totalInvested > 0 ? (totalGain / totalInvested) * 100 : 0;
  const paperXirr = calculateXirr([
    ...transactions.map((tx) => ({
      amount: -tx.amount,
      date: new Date(`${tx.date}T00:00:00`),
    })),
    ...(currentValue > 0 ? [{ amount: currentValue, date: new Date() }] : []),
  ]);

  // Build cumulative chart points grouped by transaction date
  const sortedTx = [...transactions].sort((a, b) => a.date.localeCompare(b.date));
  const chartPoints: Array<{
    date: string;
    invested: number;
    value: number;
    contribution: number;
    stampDuty: number;
  }> = [];
  let runningInvested = 0;
  let runningStamp = 0;
  let dateContribution = 0;
  const runningUnits = new Map<string, number>();

  for (let i = 0; i < sortedTx.length; i++) {
    const tx = sortedTx[i];
    runningInvested += tx.amount;
    runningStamp += tx.stampDuty;
    dateContribution += tx.amount;
    runningUnits.set(tx.fundId, (runningUnits.get(tx.fundId) ?? 0) + tx.units);

    const isLastOfDate = i === sortedTx.length - 1 || sortedTx[i + 1].date !== tx.date;
    if (isLastOfDate) {
      let valAtDate = 0;
      for (const [fId, units] of runningUnits.entries()) {
        const price =
          i === sortedTx.length - 1
            ? (latestPriceByFund.get(fId) ?? tx.priceAtBuy)
            : getPriceOnOrBeforeDate(marketData, fId, tx.date, tx.priceAtBuy);
        valAtDate += units * price;
      }
      chartPoints.push({
        date: tx.date,
        invested: Math.round(runningInvested),
        value: Math.round(valAtDate),
        contribution: dateContribution,
        stampDuty: runningStamp,
      });
      dateContribution = 0;
    }
  }

  let peakValue = 0;
  let maxDrawdownPct = 0;
  let maxDrawdownAmt = 0;
  let bestPeriod = { label: '-', pct: -Infinity };
  let worstPeriod = { label: '-', pct: Infinity };
  let periodsInRed = 0;

  for (let i = 0; i < chartPoints.length; i++) {
    const curr = chartPoints[i];
    if (curr.value > peakValue) peakValue = curr.value;
    if (peakValue > 0) {
      const ddAmt = peakValue - curr.value;
      const ddPct = (ddAmt / peakValue) * 100;
      if (ddPct > maxDrawdownPct) {
        maxDrawdownPct = ddPct;
        maxDrawdownAmt = ddAmt;
      }
    }
    if (curr.value + curr.stampDuty < curr.invested) {
      periodsInRed++;
    }
    if (i > 0) {
      const prev = chartPoints[i - 1];
      if (prev.value > 0) {
        const marketChange = curr.value - prev.value - curr.contribution;
        const pct = (marketChange / prev.value) * 100;
        if (pct > bestPeriod.pct) bestPeriod = { label: curr.date, pct };
        if (pct < worstPeriod.pct) worstPeriod = { label: curr.date, pct };
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Action Bar + KPIs */}
      <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
        <div className="flex flex-col gap-4 border-b border-paper-300/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-ink-900">
                Paper Portfolio
              </h2>
              
            </div>
            <p className="mt-0.5 text-xs text-ink-600">
              Execute your monthly SIPs at the latest delayed NAV ({marketData.lastUpdatedDate}) and
              track how your portfolio moves over time.
            </p>
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <input
              type="date"
              value={tradeDate}
              onChange={(e) => setTradeDate(e.target.value)}
              aria-label="SIP execution date"
              className="w-full rounded-lg border border-paper-300 bg-paper-100 px-2.5 py-2 text-xs text-ink-900 focus:border-paper-400 focus:outline-none sm:w-auto sm:py-1.5"
            />
            <button
              type="button"
              disabled={activeSips.length === 0}
              onClick={() => onExecuteMonthlySip(tradeDate)}
              className="inline-flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <PlusCircle className="h-4 w-4 shrink-0" />
              Invest Monthly SIP ({formatMoney(monthlyTotal, currency)})
            </button>
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 p-3.5">
            <div className="text-xs text-ink-600">Paper Invested</div>
            <div className="mt-1 text-xl font-semibold text-ink-900 tabular-nums">
              {formatMoney(totalInvested, currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-600">
              {transactions.length} {transactions.length === 1 ? 'order' : 'orders'} logged
            </div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 p-3.5">
            <div className="text-xs text-ink-600">Current Value (Delayed NAV)</div>
            <div className="mt-1 text-xl font-semibold text-ink-900 tabular-nums">
              {formatMoney(currentValue, currency)}
            </div>
            <div
              className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                totalGain >= 0 ? 'text-emerald-600' : 'text-rose-700'
              }`}
            >
              {formatMoney(totalGain, currency)} ({formatPct(returnPct)})
              {paperXirr !== null && (
                <span className="ml-1 text-ink-600">· {formatPct(paperXirr)} XIRR</span>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 p-3.5">
            <div className="text-xs text-ink-600">Next Monthly SIP</div>
            <div className="mt-1 text-xl font-semibold text-ink-900 tabular-nums">
              {formatMoney(monthlyTotal, currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-600">
              Across {activeSips.length} active {activeSips.length === 1 ? 'fund' : 'funds'}
            </div>
          </div>

          <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 p-3.5">
            <div className="text-xs text-ink-600">Stamp Duty Paid</div>
            <div className="mt-1 text-xl font-semibold text-ink-900 tabular-nums">
              {formatMoney(totalStampDuty, currency)}
            </div>
            <div className="mt-0.5 text-[11px] text-ink-600">0.005% on purchases</div>
          </div>
        </div>

        {/* Chart or Empty State */}
        <div className="mt-5">
          {chartPoints.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-paper-300 bg-paper-100/70 px-4 py-10 text-center">
              <CheckCircle2 className="h-8 w-8 text-paper-600" />
              <p className="mt-2 text-sm font-medium text-ink-900">
                Ready to place your first paper SIP
              </p>
              <p className="mt-1 max-w-md text-xs text-ink-600">
                Click <strong>Invest Monthly SIP</strong> above to log your first installment at
                today&apos;s NAV.
              </p>
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartPoints} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="paperGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} tickLine={false} axisLine={false} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    tickLine={false}
                    axisLine={false}
                    width={68}
                    tickFormatter={(v: number) => formatMoney(v, currency, true)}
                  />
                  <Tooltip
                    formatter={(val, name) => [
                      formatMoney(Number(val), currency),
                      name === 'value' ? 'Current Value' : 'Invested',
                    ]}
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
                    fill="url(#paperGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {chartPoints.length > 1 && (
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
              <div className="text-[11px] font-medium text-ink-600">Worst Period</div>
              <div
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  Number.isFinite(worstPeriod.pct) && worstPeriod.pct >= 0
                    ? 'text-emerald-700'
                    : 'text-rose-700'
                }`}
              >
                {Number.isFinite(worstPeriod.pct) ? formatPct(worstPeriod.pct) : '—'}
              </div>
              <div className="text-[11px] text-ink-600">{worstPeriod.label}</div>
            </div>

            <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
              <div className="text-[11px] font-medium text-ink-600">Best Period</div>
              <div
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  Number.isFinite(bestPeriod.pct) && bestPeriod.pct < 0
                    ? 'text-rose-700'
                    : 'text-emerald-700'
                }`}
              >
                {Number.isFinite(bestPeriod.pct) ? formatPct(bestPeriod.pct) : '—'}
              </div>
              <div className="text-[11px] text-ink-600">{bestPeriod.label}</div>
            </div>

            <div className="rounded-lg border border-paper-300/60 bg-paper-200/70 px-3 py-2">
              <div className="text-[11px] font-medium text-ink-600">Periods Below Invested</div>
              <div className="mt-0.5 text-sm font-semibold text-ink-900 tabular-nums">
                {periodsInRed} / {chartPoints.length}
              </div>
              <div className="text-[11px] text-ink-600">Dates in the red</div>
            </div>
          </div>
        )}
      </section>

      {/* Paper Holdings + Transaction Ledger */}
      {transactions.length > 0 && (
        <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-ink-900">Paper SIP Ledger</h3>
              <p className="text-xs text-ink-600">
                Every mock installment recorded (saved locally &amp; exported to Excel)
              </p>
            </div>
            <button
              type="button"
              onClick={onClearTransactions}
              className="text-xs font-medium text-rose-700 hover:underline"
            >
              Clear Ledger
            </button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead>
                <tr className="border-b border-paper-300 text-[11px] font-medium uppercase tracking-wider text-ink-600">
                  <th className="pb-2">Date</th>
                  <th className="pb-2">Fund / Index</th>
                  <th className="pb-2 text-right">Amount</th>
                  <th className="pb-2 text-right">Buy NAV</th>
                  <th className="pb-2 text-right">Units</th>
                  <th className="pb-2 text-right">Latest NAV</th>
                  <th className="pb-2 text-right">Current Value</th>
                  <th className="pb-2 text-right" />
                </tr>
              </thead>
              <tbody className="divide-y divide-paper-300/60 tabular-nums">
                {[...transactions].reverse().map((tx) => {
                  const fund = fundMap.get(tx.fundId);
                  const latestNav = latestPriceByFund.get(tx.fundId) ?? tx.priceAtBuy;
                  const currVal = tx.units * latestNav;
                  return (
                    <tr key={tx.id} className="hover:bg-paper-200/50">
                      <td className="py-2.5 text-ink-600">{tx.date}</td>
                      <td className="py-2.5 font-medium text-ink-900">
                        {fund?.name ?? tx.fundId}
                      </td>
                      <td className="py-2.5 text-right text-ink-900">
                        {formatMoney(tx.amount, currency)}
                      </td>
                      <td className="py-2.5 text-right text-ink-600">
                        {tx.priceAtBuy.toFixed(2)}
                      </td>
                      <td className="py-2.5 text-right text-ink-600">{tx.units.toFixed(3)}</td>
                      <td className="py-2.5 text-right text-ink-600">{latestNav.toFixed(2)}</td>
                      <td className="py-2.5 text-right font-semibold text-ink-900">
                        {formatMoney(currVal, currency)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRemoveTransaction(tx.id)}
                          aria-label="Delete transaction"
                          className="rounded p-1 text-ink-400 hover:bg-rose-50 hover:text-rose-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
