import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { rank, bindRule } from './clock.mjs';
const heat = JSON.parse(readFileSync(new URL('heat.json',import.meta.url)));
const rules = JSON.parse(readFileSync(new URL('rules.json',import.meta.url)));
test('one millisecond separates three finishers, even though all display as 10:00', () => {
  const result = rank('GUN',heat);
  assert.deepEqual(result.places.map(r=>[r.bib,r.ms,r.place]), [
    ['022',599999,1], ['007',600000,2], ['014',600001,3], ['035',604001,4]
  ]);
  assert.deepEqual(result.hold,[]);
  assert.deepEqual(result.dnf,['046']);
});
test('net time preserves zero, a tie, a gap, an unresolved start and a nonfinish', () => {
  const result = rank('NET',heat);
  assert.deepEqual(result.places.map(r=>[r.bib,r.ms,r.place]), [
    ['014',595001,1], ['035',595001,1], ['007',600000,3]
  ]);
  assert.deepEqual(result.hold,['022']);
  assert.deepEqual(result.dnf,['046']);
});
test('adding the same offset to both measured crossings preserves net results', () => {
  const shifted = heat.map(row=>({bib:row.bib,start:row.start===null?null:row.start+1234,
    finish:row.finish===null?null:row.finish+1234}));
  assert.deepEqual(rank('NET',shifted.reverse()), rank('NET',heat));
});
test('invalid clocks and duplicate identities are rejected', () => {
  for (const start of [-1,undefined,0.5,'0',Number.MAX_SAFE_INTEGER+1,61]) {
    assert.throws(()=>rank('GUN',[{ bib:'12', start, finish:60 }]),/timing/);
  }
  assert.throws(()=>rank('NET',[heat[0],heat[0]]),/duplicate/);
  assert.throws(()=>rank('NET',[{...heat[0],bib:7}]),/bib/);
  assert.throws(()=>rank('AUTO',heat),/clock/);
});
test('no result, competing results, wrong purpose and two directives all stop', () => {
  for (const hits of [[], [rules.pace,rules.podium], [rules.pace], [rules.clocks],
    [rules.podium+' '+rules.pace]]) assert.throws(()=>bindRule('podium',hits));
  assert.equal(bindRule('pace',[rules.pace]),'NET');
});
