// A real Knolo stdio session. No host profile, private skills or network services.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { repair } from './drift/repair.mjs';
import { combine } from './cues/plan.mjs';

const name = process.argv[2];
assert.ok(['drift','cues'].includes(name),'Choose drift or cues');
const root = fileURLToPath(new URL('../', import.meta.url));
const base = join(root,'lab',name);
const build = process.argv[3] === '--build';
const extra = process.argv.slice(3);
const custom = extra[0] === '--try';
const check = name === 'drift' && extra[0] === '--check' && extra.length === 2;
assert.ok(!extra.length || custom || check || (build && extra.length === 1), 'Invalid replay arguments');
const home = mkdtempSync(join(tmpdir(),'pack-lab-'));
const files = build ? join(base,'rebuilt') : base;
const opts = {cwd:home, env:{HOME:home, USERPROFILE:home, PATH:process.env.PATH,
  SystemRoot:process.env.SystemRoot}, timeout:30000};
const json = path => JSON.parse(readFileSync(path,'utf8'));
const save = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n');
const bin = (pkg,cmd) => join(root,'node_modules','@knolo',pkg,'bin',cmd+'.mjs');
const cli = (...args) => JSON.parse(execFileSync(process.execPath,[bin('cli','knolo'),...args],opts));
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const rules = json(join(base,'cards.json'));
const pack = join(files,name+'.v5');
const policy = join(home,'policy.json');
const config = join(home,'reader.json');
const pinFile = join(files,'pins.json');

function makePack(home, cards, output) {
  mkdirSync(home, { recursive:true });
  mkdirSync(output, { recursive:true });
  const input = join(home,'fixtures'), managed = join(home,'managed');
  mkdirSync(managed);
  for (const [key,note] of Object.entries(cards)) {
    assert.match(key,/^[a-z]+$/);
    mkdirSync(join(input,key), { recursive:true });
    writeFileSync(join(input,key,'SKILL.md'),note+'\n');
  }
  const box = join(home,'box.json');
  const run = (...args) => execFileSync(process.execPath,[bin('box','knolo-box'),...args],{
    ...opts, cwd:home, env:{...opts.env,HOME:home,USERPROFILE:home}
  });
  run('init','--config',box,'--skills',input,'--managed-skills',managed,'--agent','publisher');
  run('build','--config',box);
  const boxDir = join(home,'.knolo','box');
  const {sha256,stateRoot} = json(join(boxDir,'pins.json')).scopes.skills;
  save(join(output,'pins.json'),{sha256,stateRoot});
  writeFileSync(join(output,name+'.v5'),readFileSync(join(boxDir,'skills.v5')));
  save(policy,json(join(boxDir,'policy.json')));
}

async function session(run) {
  const child = spawn(process.execPath,[bin('mcp','knolo-mcp'),'--config',config],
    {...opts,stdio:['pipe','pipe','inherit']});
  const done = once(child,'exit');
  const stream = createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let id = 0;
  const send = msg => child.stdin.write(JSON.stringify({jsonrpc:'2.0',...msg})+'\n');
  async function call(method,params) {
    send({id:++id,method,params});
    const line = await stream.next();
    assert.ok(!line.done,'MCP stopped before responding');
    const reply = JSON.parse(line.value);
    assert.equal(reply.id,id);
    if (reply.error || reply.result.isError) throw Error(JSON.stringify(reply));
    return reply.result.structuredContent ?? reply.result;
  }
  try {
    await call('initialize',{protocolVersion:'2025-11-25',capabilities:{},
      clientInfo:{name:'pack-lab',version:'1.0.0'}});
    send({method:'notifications/initialized'});
    await run((name,args)=>call('tools/call',{name,arguments:args}));
  } finally {
    child.stdin.end();
    const [code] = await done;
    assert.equal(code,0,'MCP exited abnormally');
  }
}

