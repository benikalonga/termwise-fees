import { useLiveQuery } from 'dexie-react-hooks';
import { formatMinor } from '@termwise/shared';
import { Card, Empty, Stat } from '../components/ui';
import { db } from '../db/local';
import { today } from '../sync/queue';

const money = (n: number) => formatMinor(n, 'USD');

/** Cash-up view: receipts by day with totals per method. */
export function Receipts() {
  const receipts = useLiveQuery(() => db.receipts.orderBy('receivedOn').reverse().limit(200).toArray(), [], []);
  const todays = receipts.filter((r) => r.receivedOn === today());
  const by = (m: string) => todays.filter((r) => r.method === m).reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <div className="stats">
        <Stat label="Cash today" value={money(by('CASH'))} />
        <Stat label="Bank today" value={money(by('BANK'))} />
        <Stat label="Mobile today" value={money(by('MOBILE'))} />
      </div>
      <Card title="Receipts">
        {receipts.length === 0 ? <Empty>No receipts synced yet.</Empty> : (
          <table>
            <thead><tr><th>Number</th><th>Date</th><th>Student</th><th>Method</th><th className="num">Amount</th></tr></thead>
            <tbody>{receipts.map((r) => <tr key={r.id}><td className="receipt-no">{r.number}</td><td>{r.receivedOn}</td><td>{r.student}</td><td>{r.method.toLowerCase()}</td><td className="num">{money(r.amount)}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </>
  );
}
