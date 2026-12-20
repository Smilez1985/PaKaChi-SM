import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {readInstallerState,writeInstallerState} from '../scripts/installer-state.mjs';

test('installer backend choice persists and can switch from API to local without losing the configured repo',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-installer-state-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=join(root,'.pakachi','installer-state.json');
 assert.deepEqual(await readInstallerState(file),{version:1,backend:null});
 await writeInstallerState(file,{backend:'api',apiProfile:'provider-profile-1'});
 let state=await readInstallerState(file);assert.equal(state.backend,'api');assert.equal(state.apiProfile,'provider-profile-1');
 await writeInstallerState(file,{backend:'local',tripoRepo:join(root,'external','TripoSR'),python:join(root,'python.exe')});
 state=await readInstallerState(file);assert.equal(state.backend,'local');assert.equal(state.tripoRepo,resolve(root,'external','TripoSR'));assert.equal(state.apiProfile,'provider-profile-1');
});

test('repeated state writes are idempotent and do not produce temporary leftovers',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-installer-state-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=join(root,'state.json');const patch={backend:'local',tripoRepo:join(root,'TripoSR')};
 const a=await writeInstallerState(file,patch),b=await writeInstallerState(file,patch);
 assert.deepEqual(a,b);assert.equal((await readFile(file,'utf8')).includes('"backend": "local"'),true);
});

test('invalid or corrupted state fails closed instead of silently resetting user choice',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-installer-state-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const file=join(root,'state.json');await writeFile(file,'{broken');
 await assert.rejects(()=>readInstallerState(file));
 await assert.rejects(()=>writeInstallerState(file,{backend:'api'}));
 await writeFile(file,JSON.stringify({version:1,backend:'cloud'}));
 await assert.rejects(()=>readInstallerState(file),/ungültiges Backend/);
});

test('only supported backend values are accepted',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-installer-state-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await assert.rejects(()=>writeInstallerState(join(root,'state.json'),{backend:'cloud'}),/ungültiges Backend/);
});
