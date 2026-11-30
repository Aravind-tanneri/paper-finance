import { ArrowUpRight, ArrowDownRight, Calendar, Coins, TrendingUp, Wallet } from 'lucide-react';
import type { Currency, MonthlySnapshot } from '../types/sip';
import { formatMoney, formatPct } from '../utils/format';

interface SummaryCardsProps {
  latest: MonthlySnapshot;
  xirrPct: number | null;
  monthlySipTotal: number;
  activeSipCount: number;
  monthsSimulated: number;
  currency: Currency;
}

export function SummaryCards({
  latest,
  xirrPct,
  monthlySipTotal,
  activeSipCount,
  monthsSimulated,
  currency,
}: SummaryCardsProps) {
  const isPositive = latest.gain >= 0;
  const totalCosts = latest.cumulativeExpenseDrag + latest.cumulativeStampDuty;
  const elapsedMonths = Math.max(0, monthsSimulated - 1);
  const inflationAdjustedPortfolio =
    latest.portfolioValue / Math.pow(1.06, elapsedMonths / 12);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
        <div className="flex items-center justify-between text-xs font-medium text-ink-600">
          <span>Monthly SIP</span>
          <Calendar className="h-4 w-4 text-ink-400" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight text-ink-900 tabular-nums">
          {formatMoney(monthlySipTotal, currency)}
        </div>
        <p className="mt-1 text-xs text-ink-600">
          Across {activeSipCount} active {activeSipCount === 1 ? 'fund' : 'funds'}
        </p>
      </div>

      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
        <div className="flex items-center justify-between text-xs font-medium text-ink-600">
          <span>Total Invested</span>
          <Wallet className="h-4 w-4 text-ink-400" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight text-ink-900 tabular-nums">
          {formatMoney(latest.totalInvested, currency)}
        </div>
        <p className="mt-1 text-xs text-ink-600">
          {monthsSimulated} {monthsSimulated === 1 ? 'installment' : 'installments'} ({elapsedMonths}m elapsed)
        </p>
      </div>

      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
        <div className="flex items-center justify-between text-xs font-medium text-ink-600">
          <span>Portfolio Value</span>
          <TrendingUp className="h-4 w-4 text-paper-600" />
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-2xl font-semibold tracking-tight text-ink-900 tabular-nums">
            {formatMoney(latest.portfolioValue, currency)}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-xs font-medium tabular-nums">
          {isPositive ? (
            <span className="inline-flex items-center text-emerald-600">
              <ArrowUpRight className="mr-0.5 h-3.5 w-3.5" />
              {formatMoney(latest.gain, currency)} ({formatPct(latest.returnPct)})
            </span>
          ) : (
            <span className="inline-flex items-center text-rose-700">
              <ArrowDownRight className="mr-0.5 h-3.5 w-3.5" />
              {formatMoney(latest.gain, currency)} ({formatPct(latest.returnPct)})
            </span>
          )}
          {xirrPct !== null && (
            <span className="text-[11px] font-semibold text-ink-600">
              · {formatPct(xirrPct)} XIRR
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-ink-600 tabular-nums">
          Real (6% inf.): {formatMoney(inflationAdjustedPortfolio, currency)}
        </p>
      </div>

      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
        <div className="flex items-center justify-between text-xs font-medium text-ink-600">
          <span>Rough Costs (So Far)</span>
          <Coins className="h-4 w-4 text-paper-400" />
        </div>
        <div className="mt-2 text-2xl font-semibold tracking-tight text-ink-900 tabular-nums">
          {formatMoney(totalCosts, currency)}
        </div>
        <p className="mt-1 text-xs text-ink-600 tabular-nums">
          TER drag {formatMoney(latest.cumulativeExpenseDrag, currency)} · Duty{' '}
          {formatMoney(latest.cumulativeStampDuty, currency)}
        </p>
      </div>
    </div>
  );
}
