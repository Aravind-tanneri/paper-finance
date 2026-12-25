import * as XLSX from 'xlsx';
import type {
  Currency,
  Fund,
  MonthlySnapshot,
  PaperTransaction,
  ProjectionMilestone,
  SipPlan,
} from '../types/sip';

export interface ExcelExportPayload {
  sips: SipPlan[];
  funds: Fund[];
  snapshots: MonthlySnapshot[];
  projections: ProjectionMilestone[];
  transactions: PaperTransaction[];
  currency: Currency;
  monthsSimulated: number;
  startMonthIdx: number;
}

export interface ExcelImportResult {
  sips: SipPlan[];
  transactions?: PaperTransaction[];
  currency?: Currency;
  monthsSimulated?: number;
  startMonthIdx?: number;
}

export function exportToExcel({
  sips,
  funds,
  snapshots,
  projections,
  transactions,
  currency,
  monthsSimulated,
  startMonthIdx,
}: ExcelExportPayload): void {
  const fundMap = new Map(funds.map((f) => [f.id, f]));
  const latest = snapshots[snapshots.length - 1];

  // 1. SIP Plans sheet
  const sipRows = sips.map((sip) => {
    const fund = fundMap.get(sip.fundId);
    return {
      FundId: sip.fundId,
      FundName: fund?.name ?? sip.fundId,
      Ticker: fund?.ticker ?? '',
      MonthlyAmount: sip.monthlyAmount,
      AnnualStepUpPct: sip.stepUpPct,
      Enabled: sip.enabled ? 'TRUE' : 'FALSE',
    };
  });

  // 2. Monthly Timeline sheet
  const timelineRows = snapshots.slice(1).map((s) => ({
    Month: s.monthIndex,
    Date: s.label,
    MonthlyContribution: Math.round(s.monthlyContribution),
    TotalInvested: Math.round(s.totalInvested),
    PortfolioValue: Math.round(s.portfolioValue),
    NetGain: Math.round(s.gain),
    ReturnPct: Number(s.returnPct.toFixed(2)),
    ExpenseDrag: Math.round(s.cumulativeExpenseDrag),
    StampDuty: Math.round(s.cumulativeStampDuty),
  }));

  // 3. Projections sheet
  const projectionRows = projections.map((p) => ({
    Horizon: `${p.years} Year${p.years > 1 ? 's' : ''}`,
    Months: p.months,
    TotalInvested: Math.round(p.totalInvested),
    ProjectedValue: Math.round(p.netValue),
    EstimatedGain: Math.round(p.estimatedGain),
    ExpenseDrag: Math.round(p.expenseDrag),
    StampDuty: Math.round(p.stampDuty),
    ExitLoadEst: Math.round(p.exitLoadEstimate),
    TotalRoughCosts: Math.round(p.totalCosts),
    NetReturnPct: Number(p.netReturnPct.toFixed(2)),
  }));

  // 4. Holdings sheet
  const holdingsRows = Object.values(latest?.holdings ?? {}).map((h) => {
    const fund = fundMap.get(h.fundId);
    const gain = h.value - h.invested;
    const pct = h.invested > 0 ? (gain / h.invested) * 100 : 0;
    return {
      FundName: fund?.name ?? h.fundId,
      Ticker: fund?.ticker ?? '',
      Units: Number(h.units.toFixed(4)),
      SimNAV: Number(h.nav.toFixed(2)),
      Invested: Math.round(h.invested),
      CurrentValue: Math.round(h.value),
      Gain: Math.round(gain),
      ReturnPct: Number(pct.toFixed(2)),
      EstimatedCosts: Math.round(h.expenseDrag + h.stampDuty),
    };
  });

  // 5. Paper Ledger sheet (transactions)
  const ledgerRows = transactions.map((tx) => {
    const fund = fundMap.get(tx.fundId);
    return {
      Date: tx.date,
      FundId: tx.fundId,
      FundName: fund?.name ?? tx.fundId,
      Amount: tx.amount,
      PriceAtBuy: Number(tx.priceAtBuy.toFixed(4)),
      StampDuty: Number(tx.stampDuty.toFixed(4)),
      Units: Number(tx.units.toFixed(6)),
    };
  });

  // 6. Settings sheet (for round-trip import)
  const settingsRows = [
    { Key: 'currency', Value: currency },
    { Key: 'monthsSimulated', Value: monthsSimulated },
    { Key: 'startMonthIdx', Value: startMonthIdx },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sipRows), 'SIP Plans');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ledgerRows), 'Paper Ledger');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(timelineRows), 'Monthly Timeline');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(projectionRows), 'Projections');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(holdingsRows), 'Holdings');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(settingsRows), 'Settings');

  XLSX.writeFile(wb, 'paper-finance-sip.xlsx');
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === value;
}

