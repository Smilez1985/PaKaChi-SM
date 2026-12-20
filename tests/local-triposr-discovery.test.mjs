import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {discoverLocalTripoSR} from '../scripts/generate-model.mjs';

test('local TripoSR discovery is scoped to the PaKaChi tools directory',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-'));
 try{
  await mkdir(join(root,'tools','TripoSR'),{recursive:true});
  await writeFile(join(root,'tools','TripoSR','run.py'),'# fixture');
  const found=await discoverLocalTripoSR({root,platform:'linux'});
  assert.equal(found.repo,join(root,'tools','TripoSR'));
  assert.equal(found.python,'python3');
  assert.equal(found.source,'pakachi-managed-python-missing');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('local TripoSR discovery selects the managed virtualenv interpreter',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-'));
 try{
  const repo=join(root,'tools','TripoSR');
  const python=join(repo,'.venv','bin','python');
  await mkdir(join(repo,'.venv','bin'),{recursive:true});
  await writeFile(join(repo,'run.py'),'# fixture');
  await writeFile(python,'');
  const found=await discoverLocalTripoSR({root,platform:'linux'});
  assert.deepEqual(found,{repo,python,source:'pakachi-managed'});
 }finally{await rm(root,{recursive:true,force:true});}
});

test('missing local TripoSR is not discovered by scanning unrelated folders',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-'));
 try{
  await mkdir(join(root,'elsewhere'),{recursive:true});
  await writeFile(join(root,'elsewhere','run.py'),'# fixture');
  assert.equal(await discoverLocalTripoSR({root,platform:'linux'}),null);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('Windows discovery uses the Windows virtualenv executable',async()=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-triposr-'));
 try{
  const repo=join(root,'tools','TripoSR');
  const python=join(repo,'.venv','Scripts','python.exe');
  await mkdir(join(repo,'.venv','Scripts'),{recursive:true});
  await writeFile(join(repo,'run.py'),'# fixture');
  await writeFile(python,'');
  const found=await discoverLocalTripoSR({root,platform:'win32'});
  assert.equal(found.python,python);
 }finally{await rm(root,{recursive:true,force:true});}
});
