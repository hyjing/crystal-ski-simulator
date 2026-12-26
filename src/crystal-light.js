import * as THREE from 'three';

// Offline-style horizon map computed once from the loaded USGS elevation grid.
// R/G store the highest obstruction along the two solar azimuths. B stores sky occlusion.
export function mountainLightMap(terrain){
  const {width,height,spacing,heights}=terrain;
  const w=Math.ceil(width/3),h=Math.ceil(height/3);
  const bytes=new Uint8Array(w*h*4);
  const rays=[235,258,55,145,325].map(deg=>{
    const angle=deg*Math.PI/180;
    return [3,6,12,23,43,80,150,270,480].map(d=>[
      Math.round(Math.sin(angle)*d),-Math.round(Math.cos(angle)*d),1/(spacing*d)
    ]);
  });
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=i*3,z=j*3,base=heights[z*width+x],index=4*(j*w+i);
    let occlusion=0;
    for(let k=0;k<rays.length;k++){
      let slope=0;
      for(const [dx,dz,scale] of rays[k]){
        if(x+dx<0||x+dx>=width||z+dz<0||z+dz>=height)break;
        slope=Math.max(slope,(heights[(z+dz)*width+x+dx]-base)*scale);
      }
      if(k<2)bytes[index+k]=Math.round(255*Math.min(1,slope));
      occlusion+=Math.min(1,slope);
    }
    bytes[index+2]=Math.round(255*occlusion/rays.length);
    bytes[index+3]=255;
  }
  const texture=new THREE.DataTexture(bytes,w,h);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {texture,uv:new THREE.Vector4(1/(3*w*spacing),1/(3*h*spacing),
    ((width-1)/6+.5)/w,((height-1)/6+.5)/h)};
}

export function lightSnow(shader,map){
  shader.uniforms.ridgeLight={value:map.texture};
  shader.uniforms.ridgeUv={value:map.uv};
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    uniform sampler2D ridgeLight;
    uniform vec4 ridgeUv;`)
    .replace('float relief=',`vec2 driftUv=mat2(.83,.56,-.56,.83)*vSnowPosition.xz;
      float drift=snowNoise(driftUv*vec2(.48,2.1)+wind*2.4);
      float relief=.042*drift*(1.-smoothstep(12.,80.,distance(cameraPosition,vSnowPosition)))+`)
    .replace('#include <opaque_fragment>',`
      vec3 horizonData=texture2D(ridgeLight,vSnowPosition.xz*ridgeUv.xy+ridgeUv.zw).rgb;
      float altitudeRatio=snowSunDirection.y/max(.01,length(snowSunDirection.xz));
      float ridge=mix(horizonData.g,horizonData.r,smoothstep(.13,.47,altitudeRatio));
      float shade=smoothstep(altitudeRatio-.055,altitudeRatio+.055,ridge);
      float cloudBank=smoothstep(.38,.72,broad*.75+wind*.25);
      float contrast=1.-smoothstep(.5,.96,snowCloudCover);
      outgoingLight*=mix(vec3(1.),vec3(.33,.49,.73),shade*contrast);
      outgoingLight*=1.-.30*horizonData.b-.12*cloudBank*contrast;
      outgoingLight+=vec3(.026,.047,.078)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
      #include <opaque_fragment>`);
}
