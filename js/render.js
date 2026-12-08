// Three.js 맵 렌더러. 외벽 색은 셰이더에서 직접 칠하고(텍스처 없음), 창문도 셰이더로 그린다.
// → 어떤 그래픽 환경에서도 외벽이 검게 나오지 않는다.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {mergeGeometries as mergeGeos} from 'three/addons/utils/BufferGeometryUtils.js';
import {N, T, IDX, dateOf, busNet, BUS_WALK, lineColor, metroNet, busLines, ktxDir, lineCars, guList, guStats, rivalLink} from './sim.js';
import {FAC, ROADS, ZONES, COMPANIES, CORPS, EVENTS} from './data.js';
import {MODELS, loadModels, pool} from './models.js';

const HS = .5;          // 지형 높이 배율
const FH = .16;
const WHITE = new THREE.Color(1, 1, 1), DARK = new THREE.Color(.5, .5, .52);         // 한 층 높이(1칸 = 20m)
export const W2 = (x, y) => [x - N / 2 + .5, y - N / 2 + .5];

// ---------- 해시·색 ----------
const DUMMY = new THREE.Object3D();
const hash = (a, b = 0) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const C = hex => new THREE.Color(hex);
const PAL = {
  wallRes: ['#f3efe6', '#e9e1d2', '#f6f3ee', '#dfe6ea', '#efe3cf', '#e7dccb', '#d9e2d6', '#f1e6dd'],
  wallBrick: ['#b5654a', '#a85c45', '#c0745a', '#9a5a46', '#b87b5e'],
  wallCom: ['#e8e4dc', '#d6dde4', '#efe9df', '#cfd6dc', '#e2d8c8', '#f2efe8'],
  wallOff: ['#b9c6d3', '#a9b8c6', '#c7d2dc', '#9fb3c4', '#d0d8de'],
  wallInd: ['#c9c4b8', '#b8bfc4', '#d3cdbf', '#aab2b5', '#c4c9c0'],
  roofHouse: ['#c4675c', '#7aa0c8', '#86ad7c', '#9a9a9a', '#cf8152', '#6f92bd', '#a77bb6', '#d39a5a'],
  roofFlat: ['#b9bec3', '#aeb4b9', '#c4bfb4', '#a6b0b4', '#9fb7a6'],
  sign: ['#e94b3c', '#2f80ed', '#27ae60', '#f2994a', '#9b51e0', '#eb5757', '#f2c94c', '#56ccf2', '#219653']
};
const pickC = (arr, h) => C(arr[Math.floor(h * arr.length) % arr.length]);

// ---------- 건물 셰이더 ----------
const BLD_VS = `
attribute vec3 iWall; attribute vec3 iRoof; attribute vec4 iWin; attribute vec4 iSign; attribute vec4 iState;
varying vec3 vWall; varying vec3 vRoof; varying vec4 vWin; varying vec4 vSign; varying vec4 vState;
varying vec3 vN; varying vec2 vUv; varying float vH; varying vec3 vWP; varying vec3 vScale;
void main(){
  vWall = iWall; vRoof = iRoof; vWin = iWin; vSign = iSign; vState = iState;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vWP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
  vUv = uv; vH = position.y;
  vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BLD_FS = `
uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSky; uniform vec3 uGround; uniform float uNight; uniform vec3 uFog; uniform float uFogD; uniform vec3 uCam;
varying vec3 vWall; varying vec3 vRoof; varying vec4 vWin; varying vec4 vSign; varying vec4 vState;
varying vec3 vN; varying vec2 vUv; varying float vH; varying vec3 vWP; varying vec3 vScale;
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 n = normalize(vN);
  float floors = max(vWin.x, 1.0); float style = vWin.z; float seed = vWin.w;
  float faceW = abs(n.x) > .5 ? vScale.z : vScale.x;
  float cols = max(1.0, floor(faceW * vWin.y + .5));
  vec3 base = vWall; vec3 emi = vec3(0.0);
  float built = vState.x;   // 외장이 덮인 높이(0~1), 그 위는 콘크리트 골조
  float lit = vState.y;     // 입주율(밤 창문 불빛)
  if (n.y > .5) {
    base = vRoof;
    // 옥상 설비 무늬
    vec2 g = fract(vUv * vec2(3.0));
    if (g.x < .08 || g.y < .08) base *= .92;
  } else if (n.y < -.5) { base = vRoof * .5; }
  else {
    float u = vUv.x * cols, v = vH * floors;
    float fu = fract(u), fv = fract(v), row = floor(v), col = floor(u);
    float win = 0.0;
    if (style < .5) win = step(.22, fu) * step(fu, .78) * step(.32, fv) * step(fv, .82);
    else if (style < 1.5) win = step(.36, fv) * step(fv, .84) * step(.04, fu);
    else if (style < 2.5) win = step(.05, fu) * step(.06, fv);
    else if (style < 3.5) { win = step(.3, fu) * step(fu, .7) * step(.35, fv) * step(fv, .78); if (fract(v*4.0) < .07 || fract(u*2.0 + floor(v*4.0)*.5) < .04) base *= .86; }
    else if (style < 4.5) { win = step(.12, fu) * step(fu, .88) * step(.34, fv) * step(fv, .86); if (fv < .3) base = mix(base, vec3(.96), .6); if (fv > .26 && fv < .32) base *= .78; }
    else { win = step(.04, fu) * step(.1, fv) * step(fv, .9); }
    // 1층 상가: 간판 띠와 유리
    if (vSign.a > .5 && row < 1.0) { win = step(.06, fu) * step(fv, .66); if (fv > .72) { base = vSign.rgb; emi += vSign.rgb * uNight * .9; } }
    // 기업 로고 띠(꼭대기 층)
    if (vSign.a > 1.5 && row > floors - 2.5) { base = mix(base, vSign.rgb, .85); win = 0.0; emi += vSign.rgb * uNight * .8; }
    vec3 glassDay = mix(vec3(.42, .55, .66), uSky, .35) * (.75 + .25 * fv);
    vec3 glass = mix(glassDay, vec3(.06, .08, .12), uNight * .85);
    float on = step(h21(vec2(row + seed * 17.0, col + seed * 31.0)), lit * (.35 + .55 * uNight));
    base = mix(base, glass, win);
    emi += win * on * uNight * vec3(1.0, .82, .52) * 1.1;
    if (vH > built) { // 골조: 콘크리트와 층 슬래브
      base = vec3(.62, .62, .6) * (fract(v) < .14 ? .82 : 1.0);
      if (fu > .45 && fu < .55) base *= .85;
      emi = vec3(0.0);
    }
    if (vH < .02) base *= .85;
  }
  float d = max(dot(n, uSun), 0.0);
  vec3 hemi = mix(uGround, uSky, n.y * .5 + .5);
  vec3 col = base * (hemi * .62 + uSunCol * d * .78 + vec3(.10, .12, .2) * uNight) + emi;
  float dist = length(vWP - uCam);
  col = mix(col, uFog, clamp((dist - uFogD) / (uFogD * 2.2), 0.0, .85));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function boxGeo(){ // 바닥이 y=0, 높이 1, 가로세로 1. 면마다 uv 0~1
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, .5, 0); return g;
}
function gableGeo(){
  const s = new THREE.BufferGeometry();
  const v = [-.5,0,-.5, .5,0,-.5, 0,.45,-.5,  .5,0,.5, -.5,0,.5, 0,.45,.5,
    -.5,0,-.5, 0,.45,-.5, 0,.45,.5, -.5,0,-.5, 0,.45,.5, -.5,0,.5,
    .5,0,-.5, .5,0,.5, 0,.45,.5, .5,0,-.5, 0,.45,.5, 0,.45,-.5];
  s.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); s.computeVertexNormals(); return s;
}

