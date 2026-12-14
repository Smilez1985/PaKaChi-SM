import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { triangulateLandmarkSeeds, type Landmark2DObservation, type LandmarkCameraCalibration } from '../src/cluster-landmark-projection.ts';

function camera(viewId:string, position:Vector3, target:Vector3):LandmarkCameraCalibration {
  const direction=target.clone().sub(position).normalize();
  const rotation=new Quaternion().setFromUnitVectors(new Vector3(0,0,1),direction);
  const transform=new Matrix4().compose(position,rotation,new Vector3(1,1,1));
  return {viewId,coordinateFrameId:'avatar-root',fx:1,fy:1,cx:0.5,cy:0.5,cameraToWorld:transform.toArray()};
}
function project(point:Vector3, calibration:LandmarkCameraCalibration) {
  const worldToCamera=new Matrix4().fromArray([...calibration.cameraToWorld]).invert();
  const p=point.clone().applyMatrix4(worldToCamera);
  return {x:calibration.fx*p.x/p.z+calibration.cx,y:calibration.fy*p.y/p.z+calibration.cy};
}
function observation(landmarkId:string,partId:string,point:Vector3,calibration:LandmarkCameraCalibration):Landmark2DObservation {
  return {...project(point,calibration),avatarId:'pakachi',formId:'animal-form',poseId:'front-neutral',landmarkId,partId,confidence:0.98,camera:calibration,radiusWorld:0.4};
}

test('accepts positive camera depth below an arbitrary world-unit epsilon',()=>{
  const point=new Vector3(0,0,4e-10);
  const a=camera('front',new Vector3(-1e-10,0,0),point);
  const b=camera('side',new Vector3(1e-10,0,0),point);
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,a),
    observation('eye','head',point,b),
  ],new Matrix4().toArray());
  assert.equal(report.rejected.length,0);
  assert.equal(report.seeds.length,1);
  assert.ok(Math.abs(report.seeds[0]!.position[2]-point.z)<1e-18);
  assert.ok(report.seeds[0]!.reprojectionProxyErrorWorld<1e-18);
});

test('triangulates calibrated multi-view 2D landmarks into mesh-local 3D seeds',()=>{
  const point=new Vector3(0.2,0.1,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const meshWorld=new Matrix4().makeTranslation(0.1,-0.2,0.3).toArray();
  const report=triangulateLandmarkSeeds([
    observation('shoulder-left','left_arm',point,a),
    observation('shoulder-left','left_arm',point,b),
  ],meshWorld);
  assert.equal(report.rejected.length,0);
  assert.equal(report.seeds.length,1);
  const seed=report.seeds[0];
  assert.ok(Math.abs(seed.position[0]-0.1)<1e-6);
  assert.ok(Math.abs(seed.position[1]-0.3)<1e-6);
  assert.ok(Math.abs(seed.position[2]-3.7)<1e-6);
  assert.ok(seed.parallaxDegrees>3);
  assert.ok(seed.confidence>0.5);
  assert.equal(seed.viewCount,2);
});

test('rejects single-view, low-parallax and inconsistent multi-view evidence',()=>{
  const point=new Vector3(0,0,5);
  const a=camera('front',new Vector3(-0.01,0,0),point);
  const b=camera('nearby',new Vector3(0.01,0,0),point);
  const c=camera('side',new Vector3(1,0,0),point);
  const d=camera('top',new Vector3(0,1,0),point);
  const single=triangulateLandmarkSeeds([observation('eye','head',point,a)],new Matrix4().toArray());
  assert.match(single.rejected[0].reason,/two calibrated views/);
  const low=triangulateLandmarkSeeds([observation('nose','head',point,a),observation('nose','head',point,b)],new Matrix4().toArray());
  assert.match(low.rejected[0].reason,/baseline is too small/);
  const inconsistent=observation('ear','head',point,d);
  inconsistent.x=Math.min(1,inconsistent.x+0.2);
  const bad=triangulateLandmarkSeeds([
    observation('ear','head',point,a),observation('ear','head',point,c),inconsistent,
  ],new Matrix4().toArray(),{maxRayErrorWorld:0.001});
  assert.match(bad.rejected[0].reason,/residual/);
});

test('keeps identical landmark IDs isolated across different poses and forms',()=>{
  const point=new Vector3(0.1,0.2,4);
  const frontA=camera('front-a',new Vector3(-1,0,0),point);
  const frontB=camera('front-b',new Vector3(1,0,0),point);
  const workA={...frontA,viewId:'work-a'};
  const workB={...frontB,viewId:'work-b'};
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,frontA),observation('eye','head',point,frontB),
    {...observation('eye','head',point,workA),formId:'work-form',poseId:'work-neutral'},
    {...observation('eye','head',point,workB),formId:'work-form',poseId:'work-neutral'},
  ],new Matrix4().toArray());
  assert.equal(report.seeds.length,2);
  assert.deepEqual(report.seeds.map(seed=>[seed.avatarId,seed.formId,seed.poseId,seed.viewCount]),[
    ['pakachi','animal-form','front-neutral',2],['pakachi','work-form','work-neutral',2],
  ]);
});

