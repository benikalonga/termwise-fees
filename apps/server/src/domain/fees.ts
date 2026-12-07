import {
  TUITION,
  allocatePayment,
  billSchema,
  bursarySchema,
  instalments,
  invoiceLines,
  LATE_FEE,
  lateFeeDue,
  linesTotal,
  optionsSchema,
  paymentSchema,
  planSchema,
  receiptNumber,
  siblingDiscounts,
  type Grade,
  type Instalment,
  type OptionalItem,
  type Plan,
} from '@termwise/shared';
import { randomUUID } from 'node:crypto';
import type { Conn } from '../db/pool';
import { DomainError, NotFoundError, invariant } from '../errors';
import type { RequestContext } from '../http/context';
import type { Change, CommandRegistry } from '../sync/engine';

const today = () => new Date().toISOString().slice(0, 10);
const parse = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

function requireRole(ctx: RequestContext, role: string): void {
  if (!ctx.roles.includes(role)) throw new DomainError(`Requires role ${role}`, 'FORBIDDEN');
}
function school(ctx: RequestContext): string {
  const s = ctx.scopes[0];
  if (!s) throw new DomainError('Device has no school in scope', 'FORBIDDEN');
  return s;
}

async function lockStudent(conn: Conn, code: string, ctx: RequestContext) {
  const [s] = await conn.query('SELECT * FROM students WHERE code = ? FOR UPDATE', [code]);
  if (!s) throw new NotFoundError(`Student ${code}`);
  if (!ctx.scopes.includes(s.school)) throw new DomainError(`Device is not scoped to ${s.school}`, 'FORBIDDEN');
  return s;
}

async function lockInvoice(conn: Conn, id: string, ctx: RequestContext) {
  const [i] = await conn.query('SELECT * FROM invoices WHERE id = ? FOR UPDATE', [id]);
  if (!i) throw new NotFoundError('Invoice');
  if (!ctx.scopes.includes(i.school)) throw new DomainError(`Device is not scoped to ${i.school}`, 'FORBIDDEN');
  return i;
}

const studentChange = (s: Record<string, unknown>): Change => ({
  entity: 'student', id: String(s.code), scope: String(s.school),
  data: { id: s.code, family: s.family, grade: s.grade, options: parse(s.options), bursaryBps: s.bursary_bps, bursaryReason: s.bursary_reason },
});

async function invoiceChange(conn: Conn, id: string): Promise<Change> {
  const [i] = await conn.query('SELECT * FROM invoices WHERE id = ?', [id]);
  return {
    entity: 'invoice', id, scope: i.school,
    data: { id, student: i.student, term: i.term, termStart: i.term_start, lines: parse(i.lines), total: Number(i.total), plan: i.plan, planDiscount: Number(i.plan_discount), instalments: parse(i.instalments) },
  };
}