export async function importFromExcel(file: File, funds: Fund[]): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });

  const sipSheet = wb.Sheets['SIP Plans'];
  if (!sipSheet) {
    throw new Error('Could not find a "SIP Plans" sheet in this Excel file.');
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sipSheet);
  const fundById = new Map(funds.map((f) => [f.id, f]));
  const fundByTicker = new Map(funds.map((f) => [f.ticker.toUpperCase(), f]));

  const sips: SipPlan[] = [];
  rawRows.forEach((row, idx) => {
    const rawId = String(row.FundId ?? '').trim();
    const rawTicker = String(row.Ticker ?? '').trim().toUpperCase();
    const matchedFund = fundById.get(rawId) ?? fundByTicker.get(rawTicker);
    if (!matchedFund) return;

    const monthlyAmount = Number(row.MonthlyAmount);
    if (!Number.isFinite(monthlyAmount) || monthlyAmount <= 0) return;

    const stepUpPct = Number(row.AnnualStepUpPct ?? 0);
    const enabledRaw = String(row.Enabled ?? 'TRUE').trim().toUpperCase();

    sips.push({
      id: `sip-import-${Date.now()}-${idx}`,
      fundId: matchedFund.id,
      monthlyAmount: Math.round(monthlyAmount),
      stepUpPct: !Number.isFinite(stepUpPct) ? 0 : Math.max(0, Math.min(50, stepUpPct)),
      enabled: enabledRaw !== 'FALSE' && enabledRaw !== '0' && enabledRaw !== 'NO',
    });
  });

  if (sips.length === 0) {
    throw new Error('No valid SIP rows found in the "SIP Plans" sheet.');
  }

  const result: ExcelImportResult = { sips };

  const ledgerSheet = wb.Sheets['Paper Ledger'];
  if (ledgerSheet) {
    const ledgerRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ledgerSheet);
    const transactions: PaperTransaction[] = [];
    ledgerRows.forEach((row, idx) => {
      const fundId = String(row.FundId ?? '').trim();
      const date = String(row.Date ?? '').trim();
      const amount = Number(row.Amount);
      const priceAtBuy = Number(row.PriceAtBuy);
      const stampDuty = Number(row.StampDuty ?? 0);
      const units = Number(row.Units);
      if (
        fundById.has(fundId) &&
        isValidIsoDate(date) &&
        Number.isFinite(amount) &&
        amount > 0 &&
        Number.isFinite(priceAtBuy) &&
        priceAtBuy > 0 &&
        Number.isFinite(units) &&
        units > 0
      ) {
        transactions.push({
          id: `tx-import-${Date.now()}-${idx}`,
          date,
          fundId,
          amount,
          priceAtBuy,
          stampDuty: Number.isFinite(stampDuty) && stampDuty >= 0 ? stampDuty : 0,
          units,
        });
      }
    });
    result.transactions = transactions;
  }

  const settingsSheet = wb.Sheets['Settings'];
  if (settingsSheet) {
    const settingsRows = XLSX.utils.sheet_to_json<{ Key?: string; Value?: unknown }>(settingsSheet);
    for (const row of settingsRows) {
      if (row.Key === 'currency' && (row.Value === 'INR' || row.Value === 'USD')) {
        result.currency = row.Value;
      } else if (row.Key === 'monthsSimulated') {
        const m = Number(row.Value);
        if (!Number.isNaN(m)) result.monthsSimulated = Math.max(1, Math.min(60, Math.round(m)));
      } else if (row.Key === 'startMonthIdx') {
        const s = Number(row.Value);
        if (!Number.isNaN(s)) result.startMonthIdx = Math.max(0, Math.min(58, Math.round(s)));
      }
    }
  }

  return result;
}
