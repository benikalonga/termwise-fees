import { GRADES } from '@termwise/shared';
import { emit } from '../sync/engine';
import { pool, withTx } from './pool';

/** Twenty students in SCH_01 across eight grades, grouped into families by code (no names). */
async function main(): Promise<void> {
  await withTx(async (conn) => {
    for (let i = 1; i <= 20; i++) {
      const code = `STU_${String(i).padStart(4, '0')}`;
      const family = `FAM_${String(Math.ceil(i / 2.5)).padStart(3, '0')}`;
      const grade = GRADES[(i * 3) % GRADES.length]!;
      const options = i % 3 === 0 ? ['TRANSPORT', 'LUNCH'] : i % 4 === 0 ? ['LUNCH'] : [];
      const res = await conn.query("INSERT IGNORE INTO students (code, school, family, grade, options) VALUES (?, 'SCH_01', ?, ?, ?)", [code, family, grade, JSON.stringify(options)]);
      if (res.affectedRows) await emit(conn, [{ entity: 'student', id: code, scope: 'SCH_01', data: { id: code, family, grade, options, bursaryBps: 0, bursaryReason: null } }]);
    }
  });
  console.log('Seed complete.');
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
