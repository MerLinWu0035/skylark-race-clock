import assert from 'node:assert/strict';
import test from 'node:test';
import { repair } from './repair.mjs';

const contract = { query: 'print desk', target: 'gold', terms: ['north','red','open'] };
const hit = (objectId, match = 'all') => ({objectId,match});
const right = hit('gold'), wrong = hit('silver');
const lookup = (...hits) => async () => ({complete:true,hits});

test('a stable target costs exactly one query',async () => {
  const r = await repair(contract,lookup(right));
  assert.equal(r.status,'stable');
  assert.equal(r.trials.length,1);
  assert.deepEqual(r.fixes,['print desk']);
});

test('returns every shortest repair and skips longer queries',async () => {
  const r = await repair(contract, async q => {
    const words = q.split(' ');
    assert.ok(words.length <= 4);
    const success = words.includes('open') && words.length === 4;
    return {complete:true,hits:success ? [right] : [right,wrong]};
  });
  assert.equal(r.trials.length,7);
  assert.equal(r.size,2);
  assert.deepEqual(r.fixes,['print desk north open','print desk red open']);
});

test('abstains on an empty result, wrong singleton, partial or ambiguous hit',async () => {
  for (const hits of [[],[wrong],[hit('gold','partial')],[right,wrong],[right,right],
                      [right,hit('silver','partial')]]) {
    const r = await repair(contract,lookup(...hits));
    assert.equal(r.status,'abstain');
    assert.equal(r.trials.length,8);
  }
});

test('exhaustion at the bound is exactly 256 distinct lookups',async () => {
  const r = await repair({...contract,terms:[...'abcdefgh']},lookup());
  assert.equal(new Set(r.trials.map(t=>t.query)).size,256);
});

test('invalid requests never reach the host',async () => {
  for (const change of [{query:''},{target:null},{terms:['RED','red']},{terms:['Print']},
                         {terms:['two words']},{terms:['']},{terms:[...'abcdefghi']}]) {
    await assert.rejects(repair({...contract,...change},()=>assert.fail('unexpected lookup')),
      /required|qualifiers|distinct/);
  }
});

test('a partial page, bad hit or failed call is a hard error',async () => {
  await assert.rejects(repair(contract,async()=>({hits:[right],complete:false})),/Incomplete/);
  await assert.rejects(repair(contract,lookup({match:'all'})),/Malformed/);
  await assert.rejects(repair(contract,async()=>{throw Error('offline');}),/offline/);
});
