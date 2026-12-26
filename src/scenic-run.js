import {clamp} from './physics.js';
import {pointAlongRoute} from './terrain.js';

const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));

// Progress is measured along the chosen run, so a nearby hairpin can't steal the guide.
export function guideSkier(s,route,input,dt){
  const guide=s.guide??={distance:route.spawn?.distance??0,offset:0,speed:0};
  const target=input.edge?0:input.tuck?9:5.5;
  guide.speed+=clamp(target-guide.speed,-6*dt,2.2*dt);
  const step=Math.min(guide.speed*dt,route.length-guide.distance);
  guide.distance+=step;
  const center=pointAlongRoute(route,guide.distance);
  const before=pointAlongRoute(route,Math.max(0,guide.distance-6));
  const ahead=pointAlongRoute(route,guide.distance+6);
  const tangent=Math.atan2(ahead.x-before.x,ahead.z-before.z);
  const lane=input.steer*3.4*clamp((route.length-guide.distance)/25,0,1);
  guide.offset+=(lane-guide.offset)*(1-Math.exp(-step*.19));
  const x=center.x-Math.cos(tangent)*guide.offset;
  const z=center.z+Math.sin(tangent)*guide.offset;
  if(step>0){
    const heading=Math.atan2(x-s.x,z-s.z);
    const yaw=wrap(heading-s.heading);
    s.heading+=yaw*(1-Math.exp(-dt*4));
    s.turn+=(clamp(-yaw*1.8,-.7,.7)-s.turn)*(1-Math.exp(-dt*5));
    s.distance+=Math.hypot(x-s.x,z-s.z);
    s.x=x;s.z=z;
  }else s.turn*=Math.exp(-dt*5);
  s.speed=guide.speed;
  s.vx=Math.sin(s.heading)*s.speed;s.vz=Math.cos(s.heading)*s.speed;
  s.edgeRoll=s.turn*.63;s.edgeAngle=Math.abs(s.edgeRoll);
  s.tuck+=((input.tuck?.35:0)-s.tuck)*(1-Math.exp(-dt*3));
  return center;
}
