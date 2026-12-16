import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { combine, plan } from './plan.mjs';

const cards = JSON.parse(readFileSync(new URL('cards.json',import.meta.url),'utf8'));
const show = extra => combine('Marigold',cards,extra);
const earlier = (order,[a,b]) => order.indexOf(a) < order.indexOf(b);

test('a question splits the six possible shows evenly',() => {
  const r = show([]);
  assert.deepEqual(r.ask,['bow','credit']);
  assert.equal(r.count,6);
  assert.equal(r.worst,3);
  assert.equal(show([r.ask]).count,3);
  assert.equal(show([[...r.ask].reverse()]).count,3);
  assert.deepEqual(show([['bow','poem']]).order,['open','dance','bow','poem','credit','close']);
  assert.equal(show([['credit','open']]).status,'conflict');
});

test('both crews, one record each, matching show and identical rosters are mandatory',() => {
  const bad = (sound,pattern) => assert.throws(()=>combine('Marigold',{...cards,sound}),pattern);
  bad(undefined,/both/);
  bad(cards.lighting,/crew/);
  bad(cards.sound.replaceAll('Marigold','Winter'),/show/);
  bad(cards.sound.replace('"bow"','"curtain"'),/Roster/);
  bad(cards.sound+'\nCUES {}',/one CUES/);
  bad('truncated excerpt',/one CUES/);
  bad('CUES {',SyntaxError);
});

test('reject malformed constraints, unknown names and invalid cue sets',() => {
  assert.throws(()=>plan(['a'],[['a','b']]),/Unknown/);
  assert.throws(()=>plan(['a'],['ab']),/pair/);
  assert.throws(()=>plan(['a'],[['a']]),/pair/);
  for (const roster of [[],['x','x'],['a b'],[...'abcdefghijklmno']])
    assert.throws(()=>plan(roster,[]),/distinct/);
});

test('duplicate edges are idempotent and a self-loop explains a conflict',() => {
  assert.deepEqual(plan(['b','a'],[['a','b'],['a','b']]).order,['a','b']);
  assert.deepEqual(plan(['a'],[['a','a']]).cycle,['a','a']);
  assert.deepEqual(plan(['a'],[]).order,['a']);
});

test('fourteen unconstrained cues have 14! orders and an even first split',() => {
  const r = plan([...'abcdefghijklmn'],[]);
  assert.equal(r.count,87178291200);
  assert.equal(r.worst,43589145600);
});

function permutations(xs) {
  if (!xs.length) return [[]];
  return xs.flatMap(x => permutations(xs.filter(y=>y!==x)).map(tail=>[x,...tail]));
}

// Independent oracle. Try every permutation, without using the solver's bit masks.
test('all 4096 directed graphs on four cues agree with enumeration',() => {
  const names = [...'abcd'], orders = permutations(names);
  const arcs = names.flatMap(a=>names.filter(b=>a!==b).map(b=>[a,b]));
  const pairs = arcs.filter(([a,b])=>a<b);
  for (let graph=0; graph<2**arcs.length; graph++) {
    const edges = arcs.filter((_,index)=>graph & (1<<index));
    const valid = orders.filter(order=>edges.every(edge=>earlier(order,edge)));
    const r = plan(names,edges);
    assert.equal(r.count,valid.length);
    if (!valid.length) {
      assert.equal(r.status,'conflict');
      assert.ok(r.cycle.length>1);
      assert.equal(r.cycle[0],r.cycle.at(-1));
      for (let j=1; j<r.cycle.length; j++)
        assert.ok(edges.some(([a,b])=>a===r.cycle[j-1] && b===r.cycle[j]));
    } else if (valid.length===1) {
      assert.equal(r.status,'ready');
      assert.deepEqual(r.order,valid[0]);
    } else {
      assert.equal(r.status,'clarify');
      const choices = pairs.map(pair=>{
        const yes = valid.filter(order=>earlier(order,pair)).length;
        return {pair,yes,worst:Math.max(yes,valid.length-yes)};
      }).sort((a,b)=>a.worst-b.worst);
      assert.deepEqual(r.ask,choices[0].pair);
      assert.equal(r.worst,choices[0].worst);
      assert.equal(r.yes.count,choices[0].yes);
      assert.equal(r.no.count,valid.length-choices[0].yes);
      for (const branch of ['yes','no']) {
        const witness = r[branch].witness;
        assert.ok(valid.some(order=>order.join()===witness.join()));
        assert.equal(earlier(witness,r.ask),branch==='yes');
      }
    }
  }
});