function mount(path, pin) {
  assert.equal(sha(path),pin.sha256,'Image digest differs from the pin');
  save(config,{agentId:'reader',maxHits:8,auditDir:join(home,'audit'),mounts:[{
    id:'skills',path:resolve(path),...pin,policyPath:policy,agents:['reader'],principal:'box:reader'
  }]});
}

// These fixtures have <= 4 one-chunk cards. Leave headroom and refuse saturation.
// Do not mark a partial page of hits complete when adapting to a different host.
function reader(tool, pin) {
  return async function search(query) {
    const {hits,receipts} = await tool('knolo_search',{query,limit:8});
    assert.ok(hits.length < 8,'Result may be truncated');
    assert.equal(receipts.length,1);
    const receipt = receipts[0];
    assert.equal(receipt.imageId,'skills');
    assert.equal(receipt.stateRoot,pin.stateRoot);
    for (const hit of hits) {
      assert.equal(hit.imageId,'skills');
      assert.equal(hit.stateRoot,pin.stateRoot);
      assert.equal(hit.receiptId,receipt.receiptId);
      assert.equal(hit.match,receipt.match);
    }
    return {query,hits,complete:true,receipt};
  };
}

async function readOne(tool, response, expected) {
  assert.equal(response.hits.length,1);
  const {match,imageId,objectId,stateRoot} = response.hits[0];
  assert.equal(match,'all');
  const full = await tool('knolo_get',{imageId,objectId,stateRoot});
  const text = full.content.trimEnd().split(/\r?\n\r?\n/).slice(1).join('\n');
  assert.equal(text,expected,'Unexpected full card');
  return text;
}

// Verify a new export AND the shipped one against the same image and live result.
function prove(label, response, pin) {
  const {query,hits,receipt} = response;
  const ids = hits.map(hit=>hit.objectId);
  const bundle = join(files,label+'.receipt.json');
  const fresh = join(home,label+'.json');
  cli('receipt','export',receipt.receiptId,'--config',config,'--out',fresh);
  if (build) writeFileSync(bundle,readFileSync(fresh));
  let evidence;
  for (const file of [fresh,bundle]) {
    const verified = cli('receipt','verify',file,'--pack',pack);
    assert.equal(verified.ok,true);
    assert.equal(verified.decision,'allow');
    assert.equal(verified.integrity,'record-and-replay');
    const cited = cli('receipt','cite',file,'--pack',pack);
    assert.equal(cited.bundleSha256,'sha256-'+sha(file));
    assert.deepEqual(cited.pack,{byteSha256:pin.sha256,stateRoot:pin.stateRoot});
    const record = json(file).receipt;
    assert.equal(record.imageId,receipt.imageId);
    assert.equal(record.query,query);
    assert.equal(record.match,'all');
    assert.equal(record.queryResult.resultRoot,receipt.resultRoot);
    assert.equal(record.queryResult.planRoot,receipt.planRoot);
    assert.deepEqual(record.returned.map(x=>x.objectId),ids);
    assert.deepEqual(record.queryResult.hits.map(x=>x.objectId),ids);
    evidence = {query,verified,cited};
  }
  return evidence;
}

const question = 'Atlas poster pickup';
async function baseline(query, original) {
  // Build the old one-card revision locally so the target is never chosen by rank.
  const temp = join(home,'baseline');
  makePack(temp,{amber:original},temp);
  const pin = json(join(temp,'pins.json'));
  mount(join(temp,'drift.v5'),pin);
  let target;
  await session(async tool=>{
    const old = await reader(tool,pin)(query);
    await readOne(tool,old,original);
    target = old.hits[0].objectId;
  });
  return {pin,target};
}

