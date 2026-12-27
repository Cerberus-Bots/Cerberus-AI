import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter } from '../src/limits.js';

const bounds={userMinute:2,globalMinute:3,globalDay:5,concurrent:2};
const fixture=()=> {
  let now=100000000;
  return { limiter: createLimiter(bounds,()=>now),advance: ms=>now+=ms};
};
test('request limits reserve attempts before dispatch and release is idempotent', () => {
  const {limiter}=fixture();
  const a=limiter.reserve('one');
  assert.equal(a.ok,true);
  assert.equal(limiter.reserve('one').reason,'busy_user');
  const b=limiter.reserve('two');
  assert.equal(b.ok,true);
  assert.equal(limiter.reserve('three').reason,'busy_global');
  a.release();a.release();b.release();
  const c=limiter.reserve('one');
  assert.equal(c.ok,true);
  c.release();
  assert.equal(limiter.reserve('three').reason,'global_minute');
});

test('per-user and rolling-day limits recover after expiry', () => {
  const {limiter,advance}=fixture();
  for (let i=0;i<2;i++) limiter.reserve('one').release();
  assert.equal(limiter.reserve('one').reason,'user_minute');
  advance(60_000);
  for (let i=0;i<3;i++) limiter.reserve('id'+i).release();
  assert.equal(limiter.reserve('next').reason,'daily');
  advance(86_400_000);
  assert.equal(limiter.reserve('next').ok,true);
});

test('in-flight user survives window expiry and duplicate release cannot release a newer request', () => {
  const {limiter,advance}=fixture();
  const a=limiter.reserve('one');
  advance(86_400_000);
  assert.equal(limiter.reserve('one').reason,'busy_user');
  a.release();
  const b=limiter.reserve('one');
  a.release();
  assert.equal(limiter.reserve('one').reason,'busy_user');
  b.release();
  assert.equal(limiter.reserve('one').ok,true);
});

test('wall-clock corrections cannot reopen a rolling daily quota', () => {
  const originalDateNow = Date.now;
  let wallTime = 1_700_000_000_000;
  try {
    Date.now = () => wallTime;
    const limiter = createLimiter({ userMinute: 1, globalMinute: 1, globalDay: 1, concurrent: 1 });
    const first = limiter.reserve('one');
    assert.equal(first.ok, true);
    first.release();
    // No elapsed day: only the adjustable wall clock jumps forward and back.
    wallTime += 86_400_001;
    assert.equal(limiter.reserve('two').reason, 'daily');
    wallTime -= 86_400_001;
    assert.equal(limiter.reserve('three').reason, 'daily');
  } finally {
    Date.now = originalDateNow;
  }
});
