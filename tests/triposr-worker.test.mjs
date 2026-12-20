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
