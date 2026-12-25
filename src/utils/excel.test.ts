import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { FUNDS } from '../data/funds';
import { importFromExcel } from './excel';

function buildWorkbookFile(sheets: Record<string, Record<string, unknown>[]>): File {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name);
  }
  const arrayBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new File([arrayBuffer], 'test.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

describe('importFromExcel', () => {
  it('imports valid SIP Plans, Paper Ledger rows, and Settings', async () => {
    const file = buildWorkbookFile({
      'SIP Plans': [
        {
          FundId: 'hdfc-flexi-cap',
          Ticker: 'HDFCFLEXI',
          MonthlyAmount: 10000,
          AnnualStepUpPct: 10,
          Enabled: 'TRUE',
        },
      ],
      'Paper Ledger': [
        {
          Date: '2025-03-10',
          FundId: 'hdfc-flexi-cap',
          Amount: 10000,
          PriceAtBuy: 1900,
          StampDuty: 0.5,
          Units: 5.262895,
        },
        // Invalid fundId — should be rejected
        {
          Date: '2025-03-10',
          FundId: 'non-existent-fund',
          Amount: 5000,
          PriceAtBuy: 100,
          StampDuty: 0.25,
          Units: 50,
        },
        // Invalid calendar date — should be rejected
        {
          Date: '2025-02-30',
          FundId: 'hdfc-flexi-cap',
          Amount: 5000,
          PriceAtBuy: 1900,
          StampDuty: 0.25,
          Units: 2.63,
        },
      ],
      Settings: [
        { Key: 'currency', Value: 'INR' },
        { Key: 'monthsSimulated', Value: 24 },
        { Key: 'startMonthIdx', Value: 6 },
      ],
    });

    const result = await importFromExcel(file, FUNDS);
    expect(result.sips).toHaveLength(1);
    expect(result.sips[0].fundId).toBe('hdfc-flexi-cap');
    expect(result.sips[0].stepUpPct).toBe(10);
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions?.[0].date).toBe('2025-03-10');
    expect(result.monthsSimulated).toBe(24);
    expect(result.startMonthIdx).toBe(6);
  });

  it('throws when the "SIP Plans" sheet is missing', async () => {
    const file = buildWorkbookFile({
      Other: [{ Foo: 'bar' }],
    });
    await expect(importFromExcel(file, FUNDS)).rejects.toThrow(/SIP Plans/);
  });
});
