import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { Currency, Fund, ProjectionMilestone, SipPlan } from '../types/sip';
import { formatMoney } from '../utils/format';

interface ProjectionsSectionProps {
  projections: ProjectionMilestone[];
  sips: SipPlan[];
  funds: Fund[];
  existingPortfolioValue?: number;
  currency: Currency;
}

export function ProjectionsSection({
  projections,
  sips,
  funds,
  existingPortfolioValue = 0,
  currency,
}: ProjectionsSectionProps) {
  const activeSips = sips.filter((s) => s.enabled && s.monthlyAmount > 0);
  const totalMonthly = activeSips.reduce((sum, s) => sum + s.monthlyAmount, 0);
  const fundMap = new Map(funds.map((f) => [f.id, f]));

  const weightedExpenseRatio =
    totalMonthly > 0
      ? activeSips.reduce((sum, s) => {
          const f = fundMap.get(s.fundId);
          return sum + (f ? f.expenseRatio * s.monthlyAmount : 0);
        }, 0) / totalMonthly
      : 0;

  const weightedExpectedCagr =
    totalMonthly > 0
      ? activeSips.reduce((sum, s) => {
          const f = fundMap.get(s.fundId);
          return sum + (f ? f.expectedCagr * s.monthlyAmount : 0);
        }, 0) / totalMonthly
      : 0;

  const chartData = projections.map((p) => ({
    horizon: `${p.years}Y`,
    invested: Math.round(p.totalInvested),
    gain: Math.max(0, Math.round(p.estimatedGain)),
    costs: Math.round(p.totalCosts),
    tax: Math.round(p.taxEstimate),
    postTax: Math.round(p.postTaxValue),
    realValue: Math.round(p.inflationAdjustedValue),
    netValue: Math.round(p.netValue),
  }));

  return (
    <section className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      {/* Left: 1Y, 2Y, 3Y, 5Y Milestone Cards + Bar Chart */}
      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs lg:col-span-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-ink-900">
              Projected 1Y · 2Y · 3Y · 5Y · 7Y · 10Y Outlook
            </h2>
            <p className="text-xs text-ink-600">
              {weightedExpectedCagr.toFixed(1)}% weighted CAGR · net of{' '}
              {weightedExpenseRatio.toFixed(2)}% avg TER
              {existingPortfolioValue > 0
                ? ` · includes current ${formatMoney(existingPortfolioValue, currency, true)} portfolio`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-ink-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#FEF08A]" />
              Invested
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#00B386]" />
              Est. Gain
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {projections.map((p) => (
            <div
              key={p.years}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 transition hover:border-slate-300 hover:bg-white"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">
                    {p.years} Year{p.years > 1 ? 's' : ''}
                  </span>
                  <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 tabular-nums">
                    +{p.netReturnPct.toFixed(1)}%
                  </span>
                </div>

                <div className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                  {formatMoney(p.netValue, currency)}
                </div>
                <div className="mt-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
                  Real <span className="text-slate-700">{formatMoney(p.inflationAdjustedValue, currency, true)}</span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-200/80 pt-2 text-[11px] text-slate-500 tabular-nums">
                <span>In {formatMoney(p.totalInvested, currency, true)}</span>
                <span>Cost {formatMoney(p.totalCosts, currency, true)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              barSize={42}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey="horizon"
                tick={{ fontSize: 12, fill: '#475569' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                axisLine={false}
                width={58}
                tickFormatter={(val: number) => formatMoney(val, currency, true)}
              />
              <Tooltip
                cursor={false}
                content={({ active, payload }) => {
                  if (!active || !payload || payload.length === 0) return null;
                  const row = payload[0].payload as (typeof chartData)[number];
                  return (
                    <div className="rounded-lg border border-paper-300 bg-paper-50 p-3 text-xs shadow-md tabular-nums">
                      <div className="font-semibold text-ink-900">{row.horizon} Projection</div>
                      <div className="mt-1.5 space-y-1">
                        <div className="flex justify-between gap-4">
                          <span className="text-ink-600">Projected Value</span>
                          <span className="font-semibold text-ink-900">
                            {formatMoney(row.netValue, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-ink-600">Invested</span>
                          <span className="text-ink-900">{formatMoney(row.invested, currency)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-ink-600">Est. Gain</span>
                          <span className="text-[#4D7C0F]">{formatMoney(row.gain, currency)}</span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-ink-600">Real Value (6% inf.)</span>
                          <span className="font-medium text-ink-900">
                            {formatMoney(row.realValue, currency)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-4">
                          <span className="text-ink-600">Rough Costs</span>
                          <span className="text-paper-600">{formatMoney(row.costs, currency)}</span>
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <Bar dataKey="invested" stackId="a" fill="#FEF08A" radius={[0, 0, 4, 4]} />
              <Bar dataKey="gain" stackId="a" fill="#00B386" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Right: Rough Costs Breakdown */}
      <div className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs lg:col-span-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-ink-900">Rough Costs Estimate</h2>
          <Info className="h-4 w-4 text-ink-400" />
        </div>
        <p className="mt-0.5 text-xs text-ink-600">
          Approximate fee drag across your active SIP allocation
        </p>

        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between rounded-lg bg-paper-200/70 px-3 py-2.5 text-xs">
            <span className="text-ink-600">Weighted Expense Ratio (TER)</span>
            <span className="font-semibold text-ink-900 tabular-nums">
              {weightedExpenseRatio.toFixed(2)}% / yr
            </span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-paper-200/70 px-3 py-2.5 text-xs">
            <span className="text-ink-600">Stamp Duty on Purchases</span>
            <span className="font-semibold text-ink-900 tabular-nums">0.005% per SIP</span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-paper-200/70 px-3 py-2.5 text-xs">
            <span className="text-ink-600">Direct Plan Brokerage</span>
            <span className="font-semibold text-[#4D7C0F] tabular-nums">
              {formatMoney(0, currency)}
            </span>
          </div>
        </div>

        <div className="mt-4 border-t border-paper-300/70 pt-4">
          <div className="text-xs font-medium text-ink-900">Cumulative Fee Impact</div>
          <div className="mt-2 space-y-2">
            {projections
              .filter((p) => [1, 3, 5, 10].includes(p.years))
              .map((p) => (
                <div
                  key={p.years}
                  className="flex items-center justify-between text-xs tabular-nums"
                >
                  <span className="text-ink-600">
                    {p.years} Year{p.years > 1 ? 's' : ''} (TER + Duty
                    {p.exitLoadEstimate > 0 ? ' + 1Y Exit' : ''})
                  </span>
                  <span className="font-medium text-paper-600">
                    ~{formatMoney(p.totalCosts, currency)}
                  </span>
                </div>
              ))}
          </div>
        </div>

        <p className="mt-4 text-[11px] text-ink-600">
          Excludes STCG/LTCG taxes.
        </p>
      </div>
    </section>
  );
}
