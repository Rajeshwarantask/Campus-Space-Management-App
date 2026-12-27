// Requires PostgreSQL with btree_gist on PATH (or set PG_BIN). No live connection.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { createResourceFixture, id } from './resource-fixture.mjs';

const root = mkdtempSync(join(tmpdir(), 'northstar-'));
const data = join(root, 'data');
const command = (name, ...args) => execFileSync(join(process.env.PG_BIN || '', name), ['-D', data, ...args]);
const migration = name => readFileSync(new URL('../migrations/' + name + '.sql', import.meta.url), 'utf8');
const sessions = [];
let started = false;

async function connect() {
  const client = new pg.Client({ host: root, port: 5432, database: 'postgres', user: 'postgres', ssl: false });
  await client.connect();
  sessions.push(client);
  await client.query("set timezone='UTC'; set statement_timeout='10s'");
  return client;
}

try {
  command('initdb', '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8');
  command('pg_ctl', '-l', join(root, 'postgres.log'), '-o', `-c listen_addresses='' -k "${root}"`, '-w', 'start');
  started = true;
  const db = await connect();
  const a = await connect();
  const b = await connect();
  await createResourceFixture(sql => db.query(sql));
  await db.query(migration('20261229000100_resource_intelligence'));
  const guard = migration('20270102000100_guard_booking_overlap');
  await db.query(guard);
  await db.query(guard);
  await db.query(`
    insert into booking_policies values(true,'UTC',30,15,180,'08:00','18:00','{1,2,3,4,5,6,7}','{}');
    set test.role='admin';
    insert into rooms(id,code,is_active,operational_status) values
      (${id(5)},'A',true,'available'),(${id(6)},'B',true,'available');
    insert into academic_terms values (${id(8)},current_date,current_date+20);
    insert into timetable_completeness values (${id(8)},'institution','published');
  `);
  await a.query(`set role authenticated; set test.uid=${id(1)}; set test.role='faculty'`);
  await b.query(`set role authenticated; set test.uid=${id(2)}; set test.role='faculty'`);
  const interval = (start, end) => `current_date+1+time '${start}',current_date+1+time '${end}'`;
  const slot = interval('09:00', '10:00');
  const reserve = (times = slot, room = 5) =>
    `select * from reserve_booking(${id(room)},'Meeting','Planning',${times},'normal')`;
  const direct = `insert into bookings(room_id,user_id,starts_at,ends_at,status)
    values (${id(5)},${id(2)},${slot},'confirmed')`;

  // Observe an actual lock wait before releasing the first transaction.
  async function race(second, finish = 'commit', expected = 'room_conflict') {
    await db.query('delete from bookings');
    await a.query('begin');
    await a.query(reserve());
    const outcome = b.query(second).then(result => result, error => error);
    let blocked = false;
    for (let i = 0; i < 150 && !blocked; i++) {
      const result = await db.query('select $1::int = any(pg_blocking_pids($2)) as waiting', [a.processID, b.processID]);
      blocked = result.rows[0].waiting;
      if (!blocked) await delay(10);
    }
    await a.query(finish);
    const result = await outcome;
    assert.ok(blocked, 'second connection never waited for the first');
    if (expected === '23P01') {
      assert.equal(result.code, expected);
      assert.equal(result.constraint, 'bookings_no_overlap');
    } else if (expected) assert.equal(result.message, expected);
    else assert.equal(result.rows[0].user_id, id(2).slice(1,-1));
    const rows = (await db.query("select user_id from bookings where status='confirmed'")).rows;
    assert.deepEqual(rows, [{user_id: id(finish === 'commit' ? 1 : 2).slice(1,-1)}]);
  }

  for (let i = 0; i < 10; i++) await race(reserve());
  await race(reserve(interval('09:30','10:30')));
  await race(reserve(), 'rollback', null);
  await b.query(reserve(interval('10:00','11:00')));
  await b.query(reserve(slot, 6));
  await db.query("update bookings set status='checked_in' where room_id=" + id(5));
  await assert.rejects(db.query(direct), { code: '23P01', constraint: 'bookings_no_overlap' });
  await db.query("update bookings set status='cancelled'");
  await a.query(reserve());
  await db.query(`insert into booking_requests(id,status,room_id,user_id,starts_at,ends_at,category,title,purpose)
    values (${id(11)},'pending',${id(5)},${id(2)},${slot},'event','Seminar','Research')`);
  await b.query("set test.role='admin'");
  await race(`select * from approve_booking_request(${id(11)},'approved')`);
  assert.equal((await db.query('select status from booking_requests')).rows[0].status, 'pending');
  // A direct writer bypasses the RPC's room lock. The exclusion constraint must still win.
  await b.query('reset role');
  await race(direct, 'commit', '23P01');
  console.log('Passed 14 concurrent races, adjacent periods, separate rooms, check-in and cancellation.');
} finally {
  await Promise.all(sessions.map(client => client.end()));
  if (started) command('pg_ctl', '-m', 'fast', '-w', 'stop');
  rmSync(root, { recursive: true, force: true });
}
