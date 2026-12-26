import * as THREE from 'three';

// Folded branch fans have a dark underside and a separate snow ridge.
export function firBoughs(){
  const vertices=[],colors=[];
  function face(a,b,c,color){
    vertices.push(...a,...b,...c);
    for(let i=0;i<3;i++)colors.push(...color);
  }
  for(let i=0;i<132;i++){
    const t=i/132,angle=i*2.39996,y=2.6+t*17.8;
    const length=(.42+3.55*(1-t)**.74)*(.84+.16*Math.sin(i*37));
    const point=(u,v,lift)=>[
      length*(u*Math.cos(angle)-v*Math.sin(angle)),y+lift*length,
      length*(u*Math.sin(angle)+v*Math.cos(angle))];
    const base=point(0,0,0),tip=point(1,0,-.29),crest=point(.55,0,-.045);
    const light=.48+.26*t+.12*Math.sin(i*53);
    for(const sign of [-1,1]){
      const edge=point(.55,sign*.235,-.28);
      const snow=[light*.79,light*.9,light];
      face(base,edge,tip,[.018,.066,.055]);
      face(base,crest,edge,snow);
      face(crest,tip,edge,i%4?snow:[.045,.12,.095]);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function nearFirs(scene,trees,capacity){
  const material=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:1});
  const mesh=new THREE.InstancedMesh(firBoughs(),material,capacity);
  mesh.frustumCulled=false;mesh.count=0;mesh.receiveShadow=true;
  scene.add(mesh);
  const dummy=new THREE.Object3D(),last=new THREE.Vector3(Infinity,0,Infinity);
  const cells=new Map();
  const key=(x,z)=>Math.floor(x/64)+','+Math.floor(z/64);
  for(const tree of trees){
    const id=key(tree.x,tree.z);
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push(tree);
  }
  return eye=>{
    if(last.distanceToSquared(eye)<9)return;
    last.copy(eye);
    const choices=[];
    for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
      for(const tree of cells.get(key(eye.x+i*64,eye.z+j*64))||[]){
        const distance=Math.hypot(tree.x-eye.x,tree.z-eye.z);
        if(distance<112)choices.push({tree,distance});
      }
    }
    choices.sort((a,b)=>a.distance-b.distance);
    mesh.count=Math.min(capacity,choices.length);
    const far=choices[mesh.count]?.distance??112;
    for(let i=0;i<mesh.count;i++){
      const {tree,distance}=choices[i];
      const width=tree.scaleX*(1-THREE.MathUtils.smoothstep(distance,far*.68,far));
      dummy.position.set(tree.x,tree.y,tree.z);
      dummy.rotation.y=tree.rotation;
      dummy.scale.set(Math.max(.001,width),tree.size,Math.max(.001,width));
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  };
}
