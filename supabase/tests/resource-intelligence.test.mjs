import { id, createResourceFixture } from './resource-fixture.mjs';
// Standalone fixture for the incremental migration, with controllable identity functions.
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
const run = sql => db.exec(sql);
const one = async sql => (await db.query(sql)).rows[0];
try {
  await createResourceFixture(run);
  for (const file of ['20261229000100_resource_intelligence','20261230000100_room_requests','20261231000100_personal_dates']) {
    await run(await readFile(new URL('../migrations/'+file+'.sql',import.meta.url),'utf8'));
  }
  const retire = await readFile(new URL('../migrations/20270101000100_retire_room_messages.sql', import.meta.url), 'utf8');
  await run(`begin;
    insert into bookings(id) values (${id(50)});
    insert into room_messages(booking_id,sender,message) values (${id(50)},${id(1)},'Private');
  `);
  await run(retire);
  assert.equal((await one('select message from northstar_archive.room_messages')).message, 'Private');
  assert.equal((await one("select has_schema_privilege('authenticated','northstar_archive','USAGE') as allowed")).allowed, false);
  await run('rollback');
  await run(retire);
  await run(`
    insert into booking_policies values(true,'UTC',30,15,180,'08:00','18:00','{1,2,3,4,5,6,7}','{}');
    set test.role='admin';
    insert into departments values (${id(3)}),(${id(4)});
    insert into rooms(id,code,is_active,operational_status,department_id,capacity) values
      (${id(5)},'Lab',true,'available',${id(3)},30),(${id(6)},'Hall',true,'available',${id(4)},40);
    insert into faculty_profiles values (${id(1)},${id(3)}),(${id(2)},${id(4)});
    insert into academic_terms values (${id(7)},current_date-90,current_date-30),(${id(8)},current_date,current_date+20);
    insert into academic_periods values (${id(9)},${id(7)},1,true,'09:00','10:00'),(${id(10)},${id(8)},1,true,'09:00','10:00');
    insert into timetable_entries values (${id(5)},${id(9)},${id(7)},true,extract(isodow from current_date+1),'09:00','10:00');
    set test.role='student'; set role authenticated;
    insert into personal_items(kind,body,starts_at,end_date) values ('note','private',now(),current_date+1);
    set test.uid=${id(2)};
  `);
  assert.equal((await one('select count(*) as n from personal_items')).n,0);
  await run("delete from personal_items; set test.uid="+id(1));
  assert.equal((await one('select body from personal_items')).body,'private');
  const week = 'select department_week(current_date) as report';
  await assert.rejects(one(week),/not_authorized/);
  const hours = "(current_date+1)+time '09:00',(current_date+1)+time '10:00'";
  const snapshot = () => one('select availability_status as state from room_snapshot('+hours+') where room_id='+id(5));
  const search = () => one('select count(*) as n from search_room_availability('+hours+') where room_id='+id(5));
  const reserve = () => one("select * from reserve_booking("+id(5)+",'Meeting','Planning',"+hours+",'normal')");
  await assert.rejects(reserve(),/booking_not_authorized/);
  assert.equal((await snapshot()).state,'unknown');
  await run("set test.role='faculty'");
  await assert.rejects(reserve(),/incomplete_timetable/);
  await assert.rejects(search(),/incomplete_timetable/);
  await run(`reset role; insert into timetable_completeness values (${id(8)},'institution','published'); set test.role='faculty';`);
  assert.equal((await snapshot()).state,'available');
  assert.equal((await search()).n,1);
  await run(`insert into timetable_entries values (${id(5)},${id(10)},${id(8)},true,extract(isodow from current_date+1),'09:00','10:00');`);
  assert.equal((await snapshot()).state,'occupied');
  assert.equal((await search()).n,0);
  await assert.rejects(reserve(),/timetable_conflict/);
  await run(`insert into booking_requests(id,status,room_id,user_id,starts_at,ends_at,category,title,purpose)
    values (${id(11)},'pending',${id(5)},${id(1)},${hours},'event','Seminar','Research');`);
  const approve = () => one("select * from approve_booking_request("+id(11)+",'approved')");
  await assert.rejects(approve(),/not_authorized/);
  await run("set test.role='admin'");
  await assert.rejects(approve(),/timetable_conflict/);
  await run("set test.role='faculty'");
  await assert.rejects(run('update rooms set department_id=null'),/not_authorized/);
  await run(`update academic_periods set starts_at='10:00',ends_at='11:00' where id=${id(10)};`);
  assert.equal((await snapshot()).state,'available');
  assert.equal((await reserve()).status,'confirmed');
  await assert.rejects(reserve(),/room_conflict/);
  assert.equal((await snapshot()).state,'occupied');
  await run(`insert into bookings(room_id,user_id,status,starts_at,ends_at) values (${id(6)},${id(2)},'confirmed',${hours}); set test.role='hod'; set role authenticated;`);
  assert.equal((await one("select to_regclass('public.room_messages') as messages")).messages, null);
  assert.equal((await one("select count(*) as n from pg_proc where proname in ('send_room_request','room_request_messages','requestable_rooms')")).n, 0);
  const { report } = await one(week);
  assert.equal(report.slots.length,7);
  assert.ok(report.slots.every(row => row.room.endsWith('05')));
  assert.deepEqual(report.events.map(row => row.title),['Meeting']);
  await run("reset role; set test.role='admin'");
  await assert.rejects(approve(),/room_conflict/);
  await run("update bookings set status='cancelled'");
  assert.equal((await approve()).status,'approved');
  assert.equal((await snapshot()).state,'occupied');
  console.log('Passed owner isolation, role checks, terms, adjacent periods, reservations and HOD scope.');
} finally {
  await db.close();
}
