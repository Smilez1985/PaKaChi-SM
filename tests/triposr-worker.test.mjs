import test from 'node:test';
import assert from 'node:assert/strict';
import {createTripoSRWorker} from '../server/local/triposr-worker.mjs';

test('reserves the persistent worker while startup is pending',async()=>{
 const worker=createTripoSRWorker({workspace:process.cwd()});
 const first=worker.run({image:'input.png',outputDir:'output'});
 await assert.rejects(worker.run({image:'second.png',outputDir:'second'}),/worker is busy/);
 await assert.rejects(first,/configuration is incomplete/);
 await worker.stop();
});

test('failed isolation configuration leaves the worker stopped and retryable',async()=>{
 const previous=process.env.PAKACHI_TRIPOSR_NETWORK_MODE;
 process.env.PAKACHI_TRIPOSR_NETWORK_MODE='invalid-mode';
 const worker=createTripoSRWorker({python:process.execPath,repo:process.cwd(),assets:process.cwd(),workspace:process.cwd()});
 try{
  await assert.rejects(worker.start(),/Unknown TripoSR network mode/);
  assert.equal(worker.state,'stopped');
  assert.equal(worker.running,false);
  await assert.rejects(worker.start(),/Unknown TripoSR network mode/);
  assert.equal(worker.state,'stopped');
 }finally{
  if(previous===undefined)delete process.env.PAKACHI_TRIPOSR_NETWORK_MODE;
  else process.env.PAKACHI_TRIPOSR_NETWORK_MODE=previous;
  await worker.stop();
 }
});
