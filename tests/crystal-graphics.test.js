import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {mountainLightMap} from '../src/crystal-light.js';
import {nearFirs} from '../src/crystal-firs.js';
import {createSnowMaterial} from '../src/snow.js';
import {distantGeometry} from '../src/scenery.js';

test('ridge obstruction is directional and shared by snow materials',()=>{
  const grid={width:19,height:19,spacing:1,heights:new Float32Array(361)};
  grid.heights[11*19+7]=6;
  const map=mountainLightMap(grid);
  const offset=(3*7+3)*4;
  assert.equal(map.texture.image.data[offset],255);
  assert.equal(map.texture.image.data[offset+1],0);
  const material=createSnowMaterial(18,18,{userData:{ridgeMap:map},capabilities:{getMaxAnisotropy:()=>4}});
  const shader={...THREE.ShaderLib.physical,uniforms:{}};
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.ridgeLight.value,map.texture);
  assert.match(shader.fragmentShader,/float drift=/);
  assert.match(shader.fragmentShader,/float relief=/);
});

test('full resolution distant tiles keep finite, shared DEM vertices',()=>{
  const grid={width:9,height:9,originUTM:[0,0],spacing:10,heights:new Float32Array(81)};
  const geometry=distantGeometry(grid,{...grid,alpine:true},[],{x:0,z:0,halfX:20,halfZ:20});
  assert.equal(geometry.attributes.position.count,81);
  assert.ok(geometry.attributes.position.array.every(Number.isFinite));
});

test('near fir geometry stays bounded and follows the camera',()=>{
  const scene=new THREE.Scene();
  const trees=[1,2,3].map(x=>({x,y:0,z:0,rotation:0,scaleX:1,size:1}));
  const update=nearFirs(scene,trees,2);
  update(new THREE.Vector3());
  assert.equal(scene.children[0].count,2);
  update(new THREE.Vector3(300,0,0));
  assert.equal(scene.children[0].count,0);
});
