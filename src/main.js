import {guideSkier} from './scenic-run.js';
import {mountainLightMap} from './crystal-light.js';
import {nearFirs} from './crystal-firs.js';
import {impactMotion,slideBody,simulateLimbs,releaseGear,rotateTrunk} from './fall-body.js';
import {fenceSections,drawFences,deflectFence} from './slope-safety.js';
let safetyNets=[];
import {qualityScale,adaptQuality} from './render-quality.js';
import {RunGhost,ghostKey,readGhost} from './run-ghost.js';
import {GhostSkier} from './ghost-skier.js';
import {ITEM_UPGRADES,ITEM_CAPACITY,ITEM_STACK_LIMIT,itemStacks,shopStock,KNOCKDOWN_XP,KNOCKDOWN_COINS,TALENTS,SKILL_BRANCHES,upgradeUnlocked,UPGRADE_CAP,RunExperience,levelProgress,upgradePoints,upgradeRank,describeUpgrade,chooseUpgrade,buyItem,readProgress,saveProgress} from './progression.js';
import {LUCKY_SECTORS,luckyWidth,luckyShade,routeBranchCandidates,chaseDirection} from './route-experience.js';
import {mapProjection} from './minimap.js';
import {PURSUER_SKILLS} from './pursuer-skills.js';
import {PatrolRun,PATROL_ITEMS,PURSUER_ROLES,MEDKIT,SUPPLY,MAX_HEALTH,resolveChaseRoute,longestChaseRoute} from './patrol-mode.js';
import {SkierKick,KICK_RANGE} from './kick.js';
import {PatrolScene} from './patrol-scene.js';
import * as THREE from 'three';
import './style.css';
import {HeldControls,bindTouchControls} from './controls.js';
import { createTerrain, getRoutes, getLiftRuns, pointAlongRoute, filterRoutes } from './terrain.js';
import { createSkier, nearestOnRoute, clamp } from './physics.js';
import { SnowEffects } from './snow.js';
import { addContextTerrain, addWhitepeakBackdrop, addRainierTerrain, addRegionalTerrain, addAlpineSky } from './scenery.js';
import {readGear,saveGear,applyGear,GEAR_PRESETS,SKI_PROFILES} from './wardrobe.js';
import {StructureWorld} from './structure-collision.js';
import {LiftJourney,returnLiftTarget} from './lift-journey.js';
import {stationPoint} from './lift-station-layout.js';
import {createStationLife} from './station-life.js';
import {StationAudio} from './station-audio.js';
import {CrowdVoices} from './crowd-voices.js';
import {SlopeAudio} from './slope-audio.js';
import {sampleSlopeConditions} from './slope-conditions.js';
import {chairAtStation} from './lift-station-layout.js';
import {Soundtrack} from './soundtrack.js';
import {RunChallenge,practiceTerrain,practiceBumps,recordRun} from './run-challenges.js';
import {ChallengeRenderer} from './challenge-renderer.js';
import {createLiftPassengers} from './lift-passengers.js';
import {createSkiTraffic} from './traffic.js';
import {safeRecovery,sweptContact,TRAFFIC_PENALTY} from './traffic-brain.js';
import {fallAnimation} from './npc-routines.js';
import {validRegionalGrid} from './regional-scenery.js';
import {flyDrone} from './drone.js';
import {applyMountainIdentity} from './mountain-identity.js';
import {addWhitepeakValley,lodgeForestClearings} from './whitepeak-valley.js';
import {stitchWhitepeakRelief,WHITEPEAK_RELIEF_PATH,WHITEPEAK_SURFACE_PATH} from './whitepeak-relief.js';
import {sceneryProfile} from './scenery-profile.js';
import {MOUNTAINS,resolveMountain,mountainAsset} from './mountains.js';
const mountainId=resolveMountain(new URLSearchParams(location.search).get('mountain')),mountain=MOUNTAINS[mountainId];
const isCrystal=mountainId==='crystal',isVirtual=Boolean(mountain.virtual);
const asset=name=>`${import.meta.env.BASE_URL}${mountainAsset(mountainId,name)}`;
import {stepAirborne} from './airborne.js';
import {recoverLook,crestView,clearCameraSight,liftOrbit} from './camera-look.js';
import {PowderSurface} from './powder.js';
import {SpeedRenderer} from './postprocessing.js';
import {addForest,addResort,liftExitSpawn} from './resort.js';
import {addDetailedGround} from './ground.js';
import {prepareStationTerrain,addStationStructures,alignLiftServiceStops,addLiftServiceMarkers} from './stations.js';
import {preparePisteTerrain,addBoundaryPosts,createArrivalZone} from './pistes.js';
import {hitsTreeTrunk} from './trees.js';
import {createAthleteRig,updateAthletePose} from './athlete.js';
import {loadHumanoid} from './humanoid.js';
import {MountainWeather,WEATHER_PRESETS} from './environment.js';
import {addAlpineDetails} from './alpine-details.js';

const $ = id => document.getElementById(id);
let progressStorage;
try{progressStorage=globalThis.localStorage;}catch{}
const riderProgress=readProgress(progressStorage);
let runExperience;
const keys = new HeldControls();
const soundtrack = new Soundtrack($('soundtrack'), $('music'), import.meta.env.BASE_URL, toast);
let patrol,patrolScene,kick,patrolStep=0;
let damageEffect,healEffect;
let hitUntil=0;
let replaySkier,replayPoint,bestGhost,bestGhostLine,ghostRun,activeGhostKey,ghostEnabled=true,nextLandmark=0;
const mapForward=new THREE.Vector3();
const patrolView=new THREE.Frustum(),patrolProjection=new THREE.Matrix4(),patrolSphere=new THREE.Sphere(new THREE.Vector3(),3);
function patrolOffscreen(point){
  patrolSphere.center.set(point.x,point.flightY??(yAt(point.x,point.z)+.85),point.z);
  patrolSphere.radius=Number.isFinite(point.flightY)?5:3;
  return !patrolView.intersectsSphere(patrolSphere);
}
let mapFollowsCamera=true,mapClock=0,mapOpen=!matchMedia('(max-width:900px), (pointer:coarse)').matches;
document.body.classList.toggle('map-closed',!mapOpen);
let terrain, routes, route, skier, renderer, scene, camera, athlete, routeGroup, snow='soft';
let mode='intro', view='follow', elapsed=0, peakSpeed=0, checkpoint=0, totalDistance=0, uiClock=0;
const crystalPreview=isCrystal&&new URLSearchParams(location.search).get('graphics')!=='classic';
let updateFirs;
let closeFollow=crystalPreview;
let slopeAudio, slopeConditions, slopeTarget, slopeSampleTime=0, localStation, localChair, previousPractice=false;
let pauseOrigin='running', liftClockRate=1, stationClock=0;
let lastTime=0, accumulator=0, pausedFrom='running', soundOn=false, audio, noiseGain, toastTimeout;
let frameTime=1/60,physicsMs=0;
let powderMs=0,frameSamples=[],frameP95=0,frameMax=0,slowFrames=0;
const touchDevice=matchMedia('(pointer:coarse)').matches;
const renderCeiling=mode=>qualityScale(mode,devicePixelRatio,touchDevice,innerWidth*innerHeight);
let qualityMode='auto',renderScale=renderCeiling(qualityMode),qualityClock=0;
let routeFilter='all',routeQuery='',aerialBounds,stationAreas=[],boundaryPosts,arrivalZone,lookYaw=0,lookPitch=0,lookDistance=0,lookDrag,lookIdle=0,crestCamera=0;
let weather,hemisphere,cameraHeading=null,traffic,liftPassengers,structures,gear=readGear(),gearFrom='intro',gearCamera;

let qaSlow=false;
let demoCapture,recordedInput=null,sceneryFrom='intro',sceneryView=false,droneMode='follow',drone={},droneCamera;
let pendingRecovery=null;
const liftJourney=new LiftJourney();let liftClock=0,stationLife,stationAudio,crowdVoices,challenge,challengeRenderer,challengeMode='free';
const voiceRight=new THREE.Vector3(),voiceListener=new THREE.Vector3();
let hasSatellite=false;
let valleyFeatures,treePositions=[], trailPoints=[], mapBackground, snowEffects, sun, powder, speedRenderer, aerialImage, mapLayer='terrain', resortUpdate=()=>{};
const baseElevation=1200, fixedStep=1/120;
const forward = new THREE.Vector3(), targetCamera = new THREE.Vector3(), lookTarget = new THREE.Vector3();
const displayLook = new THREE.Vector3();
const groundNormal=new THREE.Vector3(),skiForward=new THREE.Vector3(),skiRight=new THREE.Vector3(),skiBasis=new THREE.Matrix4();
const clockFormat = t => `${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
const yAt=(x,z)=>(powder?powder.surface(x,z):terrain.surface(x,z))-baseElevation;

function toast(text){ $('toast').textContent=text; $('toast').classList.add('show'); clearTimeout(toastTimeout); toastTimeout=setTimeout(()=>$('toast').classList.remove('show'),3500); }
function random(seed=42){ return ()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return (seed>>>0)/4294967296;}; }

async function loadMappedResort(){
  const response=await fetch(asset('dem.json'));
  if(!response.ok) throw new Error('无法载入高程数据，请刷新重试。');
  terrain=createTerrain(await response.json());
  if(!mountain.area)try{
    const detail=await fetch(asset('detail-dem.json')).then(r=>{if(!r.ok)throw new Error('detail metadata');return r.json();});
    const bytes=await fetch(`${import.meta.env.BASE_URL}data/${detail.data}`).then(r=>{if(!r.ok)throw new Error('detail heights');return r.arrayBuffer();});
    const heights=new Float32Array(bytes);if(heights.length!==detail.width*detail.height)throw new Error('detail size');
    terrain=createTerrain({...detail,heights});
  }catch(error){console.warn('Detailed ground unavailable, using base DEM',error);}
  if(mountain.area)terrain.treeMinElevation=0;
  const trailResponse=await fetch(asset('trails.json'));
  if(!trailResponse.ok)throw new Error('无法载入雪道数据');
  const mappedRoutes=getRoutes(terrain,await trailResponse.json());
  const runs=await fetch(asset('lift-runs.json')).then(r=>{if(!r.ok)throw new Error('缆车线路载入失败');return r.json();});
  routes=getLiftRuns(terrain,runs);
  const [infrastructure,network]=await Promise.all([
    fetch(asset('infrastructure.json')).then(r=>r.json()),
    fetch(asset('trail-network.json')).then(r=>r.json())]);
  terrain=preparePisteTerrain(terrain,network,isCrystal?routes.find(r=>r.id==='lucky-shot'):null);
  const stationGround=prepareStationTerrain(terrain,routes,infrastructure);terrain=practiceTerrain(stationGround.terrain);stationAreas=stationGround.areas;
  routes=getLiftRuns(terrain,runs);route=routes[0];
  if(isCrystal){
    try{
      const patrolData=await fetch(asset('angry-skiers-run.json')).then(r=>{if(!r.ok)throw Error('Chase route');return r.json();});
      const [descent]=getLiftRuns(terrain,patrolData);
      if(descent){
        descent.patrolOnly=true;
        descent.label='愤怒的雪友 · 长距离';
        routes.push(descent);
      }
    }catch(error){console.warn('Optional chase route unavailable',error);}
  }
  if(!isCrystal){
    const descent=longestChaseRoute(routes,mountainId);
    if(descent)routes.push(descent);
  }
  if(isCrystal){
    const lucky=routes.find(r=>r.id==='lucky-shot');
    if(lucky){lucky.pisteWidth=luckyWidth;lucky.landmarks=LUCKY_SECTORS;}
  }
  return {mappedRoutes,infrastructure};
}

function generatedCanopy({width,height,values}){
  const pixels=new Uint8Array(values.length);
  for(let z=0;z<height;z++)for(let x=0;x<width;x++)pixels[(height-1-z)*width+x]=Math.round(values[z*width+x]*255);
  const canopy=new THREE.DataTexture(pixels,width,height,THREE.RedFormat);
  canopy.minFilter=canopy.magFilter=THREE.LinearFilter;
  canopy.needsUpdate=true;
  return canopy;
}

function loadMappedScenery(){
  fetch(`${import.meta.env.BASE_URL}${mountain.context||(mountain.area?'data/snoqualmie/context/dem.json':'data/context-dem.json')}`).then(r=>{if(!r.ok)throw new Error('context DEM');return r.json();}).then(async context=>{
    let coarse=addContextTerrain(scene,context,terrain);
    if(mountain.pack==='whistler'){
      try{const [map,grid,regionalMap]=await Promise.all([new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}data/whistler/context/satellite.jpg`),fetch(`${import.meta.env.BASE_URL}data/scenery/whistler/dem.json`).then(r=>{if(!r.ok)throw new Error('Coast Mountains terrain');return r.json();}),new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}data/scenery/whistler/aerial.jpg`)]);
        if(!validRegionalGrid(grid,context))throw new Error('Whistler regional registration');addContextTerrain(scene,context,terrain,map,undefined,grid);addRegionalTerrain(scene,grid,context,terrain,regionalMap);$('imagery-credit').classList.remove('hidden');scene.remove(coarse);coarse.geometry.dispose();coarse.material.dispose();weather.prepareMaterials();
      }catch(error){console.warn('Whistler detailed scenery unavailable; retaining base ridges',error);}return;
    }
    const regionRoot=`${import.meta.env.BASE_URL}data/scenery/${mountain.area?'snoqualmie':'crystal'}/`;
    const regionAssets=async()=>{try{const [grid,map]=await Promise.all([fetch(regionRoot+'dem.json').then(r=>{if(!r.ok)throw new Error('regional DEM');return r.json();}),new THREE.TextureLoader().loadAsync(regionRoot+'aerial.jpg?v=regional-1')]);if(!validRegionalGrid(grid,context)){map.dispose();throw new Error('regional registration');}map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return{grid,map};}catch(error){console.warn('Regional scenery unavailable; retaining background',error);return null;}};
    if(mountain.area){try{const [map,region]=await Promise.all([new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}data/snoqualmie/context/aerial.jpg`),regionAssets()]);addContextTerrain(scene,context,terrain,map,undefined,region?.grid);if(region)addRegionalTerrain(scene,region.grid,context,terrain,region.map);scene.remove(coarse);coarse.geometry.dispose();coarse.material.dispose();weather.prepareMaterials();}catch(error){console.warn('Context imagery unavailable',error);}return;}

    try{
      const [rainier,contextMap,rainierMap,region]=await Promise.all([
        fetch(`${import.meta.env.BASE_URL}data/rainier-dem.json`).then(r=>{if(!r.ok)throw new Error('Rainier DEM');return r.json();}),
        new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}data/context-aerial.jpg`),
        new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}data/rainier-aerial.jpg`),
        regionAssets()
      ]);
      addContextTerrain(scene,context,terrain,contextMap,rainier,region?.grid);if(region)addRegionalTerrain(scene,region.grid,context,terrain,region.map);addRainierTerrain(scene,rainier,terrain,rainierMap);weather.prepareMaterials();
      scene.remove(coarse);coarse.geometry.dispose();coarse.material.dispose();$('scenery').disabled=false;
    }catch(error){console.warn('Detailed scenery unavailable',error);toast('高清远景暂未载入，已保留基础远山');}
  }).catch(()=>toast('远山数据载入失败，近处地形仍可滑行'));
}

