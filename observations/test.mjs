import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregate, summary } from './pace.mjs';

const hour = 3600000;
const row = (bot, games, version='A') => ({bot, games, version, wins:0, losses:games, draws:0, joined:hour});
const snap = (t, ...entries) => ({updated_at:t*hour,entries});

test('pair by name, join time and version, excluding both unmatched directions', () => {
  const a = snap(100, row('red',2), row('blue',40), row('pink',100), row('lime',1));
  const b = snap(101, row('pink',9,'B'), row('blue',41), row('new',0), row('red',4));
  const out=aggregate(a,b);
  assert.deepEqual([out.same,out.missing,out.changed],[2,1,1]);
  assert.deepEqual(out.deltas[0],{'2':1});
  assert.deepEqual(out.deltas[40],{'1':1});
  assert.equal(JSON.stringify(out).includes('blue'), false);
  const late = snap(102,{...row('pink',110),joined:hour*2});
  assert.equal(aggregate(a,late).changed,1);
});

test('a bot that crosses a band contributes to its starting group, including zero deltas', () => {
  const a = snap(10, row('a',99), row('b',82));
  const b = snap(12, row('a',104), row('b',82));
  const out=aggregate(a,b);
  assert.deepEqual(summary(out),[{from:80,n:2,min:0,median:2.5,max:5,medianSetsPerHour:1.25}]);
  assert.deepEqual(out.secondSnapshotUnder96h,{rows:2, atLeast100:1,maxSets:104});
});

test('the age cutoff excludes the exact 96-hour boundary', () => {
  const out = aggregate(snap(1),snap(97,row('a',100)));
  assert.deepEqual(out.secondSnapshotUnder96h,{rows:0,atLeast100:0,maxSets:null});
});

test('reject ambiguous or inconsistent measurements', () => {
  const a = snap(2,row('a',4));
  assert.throws(()=>aggregate(a,a), /oldest/);
  assert.throws(()=>aggregate(a,snap(3,row('a',4),row('a',5))),/unique/);
  assert.throws(()=>aggregate(a,snap(3,row('a',3))),/decreased/);
  assert.throws(()=>aggregate(a,snap(3,{...row('a',5),losses:0})),/Inconsistent/);
});
