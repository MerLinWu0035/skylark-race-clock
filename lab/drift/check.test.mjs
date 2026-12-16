import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const replay = fileURLToPath(new URL('../replay.mjs',import.meta.url));
const spec = JSON.parse(readFileSync(new URL('check.json',import.meta.url),'utf8'));

for (const [status,change,code] of [
  ['stable',{query:spec.query+' small monday'},0],
  ['repair',{},2],
  ['abstain',{terms:['small']},2]
]) {
  test('live growth check reports '+status+' with exit '+code,() => {
    const dir = mkdtempSync(join(tmpdir(),'growth-'));
    try {
      const path = join(dir,'contract.json');
      const input = {...spec,...change};
      if (status === 'stable') input.terms = [];
      writeFileSync(path,JSON.stringify(input));
      const run = spawnSync(process.execPath,[replay,'drift','--check',path],
        {encoding:'utf8',timeout:60000});
      assert.equal(run.status,code,run.stderr);
      const out = JSON.parse(run.stdout);
      assert.equal(out.status,status);
      assert.notEqual(out.prior.pin.sha256,out.pin.sha256);
      assert.deepEqual(out.fixes,status==='abstain'?[]:[spec.query+' small monday']);
    } finally { rmSync(dir,{recursive:true,force:true}); }
  });
}
