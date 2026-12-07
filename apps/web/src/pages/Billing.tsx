import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMinor, lateFeeDue, outstanding } from '@termwise/shared';
import { Card, Empty, Field, Stat } from '../components/ui';
import { currentTerm, db } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

export function Billing() {
  const { hasRole } = useScope();
  const [term, setTerm] = useState(currentTerm(today()));
  const [start, setStart] = useState(today());
  const invoices = useLiveQuery(() => db.invoices.where('term').equals(term).toArray(), [term], []);
  const students = useLiveQuery(() => db.students.count(), [], 0);
  const billed = invoices.reduce((s, i) => s + i.total - i.planDiscount, 0);
  const collected = invoices.reduce((s, i) => s + i.instalments.reduce((x, n) => x + n.paid, 0), 0);
  const lateNow = invoices.filter((i) => i.instalments.some((n) => lateFeeDue(n, today()))).length;
  return (
    <>
      <div className="page-head"><div><h1>Term billing</h1><p>Bill every student once per term; sibling discounts are worked out per family.</p></div></div>
      <div className="stats">
        <Stat label="Invoices" value={`${invoices.length}/${students}`} />
        <Stat label="Billed" value={money(billed)} />
        <Stat label="Collected" value={money(collected)} tone={billed && collected / billed > 0.8 ? 'ok' : 'warn'} />
        <Stat label="Due for late fee" value={lateNow} tone={lateNow ? 'danger' : 'ok'} />
      </div>
      {hasRole('ACCOUNTANT') && (
        <Card title="Run billing">
          <div className="form-row">
            <Field label="Term"><input value={term} onChange={(e) => setTerm(e.target.value.toUpperCase())} pattern="\d{4}-T[1-3]" /></Field>
            <Field label="Term starts"><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          </div>
          <div className="row">
            <button className="primary" onClick={() => void queue('term', 'bill', { term, termStart: start })}>Bill {term}</button>
            <button disabled={!lateNow} onClick={() => void queue('latefees', 'run', {})}>Apply late fees ({lateNow})</button>
          </div>
        </Card>
      )}
      <Card title={`${term} invoices`}>
        {invoices.length === 0 ? <Empty>Not billed yet.</Empty> : (
          <table>
            <thead><tr><th>Student</th><th>Plan</th><th className="num">Total</th><th className="num">Outstanding</th></tr></thead>
            <tbody>{invoices.map((i) => <tr key={i.id}><td><Link to={`/invoice/${i.id}`}>{i.student}</Link></td><td>{i.plan.toLowerCase()}</td><td className="num">{money(i.total - i.planDiscount)}</td><td className="num">{money(i.instalments.reduce((s, n) => s + outstanding(n), 0))}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
