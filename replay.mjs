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
import { bindRule, rank } from './clock.mjs';

const base = fileURLToPath(new URL('.', import.meta.url));
const home = mkdtempSync(join(tmpdir(),'race-clock-'));
const build = process.argv[2] === '--build';
const files = build ? join(base,'rebuilt') : base;
const opts = {cwd:home, env:{HOME:home, USERPROFILE:home, PATH:process.env.PATH,
  SystemRoot:process.env.SystemRoot}, timeout:30000};
const json = path => JSON.parse(readFileSync(path,'utf8'));
const save = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n');
const bin = (pkg,cmd) => join(base,'node_modules','@knolo',pkg,'bin',cmd+'.mjs');
const cli = (...args) => JSON.parse(execFileSync(process.execPath,[bin('cli','knolo'),...args],opts));
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const rules = json(join(base,'rules.json'));
const heat = json(join(base,'heat.json'));
const pack = join(files,'skylark.v5');
const policy = join(home,'policy.json');
const config = join(home,'reader.json');
const pinFile = join(files,'pins.json');

function makePack() {
  mkdirSync(files, { recursive:true });
  const input = join(home,'fixtures'), managed = join(home,'managed');
  mkdirSync(managed);
  for (const [key,note] of Object.entries(rules)) {
    assert.match(key,/^[a-z]+$/);
    mkdirSync(join(input,key), { recursive:true });
    writeFileSync(join(input,key,'SKILL.md'),note+'\n');
  }
  const box = join(home,'box.json');
  const run = (...args) => execFileSync(process.execPath,[bin('box','knolo-box'),...args],opts);
  run('init','--config',box,'--skills',input,'--managed-skills',managed,'--agent','publisher');
  run('build','--config',box);
  const boxDir = join(home,'.knolo','box');
  const {sha256,stateRoot} = json(join(boxDir,'pins.json')).scopes.skills;
  save(pinFile,{sha256,stateRoot});
  writeFileSync(pack,readFileSync(join(boxDir,'skills.v5')));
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
      clientInfo:{name:'race-clock',version:'1.0.0'}});
    send({method:'notifications/initialized'});
    await run((name,args)=>call('tools/call',{name,arguments:args}));
  } finally {
    child.stdin.end();
    await done;
  }
}

async function replay() {
  if (build) makePack();
  else save(policy,json(join(files,'podium.receipt.json')).policy);
  const pin = json(pinFile);
  assert.equal(sha(pack),pin.sha256);
  save(config,{agentId:'referee',auditDir:join(home,'audit'),mounts:[{
    id:'skills',path:resolve(pack),...pin,policyPath:policy,agents:['referee'],principal:'box:reader'
  }]});
  const cards = {};
  const log = {};
  await session(async tool=>{
    const exact = hits => hits.filter(hit => hit.match === 'all');
    for (const target of ['podium','pace']) {
      const query = 'Skylark classification '+target;
      const {hits} = await tool('knolo_search',{query});
      assert.equal(hits.length,1);
      const hit = hits[0];
      assert.equal(hit.match,'all');
      assert.equal(hit.stateRoot,pin.stateRoot);
      const {imageId,objectId,stateRoot} = hit;
      const full = await tool('knolo_get',{imageId,objectId,stateRoot});
      assert.ok(full.content.trimEnd().endsWith(rules[target]),'Mounted rule differs from source');
      const bundle = join(files,target+'.receipt.json');
      const fresh = join(home,target+'.json');
      cli('receipt','export',hit.receiptId,'--config',config,'--out',fresh);
      if (build) writeFileSync(bundle,readFileSync(fresh));
      for (const file of [fresh,bundle]) {
        const verified = cli('receipt','verify',file,'--pack',pack);
        assert.equal(verified.ok,true);
        assert.equal(verified.decision,'allow');
        assert.equal(verified.integrity,'record-and-replay');
        const cited = cli('receipt','cite',file,'--pack',pack);
        assert.equal(cited.bundleSha256,'sha256-'+sha(file));
        assert.equal(cited.pack.byteSha256,pin.sha256);
        assert.equal(cited.pack.stateRoot,pin.stateRoot);
        const record = json(file).receipt;
        assert.equal(record.query,query);
        assert.deepEqual(record.returned.map(x=>x.objectId),[objectId]);
        if (file===bundle) log[target]={verified,cited,objectId};
      }
      cards[target] = full.content;
      const mode = bindRule(target,[cards[target]]);
      const result = rank(mode,heat);
      const leaders = result.places.filter(r=>r.place===1).map(r=>r.bib);
      assert.deepEqual(leaders,target==='pace'?['014','035']:['022']);
      log[target].mode = mode;
      log[target].result = result;
      console.log(target,mode,'first',leaders.join(' + '),'hold',result.hold.join()||'none');
    }
    // A verified hit for one award must not be silently accepted for another.
    assert.throws(()=>bindRule('podium',[cards.pace]),/Wrong classification/);
    const broad = await tool('knolo_search',{query:'Skylark classification'});
    assert.equal(broad.hits.length,2);
    assert.throws(()=>bindRule('pace',broad.hits.map(h=>h.excerpt)),/exactly one/);
    // This version can return partial hits when the full query has no match.
    const partial = await tool('knolo_search',{query:'Skylark ultramarathon'});
    assert.ok(partial.hits.length > 0);
    assert.ok(partial.hits.every(hit=>hit.match==='partial'));
    assert.throws(()=>bindRule('pace',exact(partial.hits).map(h=>h.excerpt)),/exactly one/);
    const unknown = await tool('knolo_search',{query:'ultramarathon'});
    assert.equal(unknown.hits.length,0);
    assert.throws(()=>bindRule('pace',unknown.hits),/exactly one/);
    const notes = await tool('knolo_search',{query:'Skylark timing sheet'});
    assert.equal(notes.hits.length,1);
    const {imageId,objectId,stateRoot} = notes.hits[0];
    assert.ok((await tool('knolo_get',{imageId,objectId,stateRoot})).content.trimEnd().endsWith(rules.clocks));
  });
  if (build) save(join(files,'results.json'),log);
  else assert.deepEqual(log,json(join(files,'results.json')));
  console.log('PASS: both receipts replayed and cited. Wrong, ambiguous, partial and missing rules rejected.');
}
try { await replay(); } finally { rmSync(home,{recursive:true,force:true}); }
