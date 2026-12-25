import { useEffect, useMemo, useRef, useState } from 'react';
import { Toaster, toast } from 'react-hot-toast';
import { Download, LineChart as LineChartIcon, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import { DEFAULT_SIPS, FUNDS } from './data/funds';
import type { Currency, PaperTransaction, SipPlan } from './types/sip';
import {
  calculateProjections,
  calculateXirr,
  parseMonthLabel,
  simulateSipTimeline,
  type ExistingFundPosition,
} from './utils/simulator';
import { exportToExcel, importFromExcel } from './utils/excel';
import {
  getOfflineFallbackDataset,
  getPriceOnOrBeforeDate,
  loadDelayedMarketData,
  type MarketSeriesDataset,
} from './services/marketData';
import { SummaryCards } from './components/SummaryCards';
import { PerformanceChart } from './components/PerformanceChart';
import { ProjectionsSection } from './components/ProjectionsSection';
import { SipManager } from './components/SipManager';
import { HoldingsBreakdown } from './components/HoldingsBreakdown';
import { PaperPortfolioView } from './components/PaperPortfolioView';
import { AllocationBreakdown } from './components/AllocationBreakdown';

const STORAGE_KEY = 'paper-finance-state-v3';

interface PersistedState {
  sips: SipPlan[];
  transactions: PaperTransaction[];
  monthsSimulated: number;
  currency: Currency;
  startMonthIdx: number;
}

function loadInitialState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.sips) && typeof parsed.monthsSimulated === 'number') {
        return {
          sips: parsed.sips,
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          monthsSimulated: Math.max(1, Math.min(60, parsed.monthsSimulated)),
          currency: 'INR',
          startMonthIdx:
            typeof parsed.startMonthIdx === 'number'
              ? Math.max(0, Math.min(58, parsed.startMonthIdx))
              : 0,
        };
      }
    }
  } catch {
    // Fallback to defaults if localStorage is unavailable or malformed
  }

  return {
    sips: DEFAULT_SIPS,
    transactions: [],
    monthsSimulated: 36,
    currency: 'INR',
    startMonthIdx: 0,
  };
}

