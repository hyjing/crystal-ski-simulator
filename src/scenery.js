import * as THREE from 'three';
import {stitchedRegionalGrid,validRegionalGrid} from './regional-scenery.js';
import {createTerrain} from './terrain.js';
import {WHITEPEAK_SURFACE_BOUNDS} from './whitepeak-relief.js';
import {addWhitepeakWoodlands} from './whitepeak-woodlands.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';

// All terrain shares the local tile's UTM origin and metric vertical datum.
export function gridBounds(grid,local){
  const centerE=local.originUTM[0]+(local.width-1)*local.spacing/2;
  const centerN=local.originUTM[1]-(local.height-1)*local.spacing/2;
  return {west:grid.originUTM[0]-centerE,east:grid.originUTM[0]+(grid.width-1)*grid.spacing-centerE,
    north:centerN-grid.originUTM[1],south:centerN-grid.originUTM[1]+(grid.height-1)*grid.spacing};
}

export function winterMaterial(texture,snowline=1050,alpine=false){
  if(!texture)return new THREE.MeshStandardMaterial({color:'#c1cdd6',roughness:1});
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  const material=new THREE.MeshStandardMaterial({map:texture,roughness:1});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vElevation; varying float vSteep; varying vec3 vSceneryPosition;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvElevation=position.y+1200.; vSteep=1.-abs(normal.y); vSceneryPosition=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying float vElevation; varying float vSteep; varying vec3 vSceneryPosition;')
      .replace('#include <map_fragment>',`#ifdef USE_MAP
        vec4 aerial=texture2D(map,vMapUv);
        float luma=dot(aerial.rgb,vec3(.2126,.7152,.0722));
        // Keep photographed glacier channels, rock bands, forests and braided rivers.
        float water=smoothstep(.85,1.07,aerial.b/max(aerial.g,.02))*(1.-smoothstep(.12,.30,luma))*(1.-smoothstep(.02,.12,vSteep));
        float vegetation=smoothstep(.005,.055,aerial.g-max(aerial.r,aerial.b)*.86);
        vegetation*=1.-water;
        float rockExposure=smoothstep(.24,.65,vSteep);
        float photographedIce=smoothstep(.25,.70,luma)*(1.-vegetation*.8);
        float winterCover=smoothstep(${snowline.toFixed(1)},${(snowline+(snowline===1050?1000:700)).toFixed(1)},vElevation)*(1.-rockExposure*.88);
        float cover=max(photographedIce*.88,winterCover*(.76-vegetation*.18));
        float strata=.5+.5*sin(vElevation*.055+sin(vSceneryPosition.x*.013+vSceneryPosition.z*.009)*2.3);
        float detail=clamp(.62+.55*sqrt(luma),.62,1.08);
        detail*=1.-rockExposure*strata*.12;
        ${alpine?`
        vec2 cragUv=vSceneryPosition.xz*.026+vec2(vElevation*.014,vElevation*.038);
        float crag=texture2D(map,abs(fract(cragUv*.006)*2.-1.)).g;
        float cliff=smoothstep(.095,.36,vSteep+.11*(crag-.32));
        cover*=1.-cliff*.8;
        detail*=.90+.17*strata+.15*crag;
        aerial.rgb=mix(aerial.rgb,vec3(.115,.124,.138)*(.64+strata*.54+crag),cliff);
        `:''}
        vec3 winterSnow=vec3(.88,.94,1.)*detail;
        vec3 photographed=mix(vec3(luma),aerial.rgb,.78);
        photographed=mix(photographed,photographed*vec3(.76,.91,.90),vegetation*.40);
        // Dark water / low valley pixels remain photographic rather than painted white.
        cover*=mix(.50,1.,smoothstep(.035,.17,luma))*(1.-water*.95);
        diffuseColor.rgb*=mix(photographed,winterSnow,clamp(cover,0.,.93));
      #endif`);
  };
  material.customProgramCacheKey=()=> `georeferenced-winter-aerial-v5-${snowline}-${alpine}`;
  return material;
}

