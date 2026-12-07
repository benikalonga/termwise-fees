import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { GRADES, formatMinor, isCleared, outstanding, type Grade } from '@termwise/shared';
import { Card, Empty, Tag } from '../components/ui';
import { currentTerm, db } from '../db/local';
import { today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

/** Exam clearance list per grade: who may sit exams, and what overdue amount blocks the others. */
export function Clearance() {
  const [grade, setGrade] = useState<Grade>('G1');
  const term = currentTerm(today());
  const students = useLiveQuery(() => db.students.where('grade').equals(grade).sortBy('id'), [grade], []);
  const invoices = useLiveQuery(() => db.invoices.where('term').equals(term).toArray(), [term], []);
  const now = today();
  return (
    <Card title={`Exam clearance · ${term}`} actions={<select value={grade} onChange={(e) => setGrade(e.target.value as Grade)} style={{ width: 'auto' }}>{GRADES.map((g) => <option key={g}>{g}</option>)}</select>}>
      {students.length === 0 ? <Empty>No students in {grade}.</Empty> : (
        <ul className="list">
          {students.map((s) => {
            const inv = invoices.find((i) => i.student === s.id);
            const overdue = inv ? inv.instalments.filter((i) => i.due <= now).reduce((x, i) => x + outstanding(i), 0) : 0;
            return <li key={s.id}><span>{s.id}</span>{!inv ? <Tag tone="warn">not billed</Tag> : isCleared(inv.instalments, now) ? <Tag tone="ok">cleared</Tag> : <Tag tone="danger">{money(overdue)} overdue</Tag>}</li>;
          })}
        </ul>
      )}
      <p className="muted">Print this page for the exam hall (Ctrl/Cmd + P).</p>
    </Card>
  );
}