export function App() {
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<'paper' | 'backtest'>('paper');
  const [marketData, setMarketData] = useState<MarketSeriesDataset>(getOfflineFallbackDataset);
  const [isRefreshingData, setIsRefreshingData] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setIsRefreshingData(true);
    loadDelayedMarketData(false)
      .then((dataset) => {
        if (!cancelled) setMarketData(dataset);
      })
      .finally(() => {
        if (!cancelled) setIsRefreshingData(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRefreshMarketData = async () => {
    setIsRefreshingData(true);
    try {
      const dataset = await loadDelayedMarketData(true);
      setMarketData(dataset);
      if (dataset.source === 'live-delayed') {
        toast.success(`Updated delayed NAVs (${dataset.lastUpdatedDate})`);
      } else {
        toast('Using offline historical data (live feed unreachable)', { icon: 'ℹ️' });
      }
    } finally {
      setIsRefreshingData(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const activeSips = useMemo(
    () => state.sips.filter((s) => s.enabled && s.monthlyAmount > 0),
    [state.sips],
  );

  const monthlySipTotal = useMemo(
    () => activeSips.reduce((sum, s) => sum + s.monthlyAmount, 0),
    [activeSips],
  );

  const snapshots = useMemo(
    () =>
      simulateSipTimeline(
        state.sips,
        FUNDS,
        state.monthsSimulated,
        state.startMonthIdx,
        marketData,
      ),
    [state.sips, state.monthsSimulated, state.startMonthIdx, marketData],
  );

  const latestSnapshot = snapshots[snapshots.length - 1];

  const backtestXirr = useMemo(() => {
    const cashflows: Array<{ amount: number; date: Date }> = [];
    const fallbackStart = new Date(2021, 0, 1);
    const firstLabelDate =
      snapshots.length > 1 ? parseMonthLabel(snapshots[1].label) : null;
    const baseDate = firstLabelDate ?? fallbackStart;

    for (let i = 1; i < snapshots.length; i++) {
      const s = snapshots[i];
      if (s.monthlyContribution > 0) {
        const parsed = parseMonthLabel(s.label);
        const cfDate =
          parsed ?? new Date(baseDate.getFullYear(), baseDate.getMonth() + i - 1, 1);
        cashflows.push({
          amount: -s.monthlyContribution,
          date: cfDate,
        });
      }
    }
    if (latestSnapshot && latestSnapshot.portfolioValue > 0 && snapshots.length > 1) {
      const lastParsed = parseMonthLabel(latestSnapshot.label);
      const endDate = lastParsed
        ? new Date(lastParsed.getFullYear(), lastParsed.getMonth() + 1, 0)
        : new Date(baseDate.getFullYear(), baseDate.getMonth() + snapshots.length - 1, 0);
      cashflows.push({
        amount: latestSnapshot.portfolioValue,
        date: endDate,
      });
    }
    return calculateXirr(cashflows);
  }, [snapshots, latestSnapshot]);

  const paperExistingByFund = useMemo(() => {
    if (activeTab !== 'paper' || state.transactions.length === 0) return undefined;
    const map: Record<string, ExistingFundPosition> = {};
    const fundMap = new Map(FUNDS.map((f) => [f.id, f]));

    for (const tx of state.transactions) {
      const fund = fundMap.get(tx.fundId);
      if (!fund) continue;
      const series = marketData.pricesByFund[tx.fundId];
      const latestPrice =
        series && series.length > 0 ? series[series.length - 1] : fund.initialNav;
      const prev = map[tx.fundId] ?? { invested: 0, currentValue: 0 };
      prev.invested += tx.amount;
      prev.currentValue += tx.units * latestPrice;
      map[tx.fundId] = prev;
    }
    return map;
  }, [activeTab, state.transactions, marketData]);

  const existingPortfolioValue = useMemo(
    () =>
      Object.values(paperExistingByFund ?? {}).reduce((sum, p) => sum + p.currentValue, 0),
    [paperExistingByFund],
  );

  const projections = useMemo(
    () =>
      calculateProjections(state.sips, FUNDS, [1, 2, 3, 5, 7, 10], paperExistingByFund),
    [state.sips, paperExistingByFund],
  );

  const handleAddSip = (fundId: string, monthlyAmount: number, stepUpPct: number) => {
    const fund = FUNDS.find((f) => f.id === fundId);
    setState((prev) => ({
      ...prev,
      sips: [
        ...prev.sips,
        {
          id: `sip-${Date.now()}`,
          fundId,
          monthlyAmount,
          stepUpPct,
          enabled: true,
        },
      ],
    }));
    toast.success(`Added SIP for ${fund?.name ?? fundId}`);
  };

  const handleUpdateSip = (id: string, patch: Partial<SipPlan>) => {
    setState((prev) => ({
      ...prev,
      sips: prev.sips.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleRemoveSip = (id: string) => {
    setState((prev) => ({
      ...prev,
      sips: prev.sips.filter((s) => s.id !== id),
    }));
    toast('SIP removed', { icon: '🗑️' });
  };

  const handleResetAll = () => {
    setState({
      sips: DEFAULT_SIPS,
      transactions: [],
      monthsSimulated: 36,
      currency: state.currency,
      startMonthIdx: 0,
    });
    toast.success('Reset to default ₹20,000/mo allocation');
  };

  const handleExecuteMonthlySip = (date: string) => {
    const fundMap = new Map(FUNDS.map((f) => [f.id, f]));
    const newTxs: PaperTransaction[] = [];

    activeSips.forEach((sip, idx) => {
      const fund = fundMap.get(sip.fundId);
      if (!fund) return;
      const buyPrice = getPriceOnOrBeforeDate(marketData, fund.id, date, fund.initialNav);
      const stampDuty = sip.monthlyAmount * (fund.stampDutyPct / 100);
      const netAmount = sip.monthlyAmount - stampDuty;
      const units = netAmount / buyPrice;

      newTxs.push({
        id: `tx-${Date.now()}-${idx}`,
        date,
        fundId: fund.id,
        amount: sip.monthlyAmount,
        priceAtBuy: buyPrice,
        stampDuty,
        units,
      });
    });

    if (newTxs.length > 0) {
      setState((prev) => ({
        ...prev,
        transactions: [...prev.transactions, ...newTxs],
      }));
      toast.success(`Logged ${newTxs.length} paper SIP order(s) for ${date}`);
    }
  };

  const handleRemoveTransaction = (id: string) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    toast('Paper order deleted', { icon: '🗑️' });
  };

  const handleClearTransactions = () => {
    setState((prev) => ({ ...prev, transactions: [] }));
    toast('Paper SIP ledger cleared', { icon: '🧹' });
  };

  const handleExportExcel = () => {
    exportToExcel({
      sips: state.sips,
      funds: FUNDS,
      snapshots,
      projections,
      transactions: state.transactions,
      currency: state.currency,
      monthsSimulated: state.monthsSimulated,
      startMonthIdx: state.startMonthIdx,
    });
    toast.success('Exported paper-finance-sip.xlsx');
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const imported = await importFromExcel(file, FUNDS);
      setState((prev) => ({
        sips: imported.sips,
        transactions: imported.transactions ?? prev.transactions,
        currency: imported.currency ?? prev.currency,
        monthsSimulated: imported.monthsSimulated ?? prev.monthsSimulated,
        startMonthIdx: imported.startMonthIdx ?? prev.startMonthIdx,
      }));
      toast.success(`Loaded ${imported.sips.length} SIP plan(s) from ${file.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import Excel file.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF4D7]">
      <Toaster position="bottom-right" />
      <header className="sticky top-0 z-30 w-full border-b border-paper-300 bg-paper-50/95 shadow-xs backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <LineChartIcon className="h-4 w-4" />
            </div>
            <h1 className="text-sm font-semibold tracking-tight text-ink-900">
              Paper Finance
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleRefreshMarketData}
              disabled={isRefreshingData}
              aria-label={
                marketData.source === 'live-delayed'
                  ? `Delayed · ${marketData.lastUpdatedDate}`
                  : 'Offline Fallback'
              }
              title={
                marketData.source === 'live-delayed'
                  ? `Refresh delayed NAVs (Last: ${marketData.lastUpdatedDate})`
                  : 'Offline Fallback — click to retry live delayed NAVs'
              }
              className={`inline-flex items-center justify-center rounded-lg border p-1.5 transition ${
                marketData.source === 'live-delayed'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshingData ? 'animate-spin' : ''}`} />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={handleImportExcel}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-200 px-2.5 py-1 text-xs font-medium text-ink-900 transition hover:bg-paper-300/60"
            >
              <Download className="h-3 w-3" />
              Export
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1 text-xs font-medium text-ink-900 transition hover:bg-paper-200"
            >
              <Upload className="h-3 w-3" />
              Import
            </button>

            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 rounded-lg border border-paper-300 bg-paper-50 px-2.5 py-1 text-xs font-medium text-ink-600 transition hover:bg-paper-200"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6">
        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid w-full grid-cols-2 rounded-xl border border-paper-300 bg-paper-50 p-1 shadow-xs sm:inline-flex sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('paper')}
              className={`rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition sm:px-3.5 ${
                activeTab === 'paper'
                  ? 'bg-emerald-600 text-white'
                  : 'text-ink-600 hover:text-ink-900'
              }`}
            >
              Paper Portfolio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backtest')}
              className={`rounded-lg px-3 py-1.5 text-center text-xs font-semibold whitespace-nowrap transition sm:px-3.5 ${
                activeTab === 'backtest'
                  ? 'bg-emerald-600 text-white'
                  : 'text-ink-600 hover:text-ink-900'
              }`}
            >
              5Y Backtest
            </button>
          </div>
        </div>

        {activeTab === 'paper' ? (
          <PaperPortfolioView
            sips={state.sips}
            funds={FUNDS}
            transactions={state.transactions}
            marketData={marketData}
            currency={state.currency}
            onExecuteMonthlySip={handleExecuteMonthlySip}
            onRemoveTransaction={handleRemoveTransaction}
            onClearTransactions={handleClearTransactions}
          />
        ) : (
          <>
            <SummaryCards
              latest={latestSnapshot}
              xirrPct={backtestXirr}
              monthlySipTotal={monthlySipTotal}
              activeSipCount={activeSips.length}
              monthsSimulated={state.monthsSimulated}
              currency={state.currency}
            />

            <PerformanceChart
              snapshots={snapshots}
              labels={marketData.labels}
              monthsSimulated={state.monthsSimulated}
              startMonthIdx={state.startMonthIdx}
              onChangeMonths={(monthsSimulated) => setState((p) => ({ ...p, monthsSimulated }))}
              onChangeStartMonth={(startMonthIdx) =>
                setState((p) => ({
                  ...p,
                  startMonthIdx,
                  monthsSimulated: Math.min(
                    p.monthsSimulated,
                    Math.max(1, marketData.labels.length - startMonthIdx),
                  ),
                }))
              }
              currency={state.currency}
            />

            <HoldingsBreakdown latest={latestSnapshot} funds={FUNDS} currency={state.currency} />
          </>
        )}

        <AllocationBreakdown
          mode={activeTab}
          sips={state.sips}
          funds={FUNDS}
          transactions={state.transactions}
          marketData={marketData}
          backtestLatest={latestSnapshot}
          existingByFund={paperExistingByFund}
          currency={state.currency}
        />

        <ProjectionsSection
          projections={projections}
          sips={state.sips}
          funds={FUNDS}
          existingPortfolioValue={existingPortfolioValue}
          currency={state.currency}
        />

        <SipManager
          sips={state.sips}
          funds={FUNDS}
          currency={state.currency}
          onAddSip={handleAddSip}
          onUpdateSip={handleUpdateSip}
          onRemoveSip={handleRemoveSip}
        />
      </main>
    </div>
  );
}

export default App;
