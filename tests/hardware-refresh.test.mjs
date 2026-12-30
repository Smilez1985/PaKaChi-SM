import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {refreshPaKaChiHardware,stableProfile} from '../scripts/hardware/refresh-inventory.mjs';
const profile={schema:1,os:'linux',arch:'x64',cpu:'CPU',cpuCores:4,ramBytes:100,gpus:[],supportsCuda:null,supportsRocm:null,supportsMetal:false,cpuFlags:[],warnings:[]};
test('unchanged startup uses signature without full probe',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-sign-'));t.after(()=>rm(root,{recursive:true,force:true}));const calls=[];const probe=async({signature})=>{calls.push(signature);return {available:true,hardware:profile};};await refreshPaKaChiHardware({root,probe});await refreshPaKaChiHardware({root,probe});assert.deepEqual(calls,[true,false,true]);});
test('volatile GPU memory is excluded from signature comparison',()=>{const p={...profile,gpus:[{name:'GPU',freeVramBytes:1}]};assert.deepEqual(stableProfile(p),stableProfile({...p,gpus:[{name:'GPU',freeVramBytes:2}]}));});