export class Renderer {
  constructor(canvas, S){
    this.S = S; this.canvas = canvas;
    loadModels().then(n => { this.modelsReady = n > 0; if (n) this.terrainDirty = true; }); // 외부 모델은 준비되면 다시 그림
    const r = this.r = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
    r.setPixelRatio(Math.min(2, devicePixelRatio)); r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 1, .5, 2000);
    const c = this.ctrl = new OrbitControls(this.cam, canvas);
    c.enableDamping = true; c.dampingFactor = .12; c.screenSpacePanning = false; c.maxPolarAngle = 1.25; c.minPolarAngle = .35; c.minDistance = 6; c.maxDistance = 260;
    c.mouseButtons = {LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE};
    c.touches = {ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE};
    this.focus(S.village?.x ?? N / 2, S.village?.y ?? N / 2, 46);
    this.hemi = new THREE.HemisphereLight(0xdfeaff, 0x8a9a7a, 1.7); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.2); this.scene.add(this.sun);
    this.U = {uSun: {value: new THREE.Vector3(.4, .8, .3).normalize()}, uSunCol: {value: new THREE.Color(1, .97, .9)}, uSky: {value: new THREE.Color(.75, .85, 1)}, uGround: {value: new THREE.Color(.45, .48, .4)}, uNight: {value: 0}, uFog: {value: new THREE.Color(.8, .87, .95)}, uFogD: {value: 120}, uCam: {value: new THREE.Vector3()}};
    this.bldMat = new THREE.ShaderMaterial({uniforms: this.U, vertexShader: BLD_VS, fragmentShader: BLD_FS});
    this.lam = (color, opts = {}) => new THREE.MeshLambertMaterial({color, ...opts});
    this.box = boxGeo(); this.gable = gableGeo();
    this.groups = {};
    this.buildTerrain();
    this.buildWater();
    this.labels = []; this.labelBox = document.getElementById('labels');
    this.hover = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .35, depthTest: false}));
    this.hover.renderOrder = 10; this.scene.add(this.hover);
    this.preview = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({transparent: true, opacity: .6, depthTest: false}), 20000);
    this.preview.renderOrder = 11; this.preview.frustumCulled = false; this.preview.count = 0; this.preview.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4096 * 3), 3); this.scene.add(this.preview);
    this.ray = new THREE.Raycaster(); this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.cars = []; this.peds = []; this.lastVer = -1; this.lastTerrVer = -1; this.t = 0;
    this.initAgents();
    this.initWeather();
    this.resize(); addEventListener('resize', () => this.resize());
  }
  focus(x, y, dist = 40){ const [wx, wz] = W2(x, y); this.ctrl.target.set(wx, 0, wz); this.cam.position.set(wx + dist * .55, dist * .78, wz + dist * .62); this.ctrl.update(); }
  resize(){ const w = this.canvas.clientWidth, h = this.canvas.clientHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  setState(S){ this.S = S; this.lastVer = -1; this.lastTerrVer = -1; this.terrainDirty = true; }

  // ---------- 지형 ----------
  buildTerrain(){
    const n = N * N, pos = new Float32Array(n * 18), col = new Float32Array(n * 18);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.terrain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({vertexColors: true}));
    this.scene.add(this.terrain); this.terrainDirty = true;
    // 맵 바깥 받침
    const base = new THREE.Mesh(new THREE.BoxGeometry(N + .2, 4, N + .2), this.lam(0x6f8a5e)); base.position.y = -2.7; this.scene.add(base); this.baseMesh = base;
    // 맵 바깥 세상: 멀어질수록 하늘색으로 녹아드는 들판(지평선). 이웃 도시는 이 위에 선다
    this.U.uOut = {value: new THREE.Color('#7f9a66')}; this.seaTex = new THREE.DataTexture(new Uint8Array(N * 4 * 4), N, 4); this.seaTex.magFilter = THREE.LinearFilter; this.seaTex.minFilter = THREE.LinearFilter; this.U.uSea = {value: this.seaTex}; this.U.uSeaC = {value: new THREE.Color('#4b86c2')}; this.U.uLand = {value: [0, 1, 2, 3].map(() => new THREE.Vector4(1e5, 1e5, 1e5, 1e5))};
    const om = new THREE.ShaderMaterial({uniforms: {uFog: this.U.uFog, uNight: this.U.uNight, uOut: this.U.uOut, uSea: this.U.uSea, uSeaC: this.U.uSeaC, uLand: this.U.uLand}, vertexShader: 'varying vec2 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'uniform vec3 uFog; uniform vec3 uOut; uniform vec3 uSeaC; uniform sampler2D uSea; uniform float uNight; uniform vec4 uLand[4]; varying vec2 vP; float bay(float d, float t, float row){ float h = ' + (N / 2).toFixed(1) + '; float w = texture2D(uSea, vec2(clamp((t + h) / ' + N + '.0, .002, .998), (row + .5) / 4.0)).r; return step(0.0, d) * smoothstep(.35, .65, w) * step(d, 44.0 + 7.0 * sin(t * .06) + 3.0 * sin(t * .17)); } void main(){ float r = length(vP), h = ' + (N / 2).toFixed(1) + '; float ax = abs(vP.x) - h, az = abs(vP.y) - h; float sea = ax > az ? (vP.x > 0.0 ? bay(ax, vP.y, 0.0) : bay(ax, vP.y, 1.0)) : (vP.y > 0.0 ? bay(az, vP.x, 2.0) : bay(az, vP.x, 3.0)); for (int k = 0; k < 4; k++) { vec4 L = uLand[k]; float e = min(min(vP.x - L.x, L.z - vP.x), min(vP.y - L.y, L.w - vP.y)); sea *= 1.0 - smoothstep(-3.0, 3.0, e); } vec3 c = mix(uOut, uSeaC, sea) * 1.06 * (1.0 - uNight * .55); gl_FragColor = vec4(mix(c, uFog, smoothstep(' + (N * .62).toFixed(1) + ', ' + (N * 2.6).toFixed(1) + ', r)), 1.0);\n#include <colorspace_fragment>\n}'});
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), om); outer.position.y = -.72; outer.renderOrder = -1; this.scene.add(outer); { const fb = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: this.U.uOut.value})); fb.position.y = -.9; fb.renderOrder = -2; this.scene.add(fb); this.outerFb = fb; } /* 바깥 땅 셰이더가 안 그려지는 기기용 받침(평소엔 위 평면에 가려짐) */
  }
  vh(x, y){ // 꼭짓점 높이: 주변 4칸 평균
    const S = this.S; let s = 0, k = 0;
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const i = IDX(xx, yy); let h = S.h[i]; if (S.road[i] || S.occ[i]) h = Math.min(h, .3); s += h; k++; }
    return k ? s / k * HS : 0;
  }
  tileColor(i, x, y, season){
    const S = this.S, t = S.t[i]; let c;
    const v = hash(x, y) * .06 - .03;
    if (t === T.FIELD) c = season.field.clone();
    else if (t === T.HILL) c = season.hill.clone();
    else if (t === T.MOUNT) c = season.mount.clone().multiplyScalar(.9 + S.h[i] * .01);
    else if (t === T.RIVER) c = C('#5f9fd0');
    else if (t === T.SEA) c = C('#4a8cc6');
    else if (t === T.BANK) c = season.bank.clone();
    else if (t === T.VILLAGE) c = C('#b7b28f');
    else c = C('#cdbf9c'); // 조성된 땅
    if (S.prepLock && S.prepLock[i]) c = C('#9a7b55');
    if (S.site && S.site[i]) c = C('#a48a68');
    if (t === T.PREP && S.occ[i]) c = C('#c9c4b4');
    const z = S.zone[i]; if (z && !S.occ[i]) { let ra = false; for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const j = IDX(x + dx, y + dy); if (x + dx >= 0 && y + dy >= 0 && x + dx < N && y + dy < N && S.road[j] && !(S.pave && S.pave[j])) { ra = true; break; } } c.lerp(C(ZONES[z].color), ra ? .45 : .16); } // 도로에 안 닿은 칸은 옅게
    if (season.snow && t !== T.RIVER && t !== T.SEA) c.lerp(C('#f4f6f8'), t === T.MOUNT ? .7 : .55);
    if (this.layer) { const lc = this.layerColor(i); if (lc) c.lerp(lc, .7); }
    c.offsetHSL(0, 0, v);
    if (!(x >= S.bounds.x0 && x <= S.bounds.x1 && y >= S.bounds.y0 && y <= S.bounds.y1)) { const g = (c.r + c.g + c.b) / 3; c.lerp(new THREE.Color(g, g, g), .45).multiplyScalar(.78); }
    return c;
  }
  layerColor(i){
    const S = this.S, L = this.layer; let v = null;
    if (L === 'lv') v = S.lv[i] / 100;
    else if (L === 'traffic') { if (!S.road[i]) return null; v = Math.min(1, S.cong[i] / 1.4); return new THREE.Color().setHSL(.33 - v * .33, .85, .5); }
    else if (L === 'pol') v = Math.min(1, S.pol[i]);
    else if (L === 'nimby') v = Math.min(1, S.cov.nimby?.[i] || 0);
    else if (S.cov[L]) v = S.cov[L][i];
    else if (L === 'demand') return null;
    else if (L === 'age') { const o = S.occ[i], b = o && S.blds[o]; if (!b || b.kind !== 'grow') return null; const a = (b.age || 0) / 365; return new THREE.Color().setHSL(a >= 25 ? .02 : a >= 15 ? .1 : .3, .75, a >= 25 ? .5 : .6); }
    else if (L === 'gu') { const d = S.dist?.[i]; if (!d) return C('#e9e9e4'); const g = (S.gus || []).find(x => x.id === d); return g ? C(g.color).lerp(C('#ffffff'), .45) : null; }
    else if (L === 'subway') return S.road[i] ? C('#59606b') : C(S.t[i] === T.RIVER || S.t[i] === T.SEA ? '#2c4a66' : '#3b4452');
    else if (L === 'terrain') { const t = S.t[i]; return C(['#a7d07a', '#7fae5c', '#3f6e3a', '#5f9fd0', '#9fd0b0', '#d9b46a', '#f0e0b0', '#4a8cc6'][t]); }
    if (v === null) return null;
    return L === 'pol' || L === 'nimby' ? new THREE.Color().setHSL(.08, .9, .9 - v * .5) : new THREE.Color().setHSL(.6 - v * .45, .75, .55);
  }
  season(){
    const m = dateOf(this.S).m;
    const s = {field: C('#a9cf7a'), hill: C('#7fb05e'), mount: C('#4d7f45'), bank: C('#a7d3a0'), tree: C('#4f8d45'), snow: false, blossom: false};
    if (m >= 3 && m <= 4) { s.field = C('#b6d98a'); s.blossom = m === 4; s.tree = C('#6fa856'); }
    if (m >= 6 && m <= 8) { s.field = C('#8fc463'); s.hill = C('#5f9a48'); s.mount = C('#3c6e38'); s.tree = C('#3f7a3a'); }
    if (m >= 9 && m <= 11) { s.field = C('#d4c27a'); s.hill = C('#b3953f'); s.mount = C('#9a6a35'); s.tree = m === 10 ? C('#d07a32') : C('#c4a03a'); }
    if (m === 12 || m <= 2) { s.field = C('#b9b49a'); s.hill = C('#9a9a84'); s.mount = C('#7a7f70'); s.tree = C('#5b6e55'); s.snow = !!(this.S.flags.weather && this.S.flags.weather.kind === '폭설' && this.S.day <= this.S.flags.weather.until + 20) || (m === 1 && hash(this.S.day >> 3) < .3); }
    return s;
  }
  updateTerrain(){
    const S = this.S, g = this.terrain.geometry, pos = g.attributes.position.array, col = g.attributes.color.array;
    const season = this.season(); this.seasonKey = dateOf(S).m + (season.snow ? 's' : '');
    const vh = new Float32Array((N + 1) * (N + 1)); for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) vh[y * (N + 1) + x] = this.vh(x, y);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = IDX(x, y), o = i * 18, x0 = x - N / 2, z0 = y - N / 2;
      const a = vh[y * (N + 1) + x], b = vh[y * (N + 1) + x + 1], c = vh[(y + 1) * (N + 1) + x], d = vh[(y + 1) * (N + 1) + x + 1];
      const tr = S.t[i], flat = tr === T.RIVER || tr === T.SEA;
      const H = flat ? (tr === T.SEA ? -.55 : -.32) : null;
      const P = [[x0, H ?? a, z0], [x0, H ?? c, z0 + 1], [x0 + 1, H ?? b, z0], [x0 + 1, H ?? b, z0], [x0, H ?? c, z0 + 1], [x0 + 1, H ?? d, z0 + 1]];
      for (let k = 0; k < 6; k++) { pos[o + k * 3] = P[k][0]; pos[o + k * 3 + 1] = P[k][1]; pos[o + k * 3 + 2] = P[k][2]; }
      const cc = this.tileColor(i, x, y, season);
      for (let k = 0; k < 6; k++) { col[o + k * 3] = cc.r; col[o + k * 3 + 1] = cc.g; col[o + k * 3 + 2] = cc.b; }
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
    this.vhCache = vh;
    if (this.U.uOut) { const oc = season.field.clone().lerp(C('#6f8a5e'), .55); this.U.uOut.value.copy(oc); this.baseMesh?.material.color.copy(oc);
      const td = this.seaTex.image.data; /* 동·서·남·북 가장자리 칸이 바다면 그 바깥도 바다(만)로 이어서 */
      [[N - 1, -1], [0, -1], [-1, N - 1], [-1, 0]].forEach(([fx, fy], row) => { for (let k = 0; k < N; k++) td[(row * N + k) * 4] = S.t[fx >= 0 ? IDX(fx, k) : IDX(k, fy)] === T.SEA ? 255 : 0; }); this.seaTex.needsUpdate = true;
      this.edgeSea = (dir, k) => { const row = {동: 0, 서: 1, 남: 2, 북: 3}[dir]; return td[(row * N + Math.max(0, Math.min(N - 1, Math.round(k)))) * 4] > 0; }; }
  }
  groundY(x, y){ if (!this.vhCache) return 0; const v = this.vhCache; const xi = Math.max(0, Math.min(N - 1, Math.floor(x))), yi = Math.max(0, Math.min(N - 1, Math.floor(y))); return (v[yi * (N + 1) + xi] + v[(yi + 1) * (N + 1) + xi + 1]) / 2; }
  buildWater(){
    const w = new THREE.Mesh(new THREE.PlaneGeometry(N, N).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({color: 0x6aa9d8, transparent: true, opacity: .55}));
    w.position.y = -.18; this.scene.add(w); this.water = w;
  }

  // ---------- 인스턴스 묶음 ----------
  inst(key, geo, mat, max){
    let m = this.groups[key];
    if (!m || m.max < max) { if (m) { this.scene.remove(m); m.geometry !== this.box && m.geometry !== this.gable && m.geometry.dispose(); }
      const cap = Math.max(64, Math.ceil(max * 1.3));
      if (mat === 'bld') {
        const g = geo.clone();
        g.setAttribute('iWall', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
        g.setAttribute('iRoof', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
        g.setAttribute('iWin', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        g.setAttribute('iSign', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        g.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
        m = new THREE.InstancedMesh(g, this.bldMat, cap);
      } else { m = new THREE.InstancedMesh(geo, mat, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); }
      m.max = cap; m.frustumCulled = false; this.scene.add(m); this.groups[key] = m; }
    m.count = 0; return m;
  }
  static put(m, x, y, z, sx, sy, sz, ry = 0){ if (m.count >= m.max) return m.max - 1; const o = DUMMY; o.rotation.set(0, 0, 0); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = ry; o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); return m.count++; }
  static col(m, i, c){ m.instanceColor.setXYZ(i, c.r, c.g, c.b); }
  addB(m, x, y, z, sx, sy, sz, p){ // 건물 인스턴스 + 셰이더 속성
    const i = Renderer.put(m, x, y, z, sx, sy, sz, p.ry || 0), g = m.geometry;
    g.attributes.iWall.setXYZ(i, p.wall.r, p.wall.g, p.wall.b); g.attributes.iRoof.setXYZ(i, p.roof.r, p.roof.g, p.roof.b);
    g.attributes.iWin.setXYZW(i, p.floors, p.cols ?? 3, p.style ?? 0, p.seed ?? 0);
    const s = p.sign || null; g.attributes.iSign.setXYZW(i, s ? s.r : 0, s ? s.g : 0, s ? s.b : 0, p.signMode || 0);
    g.attributes.iState.setXYZW(i, p.built ?? 1.01, p.lit ?? .8, 0, 0); return i;
  }
  static done(m){ m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; const g = m.geometry; for (const k of ['iWall', 'iRoof', 'iWin', 'iSign', 'iState']) if (g.attributes[k]) g.attributes[k].needsUpdate = true; }

  // ---------- 도시 전체 다시 그리기 ----------
  rebuild(){
    const S = this.S;
    const roadsN = this.countRoads();
    this.buildRoads(roadsN);
    this._mq = {}; this._gates = new Map();
    this.buildBuildings();
    this.buildTrees();
    this.buildSites();
    this.flushModels();
    this.rebuildGraph();
  }
  countRoads(){ let n = 0; for (let i = 0; i < N * N; i++) if (this.S.road[i]) n++; return n; }
  buildRoads(n){
    const S = this.S; this._roadVer = (this._roadVer || 0) + 1;
    const asph = this.inst('road', this.box, this.lam(0xffffff), n * 10 + 10);
    const line = this.inst('roadline', this.box, this.lam(0xffffff), n * 4 + 10);
    const walk = this.inst('crosswalk', this.box, this.lam(0xffffff), n * 8 + 10);
    const pole = this.inst('signal', this.box, this.lam(0x30343a), n + 10);
    const lamp = this.inst('signallamp', this.box, new THREE.MeshBasicMaterial({color: 0xffffff}), n * 2 + 10);
    this.signals = []; this._sigTiles = new Set();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = IDX(x, y), lv = S.road[i]; if (!lv) continue;
      const R = ROADS[lv], w = R.w, [wx, wz] = W2(x, y), gy = this.groundY(x + .5, y + .5) + .02;
      const paving = S.pave[i];
      const color = paving ? C('#8f8676') : C(R.color);
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < N && yy < N && S.road[IDX(xx, yy)] ? S.road[IDX(xx, yy)] : 0; });
      const river = S.t[i] === T.RIVER, by = river ? this.deckY(i) : gy;
      if (lv >= 2 && !river) { const sk = Renderer.put(asph, wx, by - .005, wz, 1, .035, 1); Renderer.col(asph, sk, C('#d3d0c8')); }
      let k = Renderer.put(asph, wx, by, wz, w, .04, w); Renderer.col(asph, k, color);
      nb.forEach((nl, d) => { if (!nl) return; const ww = Math.min(w, ROADS[nl].w); const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][d];
        k = Renderer.put(asph, wx + dx * .25 + (dx ? 0 : 0), by, wz + dy * .25, dx ? .5 : ww, .04, dy ? .5 : ww); Renderer.col(asph, k, color); });
      const rd = (dx, dy) => { const xx = x + dx, yy = y + dy; return xx >= 0 && yy >= 0 && xx < N && yy < N && S.road[IDX(xx, yy)] && !S.pave[IDX(xx, yy)]; };
      const fill = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => !paving && !river && rd(dx, 0) && rd(0, dy) && rd(dx, dy)); // 길로 둘러싸인 모서리는 아스팔트로 채움
      [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([dx, dy], q) => { if (!fill[q]) return; const kk = Renderer.put(asph, wx + dx * .25, by, wz + dy * .25, .5, .04, .5); Renderer.col(asph, kk, color); });
      if (river) { const kk = Renderer.put(asph, wx, by - .045, wz, w + .1, .05, w + .1); Renderer.col(asph, kk, C('#9aa2a8')); const pk = Renderer.put(asph, wx, -.32, wz, .18, Math.max(.02, by - .05 + .32), .18); Renderer.col(asph, pk, C('#8c949a')); } // 상판 + 교각
      const deg = nb.filter(Boolean).length;
      if (lv >= 2 && !paving) {
        const yel = lv >= 3 ? C('#f2c94c') : C('#f4f4ef');
        if (deg <= 2 && ((nb[0] && nb[1]) || (nb[2] && nb[3]))) { const hz = nb[0] && nb[1]; k = Renderer.put(line, wx, by + .042, wz, hz ? .5 : .035, .01, hz ? .035 : .5); Renderer.col(line, k, yel); }
        const nearSig = (this._sigTiles || (this._sigTiles = new Set())) && [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]].some(([dx, dy]) => this._sigTiles.has(IDX(x + dx, y + dy)));
        const jn = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => { const xx = x + dx, yy = y + dy; if (!S.road[IDX(xx, yy)]) return false; return [[1,0],[-1,0],[0,1],[0,-1]].filter(([ex, ey]) => S.road[IDX(xx + ex, yy + ey)]).length >= 3; }); // 이웃도 교차로(붙은 교차로)
        if (deg >= 3) { // 포장 교차로에는 횡단보도(신호 없는 곳 포함)
            nb.forEach((nl, d) => { if (!nl || nl < 2 || jn[d]) return; const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][d]; for (let s = -2; s <= 2; s++) { const kk = Renderer.put(walk, wx + dx * .4 + (dx ? 0 : s * w * .18), by + .043, wz + dy * .4 + (dy ? 0 : s * w * .18), dx ? .17 : w * .09, .01, dy ? .17 : w * .09); Renderer.col(walk, kk, C('#f7f7f2')); } }); }
        if ((deg === 4 && Math.min(...nb) >= 2) || (deg >= 3 && Math.max(...nb) >= 3 && nb.filter(v => v >= 2).length >= 3)) { this._sigTiles.add(i); // 교차로: 횡단보도 + 신호등
          const sig = {i, x, y, lamps: []};
          for (const [cx, cz, ax] of [[.45, .45, 'h'], [-.45, -.45, 'h'], [.45, -.45, 'v'], [-.45, .45, 'v']]) { if (fill[(cx > 0 ? 0 : 2) + (cz > 0 ? 0 : 1)]) continue; const pk = Renderer.put(pole, wx + cx * w, by, wz + cz * w, .025, .5, .025); Renderer.col(pole, pk, C('#30343a')); const lk = Renderer.put(lamp, wx + cx * w, by + .5, wz + cz * w, .05, .08, .05); sig.lamps.push([lk, ax]); }
          this.signals.push(sig);
        }
      }
    }
    for (const m of [asph, line, walk, pole, lamp]) Renderer.done(m);
  }
  buildBuildings(){
    const S = this.S, blds = Object.values(S.blds);
    const B = this.inst('bld', this.box, 'bld', blds.length * 3 + 200);
    const roofs = this.inst('gable', this.gable, this.lam(0xffffff, {side: THREE.DoubleSide}), blds.length + 20);
    const nFac = blds.filter(b => b.kind === 'fac').length;
    const props = this.inst('props', this.box, this.lam(0xffffff), blds.length * 2 + nFac * 60 + 400);
    this._cylGeo = this._cylGeo || new THREE.CylinderGeometry(.5, .5, 1, 16).translate(0, .5, 0);
    const cyl = this.inst('cyl', this._cylGeo, this.lam(0xffffff), nFac * 14 + 60); this._cyl = cyl;
    this.labels = [];
    const night = n => n;
    for (const b of blds) {
      const [wx0, wz0] = W2(b.x, b.y), cx = wx0 + (b.w - 1) / 2, cz = wz0 + (b.h - 1) / 2, gy = this.groundY(b.x + b.w / 2, b.y + b.h / 2);
      const hs = hash(b.id, b.x * 7 + b.y);
      if (b.kind === 'grow' && this.modelsReady && (b.prog ?? 1) >= 1 && this.growModel(b, cx, cz, gy, hs)) continue;
      if (b.kind === 'grow') {
        const prog = b.prog ?? 1, f = b.floors, H = f * FH;
        const lit = b.aband ? 0 : b.zone === 1 ? Math.min(1, (b.pop || 0) / Math.max(1, [0, 10, 60, 180][b.dens])) : .7;
        const shown = Math.max(.08, prog);
        let p = {floors: f, seed: hs, lit, built: prog >= 1 ? 1.01 : Math.max(0, (prog - .6) / .4), cols: 3};
        if (b.zone === 1) {
          if (b.dens === 1) { // 단독주택: 박공지붕
            p.wall = pickC(PAL.wallRes, hs); p.roof = pickC(PAL.roofHouse, hash(b.id, 3)); p.style = 0; p.cols = 2.2;
            const s = .62 + hs * .12, rot = hash(b.id, 9) < .5 ? 0 : Math.PI / 2;
            this.addB(B, cx + (hs - .5) * .1, gy, cz, s, H * shown, s * .85, p);
            if (prog >= 1) { const k = Renderer.put(roofs, cx + (hs - .5) * .1, gy + H, cz, s * 1.12, .5, s * .95, rot); Renderer.col(roofs, k, p.roof); }
          } else { // 빌라: 벽돌·밝은 외벽, 옥상 물탱크
            const brick = hs < .45; p.wall = brick ? pickC(PAL.wallBrick, hs * 3) : pickC(PAL.wallRes, hs * 5); p.roof = pickC(PAL.roofFlat, hs); p.style = brick ? 3 : (hs < .7 ? 0 : 4); p.cols = 3;
            this.addB(B, cx, gy, cz, .82, H * shown, .78, p);
            if (prog >= 1) { const k = Renderer.put(props, cx + .2, gy + H, cz - .15, .16, .14, .16); Renderer.col(props, k, hash(b.id, 4) < .5 ? C('#5a8fd0') : C('#e8d9b5')); }
          }
        } else if (b.zone === 2) {
          p.wall = pickC(PAL.wallCom, hs); p.roof = pickC(PAL.roofFlat, hs * 2); p.style = b.dens === 3 ? 2 : (hs < .5 ? 1 : 0); p.sign = pickC(PAL.sign, hash(b.id, 5)); p.signMode = 1; p.cols = b.dens === 3 ? 4 : 3;
          const s = b.dens === 1 ? .78 : .88; this.addB(B, cx, gy, cz, s, Math.max(FH, H * shown), s, p);
          if (prog >= 1 && b.dens === 1 && hash(b.id, 6) < .5) { const k = Renderer.put(props, cx + .42, gy, cz + .2, .14, .14, .14); Renderer.col(props, k, pickC(PAL.sign, hash(b.id, 7))); }
        } else if (b.zone === 3) {
          p.wall = pickC(PAL.wallInd, hs); p.roof = hs < .5 ? C('#87a3bd') : C('#a9aeb2'); p.style = 1; p.cols = 2;
          this.addB(B, cx, gy, cz, .9, H * shown * 1.4, .85, p);
          if (prog >= 1 && b.dens >= 2) { const k = Renderer.put(props, cx - .3, gy + H * 1.4, cz - .25, .1, .5, .1); Renderer.col(props, k, C('#9a9a96')); }
        } else {
          p.wall = pickC(PAL.wallOff, hs); p.roof = pickC(PAL.roofFlat, hs); p.style = hs < .6 ? 2 : 1; p.cols = 4; p.lit = .6;
          this.addB(B, cx, gy, cz, .86, H * shown, .86, p);
        }
        if (b.aband) { /* 빈 건물: 어둡게 */ const g = B.geometry.attributes.iWall; const i = B.count - 1; g.setXYZ(i, g.getX(i) * .55, g.getY(i) * .55, g.getZ(i) * .55); }
      } else if (b.kind === 'fac') this.facility(B, roofs, props, b, cx, cz, gy, hs);
      else if (b.kind === 'corp') this.corpBuilding(B, props, b, cx, cz, gy, hs);
    }
    this.buildEventDecor(props, roofs, cyl); this.buildRails(props);
    for (const m of [B, roofs, props, cyl]) Renderer.done(m);
  }
  // ---------- 외부 모델 인스턴싱 ----------
  mput(key, x, y, z, ry, sx, sy, sz, col, q = this._mq){ (q[key] = q[key] || []).push([x, y, z, ry, sx, sy, sz, col]); }
  flushModels(q = this._mq, pre = 'm:'){
    for (const k in this.groups) if (k.startsWith(pre) && !q[k.slice(pre.length)]) this.groups[k].count = 0;
    for (const key in q) { const M = MODELS[key], list = q[key]; if (!M) continue;
      const m = this.inst(pre + key, M.geo, M.mat, list.length);
      for (const [x, y, z, ry, sx, sy, sz, col] of list) { const i = Renderer.put(m, x, y, z, sx, sy, sz, ry); Renderer.col(m, i, col || WHITE); }
      Renderer.done(m); }
  }
  faceRoad(b){ // 도로 쪽을 바라보는 회전(모델 정면 = +Z)
    const S = this.S; for (const [dx, dy, ry] of [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]]) { const x = b.x + dx, y = b.y + dy; if (x >= 0 && y >= 0 && x < N && y < N && S.road[IDX(x, y)]) return ry; }
    return 0; }
  pickBy(keys, hs, targetH, fit){ // 목표 높이에 가까운 모델 중 하나(해시로 고정)
    if (!keys.length) return null; const sc = keys.map(k => { const [w, h, d] = MODELS[k].size; const s = fit / Math.max(w, d); return [k, Math.abs(Math.log((h * s) / Math.max(.05, targetH)))]; }).sort((a, b) => a[1] - b[1]);
    const top = sc.filter(x => x[1] <= sc[0][1] + .25).slice(0, 4); return top[Math.floor(hs * top.length) % top.length][0]; }
  growModel(b, cx, cz, gy, hs){
    const H = b.floors * FH; let key = null, fit = .88;
    if (b.zone === 1 && b.dens === 1) { const P = this._houses || (this._houses = pool('suburban', 'abcdefghijklmnopqrstu'.split('').map(c => 'building-type-' + c))); key = P[Math.floor(hs * P.length) % P.length]; fit = .84; }
    else if ((b.zone === 2 && b.dens >= 2) || b.zone === 4) { const P = this._coms || (this._coms = pool('commercial', [...'abcdefghijklmn'.split('').map(c => 'building-' + c), ...'abcde'.split('').map(c => 'building-skyscraper-' + c)])); key = this.pickBy(P, hs, H, .9); fit = .9; }
    else if (b.zone === 3) { const P = this._inds || (this._inds = pool('industrial', 'abcdefghijklmnopqrst'.split('').map(c => 'building-' + c))); key = this.pickBy(P, hs, H * 1.4, .9); fit = .92; }
    if (!key) return false;
    const [w, h, d] = MODELS[key].size, ry = this.faceRoad(b), s = fit / Math.max(w, d);
    let col = b.zone === 1 ? WHITE : pickC(b.zone === 3 ? PAL.wallInd : b.zone === 4 ? PAL.wallOff : PAL.wallCom, hs * 7).clone().lerp(WHITE, .55); // 같은 모델도 외벽 색을 살짝 다르게
    if (b.aband) col = DARK; else if (b.age > 25 * 365) col = col.clone().lerp(C('#9c9483'), Math.min(.45, (b.age - 25 * 365) / (20 * 365) * .45 + .15)); // 노후 건물은 색이 바램
    this.mput(key, cx, gy, cz, ry, s, s, s, col);
    if (b.zone === 1 && hash(b.id, 31) < .35) { const t = pool('suburban', ['tree-small', 'tree-large'])[hash(b.id, 32) < .5 ? 0 : 1]; if (t) this.mput(t, cx + (hash(b.id, 33) - .5) * .7, gy, cz + (hash(b.id, 34) - .5) * .7, 0, .9, .9, .9); }
    return true;
  }
  facility(B, roofs, props, b, cx, cz, gy, hs){
    const f = FAC[b.fac], k = b.fac, w = b.w, h = b.h;
    const look = {
      cityhall: ['#e9e6dc', 2, '#7f8a96'], welfare: ['#f1e8d8', 0, '#9aa0a6'], gu: ['#e2e4e6', 2, '#7f8a96'], province: ['#d9dde2', 2, '#6f7a86'],
      terminal: ['#dfe7ee', 1, '#6f8fa8'], subway: ['#e3e8ec', 2, '#4f6f8a'], ktx: ['#e8edf1', 2, '#566b80'], mrail: ['#e8edf1', 2, '#566b80'], airport: ['#eef1f4', 2, '#7f8f9e'], intlairport: ['#eef1f4', 2, '#7f8f9e'], port: ['#c9ccc8', 1, '#7a8288'],
      midmart: ['#f4efe6', 1, '#9aa0a6'], market: ['#e8d3b0', 1, '#b0402f'], bigmart: ['#f3f1ec', 1, '#9aa0a6'], dept: ['#e9e2d4', 2, '#8a7a5a'], mall: ['#e6e9ee', 2, '#6f7f8f'],
      apt: ['#f4f2ec', 4, '#9aa0a6'], youth: ['#e8eef3', 4, '#8a96a0'], newtown: ['#f4f2ec', 4, '#9aa0a6'],
      elem: ['#f0d9b8', 0, '#b0573c'], middle: ['#e9d3b2', 0, '#a65038'], high: ['#e4ceb0', 0, '#9a4a35'], univ: ['#c99a7a', 3, '#7a4a3a'],
      police1: ['#e6ebf2', 0, '#2f4f8a'], police2: ['#e6ebf2', 0, '#2f4f8a'], fire1: ['#ece4e2', 0, '#c0392b'], fire2: ['#ece4e2', 0, '#c0392b'],
      clinic: ['#f3f6f4', 0, '#4f9a6a'], hospital: ['#f3f6f4', 1, '#4f9a6a'], unihosp: ['#eef3f1', 2, '#3f8a5a'],
      library: ['#e8dcc8', 1, '#8a6a4a'], sports: ['#dde6ee', 1, '#4f7fb0'], power: ['#c8ccce', 1, '#7a8085'], water: ['#d3dde2', 1, '#5f8fb0'], sewage: ['#c4c9c4', 1, '#7a807a'], incin: ['#c9c4be', 1, '#7a706a'],
      agri: ['#d8d2c2', 1, '#6a8fa0'], indus: ['#cfd2d4', 1, '#5f7f9a'], logis: ['#d6d8da', 1, '#e08a1c'], hitech: ['#e6ecf2', 2, '#3f6f9a'],
      dome: ['#eef0f2', 2, '#c9ced2'], fountain: ['#bfe3f2', 1, '#5ac8fa'], cable: ['#e9e4dc', 2, '#c0392b'], arts: ['#f1ece4', 2, '#8e6c4a'], theme: ['#ffe7f0', 1, '#ff5a7a'], museum: ['#ece6da', 2, '#7a6a55'], convention: ['#e3e8ee', 2, '#6f8fa8'], tower: ['#cfdbe6', 2, '#8aa0b4'], ic: ['#9aa0a6', 1, '#9aa0a6']
    }[k] || ['#e6e6e6', 0, '#999999'];
    const wall = C(look[0]), roof = C(look[2]), style = look[1], q = b.q || 3;
    const broken = b.broken && this.S.day < b.broken;
    const base = {wall, roof, style, seed: hs, lit: .8, cols: 3.2};
    if (broken) base.wall = wall.clone().multiplyScalar(.6);
    const put = (x, z, sx, sy, sz, extra = {}) => this.addB(B, x, gy, z, sx, sy, sz, {...base, floors: Math.max(1, Math.round(sy / FH)), ...extra});
    if (!/^park|^bus$|^bridge$|^ic$|^port$|airport$/.test(k) && w * h >= 2) { // 시설 부지: 바닥 + 울타리로 부지 전체를 보이게
      const ind = ['agri', 'indus', 'hitech', 'logis', 'power', 'water', 'sewage', 'incin'].includes(k);
      const sl = Renderer.put(props, cx, gy, cz, w - .06, .01, h - .06); Renderer.col(props, sl, C(ind ? '#bdbab2' : /^(elem|middle|high|univ)$/.test(k) ? '#d6c39c' : '#d4d2cc'));
      const fc = C(ind ? '#5f6469' : '#8a8f94'), fh = ind ? .14 : .08;
      for (const [fx, fz, sx, sz] of [[cx, cz - h / 2 + .05, w - .1, .04], [cx, cz + h / 2 - .05, w - .1, .04], [cx - w / 2 + .05, cz, .04, h - .1], [cx + w / 2 - .05, cz, .04, h - .1]]) { const e = Renderer.put(props, fx, gy, fz, sx, fh, sz); Renderer.col(props, e, fc); }
      if (['agri', 'indus', 'logis'].includes(k)) for (let t = 0; t < Math.round(w * h / 6); t++) { const px = cx - w / 2 + .5 + hash(b.id, t + 40) * (w - 1), pz = cz - h / 2 + .5 + hash(b.id, t + 60) * (h - 1); const tr = Renderer.put(props, px, gy, pz, .32, .18, .14); Renderer.col(props, tr, C(['#c0392b', '#2f6f9f', '#e0a020', '#6a8a5a'][t % 4])); } // 컨테이너·화물
    }
    if (/^park/.test(k)) { // 공원: 잔디·나무·연못
      const g = Renderer.put(props, cx, gy + .005, cz, w - .1, .02, h - .1); Renderer.col(props, g, C('#7fbf6a'));
      if (k === 'park3') { const p = Renderer.put(props, cx, gy + .01, cz, w * .5, .02, h * .4); Renderer.col(props, p, C('#5f9fd0')); }
      this.parkTrees = (this.parkTrees || []).concat([[b.x, b.y, w, h]]);
      return;
    }
    if (k === 'bus') { // 정류장: 보도 쪽 가장자리에 지붕·유리벽·벤치·표지판
      const S0 = this.S, hz = !!(S0.road[IDX(b.x - 1, b.y)] || S0.road[IDX(b.x + 1, b.y)]), ox = hz ? 0 : .4, oz = hz ? -.4 : 0, sg = hz ? -1 : 1;
      const part = (al, ac, y, sAl, sy, sAc, col) => { const [dx, dz] = hz ? [al, ac] : [ac, al], [sx, sz] = hz ? [sAl, sAc] : [sAc, sAl]; const i = Renderer.put(props, cx + ox + dx, gy + y, cz + oz + dz, sx, sy, sz); Renderer.col(props, i, C(col)); };
      part(0, 0, 0, .58, .03, .18, '#cfd3d8'); part(0, sg * .075, .03, .52, .2, .02, '#a9cbe8'); const lc = lineColor(b.line || 1); part(0, 0, .23, .62, .03, .22, lc);
      part(0, sg * .035, .07, .34, .03, .07, '#7a5a40'); part(.34, 0, 0, .03, .4, .03, '#4a4f55'); part(.34, 0, .32, .12, .12, .03, lc);
      return; }
    if (k === 'bridge') return;
    if (k === 'ic') { // 톨게이트: 국도가 넓어지며 요금 차로 여러 개, 섬마다 부스, 긴 초록 지붕·차로 신호등, 뒤쪽 영업소
      const S0 = this.S, ry = S0.flags.nationalRoad, P = (x, y, z, sx, sy, sz, col) => { const i = Renderer.put(props, x, y, z, sx, sy, sz); Renderer.col(props, i, C(col)); };
      const onRoad = ry != null && (b.y + b.h === ry || b.y - 1 === ry);
      if (!onRoad) { P(cx, gy + .004, cz, w - .1, .02, h - .1, '#86b96e'); P(cx, gy, cz, .9, .32, .6, '#f4f6f8'); P(cx, gy + .32, cz, .96, .04, .66, '#2e7d32'); this.facLabel(k, f, cx, cz, gy, .6, broken); return; }
      const gx = b.x + Math.floor(b.w / 2), [rx, rz] = W2(gx, ry), rg = this.groundY(gx + .5, ry + .5) + .02, half = ROADS[S0.road[IDX(gx, ry)] || 2].w / 2;
      const ls = b.y + b.h === ry ? -1 : 1, a0 = -half - .12, a1 = half + 1.5, Z = a => rz + ls * a, wid = a1 - a0, am = (a0 + a1) / 2;
      // 부지: 잔디 + 뒤쪽 영업소·주차장
      P(cx, gy + .004, cz, w - .1, .02, h - .1, '#86b96e');
      const oz = Z(half + 2.7); P(cx + .7, gy, oz, 1.1, .34, .7, '#f4f6f8'); P(cx + .7, gy + .34, oz, 1.16, .04, .76, '#2e7d32'); P(cx + .7, gy + .2, oz - ls * .36, 1.0, .06, .02, '#9cc3e6');
      P(cx - .8, gy + .006, oz, 1.4, .02, .8, '#5d6168'); for (let q = 0; q < 5; q++) P(cx - 1.4 + q * .3, gy + .018, oz, .02, .005, .6, '#f1f3f5');
      // 요금소 광장: 가운데 넓고 양 끝은 좁아지는 포장
      P(rx, rg + .006, Z(am), 2.4, .02, wid, '#4b5057');
      for (const sx of [-1, 1]) { P(rx + sx * 1.45, rg + .005, Z((a0 + half + .7) / 2), .5, .02, half + .7 - a0, '#4b5057'); P(rx + sx * 1.9, rg + .004, Z((a0 + half + .25) / 2), .4, .02, half + .25 - a0, '#4b5057'); }
      // 차로 6개: 섬(연석) 7개, 섬마다 부스. 길 가운데 쪽 첫 차로는 하이패스(파란 표시)
      const nL = 6, lw = wid / nL;
      for (let q = 0; q <= nL; q++) { const a = a0 + q * lw, end = q === 0 || q === nL;
        P(rx, rg + .02, Z(a), 1.0, .04, end ? .06 : .09, '#d6d9dc');
        if (!end) { P(rx - .05, rg + .06, Z(a), .22, .22, .08, '#f4f6f8'); P(rx - .05, rg + .28, Z(a), .24, .02, .1, '#2e7d32'); P(rx + .5, rg + .02, Z(a), .5, .005, .015, '#f1f3f5'); P(rx - .6, rg + .02, Z(a), .5, .005, .015, '#f1f3f5'); } }
      const hpA = ls > 0 ? 0 : nL - 1; // 하이패스 차로(도로 중앙에 가까운 쪽)
      P(rx, rg + .021, Z(a0 + (hpA + .5) * lw), 2.0, .004, .05, '#2f80ed');
      // 지붕: 기둥 + 흰 처마 + 초록 지붕, 앞면 차로 신호등(초록/하이패스 파랑)
      for (let q = 0; q <= nL; q += 2) for (const dx of [-.3, .3]) P(rx + dx, rg, Z(a0 + q * lw), .05, .58, .05, '#e9ecef');
      P(rx, rg + .58, Z(am), .76, .06, wid + .2, '#f1f3f5'); P(rx, rg + .64, Z(am), .8, .04, wid + .24, '#2e7d32');
      for (let q = 0; q < nL; q++) { const az = Z(a0 + (q + .5) * lw); for (const dx of [-.4, .4]) P(rx + dx, rg + .5, az, .03, .07, .07, q === hpA ? '#2f80ed' : '#27ae60'); }
      this._gates.set(IDX(gx, ry), {dir: b.dir || (gx - S0.bounds.x0 <= S0.bounds.x1 - gx ? -1 : 1), x: rx, z: rz, gy: rg});
      this.facLabel(k, f, rx, rz, rg, .75, broken); return; }
    if (k === 'apt' || k === 'newtown' || k === 'youth') { // 아파트 단지: 여러 동 + 놀이터
      const n = k === 'youth' ? 1 : Math.max(2, Math.round(w * h / 5)), fl = f.floors;
      const brand = pickC(PAL.sign, hs);
      for (let t = 0; t < n; t++) { const tx = cx - w / 2 + (t % Math.ceil(w / 1.6)) * 1.6 + .8, tz = cz - h / 2 + Math.floor(t / Math.ceil(w / 1.6)) * 2 + .7; if (tz > cz + h / 2 - .4) break;
        put(tx, tz, .7, fl * FH * (.85 + hash(b.id, t) * .3), 1.2, {style: 4, cols: 2.4, sign: brand, signMode: 0, lit: Math.min(1, (b.pop || 0) / Math.max(1, f.homes) + .1)}); }
      const pg = Renderer.put(props, cx + w / 2 - .6, gy + .01, cz + h / 2 - .6, .7, .02, .7); Renderer.col(props, pg, C('#e7c77f'));
      this.labels.push({x: cx, z: cz, y: gy + fl * FH + .3, text: k === 'youth' ? '청년주택' : `${this.S.cityName} 리버파크`, kind: 'fac'});
      return;
    }
    if (k === 'tower') { put(cx, cz, 1.6, f.floors * FH, 1.6, {style: 2, cols: 5}); const sp = Renderer.put(props, cx, gy + f.floors * FH, cz, .08, 2.2, .08); Renderer.col(props, sp, C('#c8d0d6')); this.labels.push({x: cx, z: cz, y: gy + f.floors * FH + 2.4, text: '하늘타워', kind: 'land'}); return; }
    if (k === 'dome') { const d = new THREE.Object3D(); put(cx, cz, w * .85, .6, h * .85, {style: 1}); const s = Renderer.put(props, cx, gy + .6, cz, w * .8, .5, h * .8); Renderer.col(props, s, C('#eef1f3')); this.labels.push({x: cx, z: cz, y: gy + 1.4, text: '돔구장', kind: 'land'}); return; }
    if (k === 'airport' || k === 'intlairport') { put(cx, cz - h * .25, w * .6, .5, h * .3, {style: 2, cols: 6}); const rw = Renderer.put(props, cx, gy + .01, cz + h * .2, w - .5, .02, .8); Renderer.col(props, rw, C('#55595e')); const tw = Renderer.put(props, cx + w * .35, gy, cz - h * .3, .3, 1.4, .3); Renderer.col(props, tw, C('#dfe4e8')); this.labels.push({x: cx, z: cz, y: gy + 1.6, text: f.name, kind: 'land'}); return; }
    if (k === 'port') { const d = Renderer.put(props, cx, gy, cz, w, .2, h); Renderer.col(props, d, C('#9aa0a2')); for (let c2 = 0; c2 < 4; c2++) { const cr = Renderer.put(props, cx - w / 2 + 1.5 + c2 * 2.8, gy + .2, cz + h / 2 - .6, .2, 1.4, .2); Renderer.col(props, cr, C('#d9532c')); } for (let c3 = 0; c3 < 12; c3++) { const ct = Renderer.put(props, cx - w / 2 + 1 + (c3 % 6) * 1.6, gy + .2, cz - .5 + Math.floor(c3 / 6) * .5, 1.2, .25, .4); Renderer.col(props, ct, pickC(PAL.sign, hash(b.id, c3))); } this.labels.push({x: cx, z: cz, y: gy + 1.8, text: '항만', kind: 'land'}); return; }
    if (['agri', 'indus', 'hitech', 'logis'].includes(k)) { // 공장 여러 동
      const gc = Math.max(1, Math.floor((w - .4) / 2)), gr = Math.max(1, Math.floor((h - .4) / 2)), n = gc * gr, sx2 = (w - .4) / gc, sz2 = (h - .4) / gr; // 부지를 고르게 채움
      for (let t = 0; t < n; t++) { const tx = cx - w / 2 + .2 + sx2 * ((t % gc) + .5), tz = cz - h / 2 + .2 + sz2 * (Math.floor(t / gc) + .5);
        if (hash(b.id, t + 21) < .2 && n > 2) continue; // 빈 마당 하나쯤
        if (this.modelsReady && k !== 'hitech') { const P = this._inds || (this._inds = pool('industrial', 'abcdefghijklmnopqrst'.split('').map(c => 'building-' + c))); const key = P[Math.floor(hash(b.id, t + 5) * P.length) % P.length]; if (key) { const [mw2, , md2] = MODELS[key].size, s2 = Math.min(sx2 - .25, sz2 - .25) / Math.max(mw2, md2); this.mput(key, tx, gy + .011, tz, Math.floor(hash(b.id, t + 6) * 4) * Math.PI / 2, s2, s2, s2); continue; } }
        put(tx, tz, Math.min(1.8, sx2 - .3), FH * (k === 'hitech' ? 3 : 2), Math.min(1.8, sz2 - .3), {style: k === 'hitech' ? 2 : 1, wall: pickC(PAL.wallInd, hash(b.id, t)), roof: hash(b.id, t + 9) < .5 ? C('#87a3bd') : C('#a9aeb2')});
        if (k !== 'hitech' && hash(b.id, t + 3) < .5) { const c3 = Renderer.put(props, tx + .6, gy, tz + .6, .12, .9, .12); Renderer.col(props, c3, C('#a6a29a')); } }
      this.labels.push({x: cx, z: cz, y: gy + .8, text: f.name, kind: 'fac'});
      return;
    }
    // 일반 시설: 본관 + 별관
    const fl = Math.max(1, f.floors || 1), H = fl * FH;
    const mw = Math.max(.8, w - .3), mh = Math.max(.8, h - .3);
    if (this.facModel(k, f, b, put, props, cx, cz, gy, w, h, H, hs, broken)) { this.facLabel(k, f, cx, cz, gy, this._topH || H, broken); return; }
    if (k === 'cityhall' || k === 'gu' || k === 'province') {
      put(cx, cz + mh * .15, mw, H * .45, mh * .55, {style: 1});
      put(cx, cz - mh * .1, mw * .55, H, mh * .4, {style: 2, cols: 4});
      const fp = Renderer.put(props, cx + mw * .45, gy, cz + mh * .45, .05, .9, .05); Renderer.col(props, fp, C('#d9d9d9'));
      const fg = Renderer.put(props, cx + mw * .45 + .12, gy + .8, cz + mh * .45, .22, .14, .02); Renderer.col(props, fg, C('#f5f5f5'));
    } else if (['elem', 'middle', 'high'].includes(k)) {
      put(cx - .2, cz - .3, mw * .9, H, mh * .38, {style: 0, cols: 4});
      const yd = Renderer.put(props, cx, gy + .005, cz + .35, mw * .9, .02, mh * .5); Renderer.col(props, yd, C('#d8b88a'));
    } else if (k === 'univ') {
      for (let t = 0; t < 5; t++) put(cx - w / 2 + 1 + (t % 3) * 2, cz - h / 2 + 1.2 + Math.floor(t / 3) * 2.6, 1.4, H * (.7 + hash(b.id, t) * .5), 1, {style: 3});
    } else put(cx, cz, mw, H, mh, {});
    if (['police1', 'police2', 'fire1', 'fire2', 'clinic', 'hospital', 'unihosp', 'market', 'midmart', 'bigmart', 'dept'].includes(k)) { const sg = Renderer.put(props, cx, gy + H + .02, cz + mh / 2 - .05, mw * .7, .12, .04); Renderer.col(props, sg, roof); }
    this.facLabel(k, f, cx, cz, gy, H, broken);
  }
  facLabel(k, f, cx, cz, gy, H, broken){ if (['bus', 'bridge', 'park1'].includes(k)) return; const small = f.size[0] * f.size[1] <= 1; this.labels.push({x: cx, z: cz, y: gy + H + .35, text: f.name, kind: small ? 'facs' : 'fac', broken}); }
  // 시설별 모양(같은 종류도 hash로 변형)
  facModel(k, f, b, put, props, cx, cz, gy, w, h, H, hs, broken){
    const cyl = this._cyl; this._topH = 0;
    const P = (x, z, sx, sy, sz, col, y = 0, ry = 0) => { const i = Renderer.put(props, cx + x, gy + .011 + y, cz + z, sx, sy, sz, ry); Renderer.col(props, i, typeof col === 'string' ? C(col) : col); };
    const Cy = (x, z, d, hh, col, y = 0) => { const i = Renderer.put(cyl, cx + x, gy + .011 + y, cz + z, d, hh, d); Renderer.col(cyl, i, C(col)); };
    const Bd = (x, z, sx, hh, sz, ex = {}) => { put(cx + x, cz + z, sx, hh, sz, ex); this._topH = Math.max(this._topH, hh); };
    const v = hs < .34 ? 0 : hs < .67 ? 1 : 2; // 변형 번호
    const car = i => ['#f2f2f2', '#2b2f36', '#9aa3ad', '#b33a3a', '#2f5f9f'][(i + Math.floor(hs * 9)) % 5];
    const parking = (x, z, pw, pd, n) => { P(x, z, pw, .012, pd, '#5d6166'); for (let i = 0; i < n; i++) { const px = x - pw / 2 + (i + .5) * pw / n; P(px, z, .02, .016, pd * .8, '#e6e6e6'); if (hash(b.id, i + 70) < .6) P(px + pw / n / 2, z, .14, .09, .24, car(i)); } };
    switch (k) {
      case 'power': { // 변전소: 변압기·철골 철탑·제어동
        Bd(-.5, -.55, .55, FH * 1.3, .4, {style: 1, wall: C('#dcd8cc')});
        for (let i = 0; i < 3; i++) { const x = -.45 + i * .38; P(x, .25, .24, .24, .32, '#8b9096'); P(x, .25, .3, .16, .06, '#6f747a', .04); Cy(x - .05, .25, .05, .2, '#c9b38a', .24); Cy(x + .05, .25, .05, .2, '#c9b38a', .24); }
        for (const [px, pz] of [[.45, -.75], [.85, -.75], [.45, -.3], [.85, -.3]]) P(px, pz, .04, v === 2 ? 1.3 : 1, .04, '#a3a8ad');
        P(.65, -.75, .46, .04, .04, '#a3a8ad', v === 2 ? 1.25 : .95); P(.65, -.3, .46, .04, .04, '#a3a8ad', v === 2 ? 1.25 : .95);
        this._topH = 1; return true; }
      case 'water': { // 정수장: 원형 배수지 + 침전지 + 관리동
        if (v === 0) { Cy(-.45, -.4, .65, .28, '#cfd6da'); Cy(-.45, -.4, .6, .02, '#8fb3c8', .28); } else { Cy(-.6, -.45, .42, .3, '#cfd6da'); Cy(-.15, -.45, .42, .3, '#cfd6da'); }
        P(.4, .2, .7, .1, .95, '#a2aaaf'); P(.4, .2, .62, .02, .85, '#4f90c2', .1); P(.4, .2, .03, .03, .85, '#7a8288', .12);
        Bd(-.45, .5, .65, FH * 1.6, .38, {style: 1, wall: C('#e3e8ea')}); this._topH = .4; return true; }
      case 'sewage': { // 하수처리장: 원형 침전조 2 + 포기조
        for (const [x, z] of [[-.75, -.7], [.75, -.7]]) { Cy(x, z, 1.15, .14, '#a9aeb0'); Cy(x, z, 1.05, .02, '#5d7c6c', .14); P(x, z, 1.1, .03, .06, '#7a8086', .17); Cy(x, z, .12, .22, '#8a9095'); }
        P(0, .55, 2.4, .1, .9, '#a2a6a4'); for (let i = 0; i < 3; i++) P(-.8 + i * .8, .55, .7, .02, .8, '#6e7d5c', .1);
        Bd(1.05, .55, .5, FH * 1.5, .7, {style: 1}); this._topH = .3; return true; }
      case 'incin': { // 소각장: 본동 + 굴뚝
        Bd(-.2, .2, 2.1, FH * 3, 1.7, {style: 1, wall: C(['#d8d2c8', '#c9d3d9', '#d9cfc2'][v])});
        Cy(.95, -.95, .32, 2.6, '#e2e2de'); Cy(.95, -.95, .34, .18, '#c0392b', 2.15); Cy(.95, -.95, .34, .12, '#c0392b', 2.45);
        P(-.2, -1.1, 1.2, .04, .5, '#6a6e72'); this._topH = 2.6; return true; }
      case 'elem': case 'middle': case 'high': { // 학교: ㄱ자 교사 + 운동장(트랙) + 국기게양대
        const wall = C({elem: ['#f0d9b8', '#f3e2c4', '#e8d1b0'], middle: ['#e9d3b2', '#dcd6cc', '#ead7bd'], high: ['#e4ceb0', '#d6d2c9', '#e2cfb6']}[k][v]);
        const flip = v === 1 ? -1 : 1;
        Bd(-.25 * flip, -.55, 1.35, H, .42, {style: 0, cols: 5, wall}); Bd(-.72 * flip, .05, .42, H * .8, .8, {style: 0, cols: 3, wall});
        P(.3 * flip, .38, 1.05, .015, .95, '#b8673f'); P(.3 * flip, .38, .8, .02, .68, '#6fae5a');
        if (k !== 'elem') { P(.3 * flip, -.02, .02, .3, .02, '#ddd'); P(.3 * flip, .78, .02, .3, .02, '#ddd'); }
        P(.85 * flip, -.85, .025, .7, .025, '#dcdcdc'); P(.85 * flip + .09, -.85, .16, .1, .01, '#f5f5f5', .58); return true; }
      case 'midmart': { // 중형마트: 상자형 매장 + 큰 간판 + 주차장
        const brand = ['#e2a516', '#c0392b', '#2e8b57'][v];
        Bd(0, -.35, 1.6, FH * 2, 1.0, {style: 1, wall: C('#f2efe8')}); P(0, .16, 1.4, .16, .03, brand, FH * 2 - .2); P(0, .16, 1.6, .03, .25, '#e8e4da', FH * 1.2);
        parking(0, .62, 1.7, .55, 6); return true; }
      case 'bigmart': { // 대형마트: 옥상 주차 + 램프
        const brand = ['#d35400', '#c0392b', '#1f7a4d'][v];
        Bd(0, -.15, 2.6, FH * 3, 2.1, {style: 1, wall: C('#ece9e2')}); P(0, .91, 2.2, .22, .03, brand, FH * 3 - .28);
        for (let i = 0; i < 8; i++) if (hash(b.id, i + 90) < .55) P(-1 + (i % 4) * .6, -.6 + Math.floor(i / 4) * .7, .14, .08, .24, car(i), FH * 3);
        P(1.2, 1.15, .4, .04, .5, '#7a7f85', .2); parking(-.3, 1.2, 2.0, .45, 7); this._topH = FH * 3 + .1; return true; }
      case 'dept': { // 백화점: 저층부 + 고층 매스 + 세로 현수막
        Bd(0, 0, 3.4, FH * 3, 2.4, {style: 2, cols: 8, wall: C('#e9e2d4')}); Bd(-.3, -.2, 2.2, H, 1.6, {style: 2, cols: 6, wall: C(['#e9e2d4', '#dfe4ea', '#efe7dc'][v])});
        P(1.0, 1.22, .3, H * .7, .03, ['#8a2b4a', '#2c4f7c', '#a0522d'][v], FH * 2); return true; }
      case 'mall': { // 복합쇼핑몰: 낮고 넓은 매스 + 유리 아트리움 + 주차장
        Bd(0, -.5, 5.2, FH * 4, 2.4, {style: 2, cols: 10, wall: C('#e6e9ee')}); Cy(0, -.5, 1.2, FH * 6, '#a9c6dc'); parking(0, 1.45, 5.4, .8, 14); this._topH = FH * 6; return true; }
      case 'market': { // 전통시장: 노점 지붕 줄 + 아케이드 + 문주
        const aw = ['#c0392b', '#2f80ed', '#e2a516', '#27ae60', '#e67e22'];
        for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) { const x = -1.2 + c * .48, z = -.45 + r * .75; P(x, z, .4, .2, .5, '#d9cbb0'); P(x, z, .44, .03, .56, aw[(c + r * 2 + v) % 5], .22); }
        P(0, .0, 2.9, .03, .25, '#c9d3d9', .45); P(-1.3, .8, .06, .55, .06, '#8a3a2a'); P(1.3, .8, .06, .55, .06, '#8a3a2a'); P(0, .8, 2.7, .16, .06, '#b0402f', .5);
        this._topH = .7; return true; }
      case 'hospital': case 'unihosp': { // 병원: 병동 타워 + 저층 진료동 + 옥상 헬기장 + 적십자
        const big = k === 'unihosp';
        Bd(0, .55 * (big ? 1.3 : 1), w - .5, FH * 3, h * .32, {style: 1, wall: C('#f3f6f4')});
        Bd(big ? -.7 : 0, -.3, big ? 1.3 : 1.6, H, big ? 1.1 : 1.0, {style: 2, cols: 5, wall: C(['#f3f6f4', '#eef2f6', '#f4f1ec'][v])}); if (big) Bd(.8, -.4, 1.1, H * .8, 1.0, {style: 2, cols: 4});
        const tx = big ? -.7 : 0; Cy(tx, -.3, .7, .02, '#4a4f55', H); P(tx, -.3, .06, .03, .3, '#f1c40f', H); P(tx, -.3, .22, .03, .06, '#f1c40f', H);
        P(0, .55 * (big ? 1.3 : 1) + h * .16 + .02, .3, .1, .02, '#d33', FH * 2.2); P(0, .55 * (big ? 1.3 : 1) + h * .16 + .02, .1, .3, .02, '#d33', FH * 2.1); return true; }
      case 'clinic': { Bd(0, -.05, .72, FH * 2, .6, {style: 0, wall: C('#f3f6f4')}); P(0, .26, .16, .05, .02, '#2e8b57', FH * 1.5); P(0, .26, .05, .16, .02, '#2e8b57', FH * 1.45); return true; }
      case 'police1': case 'police2': { // 경찰: 청백 건물 + 경광 + 순찰차
        const s2 = k === 'police2'; Bd(0, s2 ? -.3 : -.08, s2 ? 1.5 : .7, H, s2 ? 1.0 : .55, {style: 1, wall: C('#e9eef5')}); P(0, s2 ? .21 : .2, s2 ? 1.5 : .7, .05, .02, '#2f4f8a', FH * .8);
        for (let i = 0; i < (s2 ? 3 : 1); i++) { P(-.35 + i * .35, s2 ? .65 : .36, .14, .08, .24, '#f5f5f5'); P(-.35 + i * .35, s2 ? .65 : .36, .1, .03, .05, '#2f6fd0', .08); } return true; }
      case 'fire1': case 'fire2': { // 소방: 붉은 차고문 + 훈련탑 + 소방차
        const s2 = k === 'fire2'; Bd(s2 ? -.2 : 0, s2 ? -.3 : -.1, s2 ? 1.4 : .7, H, s2 ? 1.0 : .55, {style: 1, wall: C('#ece4e2')});
        for (let i = 0; i < (s2 ? 3 : 2); i++) P((s2 ? -.6 : -.15) + i * (s2 ? .4 : .3), s2 ? .21 : .18, .26, .22, .02, '#c0392b');
        if (s2) Bd(.75, -.6, .3, FH * 6, .3, {style: 1, wall: C('#d9d2cc')}); P(s2 ? -.2 : 0, s2 ? .6 : .38, .16, .12, .34, '#d32f2f'); return true; }
      case 'library': { Bd(-.15, -.2, 1.4, H, 1.0, {style: 2, cols: 5, wall: C(['#e8dcc8', '#dfe6e9', '#efe3d0'][v])}); P(.55, .6, .6, .015, .5, '#7fbf6a'); P(-.7, .45, .1, .1, .1, '#2e7d32', 0); return true; }
      case 'sports': { Bd(0, -.35, 1.6, FH * 2.2, .9, {style: 1, wall: C('#dde6ee')}); Cy(0, -.35, 1.0, .18, '#c9d3dc', FH * 2.2); P(0, .5, 1.6, .015, .6, '#2f7fbf'); P(0, .5, 1.4, .017, .02, '#f0f0f0'); this._topH = FH * 2.2 + .2; return true; }
      case 'terminal': { // 버스터미널: 대합실 + 승강장 캐노피 + 버스
        Bd(0, -.45, 2.5, FH * 2, .75, {style: 2, cols: 6, wall: C('#dfe7ee')}); P(0, .2, 2.7, .03, .5, '#b9c6d0', FH * 1.9);
        for (let i = 0; i < 6; i++) P(-1.2 + i * .48, .25, .04, FH * 1.7, .04, '#9aa0a6'); for (let i = 0; i < 4; i++) if (hash(b.id, i + 30) < .7) P(-1 + i * .65, .3, .22, .2, .58, ['#2f8f5f', '#2f6fbf', '#d35400'][i % 3]); return true; }
      case 'welfare': { Bd(0, -.25, 1.4, H, .9, {style: 0, cols: 4, wall: C(['#f1e8d8', '#e8eef0', '#f0e4d8'][v])}); P(-.4, .6, .7, .015, .45, '#7fbf6a'); P(.7, .7, .025, .6, .025, '#dcdcdc'); P(.79, .7, .16, .1, .01, '#f5f5f5', .48); return true; }
      case 'subway': { P(0, 0, 1.6, .02, 1.6, '#cfcfca'); Bd(-.3, -.3, .8, FH * 1.2, .5, {style: 2}); P(.4, .3, .5, .25, .3, '#a9c6dc'); Cy(.4, -.5, .22, .5, '#1f5fa8'); this._topH = .5; return true; }
      case 'mrail': case 'ktx': { // KTX역·광역철도역: 긴 역사 + 승강장 지붕 + 열차
        Bd(0, -.9, w - .6, H, .9, {style: 2, cols: 12, wall: C('#e8edf1')}); P(0, .4, w - .4, .05, 1.2, '#b9c6d0', FH * 2);
        P(0, .1, w - .2, .02, .08, '#3b3f44'); P(0, .7, w - .2, .02, .08, '#3b3f44'); P(-.5, .1, 3.2, .2, .16, '#f4f4f4', .02); P(-.5, .1, 3.2, .04, .17, '#1f4f9a', .1); return true; }
      case 'youth': return false;
    }
    return false;
  }
  corpBuilding(B, props, b, cx, cz, gy, hs){
    const co = CORPS.find(c => c.id === b.corp) || {}; const brand = C(['#1d4f91', '#c0392b', '#27ae60', '#e08a1c', '#5b3fa8', '#0f7c8c', '#2c3e50', '#d35400', '#16a085', '#8e44ad', '#2980b9', '#c0392b'][CORPS.findIndex(c => c.id === b.corp) % 12]);
    const prog = b.prog ?? 1, w = b.w, h = b.h;
    // 본관(로고 띠) + 공장동
    const H = 6 * FH;
    this.addB(B, cx - w / 2 + 1.2, gy, cz - h / 2 + 1, 2, H * Math.max(.1, prog), 1.4, {wall: C('#eef2f6'), roof: C('#8a96a0'), style: 2, floors: 6, cols: 4, seed: hs, sign: brand, signMode: 2, built: prog >= 1 ? 1.01 : 0});
    for (let t = 0; t < Math.max(2, Math.round(w * h / 10)); t++) { const tx = cx - w / 2 + 3.3 + (t % Math.max(1, Math.floor((w - 2.5) / 2.4))) * 2.4, tz = cz - h / 2 + 1.2 + Math.floor(t / Math.max(1, Math.floor((w - 2.5) / 2.4))) * 2.2; if (tz > cz + h / 2 - .6 || tx > cx + w / 2 - .5) continue;
      this.addB(B, tx, gy, tz, 2, 2 * FH * Math.max(.1, prog), 1.8, {wall: C('#e3e6e8'), roof: brand.clone().lerp(C('#ffffff'), .35), style: 1, floors: 2, cols: 2, seed: hash(b.id, t), built: prog >= 1 ? 1.01 : 0}); }
    // 옥상 로고판
    const lg = Renderer.put(props, cx - w / 2 + 1.2, gy + H + .02, cz - h / 2 + 1 + .35, 1.8, .42, .08); Renderer.col(props, lg, brand);
    const lw = Renderer.put(props, cx - w / 2 + 1.2, gy + H + .1, cz - h / 2 + 1 + .4, 1.4, .22, .09); Renderer.col(props, lw, C('#ffffff'));
    // 정문 기둥 간판
    const gp = Renderer.put(props, cx + w / 2 - .4, gy, cz + h / 2 - .3, .5, .7, .12); Renderer.col(props, gp, brand);
    this.labels.push({x: cx - w / 2 + 1.2, z: cz - h / 2 + 1, y: gy + H + .7, text: b.name, kind: 'corp', color: '#' + brand.getHexString()});
  }
  buildTrees(){
    const S = this.S, s = this.season();
    const list = [];
    const b = S.bounds;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = IDX(x, y), t = S.t[i]; if (S.road[i] || S.occ[i] || (S.prepLock && S.prepLock[i])) continue;
      const hh = hash(x, y); let n = 0;
      if (t === T.MOUNT) n = hh < .85 ? 2 : 1; else if (t === T.HILL) n = hh < .5 ? 1 : 0; else if (t === T.FIELD) n = hh < .04 ? 1 : 0; else if (t === T.BANK) n = hh < .12 ? 1 : 0; else if (t === T.VILLAGE) n = hh < .15 ? 1 : 0;
      for (let k = 0; k < n; k++) list.push([x + .2 + hash(x, y + k * 7) * .6, y + .2 + hash(x + k * 3, y) * .6, .6 + hash(y, x + k) * .6]); }
    for (const [px, py, w, h] of (this.parkTrees || [])) for (let k = 0; k < w * h * .8; k++) list.push([px + hash(px + k, py) * w, py + hash(py, px + k * 5) * h, .7]);
    this.parkTrees = [];
    // 가로등: 2차로 이상 도로, 몇 칸마다 한쪽에(외부 모델이 있을 때)
    const qT = {}; if (this.modelsReady && MODELS['roads/light-square']) { const L = MODELS['roads/light-square'], ls = .55 / L.size[1];
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (S.road[i] < 2 || (x * 3 + y * 7) % 4) continue; const ex = []; for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (S.road[IDX(x + dx, y + dy)]) ex.push([dx, dy]); if (ex.length !== 2 || ex[0][0] + ex[1][0] !== 0) continue;
        const hz = ex[0][1] === 0, w = ROADS[S.road[i]].w || .6, side = (x + y) % 2 ? 1 : -1, off = Math.min(.46, w / 2 + .06); const [wx, wz] = W2(x, y);
        this.mput('roads/light-square', wx + (hz ? 0 : side * off), this.groundY(x + .5, y + .5), wz + (hz ? side * off : 0), hz ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2), ls, ls, ls, undefined, qT); } }
    this.flushModels(qT, 'mt:');
    // 가로수: 2차로 이상 도로변
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (S.road[i] >= 2 && hash(x, y) < .35) { for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const j = IDX(x + dx, y + dy); if (!S.road[j] && !S.occ[j]) { list.push([x + .5 + dx * .45, y + .5 + dy * .45, .45]); break; } } } }
    const trunk = this.inst('trunk', this.box, this.lam(0x6b4f35), list.length);
    const crown = this.inst('crown', new THREE.ConeGeometry(.5, 1, 6).translate(0, .5, 0), this.lam(0xffffff), list.length);
    for (const [x, y, sc] of list) { const [wx, wz] = W2(x - .5, y - .5), gy = this.groundY(x, y);
      Renderer.put(trunk, wx, gy, wz, .06 * sc, .25 * sc, .06 * sc);
      const k = Renderer.put(crown, wx, gy + .18 * sc, wz, .55 * sc, .9 * sc, .55 * sc);
      let c = s.tree.clone().offsetHSL((hash(x * 9, y) - .5) * .04, 0, (hash(y, x * 3) - .5) * .08);
      if (s.blossom && hash(x, y * 5) < .25) c = C('#f3c6d6'); if (s.snow) c.lerp(C('#f2f4f6'), .55);
      Renderer.col(crown, k, c); }
    Renderer.done(trunk); Renderer.done(crown);
  }
  buildSites(){ // 공사 현장: 가림막·크레인·굴착기·골조
    const S = this.S, B = this.groups.bld;
    const fence = this.inst('fence', this.box, this.lam(0xf4f4f0), 2000);
    const mach = this.inst('mach', this.box, this.lam(0xffffff), 600);
    this.cranes = [];
    this.siteLabels = [];
    for (const p of S.projects) {
      if (p.status === 'prep') { // 부지조성: 장비만, 가림막 없음
        const cells = p.cells; const [x0, y0] = cells[0];
        let mx = 0, my = 0; for (const [x, y] of cells) { mx += x; my += y; } mx /= cells.length; my /= cells.length;
        this.cranes.push({kind: 'exc', x: mx, y: my, p, spread: Math.sqrt(cells.length) / 2});
        this.siteLabels.push({x: mx, y: my, text: () => `부지조성 ${Math.round(p.prog * 100)}%`, p}); // 매 프레임 최신 진행률
        continue;
      }
      if (p.status !== 'build' || p.kind !== 'fac') continue;
      const f = FAC[p.fac], [wx0, wz0] = W2(p.x, p.y), cx = wx0 + (p.w - 1) / 2, cz = wz0 + (p.h - 1) / 2, gy = this.groundY(p.x + p.w / 2, p.y + p.h / 2);
      const ph = p.phase, pp = p.phaseP ?? 0;
      // 가림막: 착공부터
      const hw = p.w / 2 - .05, hh = p.h / 2 - .05;
      for (const [x, z, sx, sz] of [[cx, cz - hh, p.w - .1, .03], [cx, cz + hh, p.w - .1, .03], [cx - hw, cz, .03, p.h - .1], [cx + hw, cz, .03, p.h - .1]]) { const k = Renderer.put(fence, x, gy, z, sx, .22, sz); Renderer.col(fence, k, C('#f3f3ee')); }
      const ct = Renderer.put(mach, cx - hw + .3, gy, cz + hh - .25, .45, .2, .22); Renderer.col(mach, ct, C('#e8d34a'));
      const floorsTot = Math.max(1, f.floors || 1);
      let floorsNow = 0, built = 0;
      if (ph === 1) { const pit = Renderer.put(mach, cx, gy - .02, cz, p.w * .8, .03, p.h * .8); Renderer.col(mach, pit, C('#6b5338')); this.cranes.push({kind: 'exc', x: p.x + p.w / 2, y: p.y + p.h / 2, p, spread: .6}); }
      if (ph === 2) floorsNow = Math.max(1, Math.floor(floorsTot * pp));
      if (ph >= 3) { floorsNow = floorsTot; built = ph === 3 ? pp : 1.01; }
      const mw = Math.max(.8, p.w - .5), mh = Math.max(.8, p.h - .5);
      if (floorsNow && B) { this.addB(B, cx, gy, cz, f.super ? 1.6 : mw * (p.w > 4 ? .5 : 1), floorsNow * FH, f.super ? 1.6 : mh * (p.h > 4 ? .5 : 1), {wall: C('#e6e6e6'), roof: C('#8a8a8a'), style: 2, floors: floorsNow, cols: 3, seed: p.id % 97, built, lit: ph >= 4 ? pp * .5 : 0}); }
      if (ph >= 1 && ph <= 4 && floorsTot >= 2) this.cranes.push({kind: 'crane', x: p.x + p.w - .6, y: p.y + .6, h: Math.max(1.4, floorsNow * FH + 1.2), p});
      const label = [`착공`, `터파기`, `골조 ${floorsNow}층`, '외장', '내장·설비', '준공'][ph] || '';
      this.siteLabels.push({x: p.x + p.w / 2, y: p.y + p.h / 2, text: () => `${f.name} ${label} ${Math.round(p.prog * 100)}%`, p, yy: gy + floorsNow * FH + .5});
    }
    Renderer.done(fence); Renderer.done(mach); if (B) Renderer.done(B);
    // 크레인·굴착기는 매 프레임 움직이므로 별도
    const cr = this.inst('crane', this.box, this.lam(0xffffff), this.cranes.length * 6 + 10); cr.count = 0; Renderer.done(cr);
  }
  animateSites(dt){
    const m = this.groups.crane; if (!m) return; m.count = 0; const t = this.t;
    for (const c of this.cranes) {
      const [wx, wz] = W2(c.x - .5, c.y - .5), gy = this.groundY(c.x, c.y);
      if (c.kind === 'crane') {
        let k = Renderer.put(m, wx, gy, wz, .1, c.h, .1); Renderer.col(m, k, C('#f2c94c'));
        const a = t * .25 + c.p.id; k = Renderer.put(m, wx + Math.cos(a) * .9, gy + c.h, wz + Math.sin(a) * .9, 2.2, .06, .06, -a); Renderer.col(m, k, C('#f2c94c'));
        k = Renderer.put(m, wx, gy + c.h - .1, wz, .22, .18, .22); Renderer.col(m, k, C('#e0e0e0'));
      } else {
        const a = t * .5 + c.p.id, r = c.spread * .7;
        const ex = wx + Math.cos(a) * r, ez = wz + Math.sin(a * 1.3) * r;
        let k = Renderer.put(m, ex, gy + .02, ez, .32, .14, .22, a); Renderer.col(m, k, C('#f2b632'));
        k = Renderer.put(m, ex + Math.cos(a) * .2, gy + .12, ez - Math.sin(a) * .2, .32, .05, .05, a + Math.sin(t * 2) * .4); Renderer.col(m, k, C('#d9a12c'));
        const dx = wx - Math.cos(a * .8) * r, dz = wz + Math.sin(a * .8) * r;
        k = Renderer.put(m, dx, gy + .02, dz, .3, .14, .16, -a * .8); Renderer.col(m, k, C('#c0563a'));
      }
    }
    Renderer.done(m);
  }

  // ---------- 차량·사람 ----------
  initAgents(){
    this.carMesh = this.inst('cars', this.box, this.lam(0xffffff), 400); this.carMesh.count = 0;
    this.carTop = this.inst('cartop', this.box, this.lam(0xffffff), 400); this.carTop.count = 0;
    const part = (k, g) => this.inst(k, g, this.lam(0xffffff), 600);
    this.pp = {head: part('phead', new THREE.SphereGeometry(.5, 8, 6)), body: part('pbody', this.box), armL: part('parmL', this.box), armR: part('parmR', this.box), legL: part('plegL', this.box), legR: part('plegR', this.box), acc: part('pacc', this.box), umb: part('pumb', new THREE.ConeGeometry(.5, .45, 10).translate(0, .225, 0)), stick: part('pstick', this.box)};
  }
  rebuildGraph(){
    const S = this.S; this.roadTiles = [];
    for (let y = S.bounds.y0; y <= S.bounds.y1; y++) for (let x = S.bounds.x0; x <= S.bounds.x1; x++) { const i = IDX(x, y); if (S.road[i] && !S.pave[i]) this.roadTiles.push(i); }
    this.sigSet = new Map(); for (const s of (this.signals || [])) this.sigSet.set(s.i, s);
    this.inter = new Set(); for (const i of this.roadTiles) if (this.exits(i).length >= 3) this.inter.add(i);
    // 붙어 있는 교차로 칸을 하나의 묶음으로(보행자는 묶음 단위로 건너기 시작)
    this.clu = new Map(); let cid = 0;
    for (const i of this.inter) { if (this.clu.has(i)) continue; const st = [i]; this.clu.set(i, cid);
      while (st.length) { const j = st.pop(); for (const d of this.exits(j)) { const x = j % N + [1,0,-1,0][d], y = ((j / N) | 0) + [0,1,0,-1][d]; const k = IDX(x, y); if (this.inter.has(k) && !this.clu.has(k)) { this.clu.set(k, cid); st.push(k); } } }
      cid++; }
    // 인원 목표
    this.evTiles = []; this.stTiles = []; const live = (S.events || []).filter(e => e.status === 'live');
    const sts = Object.values(S.blds).filter(b => ['subway', 'ktx', 'mrail', 'terminal'].includes(b.fac) && b.done !== undefined); if (sts.length) for (const i of this.roadTiles) { const x = i % N, y = (i / N) | 0; if (sts.some(b => x >= b.x - 2 && x <= b.x + b.w + 1 && y >= b.y - 2 && y <= b.y + b.h + 1)) this.stTiles.push(i); }
    for (const e of live) { const r = Math.min(6, EVENTS[e.type].r); for (const i of this.roadTiles) { const x = i % N, y = (i / N) | 0; if (Math.hypot(x - e.x, y - e.y) <= r) this.evTiles.push(i); } }
    const want = Math.min(320, Math.round(Math.sqrt(S.pop + S.jobs) * 2.2)), wantP = Math.min(this.evTiles.length ? 600 : 520, Math.round(Math.sqrt(S.pop) * 3.2) + (this.evTiles.length ? 160 : 0));
    if (this.evTiles.length && this.peds) this.peds = this.peds.filter(() => Math.random() < .6); // 축제가 열리면 사람들 일부가 행사장 쪽으로
    if (!this.roadTiles.length) { this.cars = []; this.peds = []; return; }
    const bz = this.cars.filter(c => c.route && S.road[c.i]); this.cars = this.cars.filter(c => !c.route && S.road[c.i]);
    while (this.cars.length < want) this.cars.push(this.newCar());
    this.cars.length = Math.min(this.cars.length, want); this.cars.push(...bz);
    this.peds = this.peds.filter(p => S.road[p.i]);
    while (this.peds.length < wantP) this.peds.push(this.newPed());
    this.peds.length = Math.min(this.peds.length, wantP);
    this.setupBuses();
  }
  // ---------- 버스 노선: 정류장 사이를 실제로 오가며 정차 ----------
  setupBuses(){
    const S = this.S, stops = Object.values(S.blds).filter(b => b.kind === 'fac' && b.fac === 'bus');
    const key = stops.map(s => s.id).join(',') + '|' + this.roadTiles.length + '|' + (S.ver || 0);
    if (key === this._busKey) return; this._busKey = key;
    const old = this.cars.filter(c => c.route); this.cars = this.cars.filter(c => !c.route);
    this.busRoutes = []; this.stopWait = this.stopWait || {};
    this.intercity(); this.tourBus();
    if (!stops.length) return;
    const ok = new Set(this.roadTiles), D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const field = i0 => { const f = new Int32Array(N * N).fill(-1); f[i0] = 0; const q = [i0]; for (let h = 0; h < q.length; h++) { const i = q[h]; for (const d of this.exits(i)) { const j = IDX(i % N + D[d][0], ((i / N) | 0) + D[d][1]); if (f[j] < 0) { f[j] = f[i] + 1; q.push(j); } } } return f; };
    const tileOf = st => { const i = IDX(st.x, st.y); if (ok.has(i)) return i; for (const [dx, dy] of D) { const j = IDX(st.x + dx, st.y + dy); if (ok.has(j)) return j; } return -1; };
    const pts = stops.map(st => ({id: st.id, x: st.x, y: st.y, line: st.line || 1, i: tileOf(st)})).filter(p => p.i >= 0);
    const used = new Set();
    for (const p of pts) { if (used.has(p.id)) continue; p.f = p.f || field(p.i);
      const grp = pts.filter(q => q.id === p.id || (!used.has(q.id) && q.line === p.line && p.f[q.i] >= 0)); grp.forEach(q => used.add(q.id));
      // 순서: 가까운 정류장부터 차례로
      const want = S.lineOrder?.['bus:' + p.line]; let ord;
      if (want && want.length) { ord = want.map(id => grp.find(q => q.id === id)).filter(Boolean); for (const q of grp) if (!ord.includes(q)) ord.push(q); }
      else { ord = [grp[0]]; const rest = grp.slice(1); while (rest.length) { const a = ord[ord.length - 1]; a.f = a.f || field(a.i); rest.sort((u, v) => a.f[u.i] - a.f[v.i]); ord.push(rest.shift()); } }
      if (ord.length === 1) { // 정류장이 하나면 시청 앞(없으면 먼 길 끝)을 종점으로
        const ch = Object.values(S.blds).find(b => b.fac === 'cityhall' || b.fac === 'townhall'); let tgt = -1, best = 1e9;
        const f0 = ord[0].f; for (const i of this.roadTiles) { if (f0[i] < 4) continue; const sc = ch ? Math.hypot(i % N - ch.x, ((i / N) | 0) - ch.y) : -Math.min(f0[i], 30); if (sc < best) { best = sc; tgt = i; } }
        if (tgt >= 0) ord.push({id: 'end', x: tgt % N, y: (tgt / N) | 0, i: tgt, virt: true});
      }
      for (const q of ord) q.f = q.f || field(q.i);
      const r = {stops: ord, line: p.line}; this.busRoutes.push(r);
      const nb = ord.length < 2 ? 0 : (lineCars(S, 'bus:' + p.line) || Math.min(4, Math.max(1, Math.round(ord.length / 2.5))));
      for (let k = 0; k < nb; k++) { const at = ord[(k * Math.ceil(ord.length / nb)) % ord.length], prev = old.find(c => c.busKey === p.line + ':' + r.stops.map(s => s.id).join() + k);
        const ex = this.exits(at.i); const d = ex.length ? ex[0] : 0;
        this.cars.push(prev && ok.has(prev.i) ? Object.assign(prev, {route: r, tgt: prev.tgt % ord.length, color: C(lineColor(p.line))}) : {i: at.i, d, pd: d, s: .5, v: 0, color: C(lineColor(p.line)), kind: 'bus', wait: 0, route: r, tgt: (ord.indexOf(at) + 1) % ord.length, dwell: 0, busKey: p.line + ':' + r.stops.map(s => s.id).join() + k}); }
    }
  }
  tourBus(){ const S = this.S, ids = (S.tour || []).filter(id => S.blds[id]); if (ids.length < 2) return; const ok = new Set(this.roadTiles), D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const field = i0 => { const f = new Int32Array(N * N).fill(-1); f[i0] = 0; const q = [i0]; for (let h = 0; h < q.length; h++) { const i = q[h]; for (const d of this.exits(i)) { const j = IDX(i % N + D[d][0], ((i / N) | 0) + D[d][1]); if (f[j] < 0) { f[j] = f[i] + 1; q.push(j); } } } return f; };
    const stops = []; for (const id of ids) { const b = S.blds[id]; let t = -1; for (let r = 0; r <= 2 && t < 0; r++) for (let y = b.y - r; y < b.y + b.h + r && t < 0; y++) for (let x = b.x - r; x < b.x + b.w + r; x++) { const i = IDX(x, y); if (ok.has(i)) { t = i; break; } } if (t >= 0) stops.push({id: 'tour' + id, x: t % N, y: (t / N) | 0, i: t}); }
    if (stops.length < 2) return; const f0 = field(stops[0].i); if (stops.some(s => f0[s.i] < 0)) return; for (const s of stops) s.f = field(s.i);
    const r = {stops, line: 'tour'}; this.busRoutes.push(r); for (let k = 0; k < 2; k++) { const at = stops[k % stops.length], ex = this.exits(at.i); this.cars.push({i: at.i, d: ex[0] || 0, pd: ex[0] || 0, s: .5, v: 0, color: C('#8e44ad'), kind: 'bus', wait: 0, route: r, tgt: (k + 1) % stops.length, dwell: 0, busKey: 'tour' + k}); } }
  intercity(){ // 시외버스: 터미널 ↔ 국도 끝(라이벌 도시 방향)
    const S = this.S, tm = Object.values(S.blds).find(b => b.fac === 'terminal' && b.done !== undefined), ry = S.flags.nationalRoad; if (!tm || ry == null) return;
    const ok = new Set(this.roadTiles), D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let a = -1;
    for (let dy = -1; dy <= tm.h && a < 0; dy++) for (let dx = -1; dx <= tm.w; dx++) { const i = IDX(tm.x + dx, tm.y + dy); if (ok.has(i)) { a = i; break; } } if (a < 0) return;
    const bd = S.bounds, ends = [IDX(bd.x0, ry), IDX(bd.x1, ry)].filter(i => ok.has(i)); if (!ends.length) return;
    const field = i0 => { const f = new Int32Array(N * N).fill(-1); f[i0] = 0; const q = [i0]; for (let h = 0; h < q.length; h++) { const i = q[h]; for (const d of this.exits(i)) { const j = IDX(i % N + D[d][0], ((i / N) | 0) + D[d][1]); if (f[j] < 0) { f[j] = f[i] + 1; q.push(j); } } } return f; };
    const fa = field(a); const e = ends.filter(i => fa[i] >= 0).sort((u, v) => fa[u] - fa[v])[0]; if (e == null) return;
    const r = {stops: [{id: 'tm', x: a % N, y: (a / N) | 0, i: a, f: fa}, {id: 'edge', x: e % N, y: (e / N) | 0, i: e, f: field(e), virt: true}], line: 'ic'}; this.busRoutes.push(r);
    const n = S.stage >= 4 ? 2 : 1; for (let k = 0; k < n; k++) { const at = r.stops[k % 2], ex = this.exits(at.i); this.cars.push({i: at.i, d: ex[0] || 0, pd: ex[0] || 0, s: .5, v: 0, color: C('#3d5a80'), kind: 'bus', wait: 0, route: r, tgt: (k + 1) % 2, dwell: 0, busKey: 'ic' + k}); } }
  busDir(c, i, allowBack){ // i 칸에서 목표 정류장 쪽으로 가는 방향
    const f = c.route.stops[c.tgt].f, D = [[1, 0], [0, 1], [-1, 0], [0, -1]]; let best = -1, bv = 1e9;
    for (const d of this.exits(i)) { if (!allowBack && d === (c.d + 2) % 4) continue; const j = IDX(i % N + D[d][0], ((i / N) | 0) + D[d][1]); const v = f[j] < 0 ? 1e8 : f[j]; if (v < bv) { bv = v; best = d; } }
    return best;
  }
  spawnPd(i, d){ const ex = this.exits(i); if (ex.length === 2 && ex[0] !== (ex[1] + 2) % 4) { const o = ex[0] === d ? ex[1] : ex[0]; return (o + 2) % 4; } return d; }
  newCar(){
    let i, d, s = Math.random();
    for (let k = 0; k < 12; k++) { i = this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)]; const dirs = this.exits(i); d = dirs.length ? dirs[Math.floor(Math.random() * dirs.length)] : 0;
      if (this.inter && this.inter.has(i)) continue; if (!this.cars.some(c => c.i === i && c.d === d && Math.abs(c.s - s) < .5)) break; }
    const types = [['#f4f4f4', 1], ['#2b2f36', 1], ['#9aa3ab', 1], ['#c0392b', .5], ['#2f80ed', .4], ['#e67e22', .3, 'taxi']];
    let r = Math.random() * types.reduce((a, t) => a + t[1], 0), ty = types[0]; for (const t of types) { r -= t[1]; if (r <= 0) { ty = t; break; } }
    return {i, d, pd: this.spawnPd(i, d), s, v: 0, color: C(ty[0]), kind: ty[2] || 'car', wait: 0};
  }
  exits(i){ const S = this.S, x = i % N, y = (i / N) | 0, out = []; [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([dx, dy], d) => { const xx = x + dx, yy = y + dy; if (xx >= S.bounds.x0 && yy >= S.bounds.y0 && xx <= S.bounds.x1 && yy <= S.bounds.y1) { const j = IDX(xx, yy); if (S.road[j] && !S.pave[j]) out.push(d); } }); return out; }
  newPed(){
    const r0 = Math.random(), i = this.evTiles && this.evTiles.length && r0 < .45 ? this.evTiles[Math.floor(Math.random() * this.evTiles.length)] : this.stTiles && this.stTiles.length && r0 > .86 ? this.stTiles[Math.floor(Math.random() * this.stTiles.length)] : this.roadTiles[Math.floor(Math.random() * this.roadTiles.length)];
    const S = this.S, ages = S.ages, r = Math.random();
    const age = r < ages.y ? 'y' : r < ages.y + ages.f ? 'f' : 'o';
    const shirts = ['#2f5f9e', '#c0392b', '#f2f2f2', '#27ae60', '#8e44ad', '#f39c12', '#34495e', '#e8a0b4', '#7f8c8d', '#d35400'];
    const x = i % N, y = (i / N) | 0; const near = S.occ[IDX(x + 1, y)] || S.occ[IDX(x, y + 1)] || S.occ[IDX(x - 1, y)] || S.occ[IDX(x, y - 1)];
    const nb = near ? S.blds[near] : null;
    let outfit = 'casual'; if (nb && (nb.zone === 4 || nb.kind === 'corp' || nb.fac === 'cityhall')) outfit = 'suit'; if (nb && ['elem', 'middle', 'high'].includes(nb.fac)) outfit = 'school';
    const acc = age === 'o' ? (Math.random() < .3 ? 'cane' : null) : age === 'f' ? (Math.random() < .2 ? 'stroller' : Math.random() < .3 ? 'bag' : null) : (Math.random() < .35 ? 'bag' : null);
    const ex0 = this.exits(i); const d0 = ex0.length ? ex0[Math.floor(Math.random() * ex0.length)] : 0;
    return {i, d: d0, pd: this.spawnPd(i, d0), cross: this.inter && this.inter.has(i) ? i : -1, s: Math.random(), side: Math.random() < .5 ? -1 : 1, sp: .18 + Math.random() * .12 - (age === 'o' ? .07 : 0), ph: Math.random() * 6,
      shirt: outfit === 'suit' ? C(Math.random() < .5 ? '#2b2f36' : '#3a4a60') : outfit === 'school' ? C('#20304a') : C(shirts[Math.floor(Math.random() * shirts.length)]),
      pants: C(outfit === 'suit' ? '#22262c' : ['#2c3e50', '#3b3b3b', '#5d6d7e', '#7a5c3a', '#1f2f4a'][Math.floor(Math.random() * 5)]),
      hair: C(age === 'o' ? (Math.random() < .6 ? '#bdbdbd' : '#3a2a22') : ['#1b1613', '#2e221b', '#4a3022', '#6b4630'][Math.floor(Math.random() * 4)]),
      skin: C(['#f1d2b6', '#e9c3a3', '#dcae8a'][Math.floor(Math.random() * 3)]), h: age === 'y' ? 1 : age === 'f' ? .98 : .92, acc, umb: C(shirts[Math.floor(Math.random() * shirts.length)])};
  }
  sigState(sig){ // 신호: 가로/세로 번갈아, 8초 + 황색 1.5초
    const cyc = 15, t = (this.t + (sig.i % 7) * 1.3) % cyc;
    return t < 6 ? {h: 'g', v: 'r'} : t < 7.5 ? {h: 'y', v: 'r'} : t < 13.5 ? {h: 'r', v: 'g'} : {h: 'r', v: 'y'};
  }
  // 칸 안의 경로: 앞 절반은 들어온 방향, 뒤 절반은 나가는 방향(굽은 길에서 모서리를 따라 돎)
  pathPos(x, y, pd, d, s, off){
    const D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    if (pd === d || pd === (d + 2) % 4) { const [dx, dy] = D[d]; return [x + .5 + dx * (s - .5) - dy * off, y + .5 + dy * (s - .5) + dx * off, dx, dy]; }
    const [ax, ay] = D[pd], [bx, by] = D[d];
    // 모서리 점: 두 차선 중심선의 교점
    const cx = x + .5 - ay * off - by * off, cy = y + .5 + ax * off + bx * off;
    const sx = x + .5 - ax * .5 - ay * off, sy = y + .5 - ay * .5 + ax * off; // 들어온 가장자리
    const ex = x + .5 + bx * .5 - by * off, ey = y + .5 + by * .5 + bx * off; // 나가는 가장자리
    const l1 = Math.hypot(cx - sx, cy - sy), l2 = Math.hypot(ex - cx, ey - cy), t = s * (l1 + l2);
    if (t < l1) { const k = t / Math.max(1e-6, l1); return [sx + (cx - sx) * k, sy + (cy - sy) * k, ax, ay]; }
    const k = (t - l1) / Math.max(1e-6, l2); return [cx + (ex - cx) * k, cy + (ey - cy) * k, bx, by];
  }
  animateAgents(dt){
    const S = this.S, cm = this.carMesh, ct = this.carTop; cm.count = 0; ct.count = 0; const aq = {}; // 외부 모델(차·사람) 이번 프레임 목록
    if (this.dbg) { this.dbg.cars = []; this.dbg.peds = []; }
    const P = this.pp; for (const k in P) P[k].count = 0;
    if (!this.roadTiles || !this.roadTiles.length) { Renderer.done(cm); Renderer.done(ct); for (const k in P) Renderer.done(P[k]); return; }
    const D = [[1, 0], [0, 1], [-1, 0], [0, -1]], AX = d => d % 2 === 0 ? 'h' : 'v';
    const inB = (x, y) => x >= S.bounds.x0 && x <= S.bounds.x1 && y >= S.bounds.y0 && y <= S.bounds.y1;
    const nextOf = (i, d) => { const x = i % N + D[d][0], y = ((i / N) | 0) + D[d][1]; if (!inB(x, y)) return -1; const j = IDX(x, y); return S.road[j] && !S.pave[j] ? j : -1; };
    // 신호등 램프 색
    const lamp = this.groups.signallamp;
    if (lamp && this.signals) { for (const sig of this.signals) { const st = this.sigState(sig); for (const [k, ax] of sig.lamps) { const s = st[ax]; Renderer.col(lamp, k, s === 'g' ? C('#2ecc71') : s === 'y' ? C('#f1c40f') : C('#e74c3c')); } } lamp.instanceColor.needsUpdate = true; }
    // 교차로 점유: 안에 있는 차(진입 축), 건너는 사람(걷는 축)
    const occCar = new Map(), occPed = new Map();
    for (const c of this.cars) if (this.inter.has(c.i)) { const o = occCar.get(c.i) || occCar.set(c.i, []).get(c.i); o.push(c); }
    for (const p of this.peds) if (p.cross >= 0) { const o = occPed.get(p.cross) || occPed.set(p.cross, []).get(p.cross); o.push(p); }
    // 차선 점유(같은 칸·같은 방향)
    const lane = new Map();
    for (const c of this.cars) { const k = c.i * 4 + c.d; (lane.get(k) || lane.set(k, []).get(k)).push(c); }
    const night = this.U.uNight.value;
    const tg = this.ctrl.target, camD = this.cam.position.distanceTo(tg), R2 = Math.pow(25 + camD * .9, 2);
    const near = i => { const dx = i % N - N / 2 - tg.x, dz = ((i / N) | 0) - N / 2 - tg.z; return dx * dx + dz * dz < R2; };
    const STOP = .74; // 정지선
    for (const c of this.cars) {
      const lvl = S.road[c.i] || 1, vmax = [0, .9, 1.6, 2.2, 2.6][lvl];
      if (c.nd === undefined) c.nd = c.d;
      // 앞차 간격(같은 칸, 다음 칸)
      let gap = 1e9;
      let gc = null;
      for (const o of (lane.get(c.i * 4 + c.d) || [])) if (o !== c && o.s > c.s && o.s - c.s < gap) { gap = o.s - c.s; gc = o; }
      const ni = nextOf(c.i, c.d);
      if (gap === 1e9 && ni >= 0) for (const o of (lane.get(ni * 4 + c.d) || [])) if (1 - c.s + o.s < gap) { gap = 1 - c.s + o.s; gc = o; }
      let want = vmax; const stuck = (c.wt || 0) > 3.5;
      if (stuck) gap = 1e9;
      if (gap < .6) want = Math.max(0, (gap - .32) * vmax * 2.5);
      // 다음 칸이 교차로면: 신호·점유·보행자 확인 후 정지선에서 대기
      if (ni >= 0 && this.inter.has(ni) && c.s < STOP + .02) {
        if (c.plan === undefined || c.planAt !== ni) { const ex = this.exits(ni).filter(d => d !== (c.d + 2) % 4); c.plan = ex.length ? (ex.includes(c.d) && Math.random() < .6 ? c.d : ex[Math.floor(Math.random() * ex.length)]) : (c.d + 2) % 4; if (c.route) { const bd = this.busDir(c, ni); if (bd >= 0) c.plan = bd; } c.planAt = ni; }
        let go = true; const inI = this.inter.has(c.i);
        const sig = inI ? null : this.sigSet.get(ni);
        if (sig) { if (this.sigState(sig)[AX(c.d)] !== 'g') { go = false; c.redHold = true; } }
        else if (!inI) { // 신호 없는 교차로: 직진 큰길이 우선, 작은 길은 일단정지
          const fwd = nextOf(ni, c.d), lvl0 = S.road[ni] || 1;
          const perp = [1, 3].map(k => nextOf(ni, (c.d + k) % 4)).filter(j => j >= 0).map(j => S.road[j]);
          const major = fwd >= 0 && (S.road[fwd] || 0) >= Math.max(0, ...perp);
          if (!major) { c.stopT = (c.stopT || 0) + (c.s > STOP - .08 ? dt : 0); if (c.stopT < .6) go = c.s < STOP - .08; if (!go) c.redHold = true; }
          // 작은 길 차는 큰길에 다가오는 차가 있으면 기다림
          if (!major && go && !stuck) for (const o of this.cars) { if (o === c) continue; if (nextOf(o.i, o.d) === ni && o.s > .45 && AX(o.d) !== AX(c.d)) { go = false; break; } }
        }
        const inside = occCar.get(ni) || [];
        let carBlock = false;
        if (inside.some(o => AX(o.d) !== AX(c.d) || (o.d !== c.d && o.d !== (c.d + 2) % 4))) carBlock = true;
        if (!sig && inside.length) carBlock = true;
        if (carBlock && !stuck) go = false;
        if (inI && !carBlock) go = true; // 붙은 교차로 안: 신호는 무시, 다른 차와는 겹치지 않게
        const turning = c.plan !== c.d;
        for (const p of (occPed.get(ni) || [])) if (AX(p.d) !== AX(c.d) || turning) { go = false; c.pedHold = true; }
        if (!go && c.s > STOP - .25) want = Math.min(want, Math.max(0, (STOP - c.s) * 8));
      }
      if (gap < .34) want = 0;
      // 톨게이트: 바깥(고속도로)에서 들어오는 차는 요금소에서 잠깐 서고 통행료를 냄(1대 중 1대꼴로 하이패스는 서지 않음)
      const gt = this._gates && this._gates.get(c.i);
      if (gt && !c.route) { const inb = D[c.d][0] === -gt.dir, won = [0, 600, 1200, 2400][S.fares?.ic ?? 2] || 0;
        if (inb && won && c.tollAt !== c.i && c.s >= .3) { const hp = (c.hp ??= Math.random() < .35); if (!hp) { c.tollT = (c.tollT || 0) + dt; want = 0; c.redHold = true; }
          if (hp || c.tollT > .8) { c.tollAt = c.i; c.tollT = 0; (this.tollPops ||= []).push({x: gt.x, z: gt.z, y: gt.gy + .62, t: 0, text: `+${won.toLocaleString()}원`}); if (this.tollPops.length > 8) this.tollPops.shift(); } } }
      else if (c.tollAt !== undefined && c.tollAt !== c.i && !(this._gates && this._gates.has(c.i))) c.tollAt = undefined;
      if (c.route) { const tg = c.route.stops[c.tgt];
        if (!(c.dwell > 0) && c.i === tg.i && c.s >= .42 && c.s < .8) { c.dwell = tg.virt ? 2 : 3.2; }
        if (c.dwell > 0) { want = 0; c.v = Math.min(c.v, .3); c.dwell -= dt; c.redHold = true; const w = this.stopWait; if (!tg.virt && w[tg.id] >= 1 && ((c.board = (c.board || 0) + dt) > .55)) { c.board = 0; w[tg.id]--; }
          if (c.dwell <= 0) { c.tgt = (c.tgt + 1) % c.route.stops.length; const bd = this.busDir(c, c.i, true); if (bd >= 0 && bd === (c.d + 2) % 4) { c.d = bd; c.pd = bd; c.s = 1 - c.s; } else if (bd >= 0 && bd !== c.d) { c.pd = c.d; c.d = bd; } } } }
      c.why = c.pedHold ? 'ped' : c.redHold ? 'red' : gap < .6 ? 'gap' : 'other'; c.held = !!(c.redHold || c.pedHold || (gap < .6 && gc && gc.held && gc.v < .05)); c.wt = (c.v < .05 && !c.held) ? (c.wt || 0) + dt : 0; c.redHold = false; c.pedHold = false;
      c.v += (want - c.v) * Math.min(1, dt * (want < c.v ? 12 : 3));
      if (c.v < .01 && want < .01) c.v = 0;
      c.s = Math.min(c.s + c.v * dt * .6, ni >= 0 || this.inter.has(c.i) ? 9 : 1);
      if (c.s >= 1) {
        if (ni < 0) { c.d = (c.d + 2) % 4; c.pd = c.d; c.s = 0; c.v = 0; }
        else {
          let nd = c.d;
          if (this.inter.has(ni)) nd = c.plan ?? c.d;
          else { const ex = this.exits(ni).filter(d => d !== (c.d + 2) % 4); if (ex.length && !ex.includes(c.d)) nd = ex[0]; else if (!ex.length) nd = (c.d + 2) % 4; }
          if (c.route && !this.inter.has(ni)) { const f = c.route.stops[c.tgt].f; if (f[ni] === 0 || (f[ni] > 0 && this.exits(ni).length === 1)) nd = c.d; }
          // 들어갈 차선 입구가 막혀 있으면 기다림(합류 양보)
          const blocked = !stuck && (lane.get(ni * 4 + nd) || []).some(o => o !== c && o.s < .45);
          if (blocked) { c.s = 1; c.v = 0; c.why = 'merge'; }
          else { const L = lane.get(c.i * 4 + c.d); if (L) L.splice(L.indexOf(c), 1); c.pd = c.d; c.i = ni; c.s -= 1; c.stopT = 0; c.d = nd; c.plan = undefined; (lane.get(ni * 4 + nd) || lane.set(ni * 4 + nd, []).get(ni * 4 + nd)).push(c); }
        }
      }
      if (!near(c.i)) continue;
      const x = c.i % N, y = (c.i / N) | 0, w = ROADS[S.road[c.i] || 1].w;
      const off = w * (lvl >= 3 ? .3 : .22);
      const [px, py, ddx, ddy] = this.pathPos(x, y, c.pd ?? c.d, c.d, c.s, off);
      const [wx, wz] = W2(px - .5, py - .5), gy = (S.t[c.i] === T.RIVER ? this.deckY(c.i) - .02 : this.groundY(px, py)) + .06;
      const ang = Math.atan2(-ddy, ddx), big = c.kind === 'bus'; if (c.route) c.pos = [px - .5, py - .5];
      if (this.dbg) this.dbg.cars.push([px, py, c.d, big, c.i, this.inter.has(c.i) ? 'I' : this.exits(c.i).length, c.v, c.s]);
      let k;
      if (!big && this.modelsReady && this.carModel(c)) { const M = MODELS[c.mk], s3 = .28 / M.size[2]; this.mput(c.mk, wx, gy - .055, wz, ang + Math.PI / 2, s3, s3, s3, c.tint, aq); }
      else if (big) { k = Renderer.put(cm, wx, gy, wz, .54, .17, .15, ang); Renderer.col(cm, k, c.color);
        k = Renderer.put(ct, wx, gy + .075, wz, .5, .06, .155, ang); Renderer.col(ct, k, night > .4 ? C('#ffe3a0') : C('#22303c'));
        k = Renderer.put(ct, wx, gy + .17, wz, .48, .02, .13, ang); Renderer.col(ct, k, C('#e8ecef')); }
      else { k = Renderer.put(cm, wx, gy, wz, big ? .5 : .26, big ? .16 : .08, big ? .13 : .12, ang); Renderer.col(cm, k, c.color);
      k = Renderer.put(ct, wx - ddx * .02, gy + (big ? .16 : .08), wz - ddy * .02, big ? .48 : .14, big ? .02 : .06, big ? .12 : .1, ang); Renderer.col(ct, k, big ? c.color.clone().multiplyScalar(.8) : night > .4 ? C('#ffe9a8') : C('#33414f'));
      }
      if (c.v < .05 && ni >= 0 && this.inter.has(ni)) { k = Renderer.put(ct, wx - ddx * .13, gy + .03, wz - ddy * .13, .02, .03, .1, ang); Renderer.col(ct, k, C('#ff2a1a')); } // 브레이크등
    }
    Renderer.done(cm); Renderer.done(ct);
    this.tollPops = this.tollPops || [];
    {
      for (let n = this.tollPops.length - 1; n >= 0; n--) { const tp = this.tollPops[n]; tp.t += dt; if (tp.t > 1.5) this.tollPops.splice(n, 1); } }
    // 정류장에서 버스 기다리는 사람(버스가 서면 한 명씩 탐)
    if (this.busRoutes && this.busRoutes.length && this.modelsReady) { const w = this.stopWait, F = ['character-female-b', 'character-male-c', 'character-female-e', 'character-male-a'];
      for (const r of this.busRoutes) for (const st of r.stops) { if (st.virt) continue;
        w[st.id] = Math.min(4, (w[st.id] || 0) + dt / 5); const n = Math.floor(w[st.id]); if (!n || !near(st.i)) continue;
        const hz = !!(S.road[IDX(st.x - 1, st.y)] || S.road[IDX(st.x + 1, st.y)]), [wx0, wz0] = W2(st.x, st.y), gy = this.groundY(st.x + .5, st.y + .5) + .03;
        for (let k = 0; k < n; k++) { const al = -.2 + k * .13, key = 'people/' + F[(st.id + k) % 4] + '#0', M = MODELS[key]; if (!M) continue; const s3 = .19 / M.size[1];
          const px = wx0 + (hz ? al : .3), pz = wz0 + (hz ? -.3 : al); this.mput(key, px, gy, pz, hz ? 0 : -Math.PI / 2, s3, s3, s3, undefined, aq); } } }
    // 사람: 보도로만 걷고, 교차로는 횡단보도 신호에 맞춰 건넘
    const rain = this.weatherKind === 'rain', showP = camD < 90;
    for (const p of this.peds) {
      if (p.cross === undefined || (p.cross < 0 && this.inter.has(p.i))) p.cross = this.inter.has(p.i) ? p.i : -1; // 길이 바뀌어 교차로가 된 칸도 반영
      const ni = nextOf(p.i, p.d);
      let spd = p.sp;
      if (ni >= 0 && this.inter.has(ni) && p.s > .86 && p.cross < 0) { // 교차로 앞에서 대기(건너는 중이면 멈추지 않음)
        const sig = this.sigSet.get(ni); let go = true; const cl = this.clu.get(ni);
        for (const c of this.cars) { if (this.clu.get(c.i) === cl && (AX(c.d) !== AX(p.d) || (c.plan !== undefined && c.plan !== c.d) || (c.pd ?? c.d) !== c.d)) { go = false; break; } }
        if ((occCar.get(ni) || []).some(c => AX(c.d) !== AX(p.d))) go = false;
        for (const c of this.cars) if (nextOf(c.i, c.d) === ni && (this.inter.has(c.i) || (c.s > .55 && c.v > .15)) && (AX(c.d) !== AX(p.d) || (c.plan !== undefined && c.plan !== c.d))) { go = false; break; }
        if (sig) { const st = this.sigState(sig)[AX(p.d)]; const left = (this.t + (sig.i % 7) * 1.3) % 15; const late = AX(p.d) === 'h' ? left > 4 : left > 11.5; if (st !== 'g' || late) go = false; }
        else if ((occCar.get(ni) || []).length) go = false;
        else for (const c of this.cars) { const cn = nextOf(c.i, c.d); if (cn === ni && c.s > .4 && AX(c.d) !== AX(p.d)) { go = false; break; } }
        if (!go) spd = 0;
      }
      if (p.cross >= 0 && ni >= 0 && p.s > .86) { // 건너는 중: 정지선을 이미 넘은 차에게만 양보(교착 방지)
        for (const c of this.cars) if ((nextOf(c.i, c.d) === ni && c.s > STOP || c.i === ni) && c.v > .1 && (AX(c.d) !== AX(p.d) || (c.plan !== undefined && c.plan !== c.d))) { spd = 0; break; }
      }
      if (p.cross >= 0 && spd > 0) spd *= 2.6; // 횡단보도는 빠르게 건넘
      p.s += spd * dt * .5;
      if (p.s >= 1) {
        if (ni >= 0) { p.cross = this.inter.has(ni) ? ni : -1; p.pd = p.d; p.i = ni; p.s -= 1;
          if (p.cross < 0) { const ex = this.exits(ni).filter(d => d !== (p.d + 2) % 4); if (ex.length && !ex.includes(p.d)) { const nd = ex[Math.floor(Math.random() * ex.length)]; if (nd === (p.d + (p.side > 0 ? 1 : 3)) % 4) p.side = p.side; p.d = nd; } } }
        else { p.d = (p.d + 2) % 4; p.pd = p.d; p.s = 0; p.side *= -1; p.cross = -1; }
      }
      if (p.cross >= 0 && p.i !== p.cross) p.cross = -1;
      if (!showP || !near(p.i)) continue;
      const x = p.i % N, y = (p.i / N) | 0, w = ROADS[S.road[p.i] || 1].w;
      const onBr = S.t[p.i] === T.RIVER, off = (onBr ? w / 2 + .02 : w / 2 + .1) * p.side; // 다리 위에선 상판 가장자리로
      const [px, py, ddx, ddy] = this.pathPos(x, y, p.pd ?? p.d, p.d, p.s, off);
      const [wx, wz] = W2(px - .5, py - .5), gy = (onBr ? this.deckY(p.i) + .04 : this.groundY(px, py)) + .02, ang = Math.atan2(-ddy, ddx);
      if (this.dbg) this.dbg.peds.push([px, py, p.i, this.inter.has(p.i) ? 'I' : this.exits(p.i).length, p.cross, p.d, p.side, spd]);
      if (this.modelsReady && this.pedModel(p)) { // 사람 모델: 걷기 4장면을 번갈아
        const f = spd > 0 ? Math.floor(((this.t * p.sp * 9 + p.ph) % 1 + 1) % 1 * 4) : 0, key = p.mk + '#' + f, M = MODELS[key];
        if (M) { const s3 = .19 * p.h / M.size[1]; this.mput(key, wx, gy - .01, wz, ang + Math.PI / 2, s3, s3, s3, undefined, aq);
          if (rain) { const sc0 = .06 * p.h; const k2 = Renderer.put(P.umb, wx, gy + .19 * p.h + sc0 * .2, wz, sc0 * 2.6, sc0 * .75, sc0 * 2.6); Renderer.col(P.umb, k2, p.umb); }
          continue; } }
      const sc = .06 * p.h, moving = spd > 0, sw = moving ? Math.sin(this.t * 7 * p.sp * 4 + p.ph) * .5 : 0;
      const fx = Math.cos(ang), fz = -Math.sin(ang);
      const legH = sc * 1.4, bodyH = sc * 1.5;
      const put = (m, ox, oy, oz, sx, sy, sz, color) => { if (m.count >= m.max) return; const o = DUMMY; o.position.set(wx + ox, gy + oy, wz + oz); o.rotation.set(0, ang, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); Renderer.col(m, m.count++, color); };
      const sideX = -fz * sc * .25, sideZ = fx * sc * .25;
      put(P.legL, sideX + fx * sw * sc * .3, 0, sideZ + fz * sw * sc * .3, sc * .28, legH, sc * .28, p.pants);
      put(P.legR, -sideX - fx * sw * sc * .3, 0, -sideZ - fz * sw * sc * .3, sc * .28, legH, sc * .28, p.pants);
      put(P.body, 0, legH, 0, sc * .5, bodyH, sc * .8, p.shirt);
      put(P.armL, sideX * 2.1 - fx * sw * sc * .3, legH + bodyH * .25, sideZ * 2.1 - fz * sw * sc * .3, sc * .2, bodyH * .75, sc * .2, p.shirt);
      put(P.armR, -sideX * 2.1 + fx * sw * sc * .3, legH + bodyH * .25, -sideZ * 2.1 + fz * sw * sc * .3, sc * .2, bodyH * .75, sc * .2, p.shirt);
      put(P.head, 0, legH + bodyH + sc * .42, 0, sc * .85, sc * .85, sc * .85, p.skin);
      if (rain) { // 우산: 손에서 올라온 손잡이 + 둥근 갓
        const ux = sideX * 1.2, uz = sideZ * 1.2, top = legH + bodyH + sc * 1.25;
        put(P.stick, ux, legH + bodyH * .55, uz, sc * .07, top - (legH + bodyH * .55), sc * .07, C('#3a3a3a'));
        put(P.umb, ux, top, uz, sc * 2.6, sc * .75, sc * 2.6, p.umb); }
      else if (p.acc === 'bag') put(P.acc, sideX * 2.4, legH + bodyH * .1, sideZ * 2.4, sc * .4, sc * .5, sc * .5, C('#6b4a2a'));
      else if (p.acc === 'stroller') put(P.acc, fx * sc * 1.4, 0, fz * sc * 1.4, sc * 1.2, sc * 1.4, sc * .9, C('#4a6fa0'));
      else if (p.acc === 'cane') put(P.acc, sideX * 2.6 + fx * sc * .5, 0, sideZ * 2.6 + fz * sc * .5, sc * .1, legH + bodyH * .5, sc * .1, C('#5a3e28'));
    }
    for (const k in P) Renderer.done(P[k]);
    this.flushModels(aq, 'ma:');
  }
  carModel(c){ if (c.mk !== undefined) return c.mk;
    const r = Math.random(), pool0 = c.kind === 'taxi' ? ['taxi'] : r < .5 ? ['sedan', 'hatchback-sports', 'sedan-sports'] : r < .78 ? ['suv', 'suv-luxury'] : r < .92 ? ['van', 'delivery'] : ['truck'];
    const P2 = pool('cars', pool0); c.mk = P2.length ? P2[Math.floor(Math.random() * P2.length)] : null; c.tint = c.color.clone().lerp(WHITE, .6); return c.mk; }
  pedModel(p){ if (p.mk !== undefined) return p.mk;
    const names = [...'abcdef'.split('').map(x => 'character-female-' + x), ...'abcdefg'.split('').map(x => 'character-male-' + x)];
    const n = names[Math.floor(Math.random() * names.length)]; p.mk = MODELS['people/' + n + '#0'] ? 'people/' + n : null; return p.mk; }

  // ---------- 날씨 ----------
  initWeather(){ const n = 1500, g = new THREE.BufferGeometry(); const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - .5) * 80; a[i * 3 + 1] = Math.random() * 30; a[i * 3 + 2] = (Math.random() - .5) * 80; } g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.precip = new THREE.Points(g, new THREE.PointsMaterial({color: 0xcfe3ff, size: .18, transparent: true, opacity: .7})); this.precip.visible = false; this.scene.add(this.precip); }
  weather(){ const S = this.S, m = dateOf(S).m, h = hash(S.day >> 3, 77); // 8일 단위(빠른 배속에서 비가 깜빡이지 않게)
    if (S.flags.weather && S.day <= S.flags.weather.until) return S.flags.weather.kind === '폭설' ? 'snow' : 'rain';
    if (m === 7 && h < .45) return 'rain'; if ((m === 12 || m <= 2) && h < .15) return 'snow'; if (h < .08) return 'rain'; return 'clear'; }

  // ---------- 프레임 ----------
  frame(dt, dayFrac){
    const S = this.S; this.t += dt;
    if (this.terrainDirty || S.ver !== this.lastVer) {
      const sk = dateOf(S).m;
      if (this.terrainDirty || S.ver !== this.lastVer) { this.updateTerrain(); this.rebuild(); }
      this.lastVer = S.ver; this.terrainDirty = false; this.lastMonth = sk;
    } else if (dateOf(S).m !== this.lastMonth) { this.lastMonth = dateOf(S).m; this.updateTerrain(); this.buildTrees(); }
    // 낮과 밤
    const t = dayFrac, ang = (t - .25) * Math.PI * 2; const sunY = Math.sin(ang), night = Math.min(1, Math.max(0, (.15 - sunY) / .35));
    this.U.uNight.value = night;
    const sunDir = new THREE.Vector3(Math.cos(ang) * .8, Math.max(.15, sunY), .45).normalize();
    this.U.uSun.value.copy(sunDir); this.sun.position.copy(sunDir).multiplyScalar(100);
    const dusk = Math.max(0, 1 - Math.abs(sunY) * 4) * (1 - night);
    const sunCol = new THREE.Color(1, .97, .9).lerp(new THREE.Color(1, .62, .38), dusk).multiplyScalar(1 - night * .85);
    this.U.uSunCol.value.copy(sunCol); this.sun.color.copy(sunCol); this.sun.intensity = 1.3 * (1 - night * .8);
    const sky = new THREE.Color(.72, .84, 1).lerp(new THREE.Color(.98, .7, .55), dusk * .6).lerp(new THREE.Color(.2, .25, .42), night);
    this.U.uSky.value.copy(sky); this.U.uGround.value.copy(new THREE.Color(.45, .48, .4).multiplyScalar(1 - night * .5));
    this.hemi.intensity = 1.7 - night * .9; this.hemi.color.copy(sky);
    this.scene.background = sky.clone(); this.U.uFog.value.copy(sky); this.U.uCam.value.copy(this.cam.position);
    this.U.uFogD.value = this.cam.position.distanceTo(this.ctrl.target) * 2.2;
    this.terrain.material.color.setScalar(1 - night * .4);
    // 날씨
    const w = this.weather(); this.weatherKind = w; this.precip.visible = w !== 'clear';
    if (this.precip.visible) { const p = this.precip.geometry.attributes.position.array, tg = this.ctrl.target, fall = w === 'snow' ? 3 : 18; this.precip.material.size = w === 'snow' ? .22 : .1; this.precip.material.color.set(w === 'snow' ? 0xffffff : 0xb8d0f0);
      for (let i = 0; i < p.length; i += 3) { p[i + 1] -= fall * dt; if (w === 'snow') p[i] += Math.sin(this.t + i) * dt * .3; if (p[i + 1] < 0) p[i + 1] += 30; }
      this.precip.position.set(tg.x, 0, tg.z); this.precip.geometry.attributes.position.needsUpdate = true; }
    this.animateSites(dt); this.animateAgents(dt); this.drawBusHint(); this.drawEvHint(); this.animateEvents(dt); this.animateTransit(dt); this.drawLineFocus(); this.drawGu(); this.drawEvZone();
    this.ctrl.update();
    this.r.render(this.scene, this.cam);
    this.updateLabels();
  }
  updateLabels(){
    const box = this.labelBox; if (!box) return;
    const dist = this.cam.position.distanceTo(this.ctrl.target); const all = [];
    if (dist < 120) for (const l of this.labels) if (l.kind === 'corp' || l.kind === 'land' || dist < 70) all.push(l);
    if (dist < 80) for (const s of (this.siteLabels || [])) { const [wx, wz] = W2(s.x - .5, s.y - .5); all.push({x: wx, z: wz, y: s.yy ?? .8, text: typeof s.text === 'function' ? s.text() : s.text, kind: 'site'}); }
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, v = new THREE.Vector3();
    for (const l of this.busLabels()) all.push(l);
    if (dist < 130) for (const l of this.evLabels()) all.push(l);
    if (this.lineFocus) (this.lineFocus.stops || []).forEach(([x, y], k) => { const [wx, wz] = W2(x, y); all.push({x: wx, z: wz, y: this.groundY(x + .5, y + .5) + 1.2, kind: 'bus', focusL: true, text: `${this.lineFocus.no ? this.lineFocus.no + '호선 ' : ''}${k + 1}번째`}); });
    if (this.evZone) for (const a of this.evZone.anchors.slice(0, 30)) { const [wx, wz] = W2(a.x - .5, a.y - .5); all.push({x: wx, z: wz, y: this.groundY(a.x, a.y) + 2, kind: 'sugg', text: `📍 ${a.name}`}); }
    for (const l of this.guLabels()) all.push(l);
    if (dist < 150 && this.S.rivals?.length) { const S = this.S, bd = S.bounds, ry = S.flags.nationalRoad; for (const r of S.rivals) { const lk = rivalLink(S, r); let x, y; if (r.dir === '동' || r.dir === '서') { x = r.dir === '동' ? bd.x1 : bd.x0; y = ry ?? (bd.y0 + bd.y1) / 2; } else { y = r.dir === '남' ? bd.y1 : bd.y0; x = (bd.x0 + bd.x1) / 2; } const [wx, wz] = W2(x, y); all.push({x: wx, z: wz, y: this.groundY(x + .5, y + .5) + 1.6, kind: lk ? 'sugg2' : 'facs', text: `${{동: '→', 서: '←', 남: '↓', 북: '↑'}[r.dir]} ${r.name} ${12 + Math.round((r.metro ? 40 : 0) + hash(r.name.length, 3) * 20)}km${lk ? '' : ' (연결 안 됨)'}`}); } }
    if (dist < 90) for (const tp of (this.evPops || [])) all.push({x: tp.x, z: tp.z, y: tp.y + tp.t * .5, text: tp.text, kind: 'toll'});
    if (dist < 90) for (const tp of (this.tollPops || [])) all.push({x: tp.x, z: tp.z, y: tp.y + tp.t * .6, text: '₩ ' + tp.text, kind: 'toll'});
    if (this.lineFocus) { const keep = all.filter(l => l.focusL); all.length = 0; all.push(...keep); }
    let html = '', n = 0; const placed = [];
    const pri = l => ({toll: -4, gu: -3.8, ev: -3.5, sugg: -3, warn: -2, dest: -2, bus: -1, sugg2: -1, corp: 0, land: 0, fac: 1, site: 2, facs: 3}[l.kind] ?? 2);
    const all2 = all.filter(l => l.kind !== 'facs' || dist < 45).sort((a, b) => pri(a) - pri(b));
    for (const l of all2) { v.set(l.x, l.y, l.z).project(this.cam); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) continue; if (n > 70) break;
      const x = (v.x * .5 + .5) * W; let y = (-v.y * .5 + .5) * H;
      const lw = String(l.text).length * 12 + 22, lh = 24; let ok = false; // 겹치면 위로 비켜 놓고, 그래도 겹치면 생략
      if (l.kind === 'toll') ok = true; // 통행료 표시는 부스 바로 위에 그대로
      for (let t = 0; t < 4 && !ok; t++) { const yy = y - t * 26; if (!placed.some(r => Math.abs(r[0] - x) < (r[2] + lw) / 2 && Math.abs(r[1] - yy) < lh)) { y = yy; ok = true; } }
      if (!ok) continue; placed.push([x, y, lw]); n++;
      html += `<div class="lb lb-${l.kind}${l.broken ? ' lb-broken' : ''}" style="transform:translate(${x.toFixed(0)}px,${y.toFixed(0)}px) translateX(-50%)">${l.kind === 'corp' ? `<i style="background:${l.color}"></i>` : ''}${l.text}</div>`; }
    if (html !== this._lh) { box.innerHTML = html; this._lh = html; }
  }
  // ---------- 선택·미리보기 ----------
  pick(cx, cy){
    const rect = this.canvas.getBoundingClientRect(); const v = new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.cam); const p = new THREE.Vector3();
    // 지형 높이를 고려: 두 번 보정
    let y = 0; for (let k = 0; k < 3; k++) { this.ground.constant = -y; if (!this.ray.ray.intersectPlane(this.ground, p)) return null; const tx = Math.floor(p.x + N / 2), ty = Math.floor(p.z + N / 2); y = this.groundY(tx + .5, ty + .5); }
    const tx = Math.floor(p.x + N / 2), ty = Math.floor(p.z + N / 2); if (tx < 0 || ty < 0 || tx >= N || ty >= N) return null; return {x: tx, y: ty};
  }
  setHover(t, rect){ if (!t) { this.hover.visible = false; return; } this.hover.visible = true;
    if (rect) { const [wx, wz] = W2(rect.x, rect.y); this.hover.scale.set(rect.w, 1, rect.h); this.hover.position.set(wx + (rect.w - 1) / 2, this.groundY(rect.x + rect.w / 2, rect.y + rect.h / 2) + .06, wz + (rect.h - 1) / 2); return; } // 시설은 부지 전체를 강조
    const [wx, wz] = W2(t.x, t.y); this.hover.scale.set(1, 1, 1); this.hover.position.set(wx, this.groundY(t.x + .5, t.y + .5) + .06, wz); }
  // 다리 상판 높이: 이어진 다리 구간 전체를 양쪽 강둑 도로 중 높은 쪽에 맞춤(턱 없이)
  deckY(i){ if (!this._deck || this._deckVer !== this._roadVer) { this._deck = new Map(); this._deckVer = this._roadVer; }
    if (this._deck.has(i)) return this._deck.get(i);
    const S = this.S, span = [i], seen = new Set([i]), ends = [];
    for (let h = 0; h < span.length; h++) { const j = span[h], x = j % N, y = (j / N) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const k = IDX(xx, yy); if (!S.road[k] || seen.has(k)) continue;
        if (S.t[k] === T.RIVER) { seen.add(k); span.push(k); } else ends.push([xx, yy, this.groundY(xx + .5, yy + .5) + .02]); } }
    // 강둑 도로 높이 사이를 거리 가중으로 부드럽게 잇고, 수면(-.18)보다는 위
    for (const j of span) { const x = j % N, y = (j / N) | 0; let v = .18;
      if (ends.length) { let sw = 0, sv = 0; for (const [ex, ey, eh] of ends) { const d = Math.hypot(ex - x, ey - y), wgt = 1 / (d * d); sw += wgt; sv += wgt * eh; } v = sv / sw; }
      this._deck.set(j, Math.max(v, -.18 + .1)); }
    return this._deck.get(i); }
  setPreview(cells){ const m = this.preview; m.count = 0; for (const [x, y, ok] of cells) { if (m.count >= 20000) break; const [wx, wz] = W2(x, y); const o = new THREE.Object3D(); o.position.set(wx, this.groundY(x + .5, y + .5) + .07, wz); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.instanceColor.setXYZ(m.count, ok ? .3 : 1, ok ? .85 : .3, ok ? .45 : .3); m.count++; } m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  // 버스 정류장 놓을 때: 기존 정류장·걸어서 닿는 범위·추천 자리 표시
  // ---------- 교통 운행: KTX 고가 철로·열차, 항만 배, 공항 비행기, 지하철(레이어·노선 포커스) ----------
  ktxTrack(b){ const S = this.S, dir = ktxDir(S, b), D = [[1, 0], [0, 1], [-1, 0], [0, -1]][dir], bd = S.bounds;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, horiz = dir % 2 === 0; // 역 가운데에서 시 경계 너머까지
    const len = horiz ? (D[0] > 0 ? bd.x1 - cx : cx - bd.x0) + 10 : (D[1] > 0 ? bd.y1 - cy : cy - bd.y0) + 10;
    return {dir, D, cx, cy, len, half: (horiz ? b.w : b.h) / 2}; }
  buildRails(props){ const S = this.S, put = (x, y, z, a, b2, c, col, ry = 0) => { const k = Renderer.put(props, x, y, z, a, b2, c, ry); Renderer.col(props, k, C(col)); };
    // 재개발 공사 구역: 가림막
    if (S.renewLock) for (const k in S.renewLock) { const i = +k, x = i % N, y = (i / N) | 0; if (S.road[i]) continue; const [wx, wz] = W2(x, y), gy = this.groundY(x + .5, y + .5); put(wx, gy, wz, .96, .03, .96, '#b49a6a'); if ((x + y) % 2) put(wx, gy, wz - .45, .96, .35, .04, '#2f6fcf'); }
    // 이웃 도시 스카이라인: 시 경계 바깥 멀리, 인구만큼(반투명 대신 옅은 색)
    const bd = S.bounds, cx0 = N / 2, cy0 = N / 2;
    for (const v of this.U.uLand?.value || []) v.set(1e5, 1e5, 1e5, 1e5);
    for (const r of S.rivals || []) { const D = {동: [1, 0], 서: [-1, 0], 남: [0, 1], 북: [0, -1]}[r.dir]; if (!D) continue; const dist = N / 2 + (this.edgeSea?.(r.dir, D[0] ? (S.flags.nationalRoad ?? N / 2) : N / 2) ? 74 : 22) + (r.metro ? 26 : 0), /* 바다 쪽이면 만 건너편 */ /* 지도 끝(특별시가 돼도 닿지 않는 곳) 너머 지평선에 */ n = Math.min(60, 8 + Math.round(Math.sqrt(r.pop) / 18)), tall = Math.min(9, 1 + Math.log10(Math.max(10, r.pop)) * 1.5 - 4 + (r.metro ? 3 : 0));
      let h0 = 0; for (const ch of r.name) h0 = (h0 * 31 + ch.charCodeAt(0)) % 1e6;
      const cxr = cx0, cyr = D[0] ? (S.flags.nationalRoad ?? cy0) : cy0, lk = rivalLink(S, r);
      { const L = this.U.uLand.value[['동', '서', '남', '북'].indexOf(r.dir)], near = dist - 16, far = dist + 400, [ax, az] = W2(cxr + D[0] * near - (D[0] ? 0 : 75), cyr + D[1] * near - (D[1] ? 0 : 75)), [bx2, bz2] = W2(cxr + D[0] * far + (D[0] ? 0 : 75), cyr + D[1] * far + (D[1] ? 0 : 75)); L.set(Math.min(ax, bx2), Math.min(az, bz2), Math.max(ax, bx2), Math.max(az, bz2)); } /* 맞은편 육지: 이 직사각형엔 만(바다)을 그리지 않음 */
      { const [bx, bz] = W2(cxr + D[0] * dist, cyr + D[1] * dist); put(bx, -.71, bz, D[0] ? 18 : 42, .04, D[0] ? 42 : 18, '#a9a69c'); } /* 도시 땅 */
      { const L0 = N / 2, L1 = dist - 9, mid = (L0 + L1) / 2, [rx, rz] = W2(cxr + D[0] * mid, cyr + D[1] * mid); put(rx, -.71, rz, D[0] ? L1 - L0 : (lk ? 1 : .7), .05, D[0] ? (lk ? 1 : .7) : L1 - L0, lk ? '#5d6168' : '#8a8578'); } /* 이어지는 길 */
      for (let k = 0; k < n; k++) { const a = hash(h0, k), b2 = hash(h0, k + 99), ox = (a - .5) * 34, oy = (b2 - .5) * 12; const x = cxr + D[0] * (dist + oy) + (D[0] ? 0 : ox), y = cyr + D[1] * (dist + oy) + (D[1] ? 0 : ox); const [wx, wz] = W2(x, y), hh = tall * (.3 + hash(h0, k + 7) * .9);
        if (Math.abs(D[0] ? y - cyr : x - cxr) < 1.2) continue; put(wx, -.7, wz, 1.4 + a * 1.4, hh + 1.5, 1.4 + b2 * 1.4, ['#c9d2dc', '#b7c3cf', '#d6dce3', '#aeb9c4'][k % 4]); }
      for (let k = 0; k < r.corps.length && k < 4; k++) { const x = cxr + D[0] * (dist + 4) + (D[0] ? 0 : 12 + k * 3), y = cyr + D[1] * (dist + 4) + (D[1] ? 0 : 12 + k * 3), [wx, wz] = W2(x, y); put(wx, -.7, wz, 3, 1.6, 2.2, '#a6a29a'); put(wx + .8, -.7, wz, .35, 4.5, .35, '#8d8a86'); } }
    for (const b of Object.values(S.blds)) {
      if ((b.fac === 'ktx' || b.fac === 'mrail') && b.done !== undefined) { const t = this.ktxTrack(b), H = 1.1; // 고가 철로: 역 반대편 끝까지 + 경계 너머
        for (let s0 = -t.half; s0 < t.len; s0 += 1) { const x = t.cx + t.D[0] * s0 - .5, y = t.cy + t.D[1] * s0 - .5, [wx, wz] = W2(x, y), gy = Math.max(-.1, this.groundY(x + .5, y + .5)), ry = t.dir % 2 ? 0 : Math.PI / 2;
          put(wx, gy + H, wz, .9, .12, 1.02, '#b9bec6', ry); put(wx + (t.dir % 2 ? -.18 : 0), gy + H + .12, wz + (t.dir % 2 ? 0 : -.18), t.dir % 2 ? .05 : 1.02, .04, t.dir % 2 ? 1.02 : .05, '#5a5f66'); put(wx + (t.dir % 2 ? .18 : 0), gy + H + .12, wz + (t.dir % 2 ? 0 : .18), t.dir % 2 ? .05 : 1.02, .04, t.dir % 2 ? 1.02 : .05, '#5a5f66');
          if (Math.round(s0) % 3 === 0 && s0 > t.half) put(wx, gy, wz, .22, H, .22, '#a3a8b0'); } }
      if ((b.fac === 'airport') && b.done !== undefined) { const ry0 = b.y + (b.h - 1) / 2 + b.h * .2; for (let x = b.x; x < b.x + b.w; x += 1) for (const dy of [-.55, .55]) { const [wx, wz] = W2(x, ry0 + dy); put(wx, this.groundY(x + .5, ry0) + .02, wz, .07, .05, .07, '#ffe28a'); } }
    } }
  vput(q, key, x, y, z, ry, s, col){ this.mput(key, x, y, z, ry, s, s, s, col, q); }
  animateTransit(dt){ const S = this.S, q = {}, T0 = this.t, night = this.U.uNight.value > .5;
    if (!this.modelsReady) return;
    for (const b of Object.values(S.blds)) { if (b.done === undefined) continue;
      if (b.fac === 'ktx' || b.fac === 'mrail') { // KTX·광역철도: 28초마다 도착→정차→출발
        const t = this.ktxTrack(b), P = 30, ph = (T0 + b.id * 3.7) % P; let s0;
        if (ph < 7) { const u = ph / 7; s0 = t.len * (1 - u) * (1 - u) ; } else if (ph < 13) s0 = 0; else if (ph < 20) { const u = (ph - 13) / 7; s0 = t.len * u * u; } else continue;
        const ry = Math.atan2(t.D[0], t.D[1]), cars = ['trains/train-electric-bullet-a', 'trains/train-electric-bullet-b', 'trains/train-electric-bullet-b', 'trains/train-electric-bullet-c'];
        cars.forEach((k, n) => { const ss = s0 - t.half + .2 + n * 1.18 - (ph >= 13 ? 0 : 0), x = t.cx + t.D[0] * ss - .5, y = t.cy + t.D[1] * ss - .5, [wx, wz] = W2(x, y), gy = Math.max(-.1, this.groundY(x + .5, y + .5)); this.vput(q, k, wx, gy + 1.1 + .16, wz, n === 0 ? ry + Math.PI : ry, .45); }); }
      if (b.fac === 'port') { // 항만: 컨테이너선이 들어와 대고, 컨테이너를 내리고 떠남
        const sea = this._portSea?.[b.id] ?? (this._portSea = this._portSea || {}, this._portSea[b.id] = this.seaDir(b)); if (sea == null) continue;
        const D = [[1, 0], [0, 1], [-1, 0], [0, -1]][sea], cx = b.x + b.w / 2, cy = b.y + b.h / 2, half = (sea % 2 === 0 ? b.w : b.h) / 2, L = 34;
        for (let n = 0; n < 2; n++) { const P = 52, ph = (T0 + n * 26 + b.id) % P; let s0, dock = false; if (ph < 14) { const u = ph / 14; s0 = half + 3 + L * (1 - u) * (1 - u); } else if (ph < 34) { s0 = half + 3; dock = true; } else if (ph < 48) { const u = (ph - 34) / 14; s0 = half + 3 + L * u * u; } else continue;
          const lat = (n ? -1 : 1) * (sea % 2 === 0 ? b.h : b.w) * .25, x = cx + D[0] * s0 + (sea % 2 ? lat : 0) - .5, y = cy + D[1] * s0 + (sea % 2 ? 0 : lat) - .5, [wx, wz] = W2(x, y);
          const ry = Math.atan2(D[0], D[1]) + (ph >= 34 ? 0 : Math.PI); this.vput(q, n ? 'ships/ship-cargo-b' : 'ships/ship-cargo-a', wx, -.2, wz, ry, .42);
          if (dock) { const u = ((ph - 14) % 4) / 4, k = Math.floor((ph - 14) / 4) % 3, from = half + 3, to = half - 1.2, ss = u < .5 ? from + (to - from) * u * 2 : to, x2 = cx + D[0] * ss + (sea % 2 ? lat : 0) - .5, y2 = cy + D[1] * ss + (sea % 2 ? 0 : lat) - .5, [cx2, cz2] = W2(x2, y2);
            this.vput(q, ['ships/cargo-container-a', 'ships/cargo-container-b', 'ships/cargo-container-c'][k], cx2, .9 + Math.sin(Math.min(1, u * 2) * Math.PI) * .6, cz2, ry, .45); } }
        const fb = (T0 * .05 + b.id) % 1, [fx, fz] = W2(cx + D[0] * (half + 10) + Math.cos(fb * 6.28) * 5 - .5, cy + D[1] * (half + 10) + Math.sin(fb * 6.28) * 5 - .5); this.vput(q, 'ships/boat-fishing-small', fx, -.2, fz, -fb * 6.28, .35); }
      if (b.fac === 'airport') { // 공항: 착륙 → 활주 → 계류장 → 이륙
        const ry0 = b.y + (b.h - 1) / 2 + b.h * .2, x0 = b.x, x1 = b.x + b.w - 1, apx = b.x + (b.w - 1) / 2 + b.w * (n => n)(.12), apy = b.y + (b.h - 1) / 2 - .2;
        for (let n = 0; n < 2; n++) { const P = 40, ph = (T0 + n * 20 + b.id) % P; let x, y = ry0, alt = 0, hd = Math.PI / 2;
          if (ph < 8) { const u = ph / 8; x = x0 - 40 * (1 - u); alt = 9 * (1 - u) * (1 - u) + .05; } else if (ph < 12) { const u = (ph - 8) / 4; x = x0 + (x1 - 3 - x0) * (1 - (1 - u) * (1 - u)); } else if (ph < 15) { const u = (ph - 12) / 3; x = x1 - 3 + (apx - x1 + 3) * u; y = ry0 + (apy - ry0) * u; hd = Math.atan2(apx - x1 + 3, apy - ry0); }
          else if (ph < 23) { x = apx + (n ? 2.2 : 0); y = apy; hd = 0; } else if (ph < 27) { const u = (ph - 23) / 4; x = apx + (x0 + 1 - apx) * u; y = apy + (ry0 - apy) * u; hd = Math.atan2(x0 + 1 - apx, ry0 - apy); } else if (ph < 31) { const u = (ph - 27) / 4; x = x0 + 1 + (x1 - x0 - 1) * u * u; } else { const u = (ph - 31) / 9; x = x1 + 45 * u; alt = 12 * u * u + .05; }
          if (x == null) continue; const [wx, wz] = W2(x, y); this._planes = this._planes || []; this._planes.push([wx, Math.max(this.groundY(Math.max(0, x), y), 0) + .25 + alt, wz, hd, alt > .3 ? -.12 : 0]); } }
    }
    this.flushModels(q, 'tv:'); this.drawPlanes(); this.drawSubway();
  }
  seaDir(b){ const S = this.S; let best = null, bs = 4; for (let d = 0; d < 4; d++) { const D = [[1, 0], [0, 1], [-1, 0], [0, -1]][d]; let n = 0; for (let k = 1; k <= 12; k++) for (let w = -2; w <= 2; w++) { const cx = Math.round(b.x + b.w / 2 + D[0] * ((d % 2 ? b.h : b.w) / 2 + k) + (d % 2 ? w : 0)), cy = Math.round(b.y + b.h / 2 + D[1] * ((d % 2 ? b.h : b.w) / 2 + k) + (d % 2 ? 0 : w)); if (cx < 0 || cy < 0 || cx >= N || cy >= N) continue; const t = S.t[IDX(cx, cy)]; if (t === T.SEA || t === T.RIVER) n++; } if (n > bs) { bs = n; best = d; } } return best; }
  drawPlanes(){ const P = this._planes || []; this._planes = [];
    if (!this.planeMesh) { const mk = (parts, col) => { const gs = parts.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)); const m = new THREE.InstancedMesh(mergeGeos(gs), this.lam(col), 8); m.count = 0; m.frustumCulled = false; this.scene.add(m); return m; };
      this.planeMesh = mk([[.32, .32, 2.6, 0, 0, 0], [.22, .22, .4, 0, 0, 1.45], [2.4, .05, .55, 0, -.04, .1], [.9, .04, .28, 0, .05, -1.15], [.16, .14, .5, .55, -.16, .25], [.16, .14, .5, -.55, -.16, .25]], 0xf4f6f8);
      this.planeTail = mk([[.05, .55, .45, 0, .38, -1.1], [.33, .06, 2.2, 0, .1, 0]], 0x2f80ed); }
    for (const m of [this.planeMesh, this.planeTail]) { m.count = 0; for (const [x, y, z, hd, pitch] of P) { const o = DUMMY; o.position.set(x, y, z); o.rotation.set(pitch, hd, 0, 'YXZ'); o.scale.set(.62, .62, .62); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); } m.instanceMatrix.needsUpdate = true; } }
  subwayLines(){ const S = this.S; if (this._subKey !== S.ver) { this._subKey = S.ver; this._sub = metroNet(S); } return this._sub; }
  drawSubway(){ // 지하철: 레이어를 켜거나 노선 포커스 때 땅 아래 노선과 열차를 위에 겹쳐 그림
    const S = this.S, f = this.lineFocus, show = this.layer === 'subway' || (f && f.kind === 'sub');
    if (!this.subMesh) { const mk = n => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .92, depthTest: false, depthWrite: false}), n); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); m.count = 0; m.renderOrder = 12; m.frustumCulled = false; this.scene.add(m); return m; }; this.subMesh = mk(3000); this.subTrain = mk(200); }
    const M = this.subMesh, TR = this.subTrain; M.count = TR.count = 0; M.visible = TR.visible = show; if (!show) return;
    const o = DUMMY, seg = (m, ax, ay, bx, by, w, h, col, y = .2) => { const [x1, z1] = W2(ax, ay), [x2, z2] = W2(bx, by), L = Math.hypot(x2 - x1, z2 - z1); if (m.count >= m.instanceMatrix.count) return; o.position.set((x1 + x2) / 2, y, (z1 + z2) / 2); o.rotation.set(0, Math.atan2(x2 - x1, z2 - z1), 0); o.scale.set(w, h, Math.max(w, L)); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count, col); m.count++; };
    for (const ln of this.subwayLines()) { if (f && f.kind === 'sub' && f.no !== ln.no) continue; const col = C(ln.color), pts = ln.stops.map(b => [b.x + b.w / 2 - .5, b.y + b.h / 2 - .5]); if (ln.loop && pts.length > 2) pts.push(pts[0]);
      for (let k = 1; k < pts.length; k++) seg(M, pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], .32, .06, col);
      for (const [x, y] of pts) { seg(M, x - .5, y, x + .5, y, 1.1, .08, C('#ffffff'), .23); seg(M, x - .4, y, x + .4, y, .8, .09, col, .24); }
      if (pts.length < 2) continue; const len = []; let tot = 0; for (let k = 1; k < pts.length; k++) { const l = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]); len.push(l); tot += l; }
      const cars = lineCars(S, 'sub:' + ln.no) || 3, sp = 4; // 칸/초
      for (let c = 0; c < cars; c++) { let u = ((this.t * sp / (ln.loop ? tot : tot * 2)) + c / cars) % 1, d = ln.loop ? u * tot : (u < .5 ? u * 2 * tot : (1 - (u - .5) * 2) * tot);
        let k = 0; while (k < len.length - 1 && d > len[k]) { d -= len[k]; k++; } const a = pts[k], b = pts[k + 1], tt = Math.min(1, d / len[k]);
        const near = Math.min(d, len[k] - d); const tt2 = near < .8 ? tt : tt; // 역 근처에서 느리게 보이는 효과는 생략
        const x = a[0] + (b[0] - a[0]) * tt2, y = a[1] + (b[1] - a[1]) * tt2, ux = (b[0] - a[0]) / (len[k] || 1), uy = (b[1] - a[1]) / (len[k] || 1);
        for (let n = 0; n < 3; n++) seg(TR, x - ux * n * .62 - ux * .28, y - uy * n * .62 - uy * .28, x - ux * n * .62 + ux * .28, y - uy * n * .62 + uy * .28, .34, .28, n === 0 ? C('#ffffff') : col, .32); } }
    for (const m of [M, TR]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  setGuShow(v){ this.guShow = v; }
  drawGu(){ const S = this.S, show = (this.guShow || this.layer === 'gu') && S.dist && (S.gus || []).length;
    if (!this.guMesh) { this.guMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .95, depthTest: false, depthWrite: false}), 12000); this.guMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(12000 * 3), 3); this.guMesh.renderOrder = 8; this.guMesh.frustumCulled = false; this.scene.add(this.guMesh); }
    if (!this.guFill) { this.guFill = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .28, depthTest: false, depthWrite: false}), 40000); this.guFill.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(40000 * 3), 3); this.guFill.renderOrder = 7; this.guFill.frustumCulled = false; this.scene.add(this.guFill); }
    const m = this.guMesh, F = this.guFill; m.visible = F.visible = !!show; if (!show) return; if (this._guVer === S.ver) return; this._guVer = S.ver; m.count = 0; F.count = 0; const D = S.dist, b = S.bounds, o = DUMMY, cols = {};
    for (const g of S.gus) cols[g.id] = C(g.color);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const d = D[IDX(x, y)]; if (!d) continue; if (F.count < 40000) { const [fx, fz] = W2(x, y); o.position.set(fx, Math.max(.02, this.groundY(x + .5, y + .5)) + .04, fz); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix(); F.setMatrixAt(F.count, o.matrix); F.setColorAt(F.count, cols[d] || C('#888')); F.count++; } for (const [dx, dy, ex, ez, w, h] of [[1, 0, .5, 0, .12, 1], [0, 1, 0, .5, 1, .12], [-1, 0, -.5, 0, .12, 1], [0, -1, 0, -.5, 1, .12]]) { const nx = x + dx, ny = y + dy; const nd = nx < b.x0 || ny < b.y0 || nx > b.x1 || ny > b.y1 ? 0 : D[IDX(nx, ny)]; if (nd === d) continue; if (m.count >= 12000) break; const [wx, wz] = W2(x, y); o.position.set(wx + ex * .92, Math.max(.05, this.groundY(x + .5, y + .5)) + .35, wz + ez * .92); o.rotation.set(0, 0, 0); o.scale.set(w * 1.6, .1, h * 1.6); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count, cols[d] || C('#888')); m.count++; } }
    for (const k of [m, F]) { k.instanceMatrix.needsUpdate = true; k.instanceColor.needsUpdate = true; } }
  guLabels(){ const S = this.S; if (!((this.guShow || this.layer === 'gu') && S.dist && (S.gus || []).length)) return []; if (this._glVer !== S.ver) { this._glVer = S.ver; const acc = {}; const D = S.dist, b = S.bounds; for (let y = b.y0; y <= b.y1; y += 2) for (let x = b.x0; x <= b.x1; x += 2) { const d = D[IDX(x, y)]; if (!d) continue; const a = acc[d] = acc[d] || [0, 0, 0]; a[0] += x; a[1] += y; a[2]++; }
      this._gl = S.gus.filter(g => acc[g.id]).map(g => { const a = acc[g.id], x = a[0] / a[2], y = a[1] / a[2], [wx, wz] = W2(x, y); return {x: wx, z: wz, y: this.groundY(x, y) + 2.4, kind: 'gu', text: `${g.name}${g.head ? ' · ' + g.head.name + ' 청장' : ''}`}; }); }
    return this._gl || []; }
  setLineFocus(f){ this.lineFocus = f; if (!f) return; }
  drawLineFocus(){ const f = this.lineFocus;
    if (!this.whiten) { this.whiten = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({transparent: true, depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'void main(){gl_FragColor=vec4(.93,.95,.97,.8);}'})); this.whiten.frustumCulled = false; this.whiten.renderOrder = 10; this.scene.add(this.whiten);
      this.lfMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 1, depthTest: false, depthWrite: false}), 4000); this.lfMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4000 * 3), 3); this.lfMesh.renderOrder = 11; this.lfMesh.frustumCulled = false; this.scene.add(this.lfMesh); }
    this.whiten.visible = !!f || this.layer === 'subway'; this.whiten.material.uniforms = this.whiten.material.uniforms || {}; this.lfMesh.visible = !!f; if (!f) return; const m = this.lfMesh, o = DUMMY; m.count = 0; const col = C(f.color);
    const box = (x, y, w, h, d, c, yy = .3, ry = 0) => { if (m.count >= 4000) return; const [wx, wz] = W2(x, y); o.position.set(wx, yy, wz); o.rotation.set(0, ry, 0); o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count, c); m.count++; };
    const pulse = .75 + .25 * Math.sin(this.t * 4), bright = col.clone().lerp(C('#ffffff'), .15 * pulse);
    if (f.kind === 'bus') { for (const [x, y] of f.path || []) box(x, y, 1.15, .05, 1.15, C('#1b2430'), .18); for (const [x, y] of f.path || []) box(x, y, .9, .06, .9, bright, .22); // 짙은 테두리 + 밝은 노선
      const P = f.path || [], n = P.length; if (n) for (let k = 0; k < 6; k++) { const q = P[Math.floor(((this.t * 6 + k * n / 6) % n))]; box(q[0], q[1], .5, .08, .5, C('#ffffff'), .26); } } // 노선을 따라 흐르는 빛
    for (const [x, y] of f.stops || []) { box(x, y, 1.7 * (.9 + .1 * pulse), .08, 1.7 * (.9 + .1 * pulse), C('#1b2430'), .27); box(x, y, 1.4, .1, 1.4, C('#ffffff'), .29); box(x, y, 1, .12, 1, col, .31); }
    if (f.kind === 'bus') for (const c of this.cars) if (c.route && c.route.line === f.no && c.pos) { box(c.pos[0], c.pos[1], .9, .5, .9, C('#1b2430'), .45); box(c.pos[0], c.pos[1], .7, .55, .7, C('#ffd23f'), .5); }
    m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  // ---------- 행사: 장소 고르기 원, 행사장 꾸밈, 라벨, ₩ 표시 ----------
  setEvHint(h){ this.evHint = h; }
  setEvZone(z){ this.evZone = z; this._ezDirty = true; }
  drawEvZone(){ const z = this.evZone, S = this.S;
    if (!this.ezMesh) { this.ezMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: .5, depthTest: false, depthWrite: false}), 70000); this.ezMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(70000 * 3), 3); this.ezMesh.renderOrder = 7; this.ezMesh.frustumCulled = false; this.scene.add(this.ezMesh); }
    const m = this.ezMesh; m.visible = !!z; if (!z || !this._ezDirty) return; this._ezDirty = false; m.count = 0; const b = S.bounds, o = DUMMY, dark = C('#0d1520'), lite = C('#ffe58a');
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { if (m.count >= 70000) break; const ok = z.mask[IDX(x, y)], [wx, wz] = W2(x, y); o.position.set(wx, Math.max(.02, this.groundY(x + .5, y + .5)) + (ok ? .05 : .06), wz); o.rotation.set(0, 0, 0); o.scale.set(1.01, 1, 1.01); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count, ok ? lite : dark); m.count++; }
    m.material.opacity = .5; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  drawEvHint(){
    if (!this.evRing) { const mk = (g, n, op) => { const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: op, depthWrite: false, depthTest: false}), n); m.count = 0; m.renderOrder = 6; m.frustumCulled = false; this.scene.add(m); return m; };
      this.evRing = mk(new THREE.RingGeometry(.94, 1, 72).rotateX(-Math.PI / 2), 4, .95); this.evDisk = mk(new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2), 4, .12); }
    const h = this.evHint, R = this.evRing, D = this.evDisk; R.count = D.count = 0; R.visible = D.visible = !!h; if (!h) return;
    const o = new THREE.Object3D(), [wx, wz] = W2(h.x, h.y), col = C(h.ok ? '#ff8a00' : '#e74c3c');
    o.position.set(wx, this.groundY(h.x + .5, h.y + .5) + .12, wz); o.scale.set(h.r, 1, h.r); o.updateMatrix();
    for (const m of [R, D]) { m.setMatrixAt(0, o.matrix); m.setColorAt(0, col); m.count = 1; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  buildEventDecor(props, roofs, cyl){ // 개최 중인 행사장: 무대·천막·풍선·현수막
    const S = this.S; this._evDecor = [];
    for (const e of S.events || []) { if (e.status !== 'live') continue; const d = EVENTS[e.type], hs = e.id * 7;
      // 비어 있는 칸(도로·공터)을 행사장으로: 가운데 가까운 순
      const cand = []; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = e.x + dx, y = e.y + dy, i = IDX(x, y); if (x < S.bounds.x0 || y < S.bounds.y0 || x > S.bounds.x1 || y > S.bounds.y1) continue; if (S.occ[i] && !(S.blds[S.occ[i]]?.fac || '').startsWith('park')) continue; if (S.t[i] === T.RIVER || S.t[i] === T.SEA) continue; cand.push([x, y, Math.hypot(dx, dy)]); }
      cand.sort((a, b) => a[2] - b[2]); if (!cand.length) continue;
      const [sx, sy] = cand[0], [wx, wz] = W2(sx, sy), gy = this.groundY(sx + .5, sy + .5);
      const put = (m, x, y, z, a, b2, c, col, ry = 0) => { const k = Renderer.put(m, x, y, z, a, b2, c, ry); Renderer.col(m, k, C(col)); };
      if (!['marathon'].includes(e.type)) { // 무대
        put(props, wx, gy, wz, .95, .14, .7, '#3a3f47'); put(props, wx, gy + .14, wz - .3, .95, .55, .06, '#1f2329');
        put(props, wx - .45, gy, wz - .32, .05, .8, .05, '#c9ced6'); put(props, wx + .45, gy, wz - .32, .05, .8, .05, '#c9ced6'); put(props, wx, gy + .78, wz - .32, .95, .05, .05, '#c9ced6');
        put(props, wx, gy + .55, wz - .26, .7, .16, .02, ['#e74c3c', '#2f80ed', '#8e44ad', '#f39c12'][e.id % 4]); }
      else { put(props, wx, gy, wz, .1, .7, .1, '#c9ced6'); put(props, wx + .9, gy, wz, .1, .7, .1, '#c9ced6'); put(props, wx + .45, gy + .62, wz, 1, .14, .04, '#e74c3c'); } // 출발 아치
      const tentCols = ['#ffffff', '#e74c3c', '#ffffff', '#2f80ed', '#f39c12', '#27ae60'];
      for (let n = 1; n < Math.min(cand.length, 1 + 10); n++) { const [tx, ty] = cand[n], [tx2, tz2] = W2(tx, ty), g2 = this.groundY(tx + .5, ty + .5), col = tentCols[(n + hs) % tentCols.length];
        if (n % 3 === 0) { put(cyl, tx2, g2, tz2, .04, 1.1, .04, '#cccccc'); put(cyl, tx2, g2 + 1.1, tz2, .22, .3, .22, ['#ff5a7a', '#ffd23f', '#5ac8fa'][n % 3]); continue; } // 풍선
        put(props, tx2, g2, tz2, .42, .3, .42, '#f4f4f4'); const k = Renderer.put(roofs, tx2, g2 + .3, tz2, .5, .22, .5, n % 2 ? 0 : Math.PI / 2); Renderer.col(roofs, k, C(col)); }
      this._evDecor.push({e, x: wx, z: wz, gy}); }
  }
  evLabels(){ const S = this.S, L = []; for (const e of S.events || []) { if (!['prep', 'live', 'bid'].includes(e.status)) continue; const d = EVENTS[e.type], [wx, wz] = W2(e.x, e.y), dd = e.start - S.day;
      L.push({x: wx, z: wz, y: this.groundY(e.x + .5, e.y + .5) + 1.9, kind: 'ev', text: e.status === 'live' ? `${d.icon} ${d.name} 개최 중` : `${d.icon} ${d.name} D-${Math.max(0, dd)}`}); } return L; }
  animateEvents(dt){ const S = this.S; this.evPops = this.evPops || [];
    for (let n = this.evPops.length - 1; n >= 0; n--) { this.evPops[n].t += dt; if (this.evPops[n].t > 1.6) this.evPops.splice(n, 1); }
    const live = (S.events || []).filter(e => e.status === 'live'); if (!live.length) { if (this.fw) this.fw.visible = false; return; }
    this._evT = (this._evT || 0) + dt; if (this._evT > .45) { this._evT = 0; const e = live[Math.floor(Math.random() * live.length)], r = EVENTS[e.type].r;
      const shops = Object.values(S.blds).filter(b => (b.kind === 'grow' && b.zone === 2 || ['market', 'midmart', 'bigmart', 'dept', 'mall'].includes(b.fac)) && Math.hypot(b.x - e.x, b.y - e.y) <= r);
      if (shops.length) { const b = shops[Math.floor(Math.random() * shops.length)], [wx, wz] = W2(b.x + (b.w - 1) / 2, b.y + (b.h - 1) / 2); this.evPops.push({x: wx, z: wz, y: this.groundY(b.x + .5, b.y + .5) + 1.1, t: 0, text: '₩ 매출 +' + (Math.floor(Math.random() * 9) + 1) * 10 + '만'}); if (this.evPops.length > 10) this.evPops.shift(); } }
    // 불꽃축제: 밤에 불꽃
    const fe = live.find(e => e.type === 'fire'), night = this.U.uNight.value > .5;
    if (!this.fw) { const n = 600, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); this.fw = new THREE.Points(g, new THREE.PointsMaterial({size: .35, vertexColors: true, transparent: true, depthWrite: false})); this.fw.frustumCulled = false; this.fw.visible = false; this.scene.add(this.fw); this.fwB = []; }
    this.fw.visible = !!(fe && night); if (!this.fw.visible) return;
    const [cx, cz] = W2(fe.x, fe.y); this._fwT = (this._fwT || 0) - dt; if (this._fwT <= 0 && this.fwB.length < 6) { this._fwT = .5 + Math.random() * .6; const col = C(['#ff5a5a', '#ffd23f', '#5ac8fa', '#b16cff', '#7dff8a', '#ffffff'][Math.floor(Math.random() * 6)]); this.fwB.push({x: cx + (Math.random() - .5) * 8, y: 9 + Math.random() * 5, z: cz + (Math.random() - .5) * 8, t: 0, col, dirs: Array.from({length: 100}, () => { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, q = Math.sqrt(1 - u * u); return [q * Math.cos(a), u, q * Math.sin(a)]; })}); }
    const P = this.fw.geometry.attributes.position.array, Cc = this.fw.geometry.attributes.color.array; let k = 0;
    for (let n = this.fwB.length - 1; n >= 0; n--) { const b = this.fwB[n]; b.t += dt; if (b.t > 1.8) { this.fwB.splice(n, 1); continue; } const rr = 3.2 * (1 - Math.exp(-b.t * 3)), fade = Math.max(0, 1 - b.t / 1.8);
      for (const d of b.dirs) { if (k >= 600) break; P[k * 3] = b.x + d[0] * rr; P[k * 3 + 1] = b.y + d[1] * rr - b.t * b.t * .8; P[k * 3 + 2] = b.z + d[2] * rr; Cc[k * 3] = b.col.r * fade; Cc[k * 3 + 1] = b.col.g * fade; Cc[k * 3 + 2] = b.col.b * fade; k++; } }
    for (let j = k; j < 600; j++) { P[j * 3 + 1] = -99; }
    this.fw.geometry.attributes.position.needsUpdate = true; this.fw.geometry.attributes.color.needsUpdate = true; }
  setBusHint(ad, sel = 0){ this.busHint = ad; if (ad) { ad.sel = sel; ad.stops = busNet(this.S).stops; } }
  drawBusHint(){
    if (!this.bhRing) { const mk = (g, n, op) => { const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: op, depthWrite: false, depthTest: op < .5}), n); m.count = 0; m.renderOrder = 5; m.frustumCulled = false; this.scene.add(m); return m; };
      this.bhRing = mk(new THREE.RingGeometry(.82, 1, 48).rotateX(-Math.PI / 2), 160, .95); this.bhDisk = mk(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), 96, .14); }
    const R = this.bhRing, Dk = this.bhDisk, h = this.busHint; R.count = 0; Dk.count = 0; R.visible = Dk.visible = !!h; if (!h) return;
    const o = new THREE.Object3D(), put = (m, x, y, r, col, lift = .09) => { if (m.count >= m.instanceMatrix.count) return; const [wx, wz] = W2(x, y); o.position.set(wx, this.groundY(x + .5, y + .5) + lift, wz); o.scale.set(r, 1, r); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); m.setColorAt(m.count, C(col)); m.count++; };
    const pulse = 1 + .18 * Math.sin(this.t * 5);
    for (const st of h.stops || []) { put(Dk, st.x, st.y, BUS_WALK, lineColor(st.line), .08); put(R, st.x, st.y, .75, lineColor(st.line), .1); }
    (h.items || []).forEach((it, n) => { const on = n === h.sel; for (const g of it.stops) { if (on) put(Dk, g.x, g.y, BUS_WALK, '#f5a623', .085); put(R, g.x, g.y, (on ? .75 : .5) * (on ? pulse : 1), on ? '#ff7a00' : '#f5b46a', .11); }
      if (on) { put(R, it.from[0], it.from[1], 2.6, '#e74c3c', .1); put(R, it.dest.x - .5, it.dest.y - .5, 2.2, '#27ae60', .1); } });
    R.instanceMatrix.needsUpdate = Dk.instanceMatrix.needsUpdate = true; if (R.instanceColor) R.instanceColor.needsUpdate = true; if (Dk.instanceColor) Dk.instanceColor.needsUpdate = true;
  }
  busLabels(){ const h = this.busHint; if (!h) return []; const L = [], at = (x, y, text, kind, yy = 1.1) => { const [wx, wz] = W2(x, y); L.push({x: wx, z: wz, y: this.groundY(x + .5, y + .5) + yy, text, kind}); };
    for (const st of h.stops || []) at(st.x, st.y, `<i style="background:${lineColor(st.line)}"></i>${st.line}호선`, 'bus');
    (h.items || []).forEach((it, n) => { const on = n === h.sel, no = '①②③④'[n];
      for (const g of it.stops) at(g.x, g.y, on ? `📍 ${no} ${it.line}호선 · ${g.why}` : no, on ? 'sugg' : 'sugg2', 1.4);
      if (on) { at(it.from[0], it.from[1], `🗣 ${it.label} 불편: ${it.dong}`, 'warn', 1.6); at(it.dest.x - .5, it.dest.y - .5, '🎯 ' + it.dest.name, 'dest', 2); } });
    return L; }
  setLayer(l){ this.layer = l; this.terrainDirty = true; }
}
