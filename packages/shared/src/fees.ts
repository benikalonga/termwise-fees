import { z } from 'zod';
import { allocate, applyBps } from './money';
import { codeSchema, idSchema, isoDateSchema } from './sync';

export const GRADES = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8'] as const;
export type Grade = (typeof GRADES)[number];

/** Per-term tuition by grade band and the fixed mandatory items, in minor units. */
export const TUITION: Record<Grade, number> = { G1: 90_000, G2: 90_000, G3: 100_000, G4: 100_000, G5: 115_000, G6: 115_000, G7: 130_000, G8: 130_000 };
export const MANDATORY = { EXAM_FEE: 6_000, ICT_LEVY: 4_500, ACTIVITY_FEE: 3_000 } as const;
export const OPTIONAL = { TRANSPORT: 35_000, LUNCH: 28_000, BOARDING: 160_000, AFTER_SCHOOL: 12_000 } as const;
export type OptionalItem = keyof typeof OPTIONAL;

export const SIBLING_BPS = [0, 1_000, 1_500] as const;
export const EARLY_PAYMENT_BPS = 300;
export const LATE_FEE = 2_500;
export const LATE_GRACE_DAYS = 7;

export const PLANS = ['FULL', 'THREE', 'MONTHLY'] as const;
export type Plan = (typeof PLANS)[number];

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Sibling discount on tuition: the child with the highest tuition pays in full, the next 10 %, and
 * every further child 15 %. Ties keep the input order.
 */
export function siblingDiscounts(children: Array<{ id: string; tuition: number }>): Record<string, number> {
  const ranked = [...children].map((c, i) => ({ ...c, i })).sort((a, b) => b.tuition - a.tuition || a.i - b.i);
  return Object.fromEntries(ranked.map((c, rank) => [c.id, SIBLING_BPS[Math.min(rank, SIBLING_BPS.length - 1)]!]));
}

export interface Line { item: string; amount: number }

/** Invoice lines: tuition, sibling and bursary discounts (both on tuition, bursary after sibling), mandatory and optional items. */
export function invoiceLines(grade: Grade, options: OptionalItem[], siblingBps: number, bursaryBps: number): Line[] {
  const tuition = TUITION[grade];
  const sibling = applyBps(tuition, siblingBps);
  const bursary = applyBps(tuition - sibling, Math.min(10_000, bursaryBps));
  const lines: Line[] = [{ item: `TUITION_${grade}`, amount: tuition }];
  if (sibling) lines.push({ item: 'SIBLING_DISCOUNT', amount: -sibling });
  if (bursary) lines.push({ item: 'BURSARY', amount: -bursary });
  for (const [k, v] of Object.entries(MANDATORY)) lines.push({ item: k, amount: v });
  for (const o of options) lines.push({ item: o, amount: OPTIONAL[o] });
  return lines;
}

export const linesTotal = (lines: Line[]) => lines.reduce((s, l) => s + l.amount, 0);

export interface Instalment { n: number; due: string; amount: number; paid: number; lateFee: number }

/** Split a term invoice: FULL by term start with the early-payment discount; THREE as 40/30/30; MONTHLY in four. */
export function instalments(total: number, plan: Plan, termStart: string): { discount: number; list: Instalment[] } {
  if (plan === 'FULL') {
    const discount = applyBps(total, EARLY_PAYMENT_BPS);
    return { discount, list: [{ n: 1, due: termStart, amount: total - discount, paid: 0, lateFee: 0 }] };
  }
  const weights = plan === 'THREE' ? [40, 30, 30] : [1, 1, 1, 1];
  const step = plan === 'THREE' ? 30 : 28;
  return { discount: 0, list: allocate(total, weights).map((amount, i) => ({ n: i + 1, due: addDays(termStart, step * i), amount, paid: 0, lateFee: 0 })) };
}

export const outstanding = (i: Instalment) => i.amount + i.lateFee - i.paid;

/** One late fee per instalment still unpaid after the grace days. */
export const lateFeeDue = (i: Instalment, today: string) => i.lateFee === 0 && outstanding(i) > 0 && addDays(i.due, LATE_GRACE_DAYS) < today;

/** Payments settle the oldest instalment first (late fee included); excess is refused rather than held as credit. */
export function allocatePayment(list: Instalment[], amount: number): { list: Instalment[]; applied: Array<{ n: number; amount: number }>; excess: number } {
  let left = amount;
  const applied: Array<{ n: number; amount: number }> = [];
  const out = list.map((i) => {
    const take = Math.min(left, outstanding(i));
    left -= take;
    if (take > 0) applied.push({ n: i.n, amount: take });
    return { ...i, paid: i.paid + take };
  });
  return { list: out, applied, excess: left };
}

/** Cleared for exams when nothing that has fallen due is unpaid. */
export const isCleared = (list: Instalment[], today: string) => list.every((i) => i.due > today || outstanding(i) === 0);

export const receiptNumber = (school: string, year: string, seq: number) => `${school}-${year}-${String(seq).padStart(5, '0')}`;

export const termSchema = z.string().regex(/^\d{4}-T[1-3]$/, 'Term like 2026-T1');
export const billSchema = z.object({ term: termSchema, termStart: isoDateSchema });
export const optionsSchema = z.object({ student: codeSchema, options: z.array(z.enum(Object.keys(OPTIONAL) as [OptionalItem, ...OptionalItem[]])).max(4) });
export const bursarySchema = z.object({ student: codeSchema, bps: z.number().int().min(0).max(10_000), reason: z.enum(['MERIT', 'NEED', 'STAFF_CHILD', 'SPORTS']) });
export const planSchema = z.object({ invoiceId: idSchema, plan: z.enum(PLANS) });
export const paymentSchema = z.object({ id: idSchema, invoiceId: idSchema, amount: z.number().int().positive(), method: z.enum(['CASH', 'BANK', 'MOBILE']), receivedOn: isoDateSchema });
