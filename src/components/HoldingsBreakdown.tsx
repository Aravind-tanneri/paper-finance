import type { Currency, Fund, MonthlySnapshot } from '../types/sip';
import { formatMoney, formatPct } from '../utils/format';

interface HoldingsBreakdownProps {
  latest: MonthlySnapshot;
  funds: Fund[];
  currency: Currency;
}

export function HoldingsBreakdown({ latest, funds, currency }: HoldingsBreakdownProps) {
  const fundMap = new Map(funds.map((f) => [f.id, f]));
  const entries = Object.values(latest.holdings);

  if (entries.length === 0) return null;

  return (
    <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
      <h2 className="text-base font-semibold text-ink-900">Simulated Fund Holdings</h2>
      <p className="text-xs text-ink-600">
        Unit balance, historical closing price, and per-fund cost drag at Month {latest.monthIndex} ({latest.label})
      </p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-xs">
          <thead>
            <tr className="border-b border-paper-300 text-[11px] font-medium uppercase tracking-wider text-ink-600">
              <th className="pb-2.5">Fund / Index</th>
              <th className="pb-2.5 text-right">Units</th>
              <th className="pb-2.5 text-right">Hist. Price</th>
              <th className="pb-2.5 text-right">Invested</th>
              <th className="pb-2.5 text-right">Value</th>
              <th className="pb-2.5 text-right">Return</th>
              <th className="pb-2.5 text-right">Est. Costs</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-paper-300/60 tabular-nums">
            {entries.map((h) => {
              const fund = fundMap.get(h.fundId);
              if (!fund) return null;
              const gain = h.value - h.invested;
              const pct = h.invested > 0 ? (gain / h.invested) * 100 : 0;
              const cost = h.expenseDrag + h.stampDuty;

              return (
                <tr key={h.fundId} className="hover:bg-paper-200/50">
                  <td className="py-3 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: fund.color }}
                      />
                      <div>
                        <div className="font-medium text-ink-900">{fund.name}</div>
                        <div className="text-[11px] text-ink-600">{fund.ticker}</div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 text-right text-ink-600">{h.units.toFixed(2)}</td>
                  <td className="py-3 text-right text-ink-600">
                    {formatMoney(h.nav, currency)}
                  </td>
                  <td className="py-3 text-right font-medium text-ink-900">
                    {formatMoney(h.invested, currency)}
                  </td>
                  <td className="py-3 text-right font-semibold text-ink-900">
                    {formatMoney(h.value, currency)}
                  </td>
                  <td
                    className={`py-3 text-right font-medium ${
                      gain >= 0 ? 'text-[#4D7C0F]' : 'text-rose-700'
                    }`}
                  >
                    {formatPct(pct)}
                  </td>
                  <td className="py-3 text-right text-paper-600">{formatMoney(cost, currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
