import test from 'node:test';
import assert from 'node:assert/strict';
import {guideSkier} from '../src/scenic-run.js';
import {createSkier} from '../src/physics.js';
import {impactMotion,rotateTrunk} from '../src/fall-body.js';

test('tour cruises, stops, and finishes a bend without steering',()=>{
  const points=[{x:0,z:0},{x:0,z:75},{x:100,z:75}];
  const route={points,length:175,spawn:{distance:0}};
  const s=createSkier(...points);
  function advance(seconds,controls={}){
    for(let i=0;i<seconds*120;i++)guideSkier(s,route,{steer:0,...controls},1/120);
  }
  advance(6);
  assert.equal(s.speed,5.5);
  advance(2,{edge:1});
  const stopped=s.z;
  advance(3,{edge:1,steer:1});
  assert.equal(s.z,stopped);
  assert.equal(s.speed,0);
  advance(4,{tuck:1,steer:1});
  assert.ok(Math.abs(s.x)<=3.4&&s.speed<=9);
  advance(40);
  assert.equal(s.guide.distance,route.length);
  assert.ok(Math.hypot(s.x-100,s.z-75)<.1);
});

test('trunk responds to impact direction and settles after getting up',()=>{
  for(const sign of [-1,1]){
    const body=impactMotion(0,sign*14);
    for(let i=0;i<60;i++)rotateTrunk(body,0,1,1,1/60);
    assert.ok(body.pitch*sign>.1);
    for(let i=0;i<60;i++)rotateTrunk(body,0,1,0,1/60);
    assert.ok(Math.abs(body.pitch)+Math.abs(body.roll)<.01);
  }
});
