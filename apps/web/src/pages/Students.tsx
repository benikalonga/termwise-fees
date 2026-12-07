import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { GRADES, OPTIONAL, formatMinor, isCleared, outstanding, type Grade, type OptionalItem } from '@termwise/shared';
import { Card, Empty, Field, PendingTag, Tag } from '../components/ui';
import { currentTerm, db, type Student } from '../db/local';
import { useScope } from '../hooks/useScope';
import { queue, today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

export function Students() {
  const [grade, setGrade] = useState<Grade | ''>('');
  const [open, setOpen] = useState<string | null>(null);
  const students = useLiveQuery(() => db.students.orderBy('id').toArray(), [], []);
  const term = currentTerm(today());
  const invoices = useLiveQuery(() => db.invoices.where('term').equals(term).toArray(), [term], []);
  const list = students.filter((s) => !grade || s.grade === grade);
  return (
    <>
      <div className="page-head"><div><h1>Students</h1><p>{term} balances, options and bursaries. Families share a code for sibling discounts.</p></div>
        <select value={grade} onChange={(e) => setGrade(e.target.value as Grade | '')} style={{ width: 'auto' }}><option value="">All grades</option>{GRADES.map((g) => <option key={g}>{g}</option>)}</select></div>
      <Card>
        {list.length === 0 ? <Empty>No students synced yet.</Empty> : (
          <table>
            <thead><tr><th>Student</th><th>Family</th><th>Grade</th><th>Options</th><th className="num">Balance</th><th /></tr></thead>
            <tbody>
              {list.map((s) => {
                const inv = invoices.find((i) => i.student === s.id);
                const bal = inv ? inv.instalments.reduce((x, i) => x + outstanding(i), 0) : 0;
                return (
                  <tr key={s.id}>
                    <td>{s.id} <PendingTag pending={s._pending} />{s.bursaryBps > 0 && <Tag tone="ok">bursary {s.bursaryBps / 100} %</Tag>}</td>
                    <td>{s.family}</td><td>{s.grade}</td>
                    <td><button className="small ghost" onClick={() => setOpen(open === s.id ? null : s.id)}>{s.options.length ? s.options.map((o) => o.toLowerCase()).join(', ') : 'none'}</button></td>
                    <td className="num">{inv ? <Link to={`/invoice/${inv.id}`}>{money(bal)}</Link> : '—'}</td>
                    <td>{inv && (isCleared(inv.instalments, today()) ? <Tag tone="ok">cleared</Tag> : <Tag tone="danger">overdue</Tag>)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
      {open && <StudentEditor s={students.find((s) => s.id === open)!} close={() => setOpen(null)} />}
    </>
  );
}

function StudentEditor({ s, close }: { s: Student; close: () => void }) {
  const { hasRole } = useScope();
  const [opts, setOpts] = useState<OptionalItem[]>(s.options);
  const [bursary, setBursary] = useState({ pct: String(s.bursaryBps / 100), reason: (s.bursaryReason ?? 'NEED') as 'MERIT' | 'NEED' | 'STAFF_CHILD' | 'SPORTS' });
  return (
    <Card title={`${s.id} · ${s.grade}`} actions={<button className="ghost" onClick={close}>Close</button>}>
      <p className="muted">Options apply to the next term billed; existing invoices do not change.</p>
      <div className="row">{(Object.keys(OPTIONAL) as OptionalItem[]).map((o) => (
        <label key={o} className="check"><input type="checkbox" checked={opts.includes(o)} onChange={(e) => setOpts(e.target.checked ? [...opts, o] : opts.filter((x) => x !== o))} /> {o.toLowerCase().replace('_', ' ')} ({money(OPTIONAL[o])})</label>
      ))}</div>
      {hasRole('ACCOUNTANT') && <button onClick={() => void queue('options', 'set', { student: s.id, options: opts })}>Save options</button>}
      {hasRole('BURSAR') && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void queue('bursary', 'award', { student: s.id, bps: Math.round(Number(bursary.pct) * 100), reason: bursary.reason }); }}>
          <div className="form-row">
            <Field label="Bursary % of tuition"><input type="number" min={0} max={100} step={5} value={bursary.pct} onChange={(e) => setBursary({ ...bursary, pct: e.target.value })} /></Field>
            <Field label="Reason"><select value={bursary.reason} onChange={(e) => setBursary({ ...bursary, reason: e.target.value as typeof bursary.reason })}>{['MERIT', 'NEED', 'STAFF_CHILD', 'SPORTS'].map((r) => <option key={r}>{r}</option>)}</select></Field>
          </div>
          <button>Save bursary</button>
        </form>
      )}
    </Card>
  );
}