export const feeCommands: CommandRegistry = {
  'options.set': async (conn, raw, ctx) => {
    const d = optionsSchema.parse(raw);
    requireRole(ctx, 'ACCOUNTANT');
    const s = await lockStudent(conn, d.student, ctx);
    await conn.query('UPDATE students SET options = ? WHERE code = ?', [JSON.stringify([...new Set(d.options)]), d.student]);
    return [studentChange({ ...s, options: JSON.stringify([...new Set(d.options)]) })];
  },

  'bursary.award': async (conn, raw, ctx) => {
    const d = bursarySchema.parse(raw);
    requireRole(ctx, 'BURSAR');
    const s = await lockStudent(conn, d.student, ctx);
    await conn.query('UPDATE students SET bursary_bps = ?, bursary_reason = ? WHERE code = ?', [d.bps, d.bps ? d.reason : null, d.student]);
    return [studentChange({ ...s, bursary_bps: d.bps, bursary_reason: d.bps ? d.reason : null })];
  },

  /** Bill every active student for a term (idempotent per student and term), with family sibling discounts. */
  'term.bill': async (conn, raw, ctx) => {
    const d = billSchema.parse(raw);
    requireRole(ctx, 'ACCOUNTANT');
    const sch = school(ctx);
    const students = await conn.query('SELECT * FROM students WHERE school = ? AND active = 1 ORDER BY family, code FOR UPDATE', [sch]);
    const byFamily = new Map<string, Array<Record<string, unknown>>>();
    for (const s of students) byFamily.set(s.family, [...(byFamily.get(s.family) ?? []), s]);
    const changes: Change[] = [];
    for (const kids of byFamily.values()) {
      const disc = siblingDiscounts(kids.map((k) => ({ id: String(k.code), tuition: TUITION[k.grade as Grade] })));
      for (const k of kids) {
        const [exists] = await conn.query('SELECT id FROM invoices WHERE student = ? AND term = ?', [k.code, d.term]);
        if (exists) continue;
        const lines = invoiceLines(k.grade as Grade, parse<OptionalItem[]>(k.options), disc[String(k.code)] ?? 0, Number(k.bursary_bps));
        const total = linesTotal(lines);
        const plan = instalments(total, 'THREE', d.termStart);
        const id = randomUUID();
        await conn.query('INSERT INTO invoices (id, school, student, term, term_start, lines, total, plan, plan_discount, instalments) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [id, sch, k.code, d.term, d.termStart, JSON.stringify(lines), total, 'THREE', plan.discount, JSON.stringify(plan.list)]);
        changes.push(await invoiceChange(conn, id));
      }
    }
    return changes;
  },

  /** Change the instalment plan before any payment is made; FULL must be chosen before the term starts. */
  'plan.choose': async (conn, raw, ctx) => {
    const d = planSchema.parse(raw);
    requireRole(ctx, 'CASHIER');
    const inv = await lockInvoice(conn, d.invoiceId, ctx);
    const list = parse<Instalment[]>(inv.instalments);
    invariant(list.every((i) => i.paid === 0), 'The plan cannot change after a payment');
    invariant(d.plan !== 'FULL' || today() <= inv.term_start, 'The early-payment plan closes when the term starts');
    const plan = instalments(Number(inv.total), d.plan as Plan, inv.term_start);
    await conn.query('UPDATE invoices SET plan = ?, plan_discount = ?, instalments = ? WHERE id = ?', [d.plan, plan.discount, JSON.stringify(plan.list), inv.id]);
    return [await invoiceChange(conn, inv.id)];
  },

  /** Receive a payment with the next gapless receipt number for the school and year. */
  'payment.receive': async (conn, raw, ctx) => {
    const d = paymentSchema.parse(raw);
    requireRole(ctx, 'CASHIER');
    const inv = await lockInvoice(conn, d.invoiceId, ctx);
    invariant(d.receivedOn <= today(), 'Payment date is in the future');
    const r = allocatePayment(parse<Instalment[]>(inv.instalments), d.amount);
    invariant(r.excess === 0, `Payment is ${r.excess} more than the invoice balance`);
    const year = d.receivedOn.slice(0, 4);
    await conn.query('INSERT INTO receipt_sequences (school, year, last_no) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE last_no = last_no + 1', [inv.school, year]);
    const [{ last_no }] = await conn.query('SELECT last_no FROM receipt_sequences WHERE school = ? AND year = ? FOR UPDATE', [inv.school, year]);
    const number = receiptNumber(inv.school, year, last_no);
    await conn.query('UPDATE invoices SET instalments = ? WHERE id = ?', [JSON.stringify(r.list), inv.id]);
    await conn.query('INSERT INTO receipts (id, school, number, invoice_id, student, amount, method, received_on, allocation, cashier) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [d.id, inv.school, number, inv.id, inv.student, d.amount, d.method, d.receivedOn, JSON.stringify(r.applied), ctx.actorId]);
    return [
      await invoiceChange(conn, inv.id),
      { entity: 'receipt', id: d.id, scope: inv.school, data: { id: d.id, number, invoiceId: inv.id, student: inv.student, amount: d.amount, method: d.method, receivedOn: d.receivedOn, allocation: r.applied } },
    ];
  },

  /** Add the one-off late fee to every instalment past its grace period. */
  'latefees.run': async (conn, _raw, ctx) => {
    requireRole(ctx, 'ACCOUNTANT');
    const sch = school(ctx);
    const invoices = await conn.query('SELECT id, instalments FROM invoices WHERE school = ? FOR UPDATE', [sch]);
    const changes: Change[] = [];
    for (const inv of invoices) {
      const list = parse<Instalment[]>(inv.instalments);
      if (!list.some((i) => lateFeeDue(i, today()))) continue;
      const next = list.map((i) => (lateFeeDue(i, today()) ? { ...i, lateFee: LATE_FEE } : i));
      await conn.query('UPDATE invoices SET instalments = ? WHERE id = ?', [JSON.stringify(next), inv.id]);
      changes.push(await invoiceChange(conn, inv.id));
    }
    return changes;
  },
};