async function drift(tool, pin, prior) {
  const search = reader(tool,pin);
  const seen = new Map();
  const lookup = async query => {
    const response = await search(query);
    seen.set(query,response);
    return response;
  };
  const solve = terms => repair({query:question,terms,target:prior.target},lookup);
  const result = await solve(['north','tuesday']);
  assert.deepEqual(result.trials.map(t=>t.exact.length),[4,2,2,1]);
  assert.deepEqual(result.fixes,['Atlas poster pickup north tuesday']);
  assert.notEqual(result.trials[0].exact[0],prior.target);
  const fixed = seen.get(result.fixes[0]);
  await readOne(tool,fixed,rules.amber);
  const evidence = {broad:prove('broad',seen.get(question),pin),fixed:prove('fixed',fixed,pin)};
  const miss = await solve(['sunday']);
  assert.equal(miss.status,'abstain');
  assert.ok(miss.trials[1].partial > 0);
  console.log('drift | old 1 | expanded 4 | north 2 | tuesday 2 | both 1 | sunday abstain');
  if (custom) console.log(JSON.stringify(await solve(extra.slice(1)),null,2));
  return {prior,result,evidence};
}

async function cues(tool,pin) {
  const search = reader(tool,pin);
  const cards = {}, evidence = {};
  for (const key of ['lighting','sound']) {
    const response = await search('Marigold cues '+key);
    cards[key] = await readOne(tool,response,rules[key]);
    evidence[key] = prove(key,response,pin);
  }
  const solve = edges => combine('Marigold',cards,edges);
  const result = solve([]);
  assert.equal(result.count,6);
  assert.equal(result.worst,3);
  const yes = solve([result.ask]), no = solve([[...result.ask].reverse()]);
  assert.equal(yes.count,result.yes.count);
  assert.equal(no.count,result.no.count);
  const decided = solve([['bow','poem']]);
  assert.deepEqual(decided.order,['open','dance','bow','poem','credit','close']);
  const conflict = solve([['credit','open']]);
  assert.equal(conflict.status,'conflict');
  console.log('cues | 6 orders | ask',result.ask.join(' before ')+'? | 3 / 3 | unique and conflict checked');
  if (custom) console.log(JSON.stringify(solve(extra.slice(1).map(pair=>pair.split(':'))),null,2));
  return {result,decided,conflict,evidence};
}

async function replay() {
  const prior = name === 'drift' ? await baseline(question,rules.amber) : null;
  const first = name === 'drift' ? 'broad' : 'lighting';
  if (build) makePack(join(home,'current'),rules,files);
  else save(policy,json(join(files,first+'.receipt.json')).policy);
  const pin = json(pinFile);
  mount(pack,pin);
  await session(async tool=>{
    const log = name === 'drift' ? await drift(tool,pin,prior) : await cues(tool,pin);
    const path = join(files,'results.json');
    if (build) save(path,log);
    else assert.deepEqual(log,json(path));
  });
  console.log('PASS',name,'| both queries exported, replayed and cited');
}

// CI mode checks a small synthetic corpus without touching the published evidence.
async function checkGrowth(path) {
  const {query,terms,original,additions} = json(path);
  assert.ok(typeof query === 'string' && query.trim(), 'Expected a query');
  assert.ok(Array.isArray(additions) && additions.length <= 6, 'At most six additions');
  const cards = {amber:original};
  additions.forEach((note,i)=>{ cards['abcdef'[i]] = note; });
  for (const note of Object.values(cards)) {
    assert.ok(typeof note === 'string' && note.trim() && note === note.trim() &&
      !/[\r\n]/.test(note) && Buffer.byteLength(note)<=300, 'Use short single-line cards');
  }
  const prior = await baseline(query,original);
  const temp = join(home,'candidate');
  makePack(temp,cards,temp);
  const pin = json(join(temp,'pins.json'));
  mount(join(temp,'drift.v5'),pin);
  await session(async tool=>{
    const search = reader(tool,pin);
    const result = await repair({query,terms,target:prior.target},search);
    for (const fix of result.fixes) await readOne(tool,await search(fix),original);
    console.log(JSON.stringify({prior,pin,...result},null,2));
    if (result.status !== 'stable') process.exitCode = 2;
  });
}

try { if (check) await checkGrowth(extra[1]); else await replay(); } finally { rmSync(home,{recursive:true,force:true}); }