test('rejects intersections behind a calibrated camera',()=>{
  const point=new Vector3(0,0,5);
  const facingAway=camera('backwards',new Vector3(0,0,6),new Vector3(0,0,7));
  const facingPoint=camera('front',new Vector3(-1,0,0),point);
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,facingAway),
    observation('eye','head',point,facingPoint),
  ],new Matrix4().toArray());
  assert.equal(report.seeds.length,0);
  assert.match(report.rejected[0].reason,/behind at least one camera/);
});

test('rejects malformed calibration, duplicate views and singular mesh transforms',()=>{
  const point=new Vector3(0,0,3);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,a),observation('eye','head',point,{...b,viewId:'front'})
  ],new Matrix4().toArray()),/one observation per calibrated view/);
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,{...a,fx:0}),observation('eye','head',point,b)
  ],new Matrix4().toArray()),/intrinsics/);
  assert.throws(()=>triangulateLandmarkSeeds([
    {...observation('eye','head',point,a),camera:null as unknown as LandmarkCameraCalibration},
  ],new Matrix4().toArray()),/Invalid normalized 2D landmark observation or camera intrinsics/);
  assert.throws(()=>triangulateLandmarkSeeds([
    {...observation('eye','head',point,a),camera:{...a,cameraToWorld:[1,2] }},
  ],new Matrix4().toArray()),/16 finite column-major values/);
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,{...a,cameraToWorld:new Matrix4().makeScale(2,1,1).toArray()}),
    observation('eye','head',point,b),
  ],new Matrix4().toArray()),/rigid, right-handed/);
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,{...a,cameraToWorld:new Matrix4().makeScale(-1,1,1).toArray()}),
    observation('eye','head',point,b),
  ],new Matrix4().toArray()),/rigid, right-handed/);
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,a),observation('eye','head',point,b)
  ],new Matrix4().makeScale(0,1,1).toArray()),/singular/);
});

test('rejects multi-view landmarks whose camera transforms declare different coordinate frames',()=>{
  const point=new Vector3(0,0.2,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b={...camera('side',new Vector3(1,0,0),point),coordinateFrameId:'scene-root'};
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,a),observation('eye','head',point,b),
  ],new Matrix4().toArray());
  assert.equal(report.seeds.length,0);
  assert.match(report.rejected[0]!.reason,/do not share one explicit coordinate frame/);
});


