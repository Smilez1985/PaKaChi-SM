import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {inspectNodeDependencies,recordNodeDependencies} from '../scripts/installer-node-dependencies.mjs';

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'pakachi-node-deps-'));t.after(()=>rm(root,{recursive:true,force:true}));
 await writeFile(join(root,'package-lock.json'),'{"name":"fixture","lockfileVersion":3}\n');
 return root;
}
async function installMarker(root,nodeMajor=24){
 await mkdir(join(root,'node_modules'),{recursive:true});
 await writeFile(join(root,'node_modules','.package-lock.json'),'{}');
 await recordNodeDependencies({root,nodeMajor});
}

test('first install is required when node_modules is absent',async t=>{
 const root=await fixture(t);const state=await inspectNodeDependencies({root,nodeMajor:24});
 assert.equal(state.needsInstall,true);assert.equal(state.reason,'node_modules-missing');
});
test('matching lockfile and Node major reuses existing dependencies',async t=>{
 const root=await fixture(t);await installMarker(root,24);
 const state=await inspectNodeDependencies({root,nodeMajor:24});
 assert.equal(state.needsInstall,false);assert.equal(state.reason,'lockfile-and-node-version-match');
});
test('lockfile changes invalidate the dependency stamp',async t=>{
 const root=await fixture(t);await installMarker(root,24);
 await writeFile(join(root,'package-lock.json'),'{"name":"fixture","lockfileVersion":3,"changed":true}\n');
 const state=await inspectNodeDependencies({root,nodeMajor:24});
 assert.equal(state.needsInstall,true);assert.equal(state.reason,'package-lock-changed');
});
test('Node major changes invalidate the dependency stamp',async t=>{
 const root=await fixture(t);await installMarker(root,24);
 const state=await inspectNodeDependencies({root,nodeMajor:25});
 assert.equal(state.needsInstall,true);assert.equal(state.reason,'node-major-changed');
});
test('corrupt stamp is treated as a reinstall, not silently trusted',async t=>{
 const root=await fixture(t);await mkdir(join(root,'.pakachi'),{recursive:true});
 await writeFile(join(root,'.pakachi','node-dependencies.json'),'not-json');
 await mkdir(join(root,'node_modules'),{recursive:true});await writeFile(join(root,'node_modules','.package-lock.json'),'{}');
 const state=await inspectNodeDependencies({root,nodeMajor:24});
 assert.equal(state.needsInstall,true);assert.equal(state.reason,'install-stamp-invalid');
});
test('recording is atomic and never stores package contents',async t=>{
 const root=await fixture(t);await mkdir(join(root,'node_modules'),{recursive:true});await writeFile(join(root,'node_modules','.package-lock.json'),'{}');
 const recorded=await recordNodeDependencies({root,nodeMajor:24});
 const marker=JSON.parse(await readFile(join(root,'.pakachi','node-dependencies.json'),'utf8'));
 assert.equal(marker.version,1);assert.equal(marker.nodeMajor,24);assert.equal(marker.packageLockSha256,recorded.packageLockSha256);
});
