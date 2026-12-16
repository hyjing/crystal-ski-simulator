import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,Bone} from 'three';
import {impactMotion,slideBody,simulateLimbs} from '../src/fall-body.js';
import {deflectFence,fenceSections} from '../src/slope-safety.js';
import {practiceTerrain,practiceBumps} from '../src/run-challenges.js';
import {createSkier} from '../src/physics.js';
import {stepAirborne} from '../src/airborne.js';

const route={length:1000,points:[{x:0,z:0},{x:0,z:1000}]};
const surface=(x,z)=>1800-z*.2;
const terrain=practiceTerrain({surface,sample:surface,gradient:()=>({x:0,z:-.2}),spacing:4});

test('nets catch both sides, preserve travel along the fence and allow high jumps',()=>{
  const nets=fenceSections(route);
  for(const side of [-1,1]){
    const from={x:16*side,z:95},s={x:18*side,z:96,vx:40*side,vz:10};
    assert.ok(deflectFence(nets,from,s,terrain));
    assert.ok(Math.abs(s.x)<17&&s.vx*side<0);
    assert.equal(s.vz,10);
    assert.ok(!deflectFence(nets,from,{...s,x:18*side,vx:40*side,airborne:true,airY:1800},terrain));
  }
});
test('impact carries momentum down the slope and limbs retain bone lengths',()=>{
  const body=impactMotion(20,8),point={x:0,z:0};
  for(let i=0;i<60;i++)slideBody(body,point,terrain,1/60);
  assert.ok(point.x>0&&point.x<4&&point.z>0);
  const actor=new Group(),arm=new Bone(),elbow=new Bone();
  actor.add(arm);arm.add(elbow);arm.position.y=1;elbow.position.y=-.35;
  actor.userData.humanRig={bones:{upperarm_l:arm,lowerarm_l:elbow}};
  simulateLimbs(actor,body,()=>0,1/30,1);
  assert.ok(Math.abs(arm.quaternion.z)>0);
  assert.equal(elbow.position.length(),.35);
});
test('marked center jumps launch at speed and leave a grounded bypass',()=>{
  const bumps=practiceBumps(route,terrain);
  assert.equal(bumps.length,3);
  terrain.setPractice(bumps);
  for(const x of [0,7]){
    const s=createSkier({x,z:268},{x,z:280});s.vz=19;
    for(let i=0;i<130&&!s.airborne;i++)stepAirborne(s,{},terrain,1/120);
    assert.equal(!!s.airborne,x===0);
  }
});
