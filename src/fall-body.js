import {syncBootBindings} from './humanoid.js';
import {syncHandPoles,POLE_LENGTH} from './pole-rig.js';
import {Vector3,Quaternion,MathUtils} from 'three';

// Muscles pull the simulated limbs toward the animated brace and recovery poses.
const chains=['l','r'].flatMap(side=>[
  ['upperarm','lowerarm','hand'],['thigh','calf','foot']
].map(names=>names.map(name=>name+'_'+side)));

export function impactMotion(vx,vz){
  const factor=Math.min(.42,9/Math.max(1,Math.hypot(vx,vz)));
  return {vx:vx*factor,vz:vz*factor,joints:new Map(),
    roll:0,rollRate:0,pitch:0,pitchRate:0};
}

// Integrate trunk rotation separately from the arm and leg constraints.
export function rotateTrunk(body,heading,side,amount,dt){
  const forward=body.vx*Math.sin(heading)+body.vz*Math.cos(heading);
  const lateral=body.vx*Math.cos(heading)-body.vz*Math.sin(heading);
  const rollTarget=amount*(side*1.3-.025*lateral);
  const pitchTarget=amount*MathUtils.clamp(.08*forward,-.35,.55);
  const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
  for(let i=0;i<steps;i++){
    body.rollRate+=((rollTarget-body.roll)*120-17*body.rollRate)*h;
    body.pitchRate+=((pitchTarget-body.pitch)*95-14*body.pitchRate)*h;
    body.roll+=body.rollRate*h;
    body.pitch+=body.pitchRate*h;
  }
}

export function slideBody(body,point,terrain,dt){
  const g=terrain.gradient(point.x,point.z);
  const damping=Math.exp(-2.65*dt);
  body.vx=(body.vx-5*g.x*dt)*damping;
  body.vz=(body.vz-5*g.z*dt)*damping;
  point.x+=body.vx*dt;
  point.z+=body.vz*dt;
}

export function simulateLimbs(actor,body,height,dt,weight){
  const bones=actor.userData.humanRig?.bones;
  if(!bones||!body||weight<=0)return;
  actor.updateMatrixWorld(true);
  const h=Math.min(dt,.05);
  for(const names of chains){
    for(let i=0;i<2;i++){
      const bone=bones[names[i]],tip=bones[names[i+1]];
      if(!bone||!tip)continue;
      const origin=bone.getWorldPosition(new Vector3()),target=tip.getWorldPosition(new Vector3());
      const length=origin.distanceTo(target);
      if(length<.001)continue;
      let joint=body.joints.get(tip);
      if(!joint){
        joint={p:target.clone(),v:new Vector3(body.vx,1,body.vz)};
        body.joints.set(tip,joint);
      }
      const {p,v}=joint,previous=p.clone();
      v.addScaledVector(target.clone().sub(p),h*32);
      v.y-=9.81*h;
      p.addScaledVector(v.multiplyScalar(Math.exp(-h*4)),h);
      const direction=p.sub(origin).normalize();
      const rest=target.sub(origin).normalize();
      const angle=rest.angleTo(direction),limit=i===0?1.25:.85;
      const rotation=new Quaternion().setFromUnitVectors(rest,direction);
      rotation.slerp(new Quaternion(),1-Math.min(1,limit/Math.max(.001,angle)));
      p.copy(rest).applyQuaternion(rotation).multiplyScalar(length).add(origin);
      p.y=Math.max(p.y,height(p.x,p.z)+.075);
      p.sub(origin).setLength(length).add(origin);
      if(h>0)v.subVectors(p,previous).divideScalar(h).clampLength(0,12);
      const delta=new Quaternion().setFromUnitVectors(rest,p.clone().sub(origin).normalize());
      const parent=bone.parent.getWorldQuaternion(new Quaternion());
      const local=parent.clone().invert().multiply(delta).multiply(parent).multiply(bone.quaternion);
      bone.quaternion.slerp(local,MathUtils.clamp(weight,0,1));
      bone.updateWorldMatrix(false,true);
    }
  }
  syncBootBindings(actor);
  syncHandPoles(actor);
}

// Use the rendered equipment itself so custom colors and board profiles survive recovery.
export function releaseGear(actor,body,height,dt,remaining){
  if(!body||remaining<=.55||!actor.userData.humanRig)return;
  if(!body.gear){
    if(Math.hypot(body.vx,body.vz)<4)return;
    const side=body.vx>0?1:0;
    const {skis,arms}=actor.userData;
    const arm=arms[side];
    body.looseArm=arm;
    const objects=[skis[side],arm.pole];
    body.gear=objects.map((mesh,index)=>({
      axis:index?new Vector3(0,1,0):new Vector3(0,0,1),half:index?.69:.86,
      mesh,p:mesh.getWorldPosition(new Vector3()),
      q:mesh.getWorldQuaternion(new Quaternion()),
      v:new Vector3(body.vx+(side?1:-1)*(index?3:1),index?4:2,body.vz),
      spin:index?6:3
    }));
  }
  const h=Math.min(.05,dt);
  const blend=MathUtils.smoothstep(remaining,.55,1.15);
  for(const item of body.gear){
    const {mesh,p,q,v}=item;
    v.y-=9.81*h;
    p.addScaledVector(v,h);
    const axis=item.axis.clone().applyQuaternion(q);
    const a=p.clone().addScaledVector(axis,-item.half);
    const b=p.clone().addScaledVector(axis,item.half);
    const floor=Math.max(height(p.x,p.z),height(a.x,a.z)+p.y-a.y,height(b.x,b.z)+p.y-b.y)+.045;
    if(p.y<floor){
      const tangent=b.clone().sub(a);
      tangent.y=height(b.x,b.z)-height(a.x,a.z);
      const align=new Quaternion().setFromUnitVectors(axis,tangent.normalize());
      q.slerp(align.multiply(q),1-Math.exp(-h*16));
      p.y=floor;v.y=0;
      v.multiplyScalar(Math.exp(-4*h));item.spin*=Math.exp(-5*h);
    }
    q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),item.spin*h));
    mesh.position.lerp(mesh.parent.worldToLocal(p.clone()),blend);
    mesh.quaternion.slerp(mesh.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q),blend);
  }
  const {pole,basket}=body.looseArm;
  const direction=new Vector3(0,1,0).applyQuaternion(pole.quaternion);
  basket.position.copy(pole.position).addScaledVector(direction,POLE_LENGTH/2-.12);
  basket.quaternion.setFromUnitVectors(new Vector3(0,0,1),direction);
}
