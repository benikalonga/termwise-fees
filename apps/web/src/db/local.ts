import type { Table } from 'dexie';
import type { Grade, Instalment, Line, OptionalItem, Plan } from '@termwise/shared';
import { BASE_STORES, BaseDb, type Pending } from './base';

export interface Student extends Pending { id: string; family: string; grade: Grade; options: OptionalItem[]; bursaryBps: number; bursaryReason: string | null }
export interface Invoice extends Pending { id: string; student: string; term: string; termStart: string; lines: Line[]; total: number; plan: Plan; planDiscount: number; instalments: Instalment[] }
export interface Receipt extends Pending { id: string; number: string; invoiceId: string; student: string; amount: number; method: string; receivedOn: string; allocation: Array<{ n: number; amount: number }> }

class TermwiseDb extends BaseDb {
  declare students: Table<Student, string>;
  declare invoices: Table<Invoice, string>;
  declare receipts: Table<Receipt, string>;

  constructor() {
    super('termwise');
    this.version(1).stores({ ...BASE_STORES, students: 'id, family, grade', invoices: 'id, student, term', receipts: 'id, student, receivedOn' });
  }
}

export const db = new TermwiseDb();

export const ENTITY_TABLES: Record<string, string> = { student: 'students', invoice: 'invoices', receipt: 'receipts' };

/** The current term code from the date: Jan-Apr T1, May-Aug T2, Sep-Dec T3. */
export function currentTerm(date: string): string {
  const m = Number(date.slice(5, 7));
  return `${date.slice(0, 4)}-T${m <= 4 ? 1 : m <= 8 ? 2 : 3}`;
}
