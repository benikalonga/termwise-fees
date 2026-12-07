import { describe, expect, it } from 'vitest';
import { allocatePayment, instalments, invoiceLines, isCleared, lateFeeDue, linesTotal, receiptNumber, siblingDiscounts } from './fees';

describe('school fees', () => {
  it('gives sibling discounts from the second most expensive child', () => {
    expect(siblingDiscounts([{ id: 'A', tuition: 90_000 }, { id: 'B', tuition: 130_000 }, { id: 'C', tuition: 100_000 }, { id: 'D', tuition: 90_000 }]))
      .toEqual({ B: 0, C: 1_000, A: 1_500, D: 1_500 });
  });

  it('builds invoice lines with sibling then bursary on tuition', () => {
    const lines = invoiceLines('G3', ['LUNCH'], 1_000, 5_000);
    expect(lines.slice(0, 3)).toEqual([{ item: 'TUITION_G3', amount: 100_000 }, { item: 'SIBLING_DISCOUNT', amount: -10_000 }, { item: 'BURSARY', amount: -45_000 }]);
    expect(linesTotal(lines)).toBe(45_000 + 13_500 + 28_000);
    expect(linesTotal(invoiceLines('G1', [], 0, 10_000))).toBe(13_500);
  });

  it('splits plans and applies the early discount', () => {
    expect(instalments(100_000, 'FULL', '2026-01-12')).toEqual({ discount: 3_000, list: [{ n: 1, due: '2026-01-12', amount: 97_000, paid: 0, lateFee: 0 }] });
    expect(instalments(100_001, 'THREE', '2026-01-12').list.map((i) => [i.due, i.amount])).toEqual([['2026-01-12', 40_001], ['2026-02-11', 30_000], ['2026-03-13', 30_000]]);
    expect(instalments(100_000, 'MONTHLY', '2026-01-12').list).toHaveLength(4);
  });

  it('charges late fees once and allocates oldest first', () => {
    const list = instalments(100_000, 'THREE', '2026-01-12').list;
    expect(lateFeeDue(list[0]!, '2026-01-19')).toBe(false);
    expect(lateFeeDue(list[0]!, '2026-01-20')).toBe(true);
    const withFee = [{ ...list[0]!, lateFee: 2_500 }, list[1]!, list[2]!];
    const r = allocatePayment(withFee, 50_000);
    expect(r.applied).toEqual([{ n: 1, amount: 42_500 }, { n: 2, amount: 7_500 }]);
    expect(allocatePayment(list, 200_000).excess).toBe(100_000);
  });

  it('clears students with nothing overdue and numbers receipts', () => {
    const list = instalments(100_000, 'THREE', '2026-01-12').list;
    expect(isCleared(list, '2026-01-11')).toBe(true);
    expect(isCleared(list, '2026-01-12')).toBe(false);
    expect(isCleared(allocatePayment(list, 40_000).list, '2026-02-01')).toBe(true);
    expect(receiptNumber('SCH_01', '2026', 42)).toBe('SCH_01-2026-00042');
  });
});
