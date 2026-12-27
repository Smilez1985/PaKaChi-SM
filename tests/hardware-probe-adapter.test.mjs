import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {findFrameworkHardwareProbe,parseFrameworkHardwareProfile,assessTripoSRHardware,probePaKaChiHardware} from '../scripts/hardware-probe-adapter.mjs';

const GiB=1024**3;
const base={PROBE_SCHEMA:'2',OS:'linux',ARCH:'x86_64',CPU_MODEL:'Test CPU',CPU_CORES_LOGICAL:'16',RAM_TOTAL_MB:'32768',GPU_COUNT:'1',GPU0_VENDOR:'nvidia',GPU0_NAME:'NVIDIA test',GPU0_DISCRETE:'ON',GPU0_UNIFIED:'OFF',GPU0_VRAM_MB:'8192',GPU0_VRAM_FREE_MB:'7168',GPU0_DRIVER_VERSION:'580.1',SUPPORTS_CUDA:'ON',ROCM:'OFF',METAL:'OFF',CPU_FLAGS_ALL:'avx,avx2'};

test('framework probe discovery is bounded to explicit and conventional locations',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-hw-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const sibling=join(root,'LLM_Cross-Compiler_Framework','scripts');await mkdir(sibling,{recursive:true});const probe=join(sibling,'hardware_probe.py');await writeFile(probe,'# fixture');
 assert.equal(await findFrameworkHardwareProbe({root:join(root,'PaKaChi-SM'),env:{},home:join(root,'empty')}),probe);
 const unrelated=await mkdtemp(join(tmpdir(),'pakachi-hw-unrelated-'));t.after(()=>rm(unrelated,{recursive:true,force:true}));
 assert.equal(await findFrameworkHardwareProbe({root:join(unrelated,'PaKaChi-SM'),env:{},home:join(unrelated,'empty')}),null);
 assert.equal(await findFrameworkHardwareProbe({root,env:{PAKACHI_HARDWARE_PROBE:probe},home:join(root,'empty')}),probe);
});

test('schema-2 profile keeps system RAM and dedicated GPU VRAM separate',()=>{
 const hardware=parseFrameworkHardwareProfile(base);
 assert.equal(hardware.ramBytes,32*GiB);
 assert.equal(hardware.gpus[0].vramBytes,8*GiB);
 assert.equal(hardware.gpus[0].freeVramBytes,7*GiB);
 assert.equal(assessTripoSRHardware(hardware).recommendedDevice,'cuda:0');
});

test('6 GiB threshold requires both total and currently free dedicated VRAM, never system RAM',()=>{
 const lowVram={...base,RAM_TOTAL_MB:'65536',GPU0_VRAM_MB:'4096'};
 const assessment=assessTripoSRHardware(parseFrameworkHardwareProfile(lowVram));
 assert.equal(assessment.recommendedDevice,'cpu');
 assert.equal(assessment.gpuRequirementBytes,6*GiB);
 assert.equal(assessment.systemRamBytes,64*GiB);
 const busyGpu={...base,GPU0_VRAM_MB:'8192',GPU0_VRAM_FREE_MB:'4096'};
 assert.equal(assessTripoSRHardware(parseFrameworkHardwareProfile(busyGpu)).recommendedDevice,'cpu');
 const noGpu={...base,GPU_COUNT:'0',RAM_TOTAL_MB:'4096'};
 assert.equal(assessTripoSRHardware(parseFrameworkHardwareProfile(noGpu)).recommendedDevice,'cpu');
});

test('probe adapter invokes the shared probe without shell and reports structured measurements',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-hw-run-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const dir=join(root,'LLM_Cross-Compiler_Framework','scripts');await mkdir(dir,{recursive:true});const script=join(dir,'hardware_probe.py');await writeFile(script,'# fixture');
 let command,args,options;
 const result=await probePaKaChiHardware({root:join(root,'PaKaChi-SM'),env:{},home:join(root,'home'),python:'python3',launch:async(...input)=>{[command,args,options]=input;return {stdout:JSON.stringify(base)};}});
 assert.equal(result.available,true);assert.equal(result.triposr.recommendedDevice,'cuda:0');
 assert.equal(command,'python3');assert.deepEqual(args,['-I',script,'--json','--no-toolchain','--no-pair']);assert.equal(options.timeout,30000);
});

test('invalid probe schema and missing probe fail closed',async()=>{
 assert.throws(()=>parseFrameworkHardwareProfile({...base,PROBE_SCHEMA:'1'}),/Schema 2/);
 const result=await probePaKaChiHardware({root:'/definitely/missing',env:{},home:'/definitely/missing',launch:async()=>{throw new Error('must not run');}});
 assert.equal(result.available,false);assert.match(result.reason,/nicht gefunden/);
});

test('bundled framework probe is preferred and needs no separately installed framework',async t=>{
 const root=await mkdtemp(join(tmpdir(),'pakachi-hw-bundled-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const bundled=join(root,'scripts','vendor','LLM_Cross-Compiler_Framework','hardware_probe.py');
 await mkdir(join(root,'scripts','vendor','LLM_Cross-Compiler_Framework'),{recursive:true});await writeFile(bundled,'# bundled fixture');
 assert.equal(await findFrameworkHardwareProbe({root,env:{},home:join(root,'home')}),bundled);
});
