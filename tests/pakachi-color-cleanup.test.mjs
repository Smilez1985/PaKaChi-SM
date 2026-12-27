import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {correctIsolatedColorOutliers} from '../scripts/prepare-pakachi.mjs';

test('isolated PaKaChi vertex-colour spikes are reduced against a coherent local surface',()=>{
 const colors=new T.Float32BufferAttribute([
  .1,.7,.12,  .1,.7,.12,  .1,.7,.12,  .1,.7,.12,
  .82,.16,.08
 ],3);
 const adjacent=[[4],[4],[4],[4],[0,1,2,3]];
 const corrected=correctIsolatedColorOutliers(colors,adjacent);
 const before=Math.hypot(.82-.1,.16-.7,.08-.12);
 const after=Math.hypot(corrected[12]-.1,corrected[13]-.7,corrected[14]-.12);
 assert.ok(after<before*.21,'isolated colour spike should be strongly reduced');
 assert.ok(Math.abs(corrected[0]-.1)<1e-6,'coherent neighbouring colour remains unchanged within Float32 precision');
});

test('coherent green/cream material boundaries are preserved rather than blurred',()=>{
 const green=[.12,.72,.10],cream=[.76,.73,.68];
 const colors=new T.Float32BufferAttribute([
  ...green,...green,...cream,...cream,
  ...green
 ],3);
 const adjacent=[[4],[4],[4],[4],[0,1,2,3]];
 const corrected=correctIsolatedColorOutliers(colors,adjacent);
 for(let axis=0;axis<3;axis++)assert.ok(Math.abs(corrected[12+axis]-green[axis])<1e-6,'coherent green boundary channel '+axis+' remains unchanged within Float32 precision');
});

test('colour cleanup rejects topology that does not match the vertex attribute',()=>{
 const colors=new T.Float32BufferAttribute([.1,.2,.3],3);
 assert.throws(()=>correctIsolatedColorOutliers(colors,[]),/topology mismatch/);
});
