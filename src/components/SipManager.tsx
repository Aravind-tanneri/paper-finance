import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Currency, Fund, SipPlan } from '../types/sip';
import { formatMoney } from '../utils/format';

interface SipManagerProps {
  sips: SipPlan[];
  funds: Fund[];
  currency: Currency;
  onAddSip: (fundId: string, monthlyAmount: number, stepUpPct: number) => void;
  onUpdateSip: (id: string, patch: Partial<SipPlan>) => void;
  onRemoveSip: (id: string) => void;
}

export function SipManager({
  sips,
  funds,
  currency,
  onAddSip,
  onUpdateSip,
  onRemoveSip,
}: SipManagerProps) {
  const [selectedFundId, setSelectedFundId] = useState(funds[0]?.id ?? '');
  const [amountInput, setAmountInput] = useState('2500');
  const [stepUpInput, setStepUpInput] = useState('0');

  const fundMap = new Map(funds.map((f) => [f.id, f]));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number(amountInput);
    const parsedStepUp = Number(stepUpInput);
    if (!selectedFundId || Number.isNaN(parsedAmount) || parsedAmount <= 0) return;

    onAddSip(
      selectedFundId,
      Math.round(parsedAmount),
      Number.isNaN(parsedStepUp) ? 0 : Math.max(0, Math.min(50, parsedStepUp)),
    );
  };

  return (
    <section className="rounded-xl border border-paper-300 bg-paper-50 p-5 shadow-xs">
      <div className="flex flex-col gap-1 border-b border-paper-300/70 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-ink-900">Monthly SIP Allocations</h2>
          <p className="text-xs text-ink-600">
            Add funds or indices, adjust monthly amounts, or set an annual step-up
          </p>
        </div>
      </div>

      {/* Add SIP Form */}
      <form
        onSubmit={handleSubmit}
        className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-paper-300/80 bg-paper-200/70 p-3 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-[11px] font-medium text-ink-600">Fund / Index</label>
          <select
            value={selectedFundId}
            onChange={(e) => setSelectedFundId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-2 text-xs text-ink-900 focus:border-paper-400 focus:outline-none"
          >
            {funds.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · ~{f.expectedCagr}% CAGR · {f.expenseRatio}% TER
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-3">
          <label className="block text-[11px] font-medium text-ink-600">
            Monthly Amount ({currency === 'INR' ? '₹' : '$'})
          </label>
          <input
            type="number"
            min={500}
            step={500}
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-2 text-xs text-ink-900 tabular-nums focus:border-paper-400 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-ink-600">Annual Step-Up</label>
          <select
            value={stepUpInput}
            onChange={(e) => setStepUpInput(e.target.value)}
            className="mt-1 w-full rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-2 text-xs text-ink-900 focus:border-paper-400 focus:outline-none"
          >
            <option value="0">0% (Fixed)</option>
            <option value="5">5% / yr</option>
            <option value="10">10% / yr</option>
            <option value="15">15% / yr</option>
          </select>
        </div>

        <div className="sm:col-span-2">
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add SIP
          </button>
        </div>
      </form>

      {/* Active SIPs List */}
      <div className="mt-4 divide-y divide-paper-300/60">
        {sips.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-400">
            No SIPs configured yet. Add one above to start simulating.
          </p>
        ) : (
          sips.map((sip) => {
            const fund = fundMap.get(sip.fundId);
            if (!fund) return null;

            return (
              <div
                key={sip.id}
                className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={sip.enabled}
                    onChange={(e) => onUpdateSip(sip.id, { enabled: e.target.checked })}
                    aria-label={`Toggle ${fund.name}`}
                    className="mt-1 h-4 w-4 cursor-pointer rounded border-paper-300 accent-[#D4A373]"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: fund.color }}
                      />
                      <span
                        className={`text-sm font-medium ${
                          sip.enabled ? 'text-ink-900' : 'text-ink-400 line-through'
                        }`}
                      >
                        {fund.name}
                      </span>
                      <span className="rounded bg-paper-200 px-1.5 py-0.5 text-[10px] font-medium text-ink-600">
                        {fund.category}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-600">
                      Est. {fund.expectedCagr}% CAGR · {fund.expenseRatio}% TER ·{' '}
                      {fund.exitLoadPct > 0 ? `${fund.exitLoadPct}% exit load (<1Y)` : 'No exit load'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <div className="flex items-center rounded-lg border border-paper-300 bg-paper-100 px-2 py-1">
                    <span className="mr-1 text-xs text-ink-400">
                      {currency === 'INR' ? '₹' : '$'}
                    </span>
                    <input
                      type="number"
                      min={500}
                      step={500}
                      value={sip.monthlyAmount}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value));
                        onUpdateSip(sip.id, { monthlyAmount: val });
                      }}
                      aria-label={`Monthly amount for ${fund.name}`}
                      className="w-20 bg-transparent text-right text-xs font-semibold text-ink-900 tabular-nums focus:outline-none"
                    />
                    <span className="ml-1 text-[11px] text-ink-400">/mo</span>
                  </div>

                  <select
                    value={sip.stepUpPct}
                    onChange={(e) => onUpdateSip(sip.id, { stepUpPct: Number(e.target.value) })}
                    aria-label={`Annual step-up for ${fund.name}`}
                    className="rounded-lg border border-paper-300 bg-paper-100 px-2 py-1.5 text-xs text-ink-900 focus:outline-none"
                  >
                    <option value={0}>0% step</option>
                    <option value={5}>+5%/yr</option>
                    <option value={10}>+10%/yr</option>
                    <option value={15}>+15%/yr</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => onRemoveSip(sip.id)}
                    aria-label={`Remove ${fund.name}`}
                    className="rounded-lg p-1.5 text-ink-400 transition hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {sips.some((s) => s.enabled) && (
        <div className="mt-3 flex items-center justify-between border-t border-paper-300/70 pt-3 text-xs text-ink-600">
          <span>Active Monthly Commitment</span>
          <span className="font-semibold text-ink-900 tabular-nums">
            {formatMoney(
              sips.filter((s) => s.enabled).reduce((sum, s) => sum + s.monthlyAmount, 0),
              currency,
            )}{' '}
            / month
          </span>
        </div>
      )}
    </section>
  );
}