export function distantGeometry(grid,local,exclude=[],detail){
  const b=gridBounds(grid,local),positions=[],uvs=[],indices=[],vertices=new Map(),step=local.alpine&&grid.width<=700?1:local.alpine||grid.renderStep===2?2:grid.width>700?4:2;
  const patches=detail?(Array.isArray(detail)?detail:[detail]):[],refined=(x,z)=>x>=0&&z>=0&&x+step<grid.width&&z+step<grid.height&&patches.some(p=>Math.abs(b.west+(x+step*.5)*grid.spacing-p.x)<p.halfX&&Math.abs(b.north+(z+step*.5)*grid.spacing-p.z)<p.halfZ);
  const vertex=(x,z)=>{const key=z*grid.width+x;if(vertices.has(key))return vertices.get(key);const i=positions.length/3;vertices.set(key,i);positions.push(b.west+x*grid.spacing,grid.heights[key]-1200,b.north+z*grid.spacing);uvs.push((x+.5)/grid.width,1-(z+.5)/grid.height);return i;};
  const quad=(x,z,x1,z1)=>{const a=vertex(x,z),b=vertex(x1,z),c=vertex(x,z1),d=vertex(x1,z1);indices.push(a,c,b,b,c,d);};
  for(let z=0;z<grid.height-1;z+=step)for(let x=0;x<grid.width-1;x+=step){
    const x1=Math.min(x+step,grid.width-1),z1=Math.min(z+step,grid.height-1),cx=b.west+(x+x1)*.5*grid.spacing,cz=b.north+(z+z1)*.5*grid.spacing;
    if(exclude.some(e=>cx>e.west&&cx<e.east&&cz>e.north&&cz<e.south))continue;
    if(step===1){quad(x,z,x1,z1);continue;}
    if(refined(x,z)){for(let j=z;j<z1;j++)for(let i=x;i<x1;i++)quad(i,j,i+1,j+1);continue;}
    const top=refined(x,z-step),right=refined(x+step,z),bottom=refined(x,z+step),left=refined(x-step,z);
    if((!top&&!right&&!bottom&&!left)||x1-x<step||z1-z<step){quad(x,z,x1,z1);continue;}
    // Every fine edge vertex is shared with its coarse neighbor; no T-junction cracks.
    const rim=[[x,z]];if(top)for(let i=1;i<step;i++)rim.push([x+i,z]);rim.push([x1,z]);if(right)for(let i=1;i<step;i++)rim.push([x1,z+i]);rim.push([x1,z1]);if(bottom)for(let i=step-1;i>0;i--)rim.push([x+i,z1]);rim.push([x,z1]);if(left)for(let i=step-1;i>0;i--)rim.push([x,z+i]);
    const center=vertex(x+step/2,z+step/2);for(let i=0;i<rim.length;i++)indices.push(center,vertex(...rim[(i+1)%rim.length]),vertex(...rim[i]));
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}

function addGrid(scene,grid,local,texture,exclude=[],detail){
  const mesh=new THREE.Mesh(distantGeometry(grid,local,exclude,detail),winterMaterial(texture,local.sceneryProfile?.snowline??(local.treeMinElevation===0?450:1050),local.alpine));mesh.name='USGS distant terrain';scene.add(mesh);return mesh;
}

export function addContextTerrain(scene,context,local,texture,rainier,regional){
  const halfX=(local.width-1)*local.spacing/2,halfZ=(local.height-1)*local.spacing/2;
  const exclude=[{west:-halfX+180,east:halfX-180,north:-halfZ+180,south:halfZ-180}];
  if(rainier){const b=gridBounds(rainier,local),inset=context.spacing*2;exclude.push({west:b.west+inset,east:b.east-inset,north:b.north+inset,south:b.south-inset});}
  if(regional&&validRegionalGrid(regional,context)){const b=gridBounds(regional,local);exclude.push(b);return addGrid(scene,context,local,texture,exclude);}
  return addGrid(scene,context,local,texture,exclude,{x:-7500,z:4000,halfX:6500,halfZ:4000});
}

export function addWhitepeakBackdrop(scene,context,local,surfaceTexture){
  const halfX=(local.width-1)*local.spacing/2,halfZ=(local.height-1)*local.spacing/2;
  const exclude=[{west:-halfX+180,east:halfX-180,north:-halfZ+180,south:halfZ-180}];
  const ridgeDetail=[{x:2500,z:17600,halfX:12500,halfZ:9600},{x:0,z:4700,halfX:7500,halfZ:4200}];
  const mesh=addGrid(scene,context,local,null,exclude,ridgeDetail);
  mesh.name='Annapurna relief';
  addWhitepeakWoodlands(scene,mesh.geometry,{halfX,halfZ});
  const geometry=mesh.geometry,positions=geometry.attributes.position,normals=geometry.attributes.normal;
  const colors=new Float32Array(positions.count*3);
  const stone=new THREE.Color('#3b4756'),snow=new THREE.Color('#f4fbff');
  const valley=new THREE.Color('#555850'),ice=new THREE.Color('#a6cddd');
  const rock=new THREE.Color(),shade=new THREE.Color();
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),elevation=positions.getY(i)+1200;
    const slope=1-normals.getY(i),ridge=Math.sin(x*.004+z*.002)*220+Math.sin(z*.009-x*.005)*100;
    const exposed=THREE.MathUtils.smoothstep(slope,.17,.55);
    const border=Math.max(Math.abs(x)-halfX,Math.abs(z)-halfZ);
    const adjoiningSnow=(1-THREE.MathUtils.smoothstep(border,0,2050))*.94;
    const snowCover=Math.max(adjoiningSnow,THREE.MathUtils.smoothstep(elevation+ridge,4150,5300)*(1-.82*exposed));
    const iceTint=snowCover*(1-THREE.MathUtils.smoothstep(elevation,5400,7550))*(1-exposed)*.38;
    rock.copy(valley).lerp(stone,Math.max(exposed,THREE.MathUtils.smoothstep(elevation,2250,4550)));
    shade.copy(rock).lerp(snow,snowCover).lerp(ice,iceTint);
    shade.toArray(colors,i*3);
  }
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const material=mesh.material;
  material.color.set('#ffffff');
  material.vertexColors=true;
  material.userData.distanceHaze=.55;
  material.userData.useBackgroundFog=true;
  if(!surfaceTexture)return mesh;
  surfaceTexture.colorSpace=THREE.NoColorSpace;
  surfaceTexture.anisotropy=8;
  const {west,east,north,south}=WHITEPEAK_SURFACE_BOUNDS;
  material.onBeforeCompile=shader=>{
    shader.uniforms.annapurnaSurface={value:surfaceTexture};
    shader.uniforms.reliefSurfaceBounds={value:new THREE.Vector4(west,north,east-west,south-north)};
    shader.uniforms.reliefLocalEdge={value:new THREE.Vector2(halfX,halfZ)};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vRelief;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvRelief=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vRelief;
      uniform sampler2D annapurnaSurface;
      uniform vec4 reliefSurfaceBounds;
      uniform vec2 reliefLocalEdge;
      float timberHash(vec2 cell){
        vec3 p=fract(vec3(cell.xyx)*.1031);
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float timberNoise(vec2 p){
        vec2 cell=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(timberHash(cell),timberHash(cell+vec2(1.,0.)),f.x),
          mix(timberHash(cell+vec2(0.,1.)),timberHash(cell+1.),f.x),f.y);
      }
      vec3 alpineVegetation(vec3 stone,vec2 point,float elevation,float upward,float shelter,float rockFace){
        // Sparse grasses and exposed soil under the geometric canopy.
        vec2 slopeBands=mat2(.82,.57,-.57,.82)*point;
        float stand=timberNoise(slopeBands/vec2(730.,430.));
        float glade=timberNoise(point/96.);
        float treeline=3440.+(stand-.5)*600.+(shelter-.5)*260.;
        float soil=1.-smoothstep(.18,.32,1.-upward);
        float meadow=(1.-smoothstep(treeline-150.,treeline+640.,elevation))*soil;
        vec3 grass=mix(vec3(.083,.092,.060),vec3(.153,.151,.100),glade);
        return mix(stone,grass,meadow*(.18+.49*glade)*(1.-rockFace));
      }`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 reliefUV=(vRelief.xz-reliefSurfaceBounds.xy)/reliefSurfaceBounds.zw;
        vec2 distanceToEdge=min(reliefUV,1.-reliefUV)*reliefSurfaceBounds.zw;
        vec2 distanceToResort=abs(vRelief.xz)-reliefLocalEdge;
        float reliefWeight=smoothstep(0.,1500.,min(distanceToEdge.x,distanceToEdge.y))
          *smoothstep(2000.,3400.,max(distanceToResort.x,distanceToResort.y));
        // PNG rows advance toward +Z. The loaded Three.js texture flips image rows.
        vec3 landform=texture2D(annapurnaSurface,vec2(reliefUV.x,1.-reliefUV.y)).rgb;
        vec2 rockNormal=landform.rg*2.-1.;
        float upward=sqrt(max(.025,1.-dot(rockNormal,rockNormal)));
        float shelter=landform.b;
        float lowerAlpine=smoothstep(2700.,4600.,vRelief.y+1200.);
        float snowline=smoothstep(3300.,5150.,vRelief.y+1200.+(shelter-.5)*1250.);
        float rockFace=smoothstep(.15,.53,1.-upward+(0.5-shelter)*.17);
        float highSnow=smoothstep(5350.,7350.,vRelief.y+1200.);
        float snowCover=snowline*(1.-mix(.9,.52,highSnow)*rockFace);
        vec3 stone=mix(vec3(.084,.092,.081),vec3(.158,.179,.195),max(lowerAlpine,rockFace));
        vec3 snow=mix(vec3(.53,.72,.82),vec3(.92,.96,1.),smoothstep(.46,.76,upward));
        stone=alpineVegetation(stone,vRelief.xz,vRelief.y+1200.,upward,shelter,rockFace);
        vec3 surfaceColor=mix(stone,snow,snowCover);
        surfaceColor*=mix(1.06,.78,smoothstep(.48,.94,shelter));
        diffuseColor.rgb=mix(diffuseColor.rgb,surfaceColor,reliefWeight);
      `)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 reliefNormal=normalize(mat3(viewMatrix)*vec3(rockNormal.x,upward,rockNormal.y));
        normal=normalize(mix(normal,reliefNormal,reliefWeight*.9));
      `);
  };
  material.customProgramCacheKey=()=> 'whitepeak-annapurna-surface-v3';
  return mesh;
}

export function addRegionalTerrain(scene,regional,context,local,texture){
  const grid=stitchedRegionalGrid(regional,context),halfX=(local.width-1)*local.spacing/2,halfZ=(local.height-1)*local.spacing/2;
  const exclude=[{west:-halfX+180,east:halfX-180,north:-halfZ+180,south:halfZ-180}],mesh=addGrid(scene,grid,local,texture,exclude,local.sceneryProfile?.ridgeDetail||{x:0,z:0,halfX:3500,halfZ:3500});
  mesh.name='USGS regional ridges / high-detail NAIP';
  const sampled=createTerrain(grid),bounds=gridBounds(grid,local),cx=(bounds.west+bounds.east)/2,cz=(bounds.north+bounds.south)/2,localSample=local.surface?local:createTerrain(local);
  scene.userData.droneTerrain={...sampled,flightBounds:{minX:bounds.west+12,maxX:bounds.east-12,minZ:bounds.north+12,maxZ:bounds.south-12},surface:(x,z)=>Math.abs(x)<halfX&&Math.abs(z)<halfZ?localSample.surface(x,z):sampled.surface(x-cx,z-cz)};return mesh;
}

export function addRainierTerrain(scene,grid,local,texture){
  const b=gridBounds(grid,local);
  let summit=0;for(let j=1;j<grid.heights.length;j++)if(grid.heights[j]>grid.heights[summit])summit=j;
  const peak=new THREE.Vector3(b.west+(summit%grid.width)*grid.spacing,grid.heights[summit]-1200,b.north+Math.floor(summit/grid.width)*grid.spacing);
  const mesh=addGrid(scene,grid,local,texture,[],{x:peak.x,z:peak.z,halfX:3000,halfZ:2500});mesh.name='Mount Rainier / USGS + NAIP';
  scene.userData.rainierPeak=peak;return mesh;
}

export async function addAlpineSky(scene,renderer){
  try{
    const texture=await new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}assets/partly-cloudy-sky.hdr`);
    texture.mapping=THREE.EquirectangularReflectionMapping;texture.wrapS=THREE.RepeatWrapping;scene.background=texture;scene.backgroundIntensity=.78;
    const pmrem=new THREE.PMREMGenerator(renderer);scene.environment=pmrem.fromEquirectangular(texture).texture;scene.environmentIntensity=.22;pmrem.dispose();
  }catch(error){console.warn('Cloud photo unavailable; weather uses procedural clouds',error);}
}
