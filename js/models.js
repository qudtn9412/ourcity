// 외부 저폴리 모델(Kenney City Kit, CC0) 불러오기.
// models/*.glb 하나에 여러 모델이 이름 붙은 노드로 들어 있다 → 모델마다 하나의 지오메트리로 합쳐 인스턴싱에 쓴다.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const MODELS = {}; // 'pack/name' → {geo, mat, size: [w, h, d]}
let ready = null;

export function loadModels(){
  if (ready) return ready;
  const L = new GLTFLoader();
  ready = Promise.all(['suburban', 'commercial', 'industrial', 'roads', 'cars', 'people', 'trains', 'ships'].map(pack => new Promise(res => {
    // 아티팩트는 .glb를 직접 못 올려서 base64 모듈로 담아 둠
    import(`../models/${pack}.js`).then(mod => { const bin = Uint8Array.from(atob(mod.default), c => c.charCodeAt(0)).buffer;
      L.parse(bin, '', g => { try { pack === 'people' ? addPeople(g) : add(pack, g.scene); } catch (e) { console.warn('모델 처리 실패', pack, e); } res(); }, e => { console.warn('모델 해석 실패', pack, e); res(); }); })
      .catch(e => { console.warn('모델 불러오기 실패', pack, e); res(); });
  }))).then(() => Object.keys(MODELS).length);
  return ready;
}

function toFloat(g){
  const n = new THREE.BufferGeometry(), cnt = g.attributes.position.count;
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = g.attributes[k], arr = new Float32Array(cnt * size);
    if (a) for (let i = 0; i < cnt; i++) { arr[i * size] = a.getX(i); arr[i * size + 1] = a.getY(i); if (size === 3) arr[i * size + 2] = a.getZ(i); }
    n.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  if (g.index) n.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
  else n.setIndex([...Array(cnt).keys()]);
  return n;
}

function add(pack, scene){
  scene.updateMatrixWorld(true);
  for (const grp of scene.children) {
    const geos = []; let mat = null;
    grp.traverse(o => { if (!o.isMesh) return;
      const g = toFloat(o.geometry); g.applyMatrix4(o.matrixWorld); geos.push(g);
      if (!mat) { const map = o.material && o.material.map; if (map) map.colorSpace = THREE.SRGBColorSpace; mat = new THREE.MeshLambertMaterial({map: map || null, color: map ? 0xffffff : (o.material.color || 0xcccccc), emissive: 0xffffff, emissiveMap: map || null, emissiveIntensity: .32}); } // 텍스처 색이 어둡게 죽지 않도록 살짝 자체 밝기
    });
    if (!geos.length) continue;
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
    geo.computeBoundingBox(); const bb = geo.boundingBox;
    geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); // 바닥 가운데를 원점으로
    geo.computeBoundingBox(); const s = new THREE.Vector3(); geo.boundingBox.getSize(s);
    MODELS[pack + '/' + grp.name.replace(/_\d+$/, '')] = {geo, mat, size: [s.x, s.y, s.z]}; // 로더가 붙인 _1 같은 꼬리 제거
  }
}

// 이름 목록에서 실제로 불러온 것만
export const pool = (pack, names) => names.map(n => pack + '/' + n).filter(k => MODELS[k]);

// 사람: 걷기 동작을 4장면으로 구워 정적 모델로(인스턴싱 가능, 장면을 번갈아 써서 걷는 느낌)
function addPeople(g){
  const clip = g.animations.find(a => a.name === 'walk'); const scene = g.scene; scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const grp of scene.children) {
    const name = grp.name.replace(/_\d+$/, ''); let mat = null;
    const mixer = clip ? new THREE.AnimationMixer(grp) : null;
    if (mixer) { // 병합하면서 뼈 이름에 _1 같은 꼬리가 붙으므로 이 사람의 뼈 이름으로 트랙을 다시 연결
      const map = {}; grp.traverse(o => { map[o.name.replace(/_\d+$/, '')] = o.name; });
      const c2 = clip.clone(); for (const t of c2.tracks) { const [node, ...rest] = t.name.split('.'); const base = node.replace(/_\d+$/, ''); if (map[base]) t.name = [map[base], ...rest].join('.'); }
      mixer.clipAction(c2).play(); }
    for (let f = 0; f < 4; f++) {
      if (mixer) mixer.setTime(clip.duration * f / 4);
      grp.updateMatrixWorld(true); const geos = [];
      grp.traverse(o => { if (!o.isMesh) return;
        if (o.isSkinnedMesh) o.skeleton.update();
        const src = o.geometry, n = src.attributes.position.count, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) { if (o.isSkinnedMesh) o.getVertexPosition(i, v); else v.fromBufferAttribute(src.attributes.position, i); v.applyMatrix4(o.matrixWorld); pos.set([v.x, v.y, v.z], i * 3);
          if (src.attributes.uv) { uv[i * 2] = src.attributes.uv.getX(i); uv[i * 2 + 1] = src.attributes.uv.getY(i); } }
        const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.BufferAttribute(pos, 3)); ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        ng.setIndex(src.index ? new THREE.BufferAttribute(Uint32Array.from(src.index.array), 1) : [...Array(n).keys()]); ng.computeVertexNormals(); geos.push(ng);
        if (!mat) { const map = o.material && o.material.map; if (map) map.colorSpace = THREE.SRGBColorSpace; mat = new THREE.MeshLambertMaterial({map: map || null, emissive: 0xffffff, emissiveMap: map || null, emissiveIntensity: .3}); } });
      if (!geos.length) continue;
      const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos); geo.computeBoundingBox(); const bb = geo.boundingBox;
      if (f === 0) grp.userData.c = [(bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2];
      const c = grp.userData.c; geo.translate(-c[0], -c[1], -c[2]); geo.computeBoundingBox(); const sz = new THREE.Vector3(); geo.boundingBox.getSize(sz);
      MODELS['people/' + name + '#' + f] = {geo, mat, size: [sz.x, sz.y, sz.z]};
    }
  }
}