async function init(){
  $('start').disabled=true;
  $('challenge').disabled=true;
  $('mountain').value=mountainId;applyMountainIdentity(document,mountainId);
  if(isVirtual)$('loading').textContent='正在生成白岬雪山…';
  if(mountain.referenceMap){$('map-layer').textContent='参考图';document.querySelector('.map-attribution').textContent='© OSM · Mapzen / Canada OGL';document.querySelector('.map-attribution').href='https://github.com/tilezen/joerd/blob/master/docs/attribution.md';}
  const relief=isVirtual?fetch(`${import.meta.env.BASE_URL}${WHITEPEAK_RELIEF_PATH}`).then(r=>{
    if(!r.ok)throw new Error('Whitepeak elevation download');
    return r.arrayBuffer();
  }).catch(error=>{console.warn(error);return null;}):null;
  const reliefSurface=isVirtual?new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}${WHITEPEAK_SURFACE_PATH}`)
    .catch(error=>{console.warn('Whitepeak surface detail unavailable',error);return null;}):null;
  const generated=isVirtual?(await import('./chase-mountain.js')).createChaseMountain():null;
  let mappedRoutes,infrastructure;
  if(generated){
    terrain=practiceTerrain(generated.terrain);
    routes=generated.routes;
    route=routes[0];
    mappedRoutes=routes;
    infrastructure=generated.infrastructure;
    $('challenge').value='patrol';
    for(const option of $('challenge').options)option.hidden=option.value!=='patrol';
    $('map-layer').hidden=true;
    const attribution='https://github.com/tilezen/joerd/blob/master/docs/attribution.md';
    for(const link of [document.querySelector('.map-attribution'),document.querySelector('.terrain-caption a')]){
      link.textContent='远景高程 · Mapzen / USGS SRTM';
      link.href=attribution;
    }
  }else{
    ({mappedRoutes,infrastructure}=await loadMappedResort());
  }
  terrain.sceneryProfile=sceneryProfile(mountainId);
  for(const run of routes)if(run.patrolOnly&&!generated)run.branches=routeBranchCandidates(run,terrain);
  $('patrol-option').hidden=!routes.some(r=>r.patrolOnly);
  soundtrack.next();
  scene=new THREE.Scene();scene.userData.sceneryProfile=sceneryProfile(mountainId); scene.background=new THREE.Color('#cbdce9'); scene.fog=new THREE.Fog('#cbdce9',12000,65000);
  camera=new THREE.PerspectiveCamera(58,innerWidth/innerHeight,1,65000);
  renderer=new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
  if(crystalPreview){
    terrain.alpine=true;
    renderer.userData={ridgeMap:mountainLightMap(terrain)};
    $('follow-distance').textContent='跟拍距离 · 近景';
    $('follow-distance').setAttribute('aria-pressed','true');
  }
  renderer.setSize(innerWidth,innerHeight); renderer.setPixelRatio(renderScale);
  renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  $('world').appendChild(renderer.domElement);
  renderer.domElement.addEventListener('pointerdown',e=>{if(mode==='intro')return;lookIdle=0;if(lookDrag)return;lookDrag={x:e.clientX,y:e.clientY,id:e.pointerId};renderer.domElement.setPointerCapture(e.pointerId);});
  renderer.domElement.addEventListener('pointermove',e=>{if(!lookDrag||lookDrag.id!==e.pointerId)return;lookIdle=0;if(sceneryView&&droneMode==='free'){drone.yaw-=(e.clientX-lookDrag.x)*.004;drone.pitch=clamp(drone.pitch-(e.clientY-lookDrag.y)*.003,-1.25,1.25);}else{lookYaw-=(e.clientX-lookDrag.x)*.004;lookPitch=clamp(lookPitch-(e.clientY-lookDrag.y)*.003,-.45,.65);}lookDrag={x:e.clientX,y:e.clientY,id:e.pointerId};});
  renderer.domElement.addEventListener('wheel',e=>{if(mode==='intro')return;e.preventDefault();lookDistance=clamp(lookDistance+e.deltaY*.007,-8.5,8);},{passive:false});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])renderer.domElement.addEventListener(event,e=>{if(lookDrag?.id===e.pointerId){lookDrag=null;lookIdle=0;}});
  hemisphere=new THREE.HemisphereLight('#c2d9ff','#586b8a',1.2);scene.add(hemisphere);
  sun=new THREE.DirectionalLight('#fff3de',3.1);sun.castShadow=true;sun.shadow.mapSize.set(touchDevice?2048:3072,touchDevice?2048:3072);
  Object.assign(sun.shadow.camera,{left:-240,right:240,top:240,bottom:-240,near:1,far:1400});sun.shadow.bias=-.0002;sun.shadow.normalBias=.06;sun.shadow.camera.updateProjectionMatrix();scene.add(sun,sun.target);
  await addAlpineSky(scene,renderer);
  weather=new MountainWeather(scene,renderer,sun,hemisphere);
  if(crystalPreview){
    weather.alpine=true;
    weather.state=weather.from=weather.to=weather.preset('clear');
    const radius=touchDevice?106:138;
    Object.assign(sun.shadow.camera,{left:-radius,right:radius,top:radius,bottom:-radius});
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias=.035;
  }
  const textureLoader=new THREE.TextureLoader();
  const [landcover,firTexture,vegetation,canopy,satellite]=await Promise.all([
    generated?.landcover??fetch(asset('landcover.json')).then(r=>r.json()),
    textureLoader.loadAsync(`${import.meta.env.BASE_URL}assets/snow-fir.png`),
    generated?null:fetch(asset('vegetation.json')).then(r=>r.json()),
    generated?generatedCanopy(generated.landcover):textureLoader.loadAsync(asset('canopy.png')),
    crystalPreview?textureLoader.loadAsync(asset('aerial.jpg')).catch(()=>null):
    mountain.pack==='whistler'?textureLoader.loadAsync(asset('satellite.jpg')).catch(error=>{
      console.warn('Satellite surface unavailable',error);return null;
    }):null,
  ]);
  hasSatellite=!!satellite&&!crystalPreview;
  if(hasSatellite){$('imagery-credit').classList.remove('hidden');$('map-layer').textContent='卫星图';}
  const centerE=terrain.originUTM[0]+(terrain.width-1)*terrain.spacing/2,centerN=terrain.originUTM[1]-(terrain.height-1)*terrain.spacing/2;
  const {extent}=landcover;
  aerialBounds={minX:extent.xmin-centerE,maxX:extent.xmax-centerE,minZ:centerN-extent.ymax,maxZ:centerN-extent.ymin};
  addDetailedGround(scene,terrain,renderer,canopy,extent,satellite);
  powder=new PowderSurface(scene,terrain,renderer);
  if(!generated)routes.forEach(r=>{r.spawn=liftExitSpawn(terrain,r,infrastructure);});
  const forestRoutes=isVirtual?routes:[...mappedRoutes.filter(r=>!isCrystal||r.id!=='lucky-shot'),...routes];
  const treeClearings=generated?lodgeForestClearings(generated.lodges):stationAreas;
  treePositions=addForest(scene,terrain,[...forestRoutes,...routes.flatMap(r=>r.branches??[])],landcover,firTexture,vegetation,treeClearings);
  if(crystalPreview)updateFirs=nearFirs(scene,treePositions,touchDevice?60:144);
  if(generated){
    valleyFeatures=addWhitepeakValley(scene,terrain,generated.lodges,routes);
  }else{
    resortUpdate=addResort(scene,terrain,infrastructure,stationAreas);
    addStationStructures(scene,terrain,infrastructure,stationAreas,resortUpdate.serviceStops);
  }
  structures=new StructureWorld(scene);
  for(const run of routes)if(run.branches){
    run.branches=run.branches.filter(branch=>branch.points.every(p=>!structures.blocked(p.x,p.z,terrain.surface(p.x,p.z),false)));
  }
  kick=new SkierKick(yAt,patrolSpawnClear);
  if(!generated){
    const terminals=scene.userData.liftTerminals||[];
    alignLiftServiceStops(terminals,resortUpdate.allCarriers,routes,liftWalkClear);
    addLiftServiceMarkers(scene,terrain,terminals);
    powder.setStationStops(terminals.flatMap(terminal=>terminal.service?[terminal.service]:[]));
  }
  challengeRenderer=new ChallengeRenderer(scene,terrain);
  addAlpineDetails(scene,terrain,mappedRoutes,stationAreas);
  await createAthlete();snowEffects=new SnowEffects(scene,isCrystal?terrain:{...terrain,surface:(x,z)=>powder.surface(x,z)});
  if(isCrystal)snowEffects.spraySurface=(x,z)=>powder.surface(x,z);
  createMapBackground();
  speedRenderer=new SpeedRenderer(renderer,scene,camera);
  if(generated){
    const [heights,surface]=await Promise.all([relief,reliefSurface]);
    if(heights){
      try{addWhitepeakBackdrop(scene,stitchWhitepeakRelief(heights,terrain),terrain,surface);}
      catch(error){console.warn(error);toast('白岬远景载入失败');}
    }else toast('白岬远景载入失败');
    $('scenery').disabled=false;
  }else{
    aerialImage=new Image();aerialImage.onload=()=>{if(skier)drawMap();};aerialImage.src=asset(hasSatellite?'satellite.jpg':'aerial.jpg');
    loadMappedScenery();
  }
  createSkiTraffic(scene,{...terrain,surface:(x,z)=>powder.surface(x,z)},{stationAreas,infrastructure,crystal:isCrystal,
    clearSite:isCrystal?p=>!structures.blocked(p.x,p.z,terrain.surface(p.x,p.z))&&!(treePositions.nearby?.(p.x,p.z)||[]).some(t=>Math.hypot(t.x-p.x,t.z-p.z)<1.3):undefined,
    onStructuresChanged:()=>structures.rebuild()}).then(t=>{traffic=t;traffic.reset(route,skier,regularTrafficRoutes());weather.prepareMaterials();}).catch(error=>console.warn('Other skiers unavailable',error));
  if(!generated)createStationLife(scene,scene.userData.liftTerminals||[],(x,z)=>terrain.surface(x,z),isCrystal).then(s=>{stationLife=s;weather.prepareMaterials();}).catch(error=>console.warn('Station staff unavailable',error));
  if(!generated)createLiftPassengers(scene,resortUpdate).then(p=>{liftPassengers=p;p.select(route.liftId);weather.prepareMaterials();}).catch(error=>console.warn('Lift riders unavailable',error));
  if(!isVirtual&&new URLSearchParams(location.search).get('mode')==='baby'){
    challengeMode=$('challenge').value='baby';
  }
  const requestedRoute=routes.find(r=>r.id===resolveChaseRoute(new URLSearchParams(location.search).get('route')));
  selectRoute(requestedRoute?.id||(crystalPreview?'lucky-shot':route.id));weather.update(0,camera,athlete.position);weather.snowfall.mesh.visible=true;speedRenderer.prepare();weather.snowfall.mesh.visible=false;$('loading').classList.add('hidden'); $('start').disabled=false;$('challenge').disabled=isVirtual;
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('visual-qa')){
    const panel=document.createElement('div');Object.assign(panel.style,{position:'fixed',left:'350px',top:'95px',zIndex:40,display:'flex',gap:'6px'});
    for(const [id,label,routeId,fraction] of [['slope','QA：坡面','green-valley',.38],['forest','QA：林间','mr-magoo',.48],['queens','QA：Queens','queens-run',.30],['hop','QA：跳跃','queens-run',.25]]){
      const button=document.createElement('button');button.id=`qa-${id}`;button.textContent=label;
      button.onclick=()=>{selectRoute(routes.some(r=>r.id===routeId)?routeId:routes[0].id);startRun();const p=pointAlongRoute(route,route.length*fraction),next=pointAlongRoute(route,route.length*fraction+20);skier=createSkier(p,next);skier.skiSidecut=SKI_PROFILES[gear.board].sidecut;if(id==='hop'){skier.vx=Math.sin(skier.heading)*12;skier.vz=Math.cos(skier.heading)*12;skier.speed=12;}traffic?.reset(route,skier,routes);mode='inspection';updateAthlete(0);updateCamera(0,true);};panel.append(button);
    }
    const collision=document.createElement('button');collision.id='qa-collision';collision.textContent='QA：碰撞';collision.onclick=()=>{if(!traffic){toast('等待雪友载入');return;}const s=traffic.states[0],p=s.point;skier=createSkier({x:p.x-Math.sin(p.heading)*.5,z:p.z-Math.cos(p.heading)*.5},p);skier.vx=Math.sin(skier.heading)*8;skier.vz=Math.cos(skier.heading)*8;skier.speed=8;skier.skiSidecut=SKI_PROFILES[gear.board].sidecut;skier.trafficGrace=0;mode='inspection';updateAthlete(0);updateCamera(0,true);};panel.append(collision);
    const slow=document.createElement('button');slow.id='qa-slow';slow.textContent='QA：¼ 速度';slow.onclick=()=>{qaSlow=!qaSlow;slow.textContent=qaSlow?'QA：恢复速度':'QA：¼ 速度';};panel.append(slow);
    const play=document.createElement('button');play.id='qa-play';play.textContent='QA：从这里滑';play.onclick=()=>{mode='running';};panel.append(play);const freeze=document.createElement('button');freeze.id='qa-freeze';freeze.textContent='QA：冻结当前动作';freeze.onclick=()=>{mode='inspection';keys.clear();};panel.append(freeze);const hide=document.createElement('button');hide.id='qa-hide';hide.textContent='QA：隐藏工具';hide.onclick=()=>{panel.hidden=true;panel.style.display='none';};panel.append(hide);document.body.append(panel);
  }
  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('station-qa')){
    const button=document.createElement('button');button.id='qa-arrival';button.textContent='QA：从光圈外验证到站';
    Object.assign(button.style,{position:'fixed',left:'36px',bottom:'80px',zIndex:50,padding:'12px',background:'#edf4e1',color:'#183c3c'});
    button.onclick=()=>{startRun();const goal=route.points.at(-1);skier.x=goal.x+23;skier.z=goal.z;skier.vx=-4;skier.vz=0;skier.speed=4;skier.heading=-Math.PI/2;checkpoint=0;updateAthlete(0);updateCamera(0,true);};
    document.body.append(button);
  }

  if(import.meta.env.DEV&&new URLSearchParams(location.search).has('record-demo')){
    const {installDemoCapture}=await import('./capture-demo.js');
    demoCapture=installDemoCapture({canvas:renderer.domElement,skier:()=>skier,route:()=>route,minimap:()=>$('minimap'),
      mountain:()=>mountain,weather:id=>weather.set(id),
      stage:()=>{startRun();const candidates=[.35,.45,.55,.25,.65].map(f=>pointAlongRoute(route,route.length*f)),p=candidates.find(p=>{const g=terrain.gradient(p.x,p.z);return Math.hypot(g.x,g.z)>.12&&Math.hypot(g.x,g.z)<.6&&!structures.blocked(p.x,p.z,terrain.surface(p.x,p.z))&&!(treePositions.nearby?.(p.x,p.z)||[]).some(t=>Math.hypot(t.x-p.x,t.z-p.z)<3);})||candidates[0],next=pointAlongRoute(route,nearestOnRoute(p,route.points).progress+15);skier=createSkier(p,next);skier.vx=Math.sin(skier.heading)*10;skier.vz=Math.cos(skier.heading)*10;skier.speed=10;skier.trafficGrace=60;skier.skiSidecut=SKI_PROFILES[gear.board].sidecut;traffic?.reset(route,skier,routes);mode='inspection';updateAthlete(0);updateCamera(0,true);},
      start:()=>{mode='running';},stop:()=>{mode='inspection';},view:value=>{view=value;},input:value=>{recordedInput=value;},
      aerial:()=>{mapLayer='aerial';$('map-layer').textContent='地形图';drawMap();}});
  }
  requestAnimationFrame(animate);
}

async function createAthlete(){athlete=createAthleteRig(scene);await loadHumanoid(athlete);applyGear(athlete,gear);$('equipment').disabled=false;$('scenery').disabled=false;}

function setRouteMarkers(){
  for(const object of [boundaryPosts,arrivalZone])if(object){scene.remove(object);object.traverse(o=>{o.geometry?.dispose();if(o.material)o.material.dispose();});}
  boundaryPosts=addBoundaryPosts(scene,terrain,route);arrivalZone=createArrivalZone(scene,terrain,route);
  if(routeGroup){
    scene.remove(routeGroup);
    const textures=new Set();
    routeGroup.traverse(obj=>{obj.geometry?.dispose();if(obj.material?.map)textures.add(obj.material.map);obj.material?.dispose();});
    textures.forEach(texture=>texture.dispose());
  }
  routeGroup=new THREE.Group();
  const curve=new THREE.CatmullRomCurve3(route.points.map(p=>new THREE.Vector3(p.x,yAt(p.x,p.z)+1.5,p.z)),false,'centripetal');
  const pts=curve.getPoints(Math.ceil(route.length/8)).map(p=>new THREE.Vector3(p.x,yAt(p.x,p.z)+1.5,p.z));
  const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineDashedMaterial({color:route.color,dashSize:8,gapSize:10,transparent:true,opacity:.18}));line.computeLineDistances();line.visible=Boolean(route.patrolOnly);if(route.patrolOnly)line.material.opacity=.68;routeGroup.add(line);
  const signCanvas=document.createElement('canvas');signCanvas.width=512;signCanvas.height=160;
  const signContext=signCanvas.getContext('2d');signContext.fillStyle=route.difficulty==='easy'?'#22684b':route.difficulty==='advanced'?'#172a34':'#245d80';signContext.fillRect(0,0,512,160);signContext.strokeStyle='#ffffff';signContext.lineWidth=7;signContext.strokeRect(6,6,500,148);signContext.fillStyle='#ffffff';signContext.font=`bold ${Math.min(48,720/route.name.length)}px sans-serif`;signContext.textAlign='center';signContext.fillText(route.name,256,100);
  const signTexture=new THREE.CanvasTexture(signCanvas);signTexture.colorSpace=THREE.SRGBColorSpace;
  const markerCount=Math.min(20,Math.max(1,Math.ceil(route.length/80)));
  const markerPoints=curve.getSpacedPoints(markerCount);
  markerPoints.forEach((p,i)=>{
    const next=markerPoints[Math.min(i+1,markerPoints.length-1)],prev=markerPoints[Math.max(i-1,0)];
    const dx=next.x-prev.x,dz=next.z-prev.z,len=Math.hypot(dx,dz)||1;
    const marker={x:p.x+dz/len*9,z:p.z-dx/len*9},y=yAt(marker.x,marker.z);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.045,.06,2.5,6),new THREE.MeshStandardMaterial({color:'#5e625d'}));pole.position.set(marker.x,y+1.25,marker.z);pole.castShadow=true;routeGroup.add(pole);
    const flag=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.5),new THREE.MeshStandardMaterial({map:signTexture,side:THREE.DoubleSide,roughness:.8}));flag.position.set(marker.x+.8,y+2.05,marker.z);flag.rotation.y=Math.atan2(-dx,-dz);flag.castShadow=true;routeGroup.add(flag);
  });
  for(const landmark of route.landmarks??[]){
    const at=pointAlongRoute(route,landmark.marker),before=pointAlongRoute(route,landmark.marker-8),after=pointAlongRoute(route,landmark.marker+8);
    const dx=after.x-before.x,dz=after.z-before.z,length=Math.hypot(dx,dz)||1;
    const width=luckyWidth(landmark.marker)+1,x=at.x+dz/length*width,z=at.z-dx/length*width;
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=112;
    const context=canvas.getContext('2d');context.fillStyle='#254e60';context.fillRect(0,0,384,112);
    context.fillStyle='#f5f8ed';context.font='bold 40px sans-serif';context.textAlign='center';context.fillText(landmark.name,192,70);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const board=new THREE.Mesh(new THREE.PlaneGeometry(3.4,1),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
    board.position.set(x,yAt(x,z)+2.1,z);board.rotation.y=Math.atan2(-dx,-dz);routeGroup.add(board);
  }
  for(const branch of route.branches??[]){
    const color=branch.kind==='shortcut'?'#83f3db':'#ffca73';
    const points=branch.points.map(p=>new THREE.Vector3(p.x,yAt(p.x,p.z)+.3,p.z));
    const guide=new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineDashedMaterial({color,dashSize:5,gapSize:4,transparent:true,opacity:.85}));
    guide.computeLineDistances();
    routeGroup.add(guide);
    if(branch.kind){
      const distance=branch.lo-46,at=pointAlongRoute(route,distance);
      const ahead=pointAlongRoute(route,distance+8),heading=Math.atan2(ahead.x-at.x,ahead.z-at.z);
      const entry=branch.points[3],parallel=pointAlongRoute(route,branch.lo+(branch.hi-branch.lo)*3/(branch.points.length-1));
      const across=(entry.x-parallel.x)*Math.cos(heading)-(entry.z-parallel.z)*Math.sin(heading);
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=112;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#1a3743';ctx.fillRect(0,0,512,112);
      ctx.strokeStyle=color;ctx.lineWidth=7;ctx.strokeRect(5,5,502,102);
      ctx.fillStyle=color;ctx.font='bold 38px system-ui';ctx.textAlign='center';
      ctx.fillText(`${across<0?'←':'→'} ${branch.name} · ${branch.kind==='shortcut'?'捷径':'血包'}`,256,70);
      const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
      const sign=new THREE.Sprite(new THREE.SpriteMaterial({map}));
      const side=across<0?-1:1,x=at.x+Math.cos(heading)*10*side,z=at.z-Math.sin(heading)*10*side;
      sign.position.set(x,yAt(x,z)+2.55,z);sign.scale.set(6.6,1.45,1);routeGroup.add(sign);
    }
  }
  scene.add(routeGroup);
}

const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderRouteList(){
  const selectable=routes.filter(r=>Boolean(r.patrolOnly)===(challengeMode==='patrol'));
  const visible=challengeMode==='patrol'?selectable:filterRoutes(selectable,routeFilter,routeQuery);
  $('route-filters').closest('details').hidden=challengeMode==='patrol';
  $('routes').innerHTML=visible.length?visible.map(r=>`<button class="route difficulty-${r.difficulty} ${r.id===route.id?'active':''}" data-route="${r.id}" aria-pressed="${r.id===route.id}" style="--route:${r.color}" title="${escapeHTML(r.name)}"><span class="route-dot"></span><span class="route-text"><span class="route-name">${escapeHTML(r.name)}</span><span class="route-sub">${escapeHTML(r.label)}</span></span><span class="route-stat">${(r.length/1000).toFixed(1)} km<small>↓ ${Math.round(r.drop)} m</small></span></button>`).join(''):'<p class="route-empty">没找到这条雪道，换个名称试试。</p>';
}
$('routes').addEventListener('click',event=>{const button=event.target.closest('[data-route]');if(button)selectRoute(button.dataset.route);});
$('route-search').addEventListener('input',event=>{routeQuery=event.target.value;renderRouteList();});
$('route-filters').addEventListener('click',event=>{
  const button=event.target.closest('[data-difficulty]');if(!button)return;routeFilter=button.dataset.difficulty;
  document.querySelectorAll('[data-difficulty]').forEach(b=>{const active=b===button;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',active);});
  renderRouteList();$('routes').scrollTop=0;
});

function selectRoute(id){
  liftJourney.cancel();route=routes.find(r=>r.id===id);
  if(route.patrolOnly)challengeMode=$('challenge').value='patrol';
  else if(challengeMode==='patrol')challengeMode=$('challenge').value='free';
  liftPassengers?.select(route.liftId);checkpoint=0;
  renderRouteList();
  $('map-label').textContent=route.name.toUpperCase();$('session-name').textContent=route.name;
  fitMapToRoute();createMapBackground();setRouteMarkers(); resetPosition(true); updateAthlete(0); updateCamera(1,true); drawMap();weather?.prepareMaterials();
}

function regularTrafficRoutes(){
  return routes.filter(r=>!r.patrolOnly&&(!route.patrolOnly||r.name!==route.name));
}

function resetPosition(full=false){
  if(full){
    liftJourney.cancel();terrain.setPractice([]);
    const features=['free','freestyle','patrol'].includes(challengeMode)?practiceBumps(route,terrain,p=>structures?.blocked(p.x,p.z,terrain.surface(p.x,p.z))||(treePositions.nearby?.(p.x,p.z)||[]).some(t=>Math.hypot(t.x-p.x,t.z-p.z)<7)):[];
    terrain.setPractice(features);powder?.setPractice(features);
    challenge=new RunChallenge(route,challengeMode);
    challengeRenderer?.configure(challenge,features);
    const touring=challengeMode==='baby';
    for(const button of document.querySelectorAll('.touch-grid [data-key]')){
      const key=button.dataset.key;
      if(key==='Space')button.textContent=touring?'停下':'搓雪';
      if(key==='KeyJ'||key==='ShiftLeft')button.hidden=touring;
    }
    safetyNets=challengeMode==='baby'?[]:fenceSections(route);
    if(challengeRenderer)drawFences(challengeRenderer.group,safetyNets,terrain);
    patrol=challengeMode==='patrol'&&route.patrolOnly?new PatrolRun(route,patrolSpawnClear,patrolPathClear,riderProgress.upgrades,riderProgress.upgrades):null;
    kick.reset(riderProgress.upgrades);
    runExperience=new RunExperience();
    patrolStep=0;
    damageEffect=healEffect=0;
    hitUntil=0;
    if(patrol&&!patrolScene)patrolScene=new PatrolScene(scene,yAt,terrain.gradient);
    patrolScene?.select(patrol);
  }
  const i=full?0:Math.min(checkpoint,route.points.length-2);
  const spawn=full?route.spawn:route.points[i],ahead=full?pointAlongRoute(route,spawn.distance+25):route.points[i+1];
  if(full)checkpoint=spawn.segment;
  pendingRecovery=null;const retainedScore=skier?.freestyleScore||0,collisionCount=skier?.collisionCount||0;
  skier=createSkier(spawn,ahead);skier.freestyleScore=full?0:retainedScore;skier.collisionCount=full?0:collisionCount;skier.trafficGrace=3;skier.skiSidecut=SKI_PROFILES[gear.board].sidecut;if(full&&(!isCrystal||traffic?.route!==route))traffic?.reset(route,skier,regularTrafficRoutes());
  skier.distance=full?0:totalDistance;
  if(challengeMode==='baby'){
    const distance=full?spawn.distance:route.points.slice(1,i+1).reduce((sum,p,j)=>
      sum+Math.hypot(p.x-route.points[j].x,p.z-route.points[j].z),0);
    skier.guide={distance,offset:0,speed:0};
  }
  snowEffects.breakTrail();powder.breakTrail();
  if(full){
    nextLandmark=0;
    activeGhostKey=['free','patrol'].includes(challengeMode)?ghostKey(mountainId,route.id,challengeMode):null;
    bestGhost=activeGhostKey?readGhost(localStorage,activeGhostKey):null;
    if(bestGhost&&!replaySkier)replaySkier=new GhostSkier(scene);
    bestGhostLine=bestGhost?.points.map(([,x,,z])=>({x,z}));
    ghostRun=activeGhostKey?new RunGhost():null;
    ghostRun?.sample(0,skier.x,yAt(skier.x,skier.z),skier.z);
    elapsed=0;peakSpeed=0;checkpoint=spawn.segment;totalDistance=0;trailPoints=[];frameSamples=[];frameP95=0;
    const practice=terrain.getPractice().length>0;
    if(!isCrystal||practice||previousPractice){snowEffects.reset();powder.reset();}
    previousPractice=practice;
    slopeConditions=slopeTarget=undefined;slopeSampleTime=0;
  }
  else{trailPoints.push({x:skier.x,z:skier.z,break:true});if(ghostRun)ghostRun.valid=false;}
  powder.update(skier,false,snow);updateAthlete(0); updateCamera(1,true);
  updateUI();
}

function startRun(reset=true){
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  mode='running';view='follow';lookYaw=lookPitch=lookDistance=lookIdle=0;cameraHeading=null;if(reset!==false)resetPosition(true);keys.clear();
  $('intro').classList.add('hidden');$('session').classList.remove('hidden');$('touch').classList.add('active');
  $('overview').innerHTML='俯瞰 <kbd>O</kbd>';
  $('game-menu').open=false;
  if(patrol){
    const count=riderProgress.supplies.length;
    if(count){
      patrol.inventory.push(...riderProgress.supplies.splice(0));
      saveProgress(progressStorage,riderProgress);
      updateUI();
    }
    toast(count?`已带入 ${count} 件商店道具 · L 使用`:'愤怒的雪友 · 沿标记滑到终点 · K 踢开 · L 使用道具');
  }
  else if(challengeMode==='baby')toast('自动滑行 · 拖动环视 · 左右微调 · 按住刹车停下赏景');
  else toast(touchDevice?'长按左侧转弯 · 右侧撑杖起步 · 拖动场景环视':'上站缓坡出发 · 按住 Shift 撑杖 · 沿雪道滑到下站光圈');
  if(soundOn) enableAudio();
  soundtrack.next();
}

function goIntro(){
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  mode='intro'; keys.clear();$('intro').classList.remove('hidden');$('session').classList.add('hidden');$('touch').classList.remove('active');resetPosition(true);
}

function pauseRun(){
  if(mode!=='running'&&mode!=='lift')return;
  pauseOrigin=mode;
  if(pauseOrigin==='lift')liftJourney.pause();
  mode='paused';
  keys.clear();
  $('resume').textContent=pauseOrigin==='lift'?'继续乘缆车 ↗':'继续滑行 ↗';
  $('pause-dialog').showModal();
}
function resumeRun(){
  $('pause-dialog').close();
  if(mode==='paused'){
    mode=pauseOrigin;
    if(mode==='lift')liftJourney.resume();
  }
  keys.clear();
}
function liftView(){return mode==='lift'||(mode==='paused'&&pauseOrigin==='lift');}
function finishRun(caught=false){
  const objectiveBonus=patrol?.goal?.reward(patrol,!caught)??0;
  const earned=runExperience.settle(riderProgress,!caught,Boolean(patrol),objectiveBonus);
  if(earned.xp||earned.coins)saveProgress(progressStorage,riderProgress);
  const after=levelProgress(riderProgress.xp).level,points=upgradePoints(riderProgress);
  $('xp-result').hidden=!earned.xp&&!earned.coins;
  $('xp-result').textContent=[
    `+${earned.xp} XP`,earned.coins?`+${earned.coins} 金币`:'',
    objectiveBonus?`路线目标 +${objectiveBonus} 金币`:'',
    earned.knockdowns?`击倒 ${earned.knockdowns} 人`:'',`等级 ${after}`,points?`${points} 点强化可选`:'',
  ].filter(Boolean).join(' · ');
  $('progress-after-run').hidden=!earned.xp&&!earned.coins&&!points&&!riderProgress.coins;
  if(patrol&&!caught)patrol.outcome='escaped';
  $('result-title').textContent=patrol?(caught?'被愤怒的雪友追上':'成功抵达终点'):'Nice line.';
  $('result-copy').textContent=patrol?(caught?'生命值耗尽。可以重开同一条路线。':`完成了 ${route.name} 追逐。`):'已到下站登乘区。可以返回山顶，再滑一趟。';
  mode='finished';keys.clear();skier.vx=skier.vz=skier.speed=0;
  $('result-stats').innerHTML=`<div><strong>${clockFormat(elapsed)}</strong><small>滑行时间</small></div><div><strong>${Math.round(peakSpeed*3.6)}</strong><small>最高速度 KM/H</small></div><div><strong>${(totalDistance/1000).toFixed(2)}</strong><small>滑行里程 KM</small></div><div><strong>${skier.freestyleScore||0}</strong><small>特技分数</small></div>`;
  if(patrol){
    const goal=patrol.goal?.config;
    $('challenge-result').textContent=`最高追逐热度 ${patrol.peakStars} 星 · 剩余生命 ${Math.ceil(patrol.health)}/${MAX_HEALTH}`+
      (goal?` · ${goal.label} ${objectiveBonus?'已完成':'未完成'}`:'');
  }else if(challenge&&!['free','baby'].includes(challenge.mode)){
    const r=challenge.result(),best=r.complete&&['time','turns'].includes(challenge.mode)?recordRun(localStorage,`ski-best:${mountainId}:${route.id}:${challenge.mode}`,r.time):null;
    $('challenge-result').textContent=challenge.mode==='freestyle'?`花式练习 · ${skier.freestyleScore||0} 分`:`${r.complete?'全部门点完成':'漏门 '+r.missed+' 个'} · ${r.time.toFixed(1)} 秒（罚时 ${r.penalty} 秒）${best?' · 本机最佳 '+best.toFixed(1)+' 秒':''}`;
  }else $('challenge-result').textContent='';
  const lift=caught?null:boardingTarget();
  const previous=bestGhost;
  const best=!caught&&activeGhostKey&&
    ghostRun?.save(localStorage,activeGhostKey,elapsed,patrol?.health??100,challengeMode);
  $('ghost-result').hidden=!activeGhostKey;
  $('ghost-result').textContent=best?'本机最佳轨迹已保存'
    :previous?`本机最佳 ${previous.time.toFixed(1)} 秒${patrol?` · 生命 ${Math.ceil(previous.health)}/100`:''}`:'';
  $('board-result').hidden=!lift;
  $('lift-route-note').textContent=caught||isVirtual?'':lift
    ?`${lift.lower.name} · 靠站后自动登乘，行程可跳过。${lift.destination?'':'到站后选择下一条线路。'}`
    :'此处没有可登乘的缆车，可直接重开或选线。';
  $('result').showModal();
}

function updatePhysics(dt){
  const previousPosition={x:skier.x,z:skier.z,y:(skier.airborne?skier.airY:terrain.surface(skier.x,skier.z))-1200};
  skier.trafficGrace=Math.max(0,(skier.trafficGrace||0)-dt);
  traffic?.step(dt,skier,gear.npcs,(x,z)=>treePositions.nearby?.(x,z)||[]);
  const steer=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
  const edge=keys.has('Space')||keys.has('ArrowDown')?1:0;
  const tuck=keys.has('KeyW')||keys.has('ArrowUp')?1:0;
  const pole=keys.has('ShiftLeft')||keys.has('ShiftRight');
  if(challengeMode==='baby'){
    const point=guideSkier(skier,route,{steer,edge,tuck},dt);
    checkpoint=point.segment;
    elapsed+=dt;
    peakSpeed=Math.max(peakSpeed,skier.speed);
    totalDistance=skier.distance;
    if(skier.guide.distance>=route.length-2)finishRun();
    return;
  }
  patrol?.boost(skier,dt);
  const incomingX=skier.vx,incomingZ=skier.vz;
  stepAirborne(skier,recordedInput||{steer:skier.airborne?steer:steer*(patrol?.traction??1),edge,tuck,pole,jump:keys.has('KeyJ'),spin:(keys.has('KeyE')?1:0)-(keys.has('KeyQ')?1:0),grab:keys.has('KeyF')},terrain,dt,snow);
  if(skier.crashRemaining>1.2&&skier.bodyMotion)slideBody(skier.bodyMotion,skier,terrain,dt);
  if(!skier.crashRemaining)skier.bodyMotion=null;
  deflectFence(safetyNets,previousPosition,skier,terrain);
  if(pendingRecovery&&!skier.crashRemaining){
    if(ghostRun)ghostRun.valid=false;
    const score=skier.freestyleScore,distance=skier.distance,count=skier.collisionCount,p=pendingRecovery;
    skier=createSkier(p,{x:p.x+Math.sin(p.heading)*5,z:p.z+Math.cos(p.heading)*5});Object.assign(skier,{freestyleScore:score,distance,collisionCount:count,trafficGrace:3,skiSidecut:SKI_PROFILES[gear.board].sidecut});pendingRecovery=null;Object.assign(previousPosition,{x:skier.x,z:skier.z,y:terrain.surface(skier.x,skier.z)-1200});snowEffects.breakTrail();powder.breakTrail();keys.clear();toast('已在附近安全位置站起 · Shift 撑杖继续');
  }
  if(!skier.crashRemaining&&!pendingRecovery){const contact=structures?.resolve(previousPosition,skier,terrain);if(contact&&contact.impact>8.5){pendingRecovery=safeRecovery(route,skier,terrain,(x,z)=>structures.blocked(x,z,terrain.surface(x,z))||(treePositions.nearby?.(x,z)||[]).some(t=>Math.hypot(t.x-x,t.z-z)<3));skier.airborne=false;skier.crashReason='structure';skier.crashRemaining=skier.crashDuration=3.2;skier.vx=skier.vz=skier.speed=0;keys.clear();snowEffects.breakTrail();powder.breakTrail();toast(`撞到${contact.collider.label||'设施'} · 稍后在附近重新站起`);}}
  if(!pendingRecovery&&traffic&&traffic.collide(previousPosition,skier)!==null){
    if(traffic.contactImpact<9){
      skier.vx*=.78;skier.vz*=.78;skier.speed=Math.hypot(skier.vx,skier.vz);
    }else{
      patrol?.incident();
      pendingRecovery=safeRecovery(route,skier,terrain,(x,z)=>(treePositions.nearby?.(x,z)||[]).some(t=>Math.hypot(t.x-x,t.z-z)<3)||traffic.states.some(s=>s.point&&!s.indoor&&!s.launch&&Math.hypot(s.point.x-x,s.point.z-z)<5)||structures?.blocked(x,z,terrain.surface(x,z)));
      skier.freestyleScore=(skier.freestyleScore||0)-TRAFFIC_PENALTY;skier.collisionCount=(skier.collisionCount||0)+1;skier.airborne=false;skier.crashReason='traffic';skier.crashRemaining=3.2;skier.crashDuration=3.2;skier.vx=skier.vz=skier.speed=0;keys.clear();snowEffects.breakTrail();powder.breakTrail();toast(`碰撞雪友 −${TRAFFIC_PENALTY} 分 · 稍后在附近重新站起`);
    }
  }
  if(skier.airEvent?.type==='takeoff'||skier.airEvent?.type==='land'||skier.airEvent?.type==='crash'){snowEffects.breakTrail();powder.breakTrail();}
  if(skier.airEvent?.type==='land'&&!pendingRecovery){
    const event=skier.airEvent,charge=kick.chargeLanding(event);
    runExperience.landing(event);
    const heal=patrol?.evadeLanding(event,skier,yAt);
    if(patrol&&event.glider&&event.quality==='clean'&&event.airTime>=.35)
      snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,72,.72);
    if(heal)healEffect=elapsed+.65;
    if(event.points||charge||heal)toast(`平稳落地${event.points?` +${event.points}`:''}${charge?` · 充能 +${Number(charge.toFixed(1))}`:''}${heal?` · 生命 +${Math.ceil(heal)}`:''}`);
  }
  if(skier.airEvent?.type==='jump-blocked')toast('起跳需要至少 18 km/h · 先撑杖或顺坡加速');
  if(skier.airEvent?.type==='land'&&skier.airEvent.quality==='recover')toast(skier.airEvent.impact>=8?'落地偏重 · 屈膝缓冲':'落地稍偏 · 搓雪恢复');
  if(skier.airEvent?.type==='crash'){patrol?.goal?.landing(skier.airEvent);const reasons={impact:'触地冲击过大',crossed:'高速横板落地',combined:'横板与冲击叠加',rotation:'空中旋转尚未收住'};toast(`落地摔倒：${reasons[skier.airEvent.reason]||'失去支撑'} · 正在起身`);}elapsed+=dt;peakSpeed=Math.max(peakSpeed,skier.speed);totalDistance=skier.distance;
  const kickEvent=kick.step(dt,skier,canBeKicked,playLaunchLanding,resolveChaseKick);
  if(kickEvent?.type==='hit'){
    const {start,fromY,heading}=kickEvent.flight;
    snowEffects.kickBurst(start.x,fromY,start.z,heading);
    if(patrol&&!patrol.agents.includes(kickEvent.target))confirmChaseKnockdown('踹开',[kickEvent.target]);
    else if(!patrol)toast('踹飞了！');
  }else if(kickEvent?.type==='miss')toast('雪友已滑出范围 · 可再次踢开');
  if(patrol){
    patrolStep+=dt;
    if(patrolStep>=1/30){
      const health=patrol.health,escapes=patrol.escapes;
      const event=patrol.step(patrolStep,skier,patrolOffscreen,yAt,patrolCollision,detonateChaseBomb);
      if(patrol.guardBlocks){
        patrol.guardBlocks=0;
        toast('已击破雪友护盾 · 趁现在进攻');
      }
      for(const hit of patrol.hits.splice(0)){
        if(['boost','glider','shield','crew'].includes(hit.source)){
          const {x,z}=hit.agent;
          snowEffects.snowBurst(x,yAt(x,z),z,30,.42);
        }
        if(hit.combo){
          const {x,z}=hit.agent;
          snowEffects.snowBurst(x,yAt(x,z),z,52,.66);
        }
        const label=hit.combo??(hit.source==='kick'?'踹开':PATROL_ITEMS[hit.source].name);
        if(hit.down)confirmChaseKnockdown(label,[hit.agent]);
        else confirmChaseHit(label,1,false,0,hit.damage,hit.source==='banana'?'滑倒':'命中');
      }
      if(escapes!==patrol.escapes){runExperience.escape();toast('成功脱身');}
      if(patrol.health<health)damageEffect=elapsed+.34;
      if(patrol.lastShortcut)toast(`${patrol.lastShortcut.name} · 直板手暂时掉队`);

      for(const {trap,combo} of patrol.trips){
        const {x,z}=trap;
        snowEffects.snowBurst(x,yAt(x,z),z,combo?48:24,combo?.60:.31);
        if(combo)toast('连招 · 雪浪把雪友推上了香蕉皮');
      }
      patrolStep=0;
      if(event==='caught'){finishRun(true);return;}
      if(event==='pickup')toast(`拾取 ${PATROL_ITEMS[patrol.lastPickup].name} · ${patrol.stacks.find(stack=>stack.type===patrol.lastPickup).count}/${ITEM_STACK_LIMIT}`);
      if(event==='pickup-full'){
        const stack=patrol.stacks.find(({type})=>type===patrol.blockedPickup.type);
        toast(stack||patrol.blockedPickup.type==='supply'?'道具已叠满 · 先用掉一件':'三格已占用 · 同类道具和金色补给箱可继续叠加');
      }
      if(event==='medkit'){
        healEffect=elapsed+.65;
        snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,22,.23);
        toast(`血包 · 生命 +${Math.ceil(patrol.health-health)}`);
      }
    }
  }
  challenge?.step(previousPosition,skier,dt);challengeRenderer?.update(challenge);
  const boundsX=(terrain.width-1)*terrain.spacing/2-20,boundsZ=(terrain.height-1)*terrain.spacing/2-20;
  if(Math.abs(skier.x)>boundsX||Math.abs(skier.z)>boundsZ){resetPosition();toast('已到地形边界，返回检查点');return;}
  const goal=route.points.at(-1);if((!patrol||patrol.furthest>route.length*.88)&&!skier.airborne&&!skier.crashRemaining&&Math.hypot(skier.x-goal.x,skier.z-goal.z)<18){finishRun();return;}
  const p=route.points[Math.min(checkpoint+1,route.points.length-1)];
  if(!skier.airborne&&!skier.crashRemaining&&Math.hypot(skier.x-p.x,skier.z-p.z)<(checkpoint===route.points.length-2?18:55)){
    checkpoint++;
    if(checkpoint===route.points.length-1){
      if(!patrol||patrol.furthest>route.length*.88){finishRun();return;}
      checkpoint--;
    }
    if(!patrol)toast(`检查点 ${checkpoint} / ${route.points.length-1}`);
  }
  if(skier.speed>2&&!skier.crashRemaining){
    for(const tree of treePositions.nearby?.(skier.x,skier.z)||treePositions){
      if(!hitsTreeTrunk(previousPosition,skier,tree))continue;
      if(skier.airborne&&skier.airY-terrain.surface(tree.x,tree.z)>4)continue;
      const dx=previousPosition.x-tree.x,dz=previousPosition.z-tree.z;
      const length=Math.hypot(dx,dz)||1,nx=dx/length,nz=dz/length;
      const impact=Math.max(0,-(skier.vx*nx+skier.vz*nz));
      if(impact>9){
        skier.x=previousPosition.x;skier.z=previousPosition.z;
        skier.airborne=false;
        skier.crashReason='tree';
        snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,55,.6);
        skier.crashRemaining=skier.crashDuration=3.2;
        skier.bodyMotion=impactMotion(skier.vx+1.35*impact*nx,skier.vz+1.35*impact*nz);
        skier.speed=skier.vx=skier.vz=0;
        keys.clear();snowEffects.breakTrail();powder.breakTrail();
        toast('撞到树干 · 正在起身');
      }else{
        skier.x=previousPosition.x;skier.z=previousPosition.z;
        skier.vx=(skier.vx+impact*nx)*.72;
        skier.vz=(skier.vz+impact*nz)*.72;
        skier.speed=Math.hypot(skier.vx,skier.vz);
      }
      break;
    }
  }
  if(skier.crashRemaining&&!skier.bodyMotion){
    snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,55,.6);
    const bounce=skier.crashReason==='structure'?-.25:1;
    skier.bodyMotion=impactMotion(incomingX*bounce,incomingZ*bounce);
    skier.crashSide=Math.sign(incomingX*Math.cos(skier.heading)-incomingZ*Math.sin(skier.heading))||skier.crashSide||1;
  }
}

function patrolPathClear(point){
  const marginX=(terrain.width-1)*terrain.spacing/2-18,marginZ=(terrain.height-1)*terrain.spacing/2-18;
  return Math.abs(point.x)<marginX&&Math.abs(point.z)<marginZ&&
    !structures.blocked(point.x,point.z,terrain.surface(point.x,point.z),false);
}
function patrolSpawnClear(point){
  return patrolPathClear(point)&&!(treePositions.nearby?.(point.x,point.z)||[])
    .some(tree=>Math.hypot(tree.x-point.x,tree.z-point.z)<1.3);
}

function patrolCollision(from,to){
  for(const tree of treePositions.nearby?.(to.x,to.z)||[]){
    if(hitsTreeTrunk(from,to,tree))return 'tree';
  }
  if(!gear.npcs)return null;
  for(const state of traffic?.states||[]){
    if(!state.point||state.indoor||state.launch||state.fall||state.cooldown>0)continue;
    const p=state.point;
    if(Math.hypot(p.x-to.x,p.z-to.z)>3||Math.abs(yAt(p.x,p.z)-yAt(to.x,to.z))>1.6)continue;
    if(!sweptContact(from,to,p,.8))continue;
    if(from.speed>8){state.fall=state.fallDuration=2.3;state.speed=0;}
    state.cooldown=3;
    return 'skier';
  }
  return null;
}

function boardingTarget(){
  return returnLiftTarget(route,routes,scene.userData.liftTerminals||[],resortUpdate.allCarriers||[],skier);
}
function liftWalkClear(point){
  return !structures.blocked(point.x,point.z,terrain.surface(point.x,point.z),false,.14)&&
    !(treePositions.nearby?.(point.x,point.z)||[]).some(tree=>Math.hypot(tree.x-point.x,tree.z-point.z)<(tree.trunkRadius||.25)+.5);
}
function boardLift(){
  if(patrol&&(mode==='running'||patrol.outcome==='caught'))return;
  const target=boardingTarget();if(!target||!['running','finished'].includes(mode)||skier.speed>3.5||skier.airborne||skier.crashRemaining){toast('请在下站登乘区停稳后乘车');return;}
  const destination=target.destination??{spawn:target.upper.service};
  const start={...skier,y:athlete.position.y};
  if(!liftJourney.begin(target.lower,target.upper,destination,start,liftWalkClear)){
    const entry=stationPoint(target.lower,-11,17);
    if(mode!=='finished'||!liftJourney.begin(target.lower,target.upper,destination,{...entry,y:yAt(entry.x,entry.z),heading:target.lower.heading},liftWalkClear)){
      const message='当前位置无法进入排队区，可重开或选择线路。';
      if(mode==='finished')$('lift-route-note').textContent=message;
      else toast(message);
      return;
    }
  }
  for(const d of document.querySelectorAll('dialog[open]'))d.close();
  view='follow';lookYaw=lookPitch=lookDistance=0;crestCamera=0;liftClockRate=1;mode='lift';keys.clear();skier.vx=skier.vz=skier.speed=0;snowEffects.breakTrail();powder.breakTrail();toast('请在栏杆内候车 · 椅子靠站后自动上车');
}
function updateLift(dt){
  if(mode!=='lift'||!liftJourney.active)return;const frame=liftJourney.update(dt,resortUpdate.allCarriers||[],(x,z)=>powder.surface(x,z));
  if(frame){skier.x=frame.x;skier.z=frame.z;skier.heading=frame.heading;skier.vx=skier.vz=skier.speed=0;}
  if(liftJourney.phase==='complete'){
    const id=liftJourney.route.id;
    if(id){selectRoute(id);startRun(false);toast('已到上站 · 从缓坡继续下一趟');}
    else{goIntro();toast('已到上站 · 请选择下一条雪道');}
  }
}
function updateAthlete(dt){
  for(const arm of athlete.userData.arms)arm.pole.visible=arm.basket.visible=!liftView();
  if(liftView()&&liftJourney.frame){const f=liftJourney.frame;athlete.position.set(f.x,f.y,f.z);athlete.rotation.set(0,f.heading,0);updateAthletePose(athlete,{pedestrian:true,sitAmount:f.sit,ridePose:f.sit,walkAmount:f.stride,walkPhase:f.walkPhase,holding:'ride',speed:0},dt,yAt);return;}
  const g=terrain.gradient(skier.x,skier.z),heading=skier.heading+(skier.airborne?skier.trickYaw||0:0),fx=Math.sin(heading),fz=Math.cos(heading);
  skier.downhillHeading=Math.hypot(g.x,g.z)>.08?Math.atan2(-g.x,-g.z):skier.heading;
  athlete.position.set(skier.x,skier.airborne?skier.airY-1200-.07:yAt(skier.x,skier.z)-.07,skier.z);
  groundNormal.set(skier.airborne?0:-g.x,1,skier.airborne?0:-g.z).normalize();skiForward.set(fx,skier.airborne?0:g.x*fx+g.z*fz,fz).normalize();skiRight.crossVectors(groundNormal,skiForward).normalize();
  skiBasis.makeBasis(skiRight,groundNormal,skiForward);athlete.quaternion.setFromRotationMatrix(skiBasis);
  const fall=fallAnimation(skier.crashRemaining,skier.crashDuration||1.15);skier.fallAmount=fall.amount;skier.fallBrace=fall.brace;skier.fallCrouch=fall.crouch;skier.fallImpact=fall.impact;skier.fallPhase=fall.phase;
  if(skier.bodyMotion){
    rotateTrunk(skier.bodyMotion,heading,skier.crashSide||1,fall.amount,Math.min(dt,.08));
    athlete.rotateZ(skier.bodyMotion.roll);
    athlete.rotateX(skier.bodyMotion.pitch);
  }
  skier.kickPose=skier.airborne||skier.crashRemaining?null:kick.pose;
  updateAthletePose(athlete,skier,mode==='running'?dt:0,yAt);
  simulateLimbs(athlete,skier.bodyMotion,yAt,dt,fall.amount*(1-fall.brace*.75));
  releaseGear(athlete,skier.bodyMotion,yAt,dt,skier.crashRemaining);
}

function updateCamera(dt,snap=false){
  const p=athlete.position;
  if(!lookDrag&&mode==='running'){lookIdle+=dt;const recovered=recoverLook(lookYaw,lookPitch,lookIdle,dt,challengeMode!=='baby');lookYaw=recovered.yaw;lookPitch=recovered.pitch;}
  if(liftView()){
    const orbit=liftOrbit(p,skier.heading,lookYaw,lookPitch,lookDistance);
    targetCamera.copy(orbit.eye);
    lookTarget.copy(orbit.target);
  }else if(sceneryView){
    if(droneMode==='free'){
      const key=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
      flyDrone(drone,{forward:key('KeyW','KeyS')+key('ArrowUp','ArrowDown'),right:key('KeyD','KeyA')+key('ArrowRight','ArrowLeft'),up:key('KeyE','KeyQ'),fast:keys.has('ShiftLeft')||keys.has('ShiftRight')},scene.userData.droneTerrain||terrain,dt);
      camera.position.set(drone.x,drone.y,drone.z);camera.lookAt(drone.x+Math.sin(drone.yaw)*Math.cos(drone.pitch)*100,drone.y+Math.sin(drone.pitch)*100,drone.z+Math.cos(drone.yaw)*Math.cos(drone.pitch)*100);displayLook.copy(camera.position);camera.fov=isVirtual?67:58;camera.updateProjectionMatrix();return;
    }
    const heading=skier.speed>1?Math.atan2(skier.vx,skier.vz):skier.heading,angle=heading+lookYaw,distance=clamp(48+lookDistance*3,22,90);
    targetCamera.set(p.x-Math.sin(angle)*distance,p.y+clamp(28+lookPitch*45,10,65),p.z-Math.cos(angle)*distance);targetCamera.y=Math.max(targetCamera.y,yAt(targetCamera.x,targetCamera.z)+8);lookTarget.copy(p);lookTarget.y+=1;
    if(isVirtual){
      lookTarget.x+=Math.sin(angle)*36;lookTarget.z+=Math.cos(angle)*36;
      lookTarget.y+=17+lookPitch*30;
    }
  }else if(mode==='intro'){
    // View from the valley back toward the ridge. The panel occupies the left third.
    const mid=route.points[Math.floor(route.points.length/2)];
    if(isVirtual){
      const elevation=yAt(mid.x,mid.z);
      targetCamera.set(mid.x-600,elevation+450,mid.z-1450);
      lookTarget.set(mid.x+850,elevation+510,mid.z+8000);
    }else{
      targetCamera.set(mid.x+780,yAt(mid.x,mid.z)+670,mid.z+680);
      lookTarget.set(mid.x-120,yAt(mid.x,mid.z)+40,mid.z-100);
    }
  }else if(view==='overview'){
    const start=route.points[0],goal=route.points.at(-1),station=Math.hypot(p.x-start.x,p.z-start.z)<150?start:Math.hypot(p.x-goal.x,p.z-goal.z)<150?goal:null;
    if(station){targetCamera.set(station.x+75,yAt(station.x,station.z)+52,station.z+75);lookTarget.set(station.x,yAt(station.x,station.z)+3,station.z);}else{targetCamera.set(p.x+180,p.y+460,p.z+280);lookTarget.copy(p);}
  }else{
    const velocityHeading=skier.speed>2?Math.atan2(skier.vx,skier.vz):skier.heading;
    const skidAngle=Math.atan2(Math.sin(velocityHeading-skier.heading),Math.cos(velocityHeading-skier.heading));
    const desiredHeading=skier.airborne||Math.cos(skidAngle)<0?velocityHeading:skier.heading+skidAngle*.40;
    if(cameraHeading===null||snap)cameraHeading=desiredHeading;
    cameraHeading+=Math.atan2(Math.sin(desiredHeading-cameraHeading),Math.cos(desiredHeading-cameraHeading))*(snap?1:1-Math.exp(-dt*5));
    forward.set(Math.sin(cameraHeading+lookYaw),0,Math.cos(cameraHeading+lookYaw));
    const close=closeFollow&&mode!=='equipment',followDistance=close?(crystalPreview?4.8:6):10.5;
    const closeZoom=clamp((-lookDistance-3)/5.5,0,1);
    targetCamera.copy(p).addScaledVector(forward,-Math.max(2,followDistance+Math.min(skier.speed*.12,close?1.9:4.5)*(1-closeZoom)+lookDistance));
    targetCamera.y+=(close?(crystalPreview?2.35:2.8):4.5)+Math.min(0,lookDistance)*.32-skier.tuck*.55;
    targetCamera.y=Math.max(targetCamera.y,yAt(targetCamera.x,targetCamera.z)+(close?1.85:3)-closeZoom*(close?.55:1.8));
    lookTarget.copy(p).addScaledVector(forward,(8+Math.min(skier.speed*.20,5))*clamp((10.5+lookDistance)/10.5,.18,1.5)*(1-closeZoom));lookTarget.y+=1.8-closeZoom*.7+lookPitch*(20-closeZoom*16);
    const allowed=mode==='running'&&!skier.airborne&&Math.abs(Math.atan2(Math.sin(lookYaw),Math.cos(lookYaw)))<.55&&closeZoom<.65;
    const crest=allowed||crestCamera>.02?crestView(terrain,skier,velocityHeading):null;
    const crestTarget=allowed?crest.factor:0;
    crestCamera+=(crestTarget-crestCamera)*(snap?1:1-Math.exp(-dt*(crestTarget>crestCamera?5:2.2)));
    targetCamera.addScaledVector(forward,-crestCamera*3);targetCamera.y+=crestCamera*5.5;
    if(crest){
      const aheadX=p.x+Math.sin(velocityHeading)*crest.ahead,aheadZ=p.z+Math.cos(velocityHeading)*crest.ahead;
      lookTarget.lerp(new THREE.Vector3(aheadX,crest.ground-baseElevation+2+lookPitch*20,aheadZ),crestCamera*.85);
    }
    if(crestCamera>.02)targetCamera.y=Math.max(targetCamera.y,clearCameraSight(terrain,targetCamera,lookTarget));

  }
  const a=snap?1:1-Math.exp(-dt*(mode==='intro'?2:7));
  if(!snap&&!sceneryView&&mode!=='intro'&&view==='follow'){
    // Follow an orbit arc: a straight lerp can pass through the skier on a close 180-degree drag.
    const ox=camera.position.x-p.x,oz=camera.position.z-p.z,tx=targetCamera.x-p.x,tz=targetCamera.z-p.z;
    const oldAngle=Math.atan2(ox,oz),targetAngle=Math.atan2(tx,tz),angle=oldAngle+Math.atan2(Math.sin(targetAngle-oldAngle),Math.cos(targetAngle-oldAngle))*a;
    const radius=Math.max(1.6,THREE.MathUtils.lerp(Math.hypot(ox,oz),Math.hypot(tx,tz),a));
    camera.position.set(p.x+Math.sin(angle)*radius,THREE.MathUtils.lerp(camera.position.y,targetCamera.y,a),p.z+Math.cos(angle)*radius);
    const close=closeFollow&&mode!=='equipment';
    camera.position.y=Math.max(camera.position.y,yAt(camera.position.x,camera.position.z)+(close?1.85:3)-clamp((-lookDistance-3)/5.5,0,1)*(close?.55:1.8));
  }else camera.position.lerp(targetCamera,a);
  displayLook.lerp(lookTarget,a);
  if(!liftView()&&crestCamera>.05&&!sceneryView&&view==='follow'&&mode!=='intro')camera.position.y=Math.max(camera.position.y,clearCameraSight(terrain,camera.position,displayLook));camera.lookAt(displayLook);if(!liftView()&&!sceneryView&&mode!=='intro'&&view==='follow')camera.rotateZ(crystalPreview?-skier.edgeRoll*.048:-skier.turn*skier.edge*.022);
  const panorama=isVirtual&&(sceneryView||mode==='intro');
  const baseFov=panorama?68:isVirtual&&view==='follow'&&mode!=='equipment'?62:58;
  const fov=baseFov+(mode==='intro'||sceneryView?0:Math.min(skier.speed*.28,11)+skier.tuck*2);
  camera.fov=THREE.MathUtils.lerp(camera.fov,fov,a);camera.updateProjectionMatrix();
}

const mapBounds={minX:-2300,maxX:1300,minZ:-850,maxZ:1850};
function createMapBackground(){
  mapBackground=document.createElement('canvas');mapBackground.width=560;mapBackground.height=420;
  const {width,height}=mapBackground,ctx=mapBackground.getContext('2d'),im=ctx.createImageData(width,height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const wx=mapBounds.minX+x/width*(mapBounds.maxX-mapBounds.minX);
    const wz=mapBounds.minZ+y/height*(mapBounds.maxZ-mapBounds.minZ);
    const e=terrain.sample(wx,wz),g=terrain.gradient(wx,wz);
    const light=clamp(.7+(g.x-g.z)*.18,.2,1),contour=(e%40)<3;
    const i=(y*width+x)*4;
    im.data[i]=contour?147:176+light*49;im.data[i+1]=contour?166:190+light*40;im.data[i+2]=contour?154:173+light*43;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);
}
function fitMapToRoute(){
  const xs=route.points.map(p=>p.x),zs=route.points.map(p=>p.z);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minZ=Math.min(...zs),maxZ=Math.max(...zs);
  const width=Math.max(1500,maxX-minX+850,(maxZ-minZ+850)*4/3),height=width*.75;
  const cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  Object.assign(mapBounds,{minX:cx-width/2,maxX:cx+width/2,minZ:cz-height/2,maxZ:cz+height/2});
}
function drawMap(){
  if(!skier||!mapBackground||mode==='intro'||!mapOpen)return;
  const canvas=$('minimap'),ctx=canvas.getContext('2d'),{width,height}=canvas;
  const local=mode!=='intro'&&mapFollowsCamera;
  const center=local?(mode==='drone'?camera.position:skier):{
    x:(mapBounds.minX+mapBounds.maxX)/2,z:(mapBounds.minZ+mapBounds.maxZ)/2,
  };
  const heading=local?Math.atan2(camera.getWorldDirection(mapForward).x,mapForward.z):Math.PI;
  const projection=mapProjection(width,height,center,heading,local?(patrol?670:510):mapBounds.maxX-mapBounds.minX);
  const {scale,cos,sin,point}=projection;
  const aerial=mapLayer==='aerial'&&aerialImage?.complete&&aerialImage.naturalWidth;
  ctx.fillStyle=aerial?'#405651':'#dce7d8';ctx.fillRect(0,0,width,height);
  ctx.save();
  ctx.translate(width/2,height/2);
  ctx.transform(-cos*scale,-sin*scale,sin*scale,-cos*scale,0,0);
  ctx.translate(-center.x,-center.z);
  ctx.drawImage(mapBackground,mapBounds.minX,mapBounds.minZ,mapBounds.maxX-mapBounds.minX,mapBounds.maxZ-mapBounds.minZ);
  if(aerial)ctx.drawImage(aerialImage,aerialBounds.minX,aerialBounds.minZ,aerialBounds.maxX-aerialBounds.minX,aerialBounds.maxZ-aerialBounds.minZ);
  ctx.restore();

  function line(points,color,size,dash=[]){
    ctx.beginPath();
    points.forEach((p,i)=>{const m=point(p);if(i&&!p.break)ctx.lineTo(m.x,m.y);else ctx.moveTo(m.x,m.y);});
    ctx.strokeStyle=color;ctx.lineWidth=size;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);
  }
  if(valleyFeatures){
    line(valleyFeatures.river,'#458b9c',2.7);
    line(valleyFeatures.road,'#827868',1.3);
  }
  for(const other of routes)if(other!==route&&(isVirtual||!other.patrolOnly))line(other.points,aerial?'#9ebdcc':'#94ac8b',1.4,[4,4]);
  line(route.points,aerial?'#ddfaab':'#2e5847',4);
  for(const branch of route.branches??[])line(branch.points,branch.kind==='shortcut'?'#309c92':'#cc8e34',2,[4,4]);
  if(ghostEnabled&&bestGhostLine)line(bestGhostLine,'#53b8d2',1.5,[3,4]);
  if(trailPoints.length>1)line(trailPoints,'#d57f4d',2);
  function dot(p,color,r,text){
    const m=point(p);
    if(m.x<0||m.x>width||m.y<0||m.y>height)return;
    ctx.beginPath();ctx.arc(m.x,m.y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
    ctx.strokeStyle='#f5f8f0';ctx.lineWidth=1.2;ctx.stroke();
    if(text){ctx.fillStyle='#fff';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText(text,m.x,m.y+3.5);}
  }
  if(replayPoint)dot(replayPoint,'#59c9eb',4);
  if(valleyFeatures)for(const lodge of valleyFeatures.lodges)dot(lodge,'#8b6446',2.7);
  dot(route.points[0],'#315b4b',8,'S');
  dot(route.points.at(-1),'#996027',8,'F');
  if(patrol){
    for(const p of patrol.pickups){
      if(p.taken)continue;
      const marker=p.type==='medkit'?MEDKIT:p.type==='supply'?SUPPLY:PATROL_ITEMS[p.type];
      dot(p,marker.color,p.type==='medkit'?6:4.5,p.type==='medkit'?'+':p.type==='supply'?'◇':null);
    }
    for(const trap of patrol.traps)dot(trap,PATROL_ITEMS.banana.color,4);
    for(const ally of patrol.allies)if(ally.until>patrol.time)dot(ally,PATROL_ITEMS.crew.color,4.5);
    for(const agent of patrol.agents)if(!agent.launch&&agent.health!==0)
      dot(agent,agent.guardUntil>patrol.time?'#83dcff':PURSUER_ROLES[agent.role]?.color??'#b4213a',5.4);
    if(patrol.intercept)dot(patrol.intercept.point,'#da84ee',8,'!');
    const bomb=patrol.bombs.at(-1);
    if(bomb)dot(bomb.end,'#ffbe67',5,'×');
  }
  const m=point(skier),front=point({x:skier.x+Math.sin(skier.heading)*10,z:skier.z+Math.cos(skier.heading)*10});
  ctx.save();
  ctx.translate(m.x,m.y);ctx.rotate(Math.atan2(front.x-m.x,m.y-front.y));
  ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(-7,6);ctx.lineTo(0,3);ctx.lineTo(7,6);ctx.closePath();
  ctx.fillStyle='#c34d27';ctx.strokeStyle='#fff8e9';ctx.lineWidth=1.7;ctx.fill();ctx.stroke();ctx.restore();
  const north=point({x:center.x,z:center.z-20});
  ctx.save();ctx.translate(width-23,23);ctx.rotate(Math.atan2(north.x-width/2,height/2-north.y));
  ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(-5,6);ctx.lineTo(0,3);ctx.lineTo(5,6);ctx.closePath();ctx.fillStyle='#173e36';ctx.strokeStyle='#fff';ctx.stroke();ctx.fill();ctx.restore();
  ctx.fillStyle='#173e36';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText('N',width-23,44);
  if(local){
    const length=100*scale;
    ctx.fillStyle='#173e36';ctx.fillRect(12,height-14,length,2);
    ctx.textAlign='left';ctx.fillText('100 m',12,height-19);
  }
}

function updateUI(){
  const feedback=$('chase-feedback');
  feedback.hidden=!patrol||mode!=='running';
  if(!feedback.hidden){
    feedback.style.setProperty('--damage',Math.max(0,(damageEffect-elapsed)/.34).toFixed(2));
    feedback.style.setProperty('--heal',Math.max(0,(healEffect-elapsed)/.65).toFixed(2));
  }
  $('speed').textContent=Math.round(skier.speed*3.6);
  $('challenge-status').textContent=challengeMode==='baby'?'自动赏景 · 拖动环视 · 按住空格或「停下」刹车':patrol?'':challenge?.label||'';
  $('challenge-status').hidden=Boolean(patrol)||liftView()||challengeMode==='free';
  $('patrol-hud').hidden=!patrol;
  const remaining=patrol?.captureRemaining;
  $('capture-clock').hidden=mode!=='running'||!(remaining>0)||Boolean(patrol?.outcome);
  if(remaining>0){
    const seconds=Math.ceil(remaining);
    if($('capture-number').textContent!==String(seconds))$('capture-number').textContent=String(seconds);
    $('capture-clock').style.setProperty('--capture-angle',`${patrol.health/MAX_HEALTH}turn`);
  }
  const cooldown=kick.cooldown;
  for(const id of ['patrol-kick','touch-kick']){
    $(id).disabled=!kick.ready||mode!=='running';
    const label=id==='touch-kick'?'踢开':'踢开 · K';
    $(id).textContent=cooldown>0?`踢开 · ${cooldown.toFixed(1)}s`
      :kick.charge>0?`${label} · ${kick.charge}/3`:label;
    $(id).hidden=challengeMode==='baby'||mode!=='running'||(!patrol&&!gear.npcs);
  }
  if(patrol){
    $('patrol-health').value=patrol.health;
    $('patrol-health').classList.toggle('low',patrol.health<=25);
    $('patrol-health-value').textContent=`${Math.ceil(patrol.health)}/${MAX_HEALTH}`;
    $('wanted-stars').textContent='★'.repeat(patrol.stars)+'☆'.repeat(5-patrol.stars);
    $('wanted-stars').setAttribute('aria-label',`追逐热度 ${patrol.stars} 星`);
    $('patrol-threat').textContent=patrol.outcome==='caught'?'已被雪友追上'
      : remaining!==null&&remaining>0?'正在掉血'
      : patrol.outcome==='escaped'?'已到达终点'
      : patrol.health<=25?'生命偏低'
      : patrol.agents.some(agent=>!agent.launch&&agent.health!==0)?'追赶中'
      : patrol.stars?'雪友赶来中':'安全';
    camera.getWorldDirection(mapForward);
    const threat=chaseDirection(skier,patrol.agents,Math.atan2(mapForward.x,mapForward.z),patrol.time);
    const dash=patrol.dash;
    const warning=patrol.intercept;
    $('chase-counter').hidden=(!dash&&!warning)||mode!=='running';
    if(warning)$('chase-counter').textContent=`绕行手即将从${warning.branch.name}切入 · ${Math.max(0,warning.at-patrol.time).toFixed(1)}s`;
    else if(dash){
      const cut=dash.kind==='cut',remaining=Math.max(0,dash.at-patrol.time);
      const skill=PURSUER_SKILLS[dash.kind];
      $('chase-counter').textContent=remaining>0?`${skill?.warning??(cut?'横切手即将封线':dash.agent.mount==='snowmobile'?'雪地摩托即将冲刺':'雪友即将冲刺')} · ${remaining.toFixed(1)}s`
        :skill?.active??(cut?'横切手正在切入':dash.agent.mount==='snowmobile'?'雪地摩托冲刺中':'雪友冲刺中');
    }
    $('chase-direction').hidden=!threat||mode!=='running';
    if(threat){
      $('chase-direction-label').textContent=`${PURSUER_ROLES[threat.role]?.name??'雪友'} · ${threat.label} ${threat.distance} m`;
      $('chase-arrow').style.transform=`rotate(${threat.angle}rad)`;
    }
    const branch=route.branches?.find(b=>(b.kind==='shortcut'||b.medkit&&!b.medkit.taken)&&
      patrol.furthest>=b.lo-120&&patrol.furthest<b.lo+65);
    $('chase-branch').hidden=!branch||mode!=='running';
    if(branch)$('chase-branch').textContent=branch.kind==='shortcut'?`青色虚线 · ${branch.name}`:
      `橙色虚线 · ${branch.name} · 血包`;
    const objective=patrol.goal?.config;
    $('chase-goal').hidden=!objective;
    if(objective){
      const {value,target,complete}=patrol.goal.status(patrol);
      $('chase-goal').textContent=`${objective.label} · ${value}/${target} · ${complete?'达成，完赛领取':`+${objective.coins} 金币`}`;
    }
    const active=Object.values(patrol.effects).map(effect=>`${PATROL_ITEMS[effect.type].name} ${Math.max(0,effect.until-patrol.time).toFixed(1)}s`);
    if(patrol.traction<1)active.push('冰面打滑');
    if(patrol.snowSlowUntil>patrol.time)active.push('雪团减速');
    if(skier.airborne&&skier.gliderRemaining>0)active.push(`浮空翼 ${skier.gliderRemaining.toFixed(1)}s`);
    if(patrol.allies.length)active.push(`援手 ×${patrol.allies.length}`);
    $('patrol-effect').hidden=!active.length;
    $('patrol-effect').textContent=active.join(' · ');
    const stacks=patrol.stacks;
    for(const button of $('patrol-items').children){
      const slot=Number(button.dataset.slot),stack=stacks[slot];
      const item=PATROL_ITEMS[stack?.type];
      const labelText=item?`${item.name} ×${stack.count}`:'空';
      if(button.lastElementChild.textContent!==labelText)button.lastElementChild.textContent=labelText;
      button.style.setProperty('--item-color',item?.color??'transparent');
      button.disabled=!item||mode!=='running'||Boolean(skier.crashRemaining);
      const label=`${slot+1} · ${item?labelText:'空槽'}`;
      button.setAttribute('aria-label',label);
      const rank=item?upgradeRank(patrol.itemUpgrades,stack.type):0;
      const upgrade=rank?` · 强化 ${rank} 级：${describeUpgrade(stack.type,rank)}`:'';
      button.title=item?`${label} · ${item.description}${upgrade}`:label;
    }
  }
  const boarding=mode==='running'&&!patrol&&boardingTarget()&&skier.speed<3.5;$('board-lift').hidden=!boarding;$('lift-controls').hidden=!liftView();
  $('lift-status').textContent=({queue:'前往候车位置',approaching:'按指引进入上车位',waiting:'候车 · 请勿越过栏杆',boarding:liftJourney.transferAge?'正在上车':'载具正在靠站 · 请在标线等候',riding:'乘缆车上山 · 拖动环视',dismounting:'到站 · 起身下车',unloading:'正在滑离下车区'})[liftJourney.phase]||'';
  if($('session-details').open){
    $('altitude').textContent=Math.round(skier.airborne?skier.airY:terrain.sample(skier.x,skier.z));
    const g=terrain.gradient(skier.x,skier.z);$('slope').textContent=Math.round(Math.atan(Math.hypot(g.x,g.z))*180/Math.PI);
    $('timer').textContent=clockFormat(elapsed);$('distance').textContent=`${Math.round(totalDistance)} m`;
    $('stance').textContent=skier.crashRemaining>0?(skier.crashReason==='traffic'?'碰撞倒地':skier.crashReason==='tree'?'撞到树干':skier.crashReason==='structure'?'撞到设施':skier.landingFailure?.reason==='impact'?'落地冲击过大':'落地失衡'):skier.airborne?`腾空${skier.grab>.3?' · 抓板':''}`:skier.poling>.2?'双杖蹬撑':skier.edge>.5&&skier.speed<.35?'立刃停稳':skier.edge>.5?`${skier.slip>.5||skier.edgeBrake?'横板搓雪':'加强立刃'} · ${Math.round(skier.edgeAngle*180/Math.PI)}°`:skier.tuck>.5?'收身 · 低风阻':skier.slip>1.5?'侧滑控速':Math.abs(skier.turn)>.15?'沿弧转弯':'直滑';
    $('freestyle').textContent=`特技 ${skier.freestyleScore||0} 分${skier.airborne?' · '+Math.max(0,skier.airY-terrain.surface(skier.x,skier.z)).toFixed(1)+' m 腾空':''}${skier.switchStance?' · Switch':''}${skier.collisionCount?' · 碰撞 '+skier.collisionCount+' 次':''}`;
    $('performance').textContent=`${Math.round(1/frameTime)} FPS`;$('performance').title=`近180帧：P95 ${frameP95.toFixed(1)} ms · 最大 ${frameMax.toFixed(1)} ms · 超25ms ${slowFrames}帧 · CPU雪友 ${(traffic?.lastPoseMs||0).toFixed(2)} ms · CPU粉雪 ${powderMs.toFixed(2)} ms · 物理 ${physicsMs.toFixed(2)} ms · 渲染 ${renderScale.toFixed(2)}×`;
  }
  const n=nearestOnRoute(skier,route.points);$('progress').style.width=`${clamp(n.progress/n.total*100,0,100)}%`;
  if(mode==='running'){
    if(n.distance<45){
      ghostRun?.advance(n.progress,route.length);
      const landmark=route.landmarks?.[nextLandmark];
      if(landmark&&n.progress>=landmark.marker){
        nextLandmark++;
        if(n.progress<landmark.marker+100)toast(landmark.name);
      }
    }
    ghostRun?.sample(elapsed,skier.x,skier.airborne?skier.airY-baseElevation:yAt(skier.x,skier.z),skier.z);
    if(n.distance>150&&$('session-details').open) $('distance').textContent+=' · 偏离线路';
    const prev=trailPoints.at(-1);
    if(!prev||Math.hypot(prev.x-skier.x,prev.z-skier.z)>3){
      if(trailPoints.length>=6000)trailPoints.shift();
      trailPoints.push({x:skier.x,y:yAt(skier.x,skier.z)+.35,z:skier.z});
    }
  }
}

function setRenderScale(scale){
  if(scale===renderScale)return;
  renderScale=scale;
  renderer.setPixelRatio(scale);
  speedRenderer?.setPixelRatio(scale);
}

let touchFlying=false;
function animate(time){
  requestAnimationFrame(animate);const rawDt=(time-lastTime)/1000||0,dt=Math.min(rawDt,.1)*(import.meta.env.DEV&&qaSlow?.25:1);lastTime=time;
  demoCapture?.beforeFrame(time);
  const touchActive=(mode==='running'||mode==='drone')&&!document.querySelector('dialog[open]');
  $('touch').classList.toggle('active',touchActive);$('touch').dataset.controlMode=mode==='drone'?'drone':'ski';
  const playing=!['intro','help','equipment'].includes(mode);
  document.body.classList.toggle('playing',playing);
  $('mobile-map').hidden=!playing;
  if(touchActive){
    for(const b of $('touch').querySelectorAll('[data-key]')){
      const pressed=keys.has(b.dataset.key),state=String(pressed);
      if(b.getAttribute('aria-pressed')!==state){
        b.classList.toggle('pressed',pressed);
        b.setAttribute('aria-pressed',state);
      }
    }
  }

  if(['running','inspection','intro','scenery'].includes(mode)){frameSamples.push(rawDt*1000);if(frameSamples.length>180)frameSamples.shift();}else frameSamples=[];
  qualityClock+=dt;
  if(qualityClock>=3&&frameSamples.length>=65){
    qualityClock=0;
    const sorted=[...frameSamples].sort((a,b)=>a-b);
    frameP95=sorted[Math.floor(sorted.length*.95)];
    frameMax=sorted.at(-1);
    slowFrames=sorted.filter(x=>x>25).length;
    if(qualityMode==='auto')setRenderScale(adaptQuality(renderScale,renderCeiling(qualityMode),frameP95));
    frameSamples=[];
  }
  frameTime=frameTime*.94+Math.max(Math.min(rawDt,.1),.001)*.06;const physicsStart=performance.now();
  if(mode==='running'){
    if(patrol){
      camera.updateMatrixWorld();
      patrolView.setFromProjectionMatrix(patrolProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    accumulator+=dt;
    while(accumulator>=fixedStep){if(mode==='running')updatePhysics(fixedStep);accumulator-=fixedStep;}
  }else accumulator=0;
  physicsMs=physicsMs*.9+(performance.now()-physicsStart)*.1;
  const worldActive=['running','lift','drone','inspection','finished'].includes(mode);
  const storm=worldActive&&isCrystal?dt*weather.state.snow:0;
  if(storm){powder.cover(storm);snowEffects.cover(storm);}
  const trackObserver=mode==='drone'?camera.position:skier;
  const crowdTracks=isCrystal&&gear.npcs&&worldActive&&traffic
    ?snowEffects.recordCrowd(dt,traffic.states,trackObserver):undefined;
  const powderStart=performance.now();
  powder.update(skier,mode==='running'&&!skier.airborne&&!skier.crashRemaining,snow,crowdTracks);
  powderMs=performance.now()-powderStart;
  if(mode!=='paused'){
    stationClock+=dt;
    const rate=mode==='lift'?liftJourney.clockRate():1;
    liftClockRate+=(rate-liftClockRate)*(1-Math.exp(-dt*8));
    liftClock+=dt*liftClockRate;
    resortUpdate(liftClock);
    updateLift(dt);
  }
  if(mode==='lift'){
    const pitchInput=Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown'));
    lookPitch=clamp(lookPitch+pitchInput*dt*.8,-.45,.65);
  }
  if(mode==='lift'||(isCrystal&&['drone','inspection','finished'].includes(mode))){
    traffic?.step(dt,{x:1e9,z:1e9},gear.npcs,(x,z)=>treePositions.nearby?.(x,z)||[]);
  }
  patrolScene?.update(mode==='paused'?0:dt,Boolean(patrol)&&['running','paused','drone','inspection','finished','help'].includes(mode),skier);
  if(mode!=='paused')updateAthlete(dt);
  const replay=ghostEnabled&&mode==='running'?bestGhost:null;
  replayPoint=replaySkier?.update(replay,elapsed,dt,skier,yAt,terrain.gradient);
  updateCamera(dt);snowEffects.update(dt,skier,mode==='running',snow,athlete.userData.poleContact,Boolean(patrol?.effects.boost));snowEffects.mesh.material.opacity=snow==='soft'?.29:.65;liftPassengers?.update(liftClock,camera,gear.npcs);stationLife?.update(stationClock,skier,resortUpdate.allCarriers,gear.npcs,mode==='paused'?0:dt);stationAudio?.update(scene.userData.liftTerminals||[],mode==='drone'?camera.position:skier,soundOn&&worldActive,time/1000,liftJourney.phase==='boarding');
  if(arrivalZone){arrivalZone.visible=mode==='running';arrivalZone.children[0].material.opacity=.55+.15*Math.sin(time*.002);}
  if(mode!=='paused')traffic?.update(0,skier,worldActive&&(isCrystal||mode!=='finished'),gear.npcs,camera,dt);
  if(crowdVoices){
    const enabled=soundOn&&worldActive;
    if(enabled){
      voiceRight.set(1,0,0).applyQuaternion(camera.quaternion);
      voiceListener.copy(mode==='drone'?camera.position:athlete.position);
      if(mode!=='drone')voiceListener.y+=1.65;
    }
    const boarding=enabled&&liftJourney.phase==='boarding'?liftJourney.lower:null;
    crowdVoices.update({enabled,time:time/1000,listener:voiceListener,right:voiceRight,
      traffic:gear.npcs?traffic:null,stationLife:gear.npcs?stationLife:null,
      boarding:boarding&&{id:`boarding-${boarding.id}`,point:{x:boarding.x,y:yAt(boarding.x,boarding.z)+2,z:boarding.z}}});
  }
  updateSlopeExperience(dt,worldActive);
  weather.update(mode==='paused'?0:dt,camera,athlete.position,worldActive||mode==='paused'?slopeConditions:undefined);
  updateFirs?.(camera.position);
  snowEffects.sprayMaterial.color.copy(weather.state.cloud).lerp(weather.state.sun,.2);
  uiClock+=dt;if(uiClock>.1){updateUI();uiClock=0;}
  if(!patrol||mode!=='running'||elapsed>=hitUntil)$('chase-hit').hidden=true;
  if(mapOpen&&['running','drone','lift','inspection'].includes(mode)){
    mapClock+=dt;
    const interval=1/(touchDevice?15:24);
    if(mapClock>=interval){drawMap();mapClock%=interval;}
  }
  if(Boolean(skier.airborne)!==touchFlying){
    touchFlying=Boolean(skier.airborne);
    $('touch-tricks').hidden=!touchFlying;
  }
  if(noiseGain)noiseGain.gain.setTargetAtTime(soundOn&&mode==='running'?.006+Math.min(skier.speed/42,1)*.065:0,audio.currentTime,.15);
  speedRenderer.render(skier.speed,mode==='running'&&view==='follow');
  demoCapture?.afterFrame(time);
}

function updateSlopeExperience(dt, active){
  if(!isCrystal)return;
  const listener=mode==='drone'?camera.position:skier;
  slopeSampleTime-=dt;
  if(active&&slopeSampleTime<=0){
    slopeSampleTime=.2;
    slopeTarget=sampleSlopeConditions(terrain,route,listener,(x,z)=>treePositions.nearby?.(x,z)||[],weather.state);
    const section=route.id==='lucky-shot'?nearestOnRoute(listener,route.points):null;
    slopeTarget.pisteShade=section&&section.distance<35?luckyShade(section.progress):0;
    slopeConditions??={...slopeTarget};
    localStation=null;
    for(const station of scene.userData.liftTerminals||[]){
      const distance=Math.hypot(station.x-listener.x,station.z-listener.z);
      if(distance<65&&(!localStation||distance<localStation.distance))localStation={...station,distance};
    }
    localChair=localStation?chairAtStation(localStation,resortUpdate.allCarriers)?.carrier:null;
  }
  if(active&&slopeTarget){
    const blend=1-Math.exp(-dt*2);
    for(const key of ['shelter','shade','basin','exposure','pisteShade'])slopeConditions[key]+=(slopeTarget[key]-slopeConditions[key])*blend;
  }
  const inStation=localStation?clamp(1-localStation.distance/55,0,1):0;
  soundtrack.mix(active&&soundOn?inStation:0,dt);
  slopeAudio?.update({
    enabled:active&&soundOn,skier,grounded:mode==='running'&&!skier.airborne&&!skier.crashRemaining,
    snow,conditions:slopeConditions,camera,states:gear.npcs?(traffic?.states||[]):[],
    wind:weather.state.wind,station:localStation,carrier:localChair,poleContact:athlete.userData.poleContact,
  });
}

function enableAudio(){
  if(!audio){
    audio=new AudioContext();stationAudio=new StationAudio(audio);
    crowdVoices=new CrowdVoices(audio,import.meta.env.BASE_URL);
    crowdVoices.preload();
    if(isCrystal)slopeAudio=new SlopeAudio(audio);
    else {
      const buffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate),samples=buffer.getChannelData(0),rng=random(89);
      for(let i=0;i<samples.length;i++)samples[i]=(rng()*2-1);
      const noise=audio.createBufferSource();noise.buffer=buffer;noise.loop=true;
      const filter=audio.createBiquadFilter();filter.type='lowpass';filter.frequency.value=900;
      noiseGain=audio.createGain();noiseGain.gain.value=0;noise.connect(filter).connect(noiseGain).connect(audio.destination);noise.start();
    }
  }
  audio.resume().catch(()=>toast('浏览器暂时无法播放环境音'));
}

function syncGearForm(){for(const k of ['jacket','pants','helmet','skis','board'])$(`gear-${k}`).value=gear[k];$('gear-npcs').checked=gear.npcs;}
function updateGear(){for(const k of ['jacket','pants','helmet','skis','board'])gear[k]=$(`gear-${k}`).value;gear.npcs=$('gear-npcs').checked;applyGear(athlete,gear);if(skier)skier.skiSidecut=SKI_PROFILES[gear.board].sidecut;saveGear(gear);weather?.prepareMaterials();}
function closeGear(){if(!$('gear-dialog').open)return;$('gear-dialog').close();mode=gearFrom;({view,lookYaw,lookPitch,lookDistance}=gearCamera);lookIdle=0;if(mode==='intro')$('intro').classList.remove('hidden');keys.clear();}
$('equipment').addEventListener('click',()=>{if(liftView())return;if(!athlete||document.querySelector('dialog[open]'))return;if(sceneryView)toggleScenery();gearFrom=mode;gearCamera={view,lookYaw,lookPitch,lookDistance};mode='equipment';view='follow';lookYaw=2.6;lookPitch=0;lookDistance=-7.2;keys.clear();$('intro').classList.add('hidden');syncGearForm();updateCamera(1,true);$('gear-dialog').showModal();});
for(const k of ['jacket','pants','helmet','skis','board','npcs'])$(`gear-${k}`).addEventListener('input',updateGear);
for(const b of document.querySelectorAll('[data-gear-view]'))b.addEventListener('click',()=>{lookYaw=Number(b.dataset.gearView);lookPitch=0;});
for(const b of document.querySelectorAll('[data-gear-preset]'))b.addEventListener('click',()=>{gear={...GEAR_PRESETS[b.dataset.gearPreset],npcs:gear.npcs};syncGearForm();updateGear();});
$('gear-close').addEventListener('click',closeGear);$('gear-done').addEventListener('click',closeGear);$('gear-dialog').addEventListener('cancel',e=>{e.preventDefault();closeGear();});
function renderProgress(){
  const stats=levelProgress(riderProgress.xp),points=upgradePoints(riderProgress);
  $('progress-level').textContent=`等级 ${stats.level}`;
  $('progress-xp').textContent=`${stats.xp} / ${stats.needed} XP`;
  $('progress-meter').max=stats.needed;
  $('progress-meter').value=stats.xp;
  const choice=$('upgrade-choice'),previous=choice.value;
  const items=Object.keys(ITEM_UPGRADES),upgrades=riderProgress.upgrades;
  const available=items.find(id=>upgradeRank(upgrades,id)<UPGRADE_CAP);
  $('talent-note').textContent=points?`${points} 点可用 · 技能与道具强化下趟生效`:'升级获得技能点 · 强化下趟生效';
  $('skill-tree').innerHTML=SKILL_BRANCHES.map(branch=>`<section class="skill-branch">
    <h3>${branch.name}</h3>
    ${branch.nodes.map(id=>{
      const skill=TALENTS[id],rank=upgradeRank(upgrades,id),locked=!upgradeUnlocked(upgrades,id),maxed=rank===UPGRADE_CAP;
      const hint=locked?`需要 ${TALENTS[skill.requires].name} 1 级`:maxed?'已满级':points?'强化 · 1 点':'需要 1 点';
      return `<button type="button" class="skill-node" data-skill="${id}" data-locked="${locked}"${locked||maxed||!points?' disabled':''}>
        <strong>${skill.name} <span>${rank}/${UPGRADE_CAP}</span></strong>
        <small>${describeUpgrade(id,Math.min(rank+1,UPGRADE_CAP))}</small><em>${hint}</em>
      </button>`;
    }).join('')}
  </section>`).join('');
  choice.innerHTML=items.map(id=>{
    const rank=upgradeRank(upgrades,id),maxed=rank===UPGRADE_CAP;
    const detail=describeUpgrade(id,Math.min(rank+1,UPGRADE_CAP));
    return `<option value="${id}"${maxed?' disabled':''}>${PATROL_ITEMS[id].name} · ${rank}/${UPGRADE_CAP} · ${maxed?'满级':'下一级'} ${detail}</option>`;
  }).join('');
  choice.value=items.includes(previous)&&upgradeRank(upgrades,previous)<UPGRADE_CAP?previous:available??'';
  updateUpgradeButton();
  $('shop-coins').textContent=`${riderProgress.coins} 金币`;
  const supplies=itemStacks(riderProgress.supplies);
  $('shop-supplies').textContent=supplies.length
    ?`下一趟追逐 · ${supplies.map(({type,count})=>PATROL_ITEMS[type].name+' ×'+count).join('、')} · ${supplies.length}/${ITEM_CAPACITY} 格`
    :`买到的道具会带进下一趟追逐。共 ${ITEM_CAPACITY} 格，每种最多 ${ITEM_STACK_LIMIT} 件。`;
  const prior=$('shop-item').value;
  $('shop-item').innerHTML=Object.entries(ITEM_UPGRADES)
    .map(([id,item])=>`<option value="${id}">${PATROL_ITEMS[id].name} · ${item.price} 金币</option>`).join('');
  if(prior)$('shop-item').value=prior;
  updateShopButton();
}
function updateUpgradeButton(){
  const id=$('upgrade-choice').value,rank=upgradeRank(riderProgress.upgrades,id);
  const button=$('choose-upgrade');
  button.disabled=!id||!upgradePoints(riderProgress);
  button.textContent=id?`强化至 ${rank+1} 级 · 1 点`:'全部满级';
}
$('upgrade-choice').addEventListener('change',updateUpgradeButton);
function updateShopButton(){
  const id=$('shop-item').value,quantity=$('shop-quantity');
  const stock=shopStock(riderProgress,id),listed=Number(quantity.value)||1;
  quantity.innerHTML=Array.from({length:ITEM_STACK_LIMIT},(_,i)=>{
    const count=i+1;
    return `<option value="${count}"${count>stock.max?' disabled':''}>${count} 件</option>`;
  }).join('');
  quantity.disabled=!stock.max;
  quantity.value=stock.max?String(Math.min(listed,stock.max)):'';
  const rank=upgradeRank(riderProgress.upgrades,id);
  const upgrade=rank?` · 强化 ${rank} 级：${describeUpgrade(id,rank)}`:'';
  $('shop-description').textContent=PATROL_ITEMS[id].description+upgrade;
  const owned=riderProgress.supplies.filter(type=>type===id).length;
  const button=$('buy-supply');
  button.disabled=!stock.max;
  button.textContent=stock.max
    ?`购买 ${quantity.value} 件 · ${Number(quantity.value)*ITEM_UPGRADES[id].price} 金币`
    :!stock.room?(owned?'此道具已叠满':'三个格子均已占用'):'金币不足';
}
$('shop-item').addEventListener('change',()=>{
  $('shop-status').textContent='';
  $('shop-quantity').value='1';
  updateShopButton();
});
$('shop-quantity').addEventListener('change',updateShopButton);
function openProgress(fromResult=false){
  const dialog=$('progress-dialog');
  $('shop-status').textContent='';
  renderProgress();
  dialog.dataset.result=String(fromResult);
  if(fromResult)$('result').close();
  keys.clear();
  dialog.showModal();
}
$('rider-progress').addEventListener('click',()=>{
  if(mode==='running'||mode==='lift')pauseRun();
  openProgress();
});
$('progress-after-run').addEventListener('click',()=>openProgress(true));
$('progress-close').addEventListener('click',()=>$('progress-dialog').close());
$('progress-dialog').addEventListener('close',()=>{
  if($('progress-dialog').dataset.result==='true')$('result').showModal();
});
$('skill-tree').addEventListener('click',event=>{
  const node=event.target.closest('button[data-skill]');
  if(!node||!chooseUpgrade(riderProgress,node.dataset.skill))return;
  saveProgress(progressStorage,riderProgress);
  renderProgress();
  const next=$('skill-tree').querySelector(`[data-skill="${node.dataset.skill}"]:enabled`);
  (next??$('progress-close')).focus();
});
$('choose-upgrade').addEventListener('click',()=>{
  if(!chooseUpgrade(riderProgress,$('upgrade-choice').value))return;
  saveProgress(progressStorage,riderProgress);
  renderProgress();
});
$('buy-supply').addEventListener('click',()=>{
  const id=$('shop-item').value;
  const quantity=Number($('shop-quantity').value);
  if(!buyItem(riderProgress,id,quantity)){
    updateShopButton();
    return;
  }
  saveProgress(progressStorage,riderProgress);
  renderProgress();
  $('shop-status').textContent=`已买入 ${PATROL_ITEMS[id].name} ×${quantity}`;
});
$('mountain').addEventListener('change',e=>{const url=new URL(location.href);url.searchParams.set('mountain',resolveMountain(e.target.value));url.searchParams.delete('route');url.searchParams.delete('visual-qa');url.searchParams.delete('record-demo');location.assign(url.href);});
$('start').addEventListener('click',startRun);$('again').addEventListener('click',startRun);$('choose').addEventListener('click',goIntro);
$('pause').addEventListener('click',pauseRun);$('resume').addEventListener('click',resumeRun);$('pause-restart').addEventListener('click',startRun);$('pause-exit').addEventListener('click',goIntro);
$('pause-dialog').addEventListener('cancel',e=>{e.preventDefault();resumeRun();});
$('result').addEventListener('cancel',e=>{e.preventDefault();goIntro();});

function setDroneMode(next){
  droneMode=next;keys.clear();accumulator=0;
  if(next==='free'){mode='drone';const direction=new THREE.Vector3();camera.getWorldDirection(direction);drone={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:Math.atan2(direction.x,direction.z),pitch:Math.asin(clamp(direction.y,-1,1))};}
  else mode=sceneryFrom==='running'?'running':'inspection';
  for(const b of document.querySelectorAll('[data-drone]'))b.setAttribute('aria-pressed',b.dataset.drone===next);
  $('drone-help').textContent=next==='free'?'滑行已暂停 · WASD / 方向键飞行 · Q 降 / E 升 · Shift 加速 · 鼠标拖动看四周':'高位跟拍 · 正常滑雪操作 · 鼠标拖动环绕 / 滚轮调整距离';
}
function toggleScenery(){if(liftView())return;
  if(!athlete||document.querySelector('dialog[open]'))return;
  sceneryView=!sceneryView;document.body.classList.toggle('scenery-view',sceneryView);keys.clear();accumulator=0;
  if(sceneryView){sceneryFrom=mode;droneCamera={view,lookYaw,lookPitch,lookDistance};lookYaw=lookPitch=lookDistance=0;setDroneMode('follow');}
  else{mode=sceneryFrom;({view,lookYaw,lookPitch,lookDistance}=droneCamera);}
  $('intro').classList.toggle('hidden',mode!=='intro');$('session').classList.toggle('hidden',sceneryView||!['running','paused'].includes(mode));
  $('touch').classList.toggle('active',mode==='running');$('scenery-caption').classList.toggle('hidden',!sceneryView);
  $('scenery').innerHTML=sceneryView?'返回滑行 <kbd>V</kbd>':'无人机 <kbd>V</kbd>';$('scenery').setAttribute('aria-pressed',sceneryView);updateCamera(0,true);
}
for(const b of document.querySelectorAll('[data-drone]'))b.addEventListener('click',()=>setDroneMode(b.dataset.drone));
$('scenery').addEventListener('click',toggleScenery);
$('scenery-return').addEventListener('click',toggleScenery);

function openHelp(){if(liftView())return;pausedFrom=mode;if(mode==='running')mode='help';keys.clear();$('help-dialog').showModal();}
function closeHelp(){ $('help-dialog').close();if(mode==='help')mode=pausedFrom;keys.clear();}
$('share').addEventListener('click',async()=>{const url=new URL(location.pathname,location.origin);url.searchParams.set('mountain',mountainId);if(route)url.searchParams.set('route',route.id);if(challengeMode==='baby')url.searchParams.set('mode','baby');try{await navigator.clipboard.writeText(url.href);toast('已复制雪场与线路链接 · 发给朋友即可试玩');}catch{$('share-link').value=url.href;$('share-dialog').showModal();$('share-link').select();}});
$('share-close').addEventListener('click',()=>$('share-dialog').close());
$('help').addEventListener('click',openHelp);document.querySelectorAll('.close-dialog,.close-help').forEach(b=>b.addEventListener('click',closeHelp));
$('help-dialog').addEventListener('cancel',e=>{e.preventDefault();closeHelp();});
$('overview').addEventListener('click',()=>{if(liftView())return;if(mode==='intro'){toast('开始滑行后，可以切换跟随 / 俯瞰镜头');return;}view=view==='follow'?'overview':'follow';$('overview').innerHTML=view==='overview'?'跟随 <kbd>O</kbd>':'俯瞰 <kbd>O</kbd>';});
$('follow-distance').addEventListener('click',()=>{
  closeFollow=!closeFollow;
  $('follow-distance').textContent=closeFollow?'跟拍距离 · 近景':'跟拍距离 · 标准';
  $('follow-distance').setAttribute('aria-pressed',String(closeFollow));
  if(view==='overview')$('overview').click();
});
$('ghost-toggle').addEventListener('click',()=>{
  ghostEnabled=!ghostEnabled;
  $('ghost-toggle').textContent=ghostEnabled?'最佳轨迹开':'最佳轨迹关';
  $('ghost-toggle').setAttribute('aria-pressed',String(ghostEnabled));
  drawMap();
});
$('graphics-quality').addEventListener('change',event=>{
  qualityMode=event.target.value;
  qualityClock=0;
  frameSamples=[];
  setRenderScale(renderCeiling(qualityMode));
});
$('blur').addEventListener('click',()=>{speedRenderer.enabled=!speedRenderer.enabled;$('blur').textContent=speedRenderer.enabled?'速度模糊开':'速度模糊关';$('blur').setAttribute('aria-pressed',speedRenderer.enabled);});
$('map-orientation').addEventListener('click',()=>{
  mapFollowsCamera=!mapFollowsCamera;
  $('map-orientation').textContent=mapFollowsCamera?'地图跟随镜头':'地图北向总览';
  $('map-orientation').setAttribute('aria-pressed',String(mapFollowsCamera));
  drawMap();
});
$('map-layer').addEventListener('click',()=>{mapLayer=mapLayer==='terrain'?'aerial':'terrain';$('map-layer').textContent=mapLayer==='terrain'?(hasSatellite?'卫星图':mountain.referenceMap?'参考图':'航拍图'):'地形图';drawMap();});
$('session-details').addEventListener('toggle',()=>{if(skier&&$('session-details').open)updateUI();});
$('weather').addEventListener('change',event=>{const id=event.target.value;weather.set(id);event.target.blur();toast(`正在转为${WEATHER_PRESETS[id].label}，天空、光照与能见度同步变化`);});
$('challenge').addEventListener('change',e=>{
  challengeMode=e.target.value;
  const chase=routes.find(r=>r.patrolOnly);
  if(challengeMode==='patrol'&&chase)selectRoute(chase.id);
  else if(route.patrolOnly)selectRoute(routes.find(r=>!r.patrolOnly&&r.name===route.name)?.id??routes[0].id);
  else resetPosition(true);
  weather?.prepareMaterials();
});
function usePatrolItem(slot=0){
  const type=patrol?.stacks[slot]?.type;
  if(mode!=='running'||!type)return;
  if(!patrol.use(skier,slot,terrain)){
    if(type==='glider'&&skier.gliderUsed)toast('浮空翼每次腾空只能用一次');
    return;
  }
  if(type==='glider'){
    snowEffects.breakTrail();powder.breakTrail();
    snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,48,.56);
  }
  if(type==='pulse'||type==='mist')snowEffects.snowBurst(skier.x,yAt(skier.x,skier.z),skier.z,64,type==='pulse'?.85:.43);
  const message=type==='avalanche'?(patrol.bombs.at(-1)?.target?'雪崩弹已瞄向身后雪友':'雪崩弹已向身后近处抛出')
    :type==='glider'?'浮空翼向前弹射 · 展翼后可微调方向'
    :`${PATROL_ITEMS[type].name}已释放`;
  toast(message);
  updateUI();
}
function detonateChaseBomb(blast){
  const {x,z,radius}=blast;
  snowEffects.snowBurst(x,yAt(x,z),z,120,radius/20);
  const visitors=gear.npcs?traffic?.states.filter(state=>traffic.canBeKicked(state))??[]:[];
  const priorBlocks=patrol.guardBlocks;
  const hit=kick.avalanche(blast,[...patrol.agents.filter(agent=>agent.mount!=='helicopter'),...visitors],radius,target=>
    patrol.agents.includes(target)&&patrol.damage(target,'avalanche',Infinity)!=='down');
  const visitorsHit=visitors.filter(target=>hit.has(target));
  if(visitorsHit.length)confirmChaseKnockdown('雪崩弹',visitorsHit);
  if(!hit.size&&patrol.guardBlocks===priorBlocks)toast('雪崩弹已引爆 · 落点附近无人');
  return hit;
}
function confirmChaseKnockdown(source,targets){
  let count=0,paid=0;
  for(const target of targets){count++;if(runExperience.knockdown(target))paid++;}
  confirmChaseHit(source,count,true,paid);
}
function confirmChaseHit(source,count,down=false,paid=0,damage=0,action=down?'击倒':'命中'){
  const marker=$('chase-hit');
  const active=!marker.hidden&&elapsed<hitUntil;
  if(active&&marker.dataset.result==='down'&&!down)return;
  const same=active&&marker.dataset.source===source&&marker.dataset.result===(down?'down':'hit');
  const total=count+(same?Number(marker.dataset.count):0);
  marker.dataset.result=down?'down':'hit';
  marker.dataset.source=source;
  marker.dataset.count=String(total);
  const rewards=paid+(same?Number(marker.dataset.rewardCount):0);
  const totalDamage=damage+(same?Number(marker.dataset.damage||0):0);
  marker.dataset.rewardCount=String(rewards);
  marker.dataset.damage=String(totalDamage);
  $('chase-hit-label').textContent=`${source} · ${action}${total>1?' ×'+total:''}${totalDamage?` · ${totalDamage} 伤害`:''}${rewards?` · +${rewards*KNOCKDOWN_XP} XP · +${rewards*KNOCKDOWN_COINS} 金币`:''}`;
  hitUntil=elapsed+(down?1.2:.68);
  marker.hidden=false;
}
function playLaunchLanding({end,toY,heading}){
  snowEffects.kickBurst(end.x,toY,end.z,heading,true);
}
$('patrol-items').addEventListener('click',event=>{
  const slot=event.target.closest('[data-slot]');
  if(slot)usePatrolItem(Number(slot.dataset.slot));
});
function resolveChaseKick(target){
  if(!patrol?.agents.includes(target))return false;
  const result=patrol.kickHit(target,skier);
  if(result==='hit')snowEffects.kickBurst(target.x,yAt(target.x,target.z),target.z,skier.heading);
  return result!=='down';
}
function canBeKicked(target){
  if(patrol?.agents.includes(target))return target.mount!=='helicopter'&&!target.launch&&target.health!==0;
  return Boolean(gear.npcs&&traffic?.states.includes(target)&&traffic.canBeKicked(target));
}
function kickSkier(){
  if(challengeMode==='baby'||mode!=='running'||!kick.ready||skier.airborne||skier.crashRemaining)return;
  const targets=[...(patrol?.agents??[]),...(gear.npcs?traffic?.states??[]:[])].filter(canBeKicked);
  if(kick.start(skier,targets))updateUI();
  else toast(`雪友进入 ${KICK_RANGE} 米范围后可踢开`);
}
$('patrol-kick').addEventListener('click',kickSkier);
$('touch-kick').addEventListener('click',kickSkier);
$('board-lift').addEventListener('click',boardLift);$('board-result').addEventListener('click',boardLift);
$('skip-lift').addEventListener('click',()=>liftJourney.skip((x,z)=>powder.surface(x,z)));
$('cancel-lift').addEventListener('click',()=>{liftJourney.cancel();goIntro();});
$('sound').addEventListener('click',()=>{soundOn=!soundOn;if(soundOn)enableAudio();$('sound').textContent=soundOn?'声音开':'声音关';$('sound').setAttribute('aria-pressed',soundOn);});
document.querySelectorAll('[data-snow]').forEach(b=>b.addEventListener('click',()=>{snow=b.dataset.snow;document.querySelectorAll('[data-snow]').forEach(el=>{el.classList.toggle('selected',el===b);el.setAttribute('aria-pressed',String(el===b));});}));
bindTouchControls($('touch'),keys,()=>['running','drone'].includes(mode)&&!$('game-menu').open&&!document.querySelector('dialog[open]'));
$('touch-recenter').addEventListener('click',()=>{lookYaw=lookPitch=lookDistance=0;});
const gameMenu=$('game-menu');
document.addEventListener('pointerdown',event=>{
  if(gameMenu.open&&!gameMenu.contains(event.target))gameMenu.open=false;
});
gameMenu.addEventListener('toggle',()=>{
  if(gameMenu.open)keys.clear();
});
for(const id of ['equipment','share','help','rider-progress']){
  $(id).addEventListener('click',()=>{gameMenu.open=false;});
}
$('mobile-map').setAttribute('aria-expanded',String(mapOpen));
$('mobile-map').addEventListener('click',()=>{
  mapOpen=!mapOpen;
  document.body.classList.toggle('map-closed',!mapOpen);
  $('mobile-map').setAttribute('aria-expanded',String(mapOpen));
  if(mapOpen)drawMap();
});
addEventListener('keydown',e=>{
  if($('progress-dialog').open)return;
  if(e.code==='Escape'&&gameMenu.open){
    gameMenu.open=false;
    gameMenu.querySelector('summary').focus();
    e.preventDefault();
    return;
  }
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement||gameMenu.open)return;
  if((e.code==='Space'||e.code==='Enter')&&e.target.closest('button,summary,a'))return;
  if(['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.code))e.preventDefault();
  if(e.repeat)return;
  if(e.code==='KeyK'){kickSkier();return;}
  if(e.code==='KeyL'){usePatrolItem();return;}
  if(['Digit1','Digit2','Digit3'].includes(e.code)){usePatrolItem(Number(e.code.at(-1))-1);return;}
  if(e.code==='KeyB'&&!e.repeat){boardLift();return;}
  if(e.code==='KeyV'&&!liftView()){toggleScenery();return;}
  if(e.code==='KeyC'){lookYaw=lookPitch=lookDistance=0;return;}
  if(e.code==='Escape'&&sceneryView){toggleScenery();return;}
  if(e.code==='Escape'||e.code==='KeyP'){if(mode==='running'||mode==='lift'){e.preventDefault();pauseRun();}else if(mode==='paused'){e.preventDefault();resumeRun();}return;}
  if(e.code==='KeyH'&&!document.querySelector('dialog[open]')){openHelp();return;}
  if(e.code==='KeyO'&&!sceneryView&&!document.querySelector('dialog[open]')){$('overview').click();return;}
  if(e.code==='KeyR'&&mode==='running'){if(patrol){startRun();return;}resetPosition();toast('已返回最近检查点');return;}
  if(e.code==='KeyN'&&(mode==='running'||mode==='paused'||mode==='finished')){startRun();toast('已从起点重新开始');return;}
  if(mode==='running'||mode==='drone'||mode==='lift') keys.hold(`keyboard:${e.code}`,e.code);
});
addEventListener('keyup',e=>keys.release(`keyboard:${e.code}`));addEventListener('blur',()=>{keys.clear();pauseRun();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();pauseRun();}});
addEventListener('resize',()=>{if(!renderer)return;camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();setRenderScale(qualityMode==='auto'?Math.min(renderScale,renderCeiling(qualityMode)):renderCeiling(qualityMode));renderer.setSize(innerWidth,innerHeight);speedRenderer?.resize(innerWidth,innerHeight);});
init().catch(error=>{console.error(error);$('loading').innerHTML=`山体载入失败。${escapeHTML(error.message)}<br>需要支持 WebGL 的浏览器。<br><button id="reload-game">重新载入</button>`;$('reload-game').addEventListener('click',()=>location.reload());});
