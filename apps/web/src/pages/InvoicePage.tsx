import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { PLANS, allocatePayment, formatMinor, instalments, outstanding, toMinor } from '@termwise/shared';
import { Card, Empty, Field } from '../components/ui';
import { db } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

export function InvoicePage() {
  const { id = '' } = useParams();
  const { hasRole } = useScope();
  const inv = useLiveQuery(() => db.invoices.get(id), [id]);
  const receipts = useLiveQuery(() => db.receipts.where('student').equals(inv?.student ?? '').toArray(), [inv?.student], []);
  const [pay, setPay] = useState({ amount: '', method: 'CASH' as 'CASH' | 'BANK' | 'MOBILE', on: today() });
  if (!inv) return <Empty>Invoice not found on this device.</Empty>;
  const balance = inv.instalments.reduce((s, i) => s + outstanding(i), 0);
  const untouched = inv.instalments.every((i) => i.paid === 0);
  const amount = pay.amount ? toMinor(pay.amount, 'USD') : 0;
  const preview = amount ? allocatePayment(inv.instalments, amount) : null;
  return (
    <>
      <div className="page-head"><div><h1>{inv.student} · {inv.term}</h1><p>Term starts {inv.termStart}</p></div></div>
      <div className="grid">
        <Card title="Invoice">
          <table>
            <tbody>{inv.lines.map((l) => <tr key={l.item}><td>{l.item.replaceAll('_', ' ').toLowerCase()}</td><td className={`num ${l.amount < 0 ? 'disc' : ''}`}>{money(l.amount)}</td></tr>)}
              {inv.planDiscount > 0 && <tr><td>early payment discount</td><td className="num disc">−{money(inv.planDiscount)}</td></tr>}</tbody>
            <tfoot><tr><td>Total</td><td className="num">{money(inv.total - inv.planDiscount)}</td></tr></tfoot>
          </table>
        </Card>
        <Card title="Plan">
          <div className="plans">{PLANS.map((p) => (
            <button key={p} className={p === inv.plan ? 'on' : ''} disabled={!untouched || !hasRole('CASHIER') || (p === 'FULL' && today() > inv.termStart)} onClick={() => void queue('plan', 'choose', { invoiceId: inv.id, plan: p })}>
              {p.toLowerCase()} {p === 'FULL' ? `(−${money(instalments(inv.total, 'FULL', inv.termStart).discount)})` : ''}
            </button>
          ))}</div>
          {!untouched && <p className="muted">The plan is fixed after the first payment.</p>}
          <div className="inst" style={{ marginTop: '0.75rem' }}>
            {inv.instalments.map((i) => <div key={i.n} className={outstanding(i) === 0 ? 'paid' : i.due < today() ? 'late' : ''}>#{i.n} · {i.due}<b>{money(i.amount)}</b>{i.lateFee > 0 && <small className="error">+{money(i.lateFee)} late fee</small>}<small className="muted">paid {money(i.paid)}</small></div>)}
          </div>
        </Card>
      </div>
      {hasRole('CASHIER') && balance > 0 && (
        <Card title={`Receive payment · balance ${money(balance)}`}>
          <form className="form" onSubmit={(e) => { e.preventDefault(); void queue('payment', 'receive', { id: crypto.randomUUID(), invoiceId: inv.id, amount, method: pay.method, receivedOn: pay.on }).then(() => setPay({ ...pay, amount: '' })); }}>
            <div className="form-row">
              <Field label="Amount"><input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} required /></Field>
              <Field label="Method"><select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as typeof pay.method })}><option>CASH</option><option>BANK</option><option>MOBILE</option></select></Field>
              <Field label="Received"><input type="date" max={today()} value={pay.on} onChange={(e) => setPay({ ...pay, on: e.target.value })} /></Field>
            </div>
            {preview && (preview.excess > 0 ? <p className="error">That is {money(preview.excess)} more than the balance.</p> : <p className="muted">Settles {preview.applied.map((a) => `#${a.n} ${money(a.amount)}`).join(', ')}. The receipt number is issued when it syncs.</p>)}
            <button className="primary" disabled={!amount || (preview?.excess ?? 0) > 0}>Receive</button>
          </form>
        </Card>
      )}
      <Card title="Receipts">
        {receipts.filter((r) => r.invoiceId === inv.id).length === 0 ? <Empty>No payments yet.</Empty> : (
          <ul className="list">{receipts.filter((r) => r.invoiceId === inv.id).map((r) => <li key={r.id}><span className="receipt-no">{r.number}</span><span>{r.receivedOn} · {r.method.toLowerCase()} · {money(r.amount)}</span></li>)}</ul>
        )}
      </Card>
    </>
  );
}
