import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {refreshPaKaChiHardware,stableProfile} from '../scripts/hardware/refresh-inventory.mjs';
const profile={schema:1,os:'linux',arch:'x64',cpu:'CPU',cpuCores:4,ramBytes:100,gpus:[],supportsCuda:null,supportsRocm:null,supportsMetal:false,cpuFlags:[],warnings:[]};
test('unchanged startup uses signature without full probe',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-sign-'));t.after(()=>rm(root,{recursive:true,force:true}));const calls=[];const probe=async({signature})=>{calls.push(signature);return {available:true,hardware:profile};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.deepEqual(calls,[true,false,true]);});
test('volatile GPU memory is excluded from signature comparison',()=>{const p={...profile,gpus:[{name:'GPU',freeVramBytes:1}]};assert.deepEqual(stableProfile(p),stableProfile({...p,gpus:[{name:'GPU',freeVramBytes:2}]}));});

test('unchanged hardware refreshes volatile metrics independently',async t=>{const root=await mkdtemp(join(tmpdir(),'pk-dyn-'));t.after(()=>rm(root,{recursive:true,force:true}));let free=10,full=0;const gpu={vendor:'nvidia',name:'GPU',deviceId:'GPU-1',discrete:true,unified:false,vramBytes:100,freeVramBytes:99,driverVersion:'1'};const probe=async({signature})=>{if(!signature)full++;return {available:true,hardware:{...profile,gpus:[gpu]}};};const readDynamicMetrics=async()=>({sampledAt:new Date().toISOString(),gpus:[{key:'nvidia|GPU|GPU-1|100',freeVramBytes:free}]});await refreshPaKaChiHardware({root,probe,readDynamicMetrics});free=3;const result=await refreshPaKaChiHardware({root,probe,readDynamicMetrics});assert.equal(full,1);assert.equal(result.dynamic.gpus[0].freeVramBytes,3);});
