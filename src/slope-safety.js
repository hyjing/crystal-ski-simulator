import * as THREE from 'three';
import {pointAlongRoute} from './terrain.js';

export function fenceSections(route){
  const sections=[];
  for(const side of [-1,1]){
    let last=null;
    for(let d=(route.spawn?.distance||0)+85;d<route.length-85;d+=5){
      // Leave crossings and periodic exits open.
      if(d%150>105){last=null;continue;}
      const p=pointAlongRoute(route,d),a=pointAlongRoute(route,d-12),b=pointAlongRoute(route,d+12);
      const heading=Math.atan2(b.x-a.x,b.z-a.z);
      const end={x:p.x+side*17*Math.cos(heading),z:p.z-side*17*Math.sin(heading)};
      if(last){
        const dx=end.x-last.x,dz=end.z-last.z,length=Math.hypot(dx,dz);
        if(length>1&&length<9)sections.push({start:last,end,length,nx:-side*dz/length,nz:side*dx/length});
      }
      last=end;
    }
  }
  return sections;
}

export function deflectFence(sections,from,s,terrain){
  if(s.crashRemaining||s.airborne&&s.airY-terrain.surface(s.x,s.z)>1.3)return;
  for(const {start,end,length,nx,nz} of sections){
    const dx=s.x-start.x,dz=s.z-start.z;
    if(Math.abs(dx)>12||Math.abs(dz)>12)continue;
    const before=(from.x-start.x)*nx+(from.z-start.z)*nz;
    const distance=dx*nx+dz*nz,normal=s.vx*nx+s.vz*nz;
    if(before<0||distance>.45||normal>=0)continue;
    const t=Math.max(0,(before-.45)/Math.max(.0001,before-distance));
    const x=from.x+(s.x-from.x)*t,z=from.z+(s.z-from.z)*t;
    const along=((x-start.x)*(end.x-start.x)+(z-start.z)*(end.z-start.z))/length;
    if(along<-.15||along>length+.15)continue;
    s.x+=nx*(.46-distance);s.z+=nz*(.46-distance);
    s.vx-=normal*nx*1.13;s.vz-=normal*nz*1.13;
    s.speed=Math.hypot(s.vx,s.vz);
    return true;
  }
}

export function drawFences(group,sections,terrain){
  const vertices=[];
  function line(a,b,lo,hi){
    vertices.push(a.x,a.y+lo,a.z,b.x,b.y+hi,b.z);
  }
  for(const {start,end} of sections){
    const [a,b]=[start,end].map(p=>({...p,y:terrain.surface(p.x,p.z)-1200}));
    line(a,a,0,1.35);
    for(let j=0;j<6;j++)line(a,b,.18+j*.2,.18+j*.2);
    for(let j=0;j<15;j++){
      const t=j/15,p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
      line(p,p,.18,1.18);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  group.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xff5625})));
}