test('accepts qualified uppercase, dotted and colon-delimited semantic and camera IDs',()=>{
 const point=new Vector3(0.2,0.1,4);
 const a={...camera('Front.View-01',new Vector3(-1,0,0),point),coordinateFrameId:'PaKaChi:Root.v1'};
 const b={...camera('Side.View-01',new Vector3(1,0,0),point),coordinateFrameId:'PaKaChi:Root.v1'};
 const make=(calibration:LandmarkCameraCalibration):Landmark2DObservation=>({
  ...observation('Eye:Left.v1','Head:Primary',point,calibration),
  avatarId:'PaKaChi:Avatar.v1',formId:'Animal.Form-01',poseId:'Neutral.Front-01',surfaceLayerId:'Fur:Base.v1',
 });
 const report=triangulateLandmarkSeeds([make(a),make(b)],new Matrix4().toArray());
 assert.equal(report.rejected.length,0);
 assert.equal(report.seeds.length,1);
 assert.equal(report.seeds[0]!.landmarkId,'Eye:Left.v1');
});


test('scales the ray residual tolerance with evidence radius while preserving the absolute override',()=>{
  const makeEvidence=(scale:number)=>{
    const point=new Vector3(0,0,4*scale);
    const a=camera('front',new Vector3(-scale,0,0),point);
    const b=camera('side',new Vector3(scale,0,0),point);
    const c=camera('top',new Vector3(0,scale,0),point);
    const noisy=observation('eye','head',point,c);
    noisy.x=Math.min(1,noisy.x+0.02);
    return [
      {...observation('eye','head',point,a),radiusWorld:0.4*scale},
      {...observation('eye','head',point,b),radiusWorld:0.4*scale},
      {...noisy,radiusWorld:0.4*scale},
    ];
  };
  for(const scale of [1e-4,1e4]){
    const report=triangulateLandmarkSeeds(makeEvidence(scale),new Matrix4().toArray());
    assert.equal(report.seeds.length,0);
    assert.match(report.rejected[0]!.reason,/residual/);
  }
  const evidence=makeEvidence(1e-4);
  const absoluteOverride=triangulateLandmarkSeeds(evidence,new Matrix4().toArray(),{
    maxRayErrorWorld:1,
    maxRayErrorRadiusRatio:1e-12,
  });
  assert.equal(absoluteOverride.rejected.length,0);
  assert.equal(absoluteOverride.seeds.length,1);
});

