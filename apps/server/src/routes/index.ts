import { isCleared, outstanding, type Instalment } from '@termwise/shared';
import { Router } from 'express';
import { pool } from '../db/pool';
import { ah, ctxOf } from '../http/context';

export const domainRouter = Router();

/** Collection summary per grade for a term: billed, collected, overdue and students not cleared. */
domainRouter.get(
  '/reports/collections',
  ah(async (req, res) => {
    const ctx = ctxOf(res);
    const term = String(req.query.term ?? '');
    if (!ctx.scopes.length || !/^\d{4}-T[1-3]$/.test(term)) return res.json({ rows: [] });
    const rows = await pool.query('SELECT s.grade, i.total, i.plan_discount, i.instalments FROM invoices i JOIN students s ON s.code = i.student WHERE i.school IN (?) AND i.term = ?', [ctx.scopes, term]);
    const today = new Date().toISOString().slice(0, 10);
    const byGrade = new Map<string, { billed: number; collected: number; overdue: number; notCleared: number }>();
    for (const r of rows) {
      const list = (typeof r.instalments === 'string' ? JSON.parse(r.instalments) : r.instalments) as Instalment[];
      const g = byGrade.get(r.grade) ?? { billed: 0, collected: 0, overdue: 0, notCleared: 0 };
      g.billed += Number(r.total) - Number(r.plan_discount);
      g.collected += list.reduce((s, i) => s + i.paid, 0);
      g.overdue += list.filter((i) => i.due <= today).reduce((s, i) => s + outstanding(i), 0);
      g.notCleared += isCleared(list, today) ? 0 : 1;
      byGrade.set(r.grade, g);
    }
    res.json({ term, rows: [...byGrade].sort().map(([grade, v]) => ({ grade, ...v })) });
  }),
);