test('compares shared evidence radii with a relative tolerance across world scales',()=>{
  const point=new Vector3(0,0,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const base=observation('eye','head',point,a);
  const matching=observation('eye','head',point,b);
  assert.throws(()=>triangulateLandmarkSeeds([
    {...base,radiusWorld:1e-10},
    {...matching,radiusWorld:1.1e-10},
  ],new Matrix4().toArray()),/share part, layer and radius metadata/);
  const largeNearMatch=triangulateLandmarkSeeds([
    {...base,radiusWorld:1e6},
    {...matching,radiusWorld:1e6+0.001},
  ],new Matrix4().toArray());
  assert.equal(largeNearMatch.rejected.length,0);
  assert.equal(largeNearMatch.seeds.length,1);
});

test('rejects finite world radii that overflow when converted to mesh-local space',()=>{
  const point=new Vector3(0,0,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const meshWorld=new Matrix4().makeScale(1e-4,100,100).toArray();
  const report=triangulateLandmarkSeeds([
    {...observation('eye','head',point,a),radiusWorld:1e308},
    {...observation('eye','head',point,b),radiusWorld:1e308},
  ],meshWorld);
  assert.equal(report.seeds.length,0);
  assert.match(report.rejected[0]!.reason,/finite mesh-local numeric bounds/);
});




test('triangulates valid observations with uniformly tiny confidence weights',()=>{
  const point=new Vector3(0.2,0.1,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const report=triangulateLandmarkSeeds([
    {...observation('eye','head',point,a),confidence:1e-200},
    {...observation('eye','head',point,b),confidence:1e-200},
  ],new Matrix4().toArray());
  assert.equal(report.rejected.length,0);
  assert.equal(report.seeds.length,1);
  assert.ok(Math.abs(report.seeds[0]!.position[0]-point.x)<1e-6);
  assert.ok(Math.abs(report.seeds[0]!.position[1]-point.y)<1e-6);
  assert.ok(Math.abs(report.seeds[0]!.position[2]-point.z)<1e-6);
  assert.ok(report.seeds[0]!.confidence>0);
});

test('keeps confidence-weighted triangulation stable when observation order changes',()=>{
  const point=new Vector3(0.2,0.1,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const c=camera('top',new Vector3(0,1,0),point);
  const noisy={...observation('eye','head',point,c),confidence:0.25};
  noisy.x+=0.02;
  const observations=[
    {...observation('eye','head',point,a),confidence:0.95},
    {...observation('eye','head',point,b),confidence:0.8},
    noisy,
  ];
  const forward=triangulateLandmarkSeeds(observations,new Matrix4().toArray(),{maxRayErrorWorld:0.1});
  const reverse=triangulateLandmarkSeeds([...observations].reverse(),new Matrix4().toArray(),{maxRayErrorWorld:0.1});
  assert.equal(forward.rejected.length,0);
  assert.equal(reverse.rejected.length,0);
  assert.equal(forward.seeds.length,1);
  assert.equal(reverse.seeds.length,1);
  for(let axis=0;axis<3;axis++) {
    assert.ok(Math.abs(forward.seeds[0]!.position[axis]!-reverse.seeds[0]!.position[axis]!)<1e-8);
  }
  assert.ok(Math.abs(forward.seeds[0]!.reprojectionProxyErrorWorld-reverse.seeds[0]!.reprojectionProxyErrorWorld)<1e-8);
  assert.ok(Math.abs(forward.seeds[0]!.confidence-reverse.seeds[0]!.confidence)<1e-8);
});

test('accepts small but well-conditioned uniform mesh scales',()=>{
  const point=new Vector3(0,0,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const meshWorld=new Matrix4().makeScale(1e-4,1e-4,1e-4).toArray();
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,a),
    observation('eye','head',point,b),
  ],meshWorld);
  assert.equal(report.rejected.length,0);
  assert.equal(report.seeds.length,1);
  assert.ok(Math.abs(report.seeds[0]!.position[2]-40000)<1e-4);
  assert.ok(Math.abs(report.seeds[0]!.radius-4000)<1e-6);
});

test('rejects mesh transforms whose determinant overflows numeric precision',()=>{
  const point=new Vector3(0,0,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const meshWorld=new Matrix4().makeScale(1e110,1e110,1e110).toArray();
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,a),
    observation('eye','head',point,b),
  ],meshWorld),/singular or numerically unstable/);
});

test('rejects ill-conditioned tiny mesh transforms using scale-relative singular values',()=>{
  const point=new Vector3(0,0,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const scale=1e-9;
  // Two almost parallel basis columns make the true smallest singular value
  // smaller than the supported threshold, although each column is nonzero.
  const meshWorld=new Matrix4().set(
    scale,scale,0,0,
    0,scale*1e-4,0,0,
    0,0,scale,0,
    0,0,0,1,
  ).toArray();
  assert.throws(()=>triangulateLandmarkSeeds([
    observation('eye','head',point,a),
    observation('eye','head',point,b),
  ],meshWorld),/no usable scale/);
});

test('accepts small rotated anisotropic mesh scales above the singular-value floor',()=>{
  const point=new Vector3(0.2,0.1,4);
  const a=camera('front',new Vector3(-1,0,0),point);
  const b=camera('side',new Vector3(1,0,0),point);
  const rotation=new Quaternion().setFromAxisAngle(new Vector3(1,2,3).normalize(),0.73);
  const meshWorld=new Matrix4().compose(
    new Vector3(0,0,0),
    rotation,
    new Vector3(1e-8,2e-8,3e-8),
  ).toArray();
  const report=triangulateLandmarkSeeds([
    observation('eye','head',point,a),
    observation('eye','head',point,b),
  ],meshWorld);
  assert.equal(report.rejected.length,0);
  assert.equal(report.seeds.length,1);
  assert.ok(report.seeds[0]!.position.every(Number.isFinite));
  assert.ok(report.seeds[0]!.radius>0);
});
