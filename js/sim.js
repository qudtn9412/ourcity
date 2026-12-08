// 화면 없는 시뮬레이션. 모든 상태는 S 하나에 들어 있고 저장 가능하다.
import {STAGES, ROADS, ZONES, DENSITY, TERRAIN, FAC, COMPANIES, CORPS, ALL_PORTRAITS, SURNAMES, GIVEN, DONG_NAMES, NEIGHBORS, ORIGINS, PLEDGES, SUFFIX, fmtPop, fmtMoney, SIZES, focusOf, FARES, FARE_DEFAULT, EVENTS, EV_TIERS, EV_PLANNERS} from './data.js';

export const N = 256;
const IDX = (x, y) => y * N + x;
// 공고서 규모·특화, 요금 단계
export const sizeOf = b => SIZES[b?.size] || SIZES.M;
export const fareLv = (S, k) => S.fares?.[k] ?? FARE_DEFAULT[k];
export const fareOf = (S, k) => FARES[k].lv[Math.min(FARES[k].lv.length - 1, fareLv(S, k))];
export function setFare(S, k, lv){ S.fares = S.fares || {}; const n = FARES[k].lv.length; lv = Math.max(0, Math.min(n - 1, lv)); const old = fareLv(S, k); if (old === lv) return; S.fares[k] = lv; S.dirtyCov = true; S.ver++;
  const [won] = FARES[k].lv[lv]; log(S, `${FARES[k].name} ${won ? won.toLocaleString() + '원' : '무료'}로 ${lv > old ? '인상' : '인하'}`); news(S, `${cityName(S)}, ${FARES[k].name} ${won ? won.toLocaleString() + '원' : '무료화'}`); if (lv > old) delta(S, 'approval', -1); }
// 고속도로 IC: 외곽으로 빠지는 국도 바로 옆에 지으면 그 국도 위에 톨게이트가 섬
export function icRule(S, x, y, w, h){
  const ry = S.flags.nationalRoad; if (ry == null) return {ok: false, why: '외곽으로 나가는 국도가 없음'};
  if (y + h !== ry && y - 1 !== ry) return {ok: false, why: '국도(지도 끝까지 이어진 도로) 바로 옆에 지어야 톨게이트가 섬'};
  const gx = x + Math.floor(w / 2), b = S.bounds;
  return {ok: true, dir: gx - b.x0 <= b.x1 - gx ? -1 : 1, gx, ry};
}
export function icOpen(S, bl){ const r = icRule(S, bl.x, bl.y, bl.w, bl.h); if (!r.ok) return; bl.dir = r.dir; bl.gx = r.gx; S.ver++; news(S, `${cityName(S)} 톨게이트 개통, 국도로 들어오는 차량부터 통행료`); }
// 고속도로 통행량(월, 회)과 통행료 수입(억)
export function tollInfo(S){ const ry = S.flags.nationalRoad, ic = Object.values(S.blds).filter(b => b.fac === 'ic' && (b.y + b.h === ry || b.y - 1 === ry)).length; if (!ic) return countFac(S, 'ic') ? {trips: 0, won: 0, rev: 0, lv: fareLv(S, 'ic'), noGate: true} : null; const lv = fareLv(S, 'ic'), [won] = fareOf(S, 'ic');
  const trips = Math.round((S.pop * .22 + S.jobs * .28 + (S.visitors || 0) * .4 + S.firms.big.length * 900) * 30 * Math.sqrt(ic) * (1 - .1 * lv));
  return {trips, won, rev: trips * won / 1e8, lv}; }
export const T = {FIELD:0, HILL:1, MOUNT:2, RIVER:3, BANK:4, VILLAGE:5, PREP:6, SEA:7};

// ---------- 난수 ----------
export function rng(S){ // mulberry32, 상태를 S.seed에 보관
  let t = (S.seed += 0x6D2B79F5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const R = (S, a, b) => a + (b - a) * rng(S);
const RI = (S, a, b) => Math.floor(R(S, a, b + 1));
const pick = (S, arr) => arr[Math.floor(rng(S) * arr.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- 날짜 ----------
export function dateOf(S, d = S.day){
  const dt = new Date(Date.UTC(S.startYear, 0, 1) + d * 86400000);
  return {y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate()};
}
export const dateStr = (S, d) => { const t = dateOf(S, d); return `${t.y}년 ${t.m}월 ${t.d}일`; };
export const cityName = S => S.cityName + SUFFIX[S.stage - 1];
export const tenureDays = S => S.day - S.mayor.startDay + 1;

// ---------- 지형 생성 ----------
function noise2(S){
  const g = 32, n = N / g + 2, v = new Float32Array(n * n);
  for (let i = 0; i < v.length; i++) v[i] = rng(S);
  return (x, y) => { const fx = x / g, fy = y / g, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const s = t => t * t * (3 - 2 * t), a = v[iy * n + ix], b = v[iy * n + ix + 1], c = v[(iy + 1) * n + ix], d = v[(iy + 1) * n + ix + 1];
    return (a + (b - a) * s(tx)) * (1 - s(ty)) + (c + (d - c) * s(tx)) * s(ty); };
}
function genMap(S, kind){
  const h = new Float32Array(N * N), t = new Uint8Array(N * N);
  const n1 = noise2(S), n2 = noise2(S), c = N / 2;
  const riverX = y => c - 9 + Math.sin(y / 23) * 7 + Math.sin(y / 9 + 1) * 2;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = IDX(x, y), dc = Math.hypot(x - c, y - c);
    let e = n1(x, y) * .7 + n2(x * 2 % N, y * 2 % N) * .3;
    let m = 0;
    if (kind === 'basin') m = clamp((dc - 30) / 50, 0, 1) * 1.1 + e * .5;
    else if (kind === 'coast') m = clamp((c - 40 - x) / 70, 0, 1) * .9 + e * .45 - .15;
    else m = (e - .45) * 1.4 + clamp((Math.abs(x - c) - 60) / 60, 0, 1) * .6;
    // 시작 영역 근처는 대체로 평지
    m -= clamp(1 - dc / 26, 0, 1) * .5;
    let ty = T.FIELD, hh = 0;
    if (m > .55) { ty = T.MOUNT; hh = 3 + (m - .55) * 22; }
    else if (m > .32) { ty = T.HILL; hh = .8 + (m - .32) * 9; }
    if (kind === 'coast' && x > c + 22 + Math.sin(y / 17) * 5) { ty = T.SEA; hh = -1.2; }
    t[i] = ty; h[i] = hh;
  }
  // 하천
  if (kind !== 'coast' || true) {
    for (let y = 0; y < N; y++) {
      const rx = kind === 'basin' ? c + 10 + Math.sin(y / 15) * 5 : riverX(y), w = kind === 'basin' ? 1.2 : 2.2;
      for (let x = Math.floor(rx - w - 2); x <= rx + w + 2; x++) { if (x < 0 || x >= N) continue; const i = IDX(x, y);
        if (t[i] === T.SEA) continue;
        const d = Math.abs(x - rx);
        if (d <= w) { t[i] = T.RIVER; h[i] = -.6; } else if (t[i] !== T.MOUNT) { t[i] = T.BANK; h[i] = Math.min(h[i], .05); } }
    }
  }
  S.h = h; S.t = t;
}

// ---------- 새 게임 ----------
export function newGame(o){
  const S = {
    v: 1, seed: (o.seed ?? (Date.now() & 0x7fffffff)) | 0, terrain: o.terrain || 'river',
    cityName: o.cityName || '햇빛', startYear: o.startYear || new Date().getFullYear(),
    day: 0, stage: 1, bounds: null,
    money: 50, debt: 0, slush: 0, tax: {prop: 1, inc: 1, com: 1, ind: 1},
    traits: {integ: 60, trust: 55, biz: 50, fiscal: 60}, approval: 60,
    pop: 0, ages: {y: .22, f: .43, o: .35}, jobs: 0, employed: 0, visitors: 0,
    demand: {1: 30, 2: 10, 3: 0, 4: 0}, attract: 40, conn: .15,
    capPower: 2000, capWater: 2000, capSewage: 8000, capWaste: 25000,
    firms: {sme: 0, mid: 0, big: [], hq: 0}, nextId: 1,
    blds: {}, projects: [], inbox: [], seeds: [], log: [], news: [], hist: [], ledger: null,
    officials: {vice: null, dir: {}, dong: {}, gu: []}, auto: {plan: false, fin: false, traffic: false, welfare: false},
    co: Object.fromEntries(COMPANIES.map(c => [c.id, {trust: 50, wins: 0, losses: 0, sites: 0}])),
    council: {seats: 0, pro: 0, mid: 0, anti: 0, promises: []},
    election: {next: 4 * 365, term: 1, appointed: true, pledges: [], recallMonths: 0},
    mayors: [], mayor: null, acting: null, rivals: [],
    gov: {rel: 60, name: null}, neighbors: NEIGHBORS.map(n => ({...n})),
    stageWarn: 0, surplusRun: 0, popHold: 0, lastBlack: 0, rep: [], world: null,
    flags: {}, pausedFor: null, speed: 1, ver: 0
  };
  genMap(S, S.terrain);
  const z = STAGES[0].map; S.bounds = boundsFor(z);
  S.road = new Uint8Array(N * N); S.zone = new Uint8Array(N * N); S.occ = new Int32Array(N * N);
  S.lv = new Float32Array(N * N).fill(20); S.pol = new Float32Array(N * N); S.cong = new Float32Array(N * N);
  S.pave = {}; // 포장 중인 도로: idx -> 남은 일수
  S.cov = {};
  placeVillage(S);
  S.day = 59; // 3월 1일에 출범
  S.pop = 120; S.election.next = S.day + 4 * 365;
  S.mayor = makeMayorRec(S, 1, o.mayor || {name: '홍길동', gender: 'm', portrait: 'q16', origin: 'official'});
  applyOrigin(S, S.mayor.origin);
  S.gov.name = randName(S);
  S.rivals = [];
  log(S, `${cityName(S)} 출범. 1대 ${S.mayor.name} 시장 취임(임명직).`, 'big');
  news(S, `정부, ${S.cityName} 일대를 신도시 예정지로 지정… 초대 시장에 ${S.mayor.name}`);
  card(S, {type: 'tutorial', step: 0});
  recompute(S, true);
  return S;
}
export function boundsFor(size){ const c = N / 2; return {x0: c - size / 2, y0: c - size / 2, x1: c + size / 2 - 1, y1: c + size / 2 - 1}; }
export const inB = (S, x, y) => x >= S.bounds.x0 && x <= S.bounds.x1 && y >= S.bounds.y0 && y <= S.bounds.y1;

function placeVillage(S){
  const b = S.bounds, c = N / 2;
  // 마을 위치: 시작 영역 동쪽 평지
  let vx = c + 4, vy = c + 2;
  for (let y = vy - 3; y <= vy + 3; y++) for (let x = vx - 3; x <= vx + 4; x++) {
    const i = IDX(x, y); if (S.t[i] === T.RIVER || S.t[i] === T.SEA) continue; S.t[i] = T.VILLAGE; S.h[i] = 0;
  }
  // 국도(시작 영역 북쪽 경계를 따라) + 비포장 진입로
  const ry = b.y0 + 2;
  for (let x = 0; x < N; x++) { const i = IDX(x, ry); if (S.t[i] === T.SEA) continue; S.road[i] = 2; if (S.t[i] === T.MOUNT || S.t[i] === T.HILL) { S.h[i] = Math.min(S.h[i], 1); } S.t[i] = S.t[i] === T.RIVER ? T.RIVER : T.PREP; S.h[i] = Math.max(0, Math.min(S.h[i], .2)); }
  S.flags.nationalRoad = ry;
  for (let y = ry + 1; y <= vy; y++) { const i = IDX(vx, y); S.road[i] = 1; if (S.t[i] !== T.RIVER) { S.t[i] = S.t[i] === T.VILLAGE ? T.VILLAGE : T.PREP; S.h[i] = 0; } }
  for (let x = vx - 3; x <= vx + 4; x++) S.road[IDX(x, vy)] = 1;
  // 마을 집 12채 = 120명
  let n = 0;
  for (let y = vy - 2; y <= vy + 3 && n < 12; y++) for (let x = vx - 3; x <= vx + 4 && n < 12; x++) {
    const i = IDX(x, y); if (S.road[i] || S.t[i] !== T.VILLAGE) continue;
    if (!nearRoad(S, x, y)) continue;
    S.zone[i] = 1; const bl = addGrow(S, x, y, 1, 1, true); bl.pop = 10; bl.age = 365 * RI(S, 15, 40); n++;
  }
  S.village = {x: vx, y: vy};
}
function nearRoad(S, x, y, r = 1){
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { if (Math.abs(dx) + Math.abs(dy) !== 1 && r === 1) continue; const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; if (S.road[IDX(xx, yy)] && !S.pave[IDX(xx, yy)]) return S.road[IDX(xx, yy)]; }
  return 0;
}
function roadLevelNear(S, x, y){ let best = 0; for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const i = IDX(xx, yy); if (S.road[i] && !S.pave[i]) best = Math.max(best, S.road[i]); } return best; }

// ---------- 이름·인물 ----------
export function randName(S){ return pick(S, SURNAMES.slice(0, 40)) + pick(S, GIVEN); }
export function randPortrait(S, g){ const list = ALL_PORTRAITS.filter(p => !g || p[4] === g); return pick(S, list); }
function makeMayorRec(S, no, m){
  return {no, name: m.name, gender: m.gender, portrait: m.portrait, origin: m.origin || 'official', startDay: S.day, endDay: null, reason: null,
    popStart: Math.max(S.pop || 0, 120), stageStart: S.stage, debtStart: S.debt, achievements: [], scandals: [], terms: 1, traitHist: [], legacy: 0, popEnd: null, stageEnd: null, debtEnd: null};
}
function applyOrigin(S, id){ const o = ORIGINS.find(x => x.id === id); if (!o) return; for (const k in o.d) S.traits[k] = clamp(S.traits[k] + o.d[k], 0, 100); }

// ---------- 기록 ----------
export function log(S, text, kind = ''){ S.log.push({day: S.day, mayor: S.mayor ? S.mayor.no : 1, text, kind}); if (S.log.length > 1500) S.log.shift(); }
export function news(S, text){ S.news.push({day: S.day, text}); if (S.news.length > 80) S.news.shift(); }
export function card(S, c){ c.id = S.nextId++; c.day = S.day; S.inbox.push(c); if (c.pause) S.pausedFor = c.id; return c; }
function delta(S, k, v){ if (k === 'approval') S.approval = clamp(S.approval + v, 0, 100); else S.traits[k] = clamp(S.traits[k] + v, 0, 100); }

// ---------- 건물 ----------
function addGrow(S, x, y, zone, dens, done = false){
  const id = S.nextId++, d = DENSITY[zone][dens];
  const b = {id, kind: 'grow', x, y, w: 1, h: 1, zone, dens, floors: RI(S, d.floors[0], d.floors[1]), pop: 0, jobs: 0, age: 0, prog: done ? 1 : 0, dur: done ? 0 : RI(S, 25, 60) * (dens === 3 ? 3 : 1), aband: 0, style: RI(S, 0, 9), lowDemand: 0};
  S.blds[id] = b; S.occ[IDX(x, y)] = id; return b;
}
export function capOf(b){
  if (b.kind === 'grow') { const d = DENSITY[b.zone][b.dens], k = b.tall ? 2 : 1; return b.zone === 1 ? {homes: d.pop * k, jobs: 0} : {homes: 0, jobs: d.jobs * k}; }
  if (b.kind === 'fac') { const f = FAC[b.fac], m = sizeOf(b).eff; return {homes: Math.round((f.homes || 0) * m), jobs: Math.round((f.jobs || 0) * m)}; }
  if (b.kind === 'corp') return {homes: 0, jobs: b.jobsCap};
  return {homes: 0, jobs: 0};
}
function removeBld(S, id){ const b = S.blds[id]; if (!b) return; if (b.kind === 'fac' && b.done !== undefined && !b.overlay) { const f = FAC[b.fac], em = sizeOf(b).eff; if (f?.eff?.power) S.capPower -= f.eff.power * 500 * em; if (f?.eff?.water) S.capWater -= f.eff.water * em; if (f?.eff?.sewage) S.capSewage -= f.eff.sewage * em; if (f?.eff?.waste) S.capWaste -= f.eff.waste * em; } for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (S.occ[IDX(x, y)] === id) S.occ[IDX(x, y)] = 0; delete S.blds[id]; S.dirtyCov = true; }

// ---------- 플레이어 행동: 도로·구역·철거 ----------
export function roadCost(S, x, y, lvl){
  const i = IDX(x, y), cur = S.road[i];
  if (!inB(S, x, y)) return {ok: false, why: '편입되지 않은 땅'};
  if (ROADS[lvl].unlock > S.stage) return {ok: false, why: `${STAGES[ROADS[lvl].unlock - 1].name}부터`};
  if (cur >= lvl) return {ok: false, why: '이미 같은 등급 이상'};
  if (S.occ[i]) return {ok: false, why: '건물이 있음'};
  const t = S.t[i];
  if (t === T.SEA) return {ok: false, why: '바다'};
  if (t === T.MOUNT || t === T.HILL) return {ok: false, why: '부지조성이 필요한 땅(터널은 입찰 사업)'};
  if (t === T.RIVER) { if (S.stage < 4) return {ok: false, why: '다리는 중소도시부터'}; return {ok: true, cost: 15 + ROADS[lvl].cost, bridge: true}; }
  if (t === T.BANK) return {ok: false, why: '하천변은 부지조성 후'};
  return {ok: true, cost: ROADS[lvl].cost - (cur ? ROADS[cur].cost * .5 : 0)};
}
// 끊긴 다리 막기: 드래그 경로의 앞·뒤 끝이 강 칸인데 그쪽이 땅 도로로 이어지지 않으면 그 강 칸들은 뺌
export function bridgeTrim(S, cells){
  const n = cells.length, riv = ([x, y]) => S.t[IDX(x, y)] === T.RIVER && !S.road[IDX(x, y)];
  const landRoadNear = ([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const k = IDX(x + dx, y + dy); return S.road[k] && S.t[k] !== T.RIVER; });
  let a = 0, b = n - 1; while (a < n && riv(cells[a])) a++; while (b >= 0 && riv(cells[b])) b--;
  const drop = new Set();
  if (a > b) { if (!(n && landRoadNear(cells[0]) && landRoadNear(cells[n - 1]))) cells.forEach((c, k) => drop.add(k)); }
  else { if (a > 0 && !landRoadNear(cells[0])) for (let k = 0; k < a; k++) drop.add(k); if (b < n - 1 && !landRoadNear(cells[n - 1])) for (let k = b + 1; k < n; k++) drop.add(k); }
  return drop;
}
// 구획도로: 도로가 안 닿는 넓은 빈 조성지에 6칸 간격 격자 도로를 깔아, 기존 도로망과 이어지는 것만 고름
export function gridRoads(S, maxCells = 2000){
  const b = S.bounds, cand = new Set(), free = i => S.t[i] === T.PREP && !S.road[i] && !S.occ[i] && !(S.site && S.site[i]) && !(S.prepLock && S.prepLock[i]);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if ((x % 6 === 0 || y % 6 === 0) && free(i)) cand.add(i); }
  // 기존 도로에서 후보 격자를 따라 퍼지며 이어지는 칸만
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]], got = new Set(), q = [];
  for (const i of cand) { const x = i % N, y = (i / N) | 0; if (D.some(([dx, dy]) => S.road[IDX(x + dx, y + dy)])) { got.add(i); q.push(i); } }
  for (let h = 0; h < q.length && got.size < maxCells; h++) { const i = q[h], x = i % N, y = (i / N) | 0; for (const [dx, dy] of D) { const j = IDX(x + dx, y + dy); if (cand.has(j) && !got.has(j)) { got.add(j); q.push(j); } } }
  // 이미 도로가 닿는(도로에서 2칸 안) 칸만 둘러싸는 쓸모없는 도로는 빼기: 격자 칸 양옆 2칸 안에 도로가 없던 빈 땅이 있어야 의미 있음
  const useful = [...got].filter(i => { const x = i % N, y = (i / N) | 0; for (let d = -2; d <= 2; d++) for (const [xx, yy] of [[x + d, y - 2], [x + d, y + 2], [x - 2, y + d], [x + 2, y + d]]) { const k = IDX(xx, yy); if (free(k) && !cand.has(k)) { let near = false; for (const [dx, dy] of D) if (S.road[IDX(xx + dx, yy + dy)]) near = true; if (!near) return true; } } return false; });
  const cells = useful.map(i => [i % N, (i / N) | 0]); let cost = 0; for (const [x, y] of cells) { const r = roadCost(S, x, y, 2); if (r.ok) cost += r.cost; }
  return {cells, cost};
}
export function buildRoads(S, cells, lvl){
  const drop = bridgeTrim(S, cells), dangling = drop.size; cells = cells.filter((c, k) => !drop.has(k));
  if (!cells.length) return {ok: false, why: '다리는 강 건너편 땅까지 이어서 놓아야 함'};
  let cost = 0, n = 0; const ok = [];
  for (const [x, y] of cells) { const r = roadCost(S, x, y, lvl); if (r.ok) { cost += r.cost; ok.push([x, y, r.bridge]); } }
  if (!ok.length) return {ok: false, why: '놓을 수 있는 칸이 없음'};
  if (cost > S.money + 1e-9) return {ok: false, why: `예산 부족(${fmtMoney(cost)} 필요)`};
  for (const [x, y, br] of ok) { const i = IDX(x, y); S.road[i] = lvl; S.zone[i] = 0; if (S.t[i] === T.FIELD || S.t[i] === T.VILLAGE) { S.t[i] = T.PREP; S.h[i] = 0; } const days = br ? 30 : ROADS[lvl].days; if (days) S.pave[i] = days; n++; }
  spend(S, cost, 'road'); S.ver++; S.dirtyCov = true;
  return {ok: true, n, cost, dangling};
}
export function setZone(S, cells, z){
  let n = 0;
  for (const [x, y] of cells) { const i = IDX(x, y);
    if (!inB(S, x, y) || S.road[i]) continue;
    if (z === 0) { if (!S.zone[i]) continue; const o = S.occ[i], b = o && S.blds[o];
      if (b && b.kind !== 'grow') continue;
      if (b && (b.prog ?? 1) < 1) removeBld(S, o); // 짓던 민간 건물은 공사 취소
      S.zone[i] = 0; n++; continue; } // 다 지은 건물은 남지만 구역이 없으니 새로 짓거나 고쳐 짓지 않음
    if (ZONES[z].unlock > S.stage) return {ok: false, why: `${ZONES[z].name} 구역은 ${STAGES[ZONES[z].unlock - 1].name}부터`};
    if (S.t[i] !== T.PREP && S.t[i] !== T.VILLAGE) continue;
    const o = S.occ[i]; if (o && S.blds[o].kind !== 'grow') continue;
    if (o && S.blds[o].zone !== z) removeBld(S, o);
    S.zone[i] = z; n++;
  }
  S.ver++;
  return n ? {ok: true, n} : {ok: false, why: '구역은 조성된 땅에만 지정할 수 있음'};
}
export function demolish(S, cells){
  let cost = 0, ids = new Set(), roads = [];
  for (const [x, y] of cells) { const i = IDX(x, y); if (!inB(S, x, y)) continue; if (S.occ[i]) ids.add(S.occ[i]); else if (S.road[i]) roads.push(i); }
  for (const id of ids) { const b = S.blds[id]; if (b.kind === 'site' || b.kind === 'fac' && b.fac === 'cityhall') { ids.delete(id); continue; } cost += bldValue(S, b) * .5; }
  cost += roads.length * .02;
  if (cost > S.money) return {ok: false, why: `보상금 부족(${fmtMoney(cost)})`};
  for (const id of ids) { const b = S.blds[id]; if (b.kind === 'fac') log(S, `${FAC[b.fac].name} 철거`); if (b.kind === 'corp') corpLeave(S, b, '철거'); removeBld(S, id); }
  for (const i of roads) { S.road[i] = 0; delete S.pave[i]; }
  if (ids.size) { const forced = [...ids].filter(id => false); }
  spend(S, cost, 'demolish'); S.ver++; S.dirtyCov = true;
  if (ids.size >= 3) { const mk = S.day - S.day % 30; if (S.demoPen?.m !== mk) S.demoPen = {m: mk, v: 0}; const pen = Math.min(6, ids.size * .3, 8 - S.demoPen.v); if (pen > 0) { S.demoPen.v += pen; delta(S, 'approval', -pen); } } // 한 달 누적 −8 상한
  return {ok: true, n: ids.size + roads.length, cost};
}
function bldValue(S, b){ const lv = S.lv[IDX(b.x, b.y)]; if (b.kind === 'grow') return .02 * b.floors * (1 + lv / 50) * b.dens; if (b.kind === 'fac') return FAC[b.fac].cost * .6; return 5; }

// ---------- 사업 공고(부지조성·시설) ----------
export function prepQuote(S, cells){
  let cost = 0, days = 0, n = 0, env = false, village = 0;
  for (const [x, y] of cells) { const i = IDX(x, y); if (!inB(S, x, y) || S.road[i] || S.occ[i] || S.site?.[i]) continue; const tr = TERRAIN[S.t[i]]; if (!tr.prep) continue; if (S.prepLock && S.prepLock[i]) continue;
    let c = tr.cost; if (S.t[i] === T.VILLAGE) { c = .4 + S.lv[i] / 100; village++; } cost += c; days = Math.max(days, tr.days); n++; if (tr.env) env = true; }
  days = Math.round(days * Math.min(1.25, Math.max(.6, Math.sqrt(n / 32))));
  return {n, cost, days, env, village};
}
export function facCheck(S, key, x, y){
  const f = FAC[key]; const [w, h] = f.size;
  if (f.unlock > S.stage) return {ok: false, why: `${STAGES[f.unlock - 1].name}부터`};
  if (f.need && !countFac(S, f.need, true)) return {ok: false, why: `${FAC[f.need].name}이 먼저 필요`};
  if (key === 'cityhall' && (countFac(S, 'cityhall', false) || S.projects.some(p => p.fac === 'cityhall' && p.status !== 'done' && p.status !== 'cancel'))) return {ok: false, why: '시청은 하나만'};
  if (key === 'gu' && guList(S).length) { const g = guAt(S, x + (w >> 1), y + (h >> 1)); if (!g) return {ok: false, why: '구 경계 안에 지어야 합니다(구 나누기 먼저)'}; if (g.hall || Object.values(S.blds).some(b => b.fac === 'gu' && guAt(S, b.x + 1, b.y + 1) === g) || S.projects.some(p => p.fac === 'gu' && !['done', 'cancel'].includes(p.status) && guAt(S, p.x + 1, p.y + 1) === g)) return {ok: false, why: `${g.name}에는 이미 구청이 있습니다`}; }
  if (active(S) >= adminCap(S) && !f.instant) return {ok: false, why: `동시 사업 한도(${adminCap(S)}개) 초과`};
  if (key === 'ic') { const r = icRule(S, x, y, w, h); if (!r.ok) return r; }
  if (f.waterside || f.mountain) { let n = 0; for (let yy = y - 4; yy < y + h + 4; yy++) for (let xx = x - 4; xx < x + w + 4; xx++) { if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; const t = S.t[IDX(xx, yy)]; if (f.waterside ? (t === T.RIVER || t === T.SEA) : t === T.MOUNT) n++; } if (n < 4) return {ok: false, why: f.waterside ? '강·바다 바로 옆에만 지을 수 있습니다' : '산 가까이에만 지을 수 있습니다'}; }
  let road = false, flat = true, river = 0, sea = false;
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (!inB(S, xx, yy)) return {ok: false, why: '편입되지 않은 땅'};
    const i = IDX(xx, yy);
    if (S.occ[i]) { const b = S.blds[S.occ[i]]; if (!(b.kind === 'grow')) return {ok: false, why: '다른 시설과 겹침'}; }
    if (S.road[i] && key !== 'bus') return {ok: false, why: '도로와 겹침'};
    if (S.t[i] !== T.PREP && S.t[i] !== T.VILLAGE) flat = false;
    if (S.t[i] === T.SEA) sea = true;
    if (S.site && S.site[i]) return {ok: false, why: '공사 중인 땅'};
    if (S.prepLock && S.prepLock[i]) return {ok: false, why: '부지조성 중인 땅'};
  }
  if (key === 'bus') { if (!S.road[IDX(x, y)]) return {ok: false, why: '도로 위에 정류장을 둠'}; const nb = Object.values(S.blds).find(o => o.fac === 'bus' && Math.abs(o.x - x) + Math.abs(o.y - y) < 1); return nb ? {ok: false, why: '다른 정류장과 너무 가까움'} : {ok: true, cost: f.cost}; }
  for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) { if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue; if (S.road[IDX(xx, yy)]) road = true; if (S.t[IDX(xx, yy)] === T.SEA) sea = true; }
  if (f.coast && !sea) return {ok: false, why: '바다에 닿아야 함(해안 지형)'};
  if (!flat && !f.coast) return {ok: false, why: '조성된 땅에만 지을 수 있음(부지조성 먼저)'};
  if (!road) return {ok: false, why: '도로에 닿아야 함'};
  let demo = 0; for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const o = S.occ[IDX(xx, yy)]; if (o) demo += bldValue(S, S.blds[o]) * .5; }
  return {ok: true, cost: f.cost, demo};
}
export const countFac = (S, key, done = true) => Object.values(S.blds).filter(b => b.kind === 'fac' && (key.includes('|') ? key.split('|').includes(b.fac) : b.fac === key)).length;
const TENDER = 10; // 입찰공고~제안서 도착(실제 공고 기간 7~15일)
const active = S => S.projects.filter(p => ['permit', 'tender', 'bids', 'vote', 'build', 'prep'].includes(p.status) && !p.instant && !p.nb).length; // 동네 시설(위임)은 시장 사업 한도에서 뺌
export function adminCap(S){
  let c = countFac(S, 'cityhall') ? 6 : 3;
  c += Object.keys(S.officials.dir).filter(k => S.officials.dir[k]).length;
  c += countFac(S, 'gu') * 3;
  return c;
}
export function announce(S, o){ // o: {kind:'prep', cells} | {kind:'fac', fac, x, y}
  if (o.kind === 'prep') {
    const q = prepQuote(S, o.cells);
    if (!q.n) return {ok: false, why: '조성할 수 있는 땅이 없음'};
    if (active(S) >= adminCap(S)) return {ok: false, why: `동시 사업 한도(${adminCap(S)}개) 초과`};
    const cells = o.cells.filter(([x, y]) => { const i = IDX(x, y); return inB(S, x, y) && TERRAIN[S.t[i]].prep && !S.road[i] && !S.occ[i]; });
    S.prepLock = S.prepLock || {}; for (const [x, y] of cells) S.prepLock[IDX(x, y)] = 1;
    const p = {id: S.nextId++, kind: 'prep', name: `부지조성 ${cells.length}칸`, cells, base: q.cost, days: q.days, env: q.env, village: q.village,
      status: q.env ? 'permit' : 'tender', due: S.day + (q.env ? 60 : 0) + TENDER, start: S.day, mayor: S.mayor.no, permitDays: q.env ? 60 : 0};
    S.projects.push(p); log(S, `부지조성 공고: ${cells.length}칸(기준 ${fmtMoney(q.cost)})`);
    if (q.env) card(S, {type: 'envskip', pid: p.id});
    return {ok: true, p};
  }
  const chk = facCheck(S, o.fac, o.x, o.y); if (!chk.ok) return chk;
  const f = FAC[o.fac], [w, h] = f.size;
  if (f.instant) { // 버스 노선: 바로 개통
    if (S.money < f.cost) return {ok: false, why: '예산 부족'};
    spend(S, f.cost, 'build'); const id = S.nextId++;
    S.blds[id] = {id, kind: 'fac', fac: o.fac, x: o.x, y: o.y, w: 1, h: 1, done: S.day, q: 3, builder: null, mayor: S.mayor.no, overlay: true, line: o.line || 1};
    S.dirtyCov = true; log(S, `${o.line || 1}호선 버스 정류장 설치`); S.ver++; return {ok: true};
  }
  const permit = (f.permit || 0) * 30;
  const sz = SIZES[o.size] ? o.size : 'M', fo = focusOf(o.fac, o.focus), base = Math.round(f.cost * SIZES[sz].cost * (fo.cost || 1) * 100) / 100;
  if (o.fare !== undefined && FARES[o.fac]) setFare(S, o.fac, o.fare);
  const p = {id: S.nextId++, kind: 'fac', fac: o.fac, name: f.name + (sz !== 'M' ? `(${SIZES[sz].name})` : '') + (fo.key !== 'std' ? ` · ${fo.name}` : ''), size: sz, focus: fo.key, x: o.x, y: o.y, w, h, base, status: permit ? 'permit' : 'tender', due: S.day + permit + TENDER, start: S.day, mayor: S.mayor.no, permitDays: permit, line: o.line};
  S.site = S.site || {}; for (let yy = o.y; yy < o.y + h; yy++) for (let xx = o.x; xx < o.x + w; xx++) S.site[IDX(xx, yy)] = p.id;
  S.projects.push(p); log(S, `사업 공고: ${p.name}(기준 ${fmtMoney(base)})`); S.ver++;
  if (permit && (f.permit >= 2 || o.fac === 'indus') && S.traits.integ < 101) card(S, {type: 'envskip', pid: p.id});
  if (f.nimby) nimbyCard(S, p);
  return {ok: true, p};
}
function clearSite(S, p){ if (p.kind === 'prep') { for (const [x, y] of p.cells) delete S.prepLock[IDX(x, y)]; } else if (S.site) { for (let yy = p.y; yy < p.y + p.h; yy++) for (let xx = p.x; xx < p.x + p.w; xx++) delete S.site[IDX(xx, yy)]; } }

// ---------- 입찰 ----------
function eligible(S, p){
  ensureCo(S);
  const cat = p.kind === 'prep' ? '부지' : FAC[p.fac].cat;
  return COMPANIES.filter(c => (c.unlock || 1) <= S.stage && S.co[c.id].trust > 8 && (c.cats.includes('*') && cat !== '부지' || c.cats.includes(cat)))
    .filter(c => !(c.small && p.base > 200) && !(c.big && p.base < 15 && p.kind !== 'prep'))
    .filter(c => !(c.flat && p.kind === 'prep' && p.cells.some(([x, y]) => S.t[IDX(x, y)] === T.MOUNT)))
    .filter(c => !(c.retail && !FAC[p.fac]?.private) && !(c.corp && !['indus', 'hitech', 'logis', 'agri'].includes(p.fac)));
}
export function makeBids(S, p){
  let cs = eligible(S, p);
  if (cs.length < 2) { // 참여사가 너무 적으면 조건을 풀어 지역 업체가 들어옴
    const cat = p.kind === 'prep' ? '부지' : FAC[p.fac].cat;
    const extra = COMPANIES.filter(c => (c.unlock || 1) <= S.stage + 1 && !cs.includes(c) && (c.cats.includes('*') && cat !== '부지' || c.cats.includes(cat)) && !c.retail && !c.corp && S.co[c.id].trust > 3);
    cs = cs.concat(extra);
  }
  // 청렴한 시장일수록 문제 회사(저가·뒷돈)는 잘 안 끼어듦: 청렴도 80이면 2/3 확률로 빠짐
  cs = cs.filter(c => !c.shady || rng(S) > (S.traits.integ - 20) / 90 || cs.length <= 2);
  cs = cs.sort(() => rng(S) - .5);
  const want = clamp(RI(S, 2, 4) + (S.stage >= 4 ? 1 : 0) - (S.traits.biz < 30 ? 1 : 0) - (S.flags.cronyPenalty ? 1 : 0), 1, 5);
  cs = cs.slice(0, want);
  { const free = cs.filter(c => (S.co[c.id].sites || 0) < c.cap * 1.5); if (free.length >= 2) cs = free; } // 일감이 넘치는 회사는 입찰을 거름
  const bids = cs.map(c => {
    const rel = S.co[c.id].trust;
    const price = c.price * (S.co[c.id].promo || 1) * R(S, .92, 1.08) * (1 + (50 - rel) / 400) * (S.flags.cronyPenalty ? 1.2 : 1) * (1 + (50 - S.traits.biz) / 500);
    const cost = Math.max(.1, p.base * price);
    let share = 1, req = null, plus = null, revenue = null, black = null;
    if (c.ppp && p.base >= 100) { share = R(S, 0, .3); revenue = {pct: RI(S, 20, 40), years: RI(S, 10, 25)}; }
    if (c.retail) { share = 0; req = pick(S, [{t: '재산세 10년 면제', k: 'taxfree10', selfish: true}, {t: '진입 도로 4차로 확장(시 부담)', k: 'road4'}, {t: '재산세 5년 50% 감면', k: 'tax5'}]); }
    if (c.corp) { share = .3; req = {t: '부지 무상 제공', k: 'freeland'}; plus = {t: `일자리 ${p.base > 500 ? '3,000' : '800'}개 추가`, k: 'jobs', v: p.base > 500 ? 3000 : 800}; }
    if (c.big && p.base >= 30 && rng(S) < .5) req = {t: '인근 도로 2차로 확장(시 부담 2억)', k: 'roadcost', v: 2};
    if (c.local) plus = {t: '지역 주민 우선 채용(지지율 +2)', k: 'approval', v: 2};
    if (c.big && rng(S) < .4) plus = {t: '주변 소공원 기부채납', k: 'park'};
    if (c.shady && S.day - S.lastBlack > 300 && rng(S) < (S.traits.integ < 40 ? .7 : .35) && p.base >= 5) black = {amount: Math.max(.5, Math.round(cost * .05 * 10) / 10)};
    const busy = S.co[c.id].sites || 0, loadNow = Math.max(1, (busy + 1) / c.cap); // 지금 맡은 현장 수를 공기에 반영(전엔 제안서엔 짧게 적히고 실제로는 두 배 넘게 늘어남)
    let days = Math.round(durTotal(p) * pace(S, p) * c.speed * loadNow * R(S, .95, 1.1)), cst = cost, tag = null;
    // 입찰 전략: 같은 급 회사들끼리도 제안이 달라지게
    if (!c.retail && !c.corp && !c.ppp) { const r = rng(S);
      if (r < .28) { cst *= R(S, .88, .94); days = Math.round(days * 1.12); tag = '가격 인하(공기 조금 김)'; }
      else if (r < .46) { cst *= 1.05; days = Math.round(days * .82); tag = '공기 단축'; }
      else if (r < .6 && c.q >= 3) { cst *= 1.04; tag = '하자보수 10년 보증'; }
      else if (r < .7 && S.co[c.id].trust >= 60) { cst *= .92; tag = '단골 할인(신뢰)'; } }
    return {co: c.id, cost: Math.round(cst * 100) / 100, share, days, busy, cap: c.cap, q: c.q, req, plus, revenue, black, tag, risk: c.q <= 1 ? '부실 확률 30% · 준공 후 1~5년' : c.q === 2 ? '부실 확률 15%' : c.q === 3 ? '부실 확률 5%' : '부실 확률 0%'};
  });
  return bids;
}
// 초반(마을·소도시)은 작은 규모 공사라 공기가 짧음 — 첫 시청까지 너무 오래 기다리지 않게
function pace(S, p){ if (p.kind === 'prep' || FAC[p.fac]?.super) return 1; return S.stage <= 2 ? .55 : S.stage === 3 ? .75 : 1; }
export function durTotal(p){
  if (p.kind === 'prep') return p.days;
  const f = FAC[p.fac], sz = Math.min(1, Math.sqrt(p.w * p.h) / 4);
  const dm = sizeOf(p).days;
  if (!f.floors) return Math.round((20 + 40 * sz) * dm);
  return Math.round(phaseDays(f, sz).reduce((a, b) => a + b[1], 0) * dm);
}
export function phaseDays(f, sz){
  if (f.super) return [['착공', 30], ['터파기·기초', 365], ['골조', f.floors * 4], ['외장', 240], ['내장·설비', 300], ['준공', 30]];
  return [['착공', 15], ['터파기·기초', Math.round(20 + 40 * sz)], ['골조', f.floors * 7], ['외장', Math.round(20 + 40 * sz)], ['내장·설비', Math.round(25 + 60 * sz)], ['준공', 15]];
}
export function award(S, pid, bi, opts = {}){
  const p = S.projects.find(q => q.id === pid); if (!p || !(p.status === 'bids' || p.status === 'vote' && opts.voted)) return {ok: false, why: '입찰 중이 아님'};
  const b = p.bids[bi]; const c = COMPANIES.find(x => x.id === b.co);
  const cityCost = b.cost * b.share;
  // 시의회 표결: 100억 이상
  if (cityCost >= 100 && S.council.seats && !opts.voted) {
    p.status = 'vote'; p.pick = bi; card(S, {type: 'vote', pid: p.id, bi, pause: true}); S.inbox = S.inbox.filter(cc => !(cc.type === 'bids' && cc.pid === pid)); return {ok: true, vote: true};
  }
  if (b.req?.k === 'roadcost' && S.money < b.req.v) return {ok: false, why: '요구 조건 비용 부족'};
  if (cityCost * .1 > S.money + 5 && !p.prepaid) return {ok: false, why: `첫 기성금(${fmtMoney(cityCost * .1)})도 낼 수 없음`};
  p.status = p.kind === 'prep' ? 'prep' : 'build'; p.co = b.co; p.bid = b; p.cost = b.cost; p.cityCost = cityCost; p.paid = 0; p.prog = 0; p.phase = 0; p.daysTotal = b.days; p.startBuild = S.day; p.q = b.q;
  S.co[b.co].wins++; S.co[b.co].trust = clamp(S.co[b.co].trust + 6, 0, 100); S.co[b.co].sites++; if (S.co[b.co].promo && !p.gift) delete S.co[b.co].promo;
  for (const [k, bb] of p.bids.entries()) if (k !== bi) { S.co[bb.co].losses++; S.co[bb.co].trust = clamp(S.co[bb.co].trust - 2, 0, 100); }
  const fair = !opts.crony && !opts.bribe; (S.awardLog = S.awardLog || []).push(p.bids[bi]?.co); if (S.awardLog.length > 12) S.awardLog.shift();
  if (b.req) applyReq(S, p, b.req);
  if (b.plus) applyPlus(S, p, b.plus);
  if (opts.bribe) { S.slush += b.black.amount; delta(S, 'integ', -15); S.lastBlack = S.day; S.seeds.push({type: 'bribe', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${c.name} 뒷돈(${p.name})`, amount: b.black.amount, p: .1}); S.seeds.push({type: 'defect', day: S.day, mayor: S.mayor.no, pid: p.id, mult: 3, cause: `${dateOf(S).y}년 ${c.name}와의 ${p.name} 계약`}); log(S, `${c.name}로부터 비자금 ${fmtMoney(b.black.amount)} 수수`, 'bad'); }
  else if (b.black) { delta(S, 'integ', 4); S.lastBlack = S.day; log(S, `${c.name}의 검은 제안 거절`); }
  if (fair) delta(S, 'integ', .5);
  if (b.q <= 2 && !opts.bribe) S.seeds.push({type: 'defect', day: S.day, mayor: S.mayor.no, pid: p.id, mult: 1, cause: `${dateOf(S).y}년 ${c.name}와의 ${p.name} 계약`});
  if (b.revenue) p.revenue = b.revenue;
  S.inbox = S.inbox.filter(cc => !(cc.pid === pid && ['bids', 'vote'].includes(cc.type)));
  log(S, `${p.name} 낙찰: ${c.name}, ${fmtMoney(b.cost)}${b.share < 1 ? `(시 부담 ${Math.round(b.share * 100)}%)` : ''}, 공기 ${b.days >= 60 ? Math.round(b.days / 30) + "개월" : b.days + "일"}`);
  news(S, `${c.name}, ${p.name} 수주… ${fmtMoney(b.cost)}`);
  if (p.kind === 'fac') { // 부지의 민간 건물 정리
    let demo = 0; for (let yy = p.y; yy < p.y + p.h; yy++) for (let xx = p.x; xx < p.x + p.w; xx++) { const o = S.occ[IDX(xx, yy)]; if (o) { demo += bldValue(S, S.blds[o]) * .5; removeBld(S, o); } S.zone[IDX(xx, yy)] = 0; }
    if (demo) spend(S, demo, 'demolish');
    const id = S.nextId++; S.blds[id] = {id, kind: 'site', pid: p.id, fac: p.fac, x: p.x, y: p.y, w: p.w, h: p.h};
    for (let yy = p.y; yy < p.y + p.h; yy++) for (let xx = p.x; xx < p.x + p.w; xx++) S.occ[IDX(xx, yy)] = id;
    p.bid_bld = id;
    p.phases = FAC[p.fac].floors ? phaseDays(FAC[p.fac], Math.min(1, Math.sqrt(p.w * p.h) / 4)) : [['조성', durTotal(p)]];
    const scale = b.days / p.phases.reduce((a, q) => a + q[1], 0); p.phases = p.phases.map(([n, d]) => [n, Math.max(1, Math.round(d * scale))]);
  }
  S.ver++;
  return {ok: true};
}
function applyReq(S, p, r){
  if (r.k === 'roadcost') spend(S, r.v, 'build');
  if (r.k === 'taxfree10') { S.flags.taxfree = (S.flags.taxfree || 0) + 1; S.seeds.push({type: 'retail', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 대한유통 재산세 10년 면제`}); delta(S, 'biz', 4); }
  if (r.k === 'tax5') S.flags.tax5 = S.day + 5 * 365;
  if (r.k === 'road4') S.flags.road4due = (S.flags.road4due || 0) + 1;
  if (r.k === 'freeland') delta(S, 'fiscal', -2);
  p.req = r;
}
function applyPlus(S, p, pl){ if (pl.k === 'approval') delta(S, 'approval', pl.v); p.plus = pl; }
export function rejectBids(S, pid){ const p = S.projects.find(q => q.id === pid); if (!p) return; p.status = 'tender'; p.due = S.day + TENDER + 5; p.bids = null; S.inbox = S.inbox.filter(c => !(c.pid === pid && c.type === 'bids')); log(S, `${p.name} 입찰 전부 거절, 재공고`); }
export function cronyContract(S, pid){ // 측근 회사에 수의계약(이기적 선택)
  const p = S.projects.find(q => q.id === pid); if (!p) return;
  const c = pick(S, COMPANIES.filter(x => x.cats.includes('*') || x.cats.includes(p.kind === 'prep' ? '부지' : FAC[p.fac].cat)));
  p.bids = [{co: c.id, cost: Math.round(p.base * 1.05 * 100) / 100, share: 1, days: Math.round(durTotal(p) * pace(S, p) * c.speed), q: Math.max(1, c.q - 1), req: null, plus: null, black: null, risk: '수의계약'}];
  p.status = 'bids'; S.flags.cronyPenalty = (S.flags.cronyPenalty || 0) + 1; S.flags.cronyUntil = S.day + 3 * 365;
  delta(S, 'integ', -8); delta(S, 'biz', -6);
  S.seeds.push({type: 'crony', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${p.name} 수의계약`, p: .06});
  log(S, `${p.name} 측근 회사(${c.name}) 수의계약`, 'bad');
  return award(S, pid, 0, {crony: true});
}

// ---------- 돈 ----------
function spend(S, v, k){ S.money -= v; const L = S.ledger || (S.ledger = newLedger()); L.out[k] = (L.out[k] || 0) + v; }
function earn(S, v, k){ S.money += v; const L = S.ledger || (S.ledger = newLedger()); L.in[k] = (L.in[k] || 0) + v; }
const newLedger = () => ({in: {}, out: {}});

// ---------- 하루 ----------
export function ensureCo(S){ for (const c of COMPANIES) if (!S.co[c.id]) S.co[c.id] = {trust: 50, wins: 0, losses: 0, sites: 0}; } // 새로 생긴 회사(옛 저장)
export function step(S, days = 1, offline = false){
  ensureCo(S); S._offline = offline; if (!(S.rivals && S.rivals.length) && S.day > 0) ensureRivals(S);
  for (let k = 0; k < days; k++) {
    const before = dateOf(S);
    S.day++;
    dailyConstruction(S, offline);
    dailyPave(S);
    dailyGrowth(S, offline);
    evDaily(S, offline); guDaily(S); unionDaily(S); if (S.corpBid && S.day >= S.corpBid.until) corpBidResolve(S, S.corpBid.offer || {tax: 0, land: 0, infra: false});
    const now = dateOf(S);
    if (now.m !== before.m) monthly(S, offline);
    if (S.pausedFor && !offline) return k + 1;
  }
  return days;
}
function weatherSlow(S, civil){ const m = dateOf(S).m; if (m === 7 && civil) return 0; if (m === 7) return .6; if (m === 1 && !civil) return .7; return 1; }
function dailyConstruction(S, offline){
  for (const p of S.projects) {
    if (p.status === 'permit' && S.day >= p.due - TENDER) { p.status = 'tender'; log(S, `${p.name} 인허가 완료`); }
    if (p.status === 'tender' && S.day >= p.due) {
      p.bids = makeBids(S, p);
      if (!p.bids.length) { p.due = S.day + 60; news(S, `${p.name} 입찰에 아무 회사도 참여하지 않음`); continue; }
      p.status = 'bids';
      if (p.nb && nbAward(S, p)) continue;
      if (autoAward(S, p)) continue;
      card(S, {type: 'bids', pid: p.id, pause: !offline});
    }
    if (p.status === 'prep' || p.status === 'build') {
      const c = COMPANIES.find(x => x.id === p.co);
      const load = Math.max(1, S.co[p.co].sites / c.cap);
      let rate = weatherSlow(S, p.kind === 'prep' || p.phase <= 1) / load;
      if (p.halt && S.day < p.halt) rate = 0;
      if (S.money < 0 && p.cityCost > 0) { rate = 0; if (!p.stalled) { p.stalled = true; news(S, `잔고 부족으로 ${p.name} 공사 중단`); } } else p.stalled = false;
      p.prog = Math.min(1, p.prog + rate / p.daysTotal);
      // 기성금: 10%마다
      const due = Math.floor(p.prog * 10 + 1e-9) / 10;
      while (p.paid < due - 1e-9) { p.paid = Math.round((p.paid + .1) * 10) / 10; spend(S, p.cityCost * .1, 'progress'); }
      if (p.kind === 'fac') {
        let acc = 0, tot = p.phases.reduce((a, q) => a + q[1], 0), t = p.prog * tot; p.phase = 0;
        for (let i = 0; i < p.phases.length; i++) { if (t >= acc + p.phases[i][1] - 1e-9) { acc += p.phases[i][1]; p.phase = i + 1; } else { p.phaseP = (t - acc) / p.phases[i][1]; break; } }
        if (p.phase >= p.phases.length) p.phase = p.phases.length - 1, p.phaseP = 1;
        // 안전사고·유물·부도
        if (rng(S) < (6 - p.q) * .00012) safetyAccident(S, p);
        if (p.phase === 1 && !p.relicChecked) { p.relicChecked = true; if (rng(S) < .04) relicCard(S, p); }
        if (rng(S) < (1 - c.fin) * .00025 && p.prog < .9 && !p.bankrupt) bankrupt(S, p, c);
      }
      if (p.prog >= 1) finish(S, p);
    }
  }
  S.projects = S.projects.filter(p => !(p.status === 'done' && S.day - p.end > 400) && p.status !== 'cancel');
}
function dailyPave(S){ for (const k in S.pave) { if (--S.pave[k] <= 0) { delete S.pave[k]; S.ver++; } } }
function finish(S, p){
  p.status = 'done'; p.end = S.day; S.co[p.co].sites--;
  const c = COMPANIES.find(x => x.id === p.co);
  if (p.kind === 'prep') {
    let sum = 0; for (const [x, y] of p.cells) sum += Math.max(0, S.h[IDX(x, y)]);
    const avg = Math.min(.4, sum / p.cells.length * .15);
    S.autoLand = S.autoLand || {};
    for (const [x, y] of p.cells) { const i = IDX(x, y); const o = S.occ[i]; if (S.t[i] === T.VILLAGE && o && S.blds[o]?.kind === 'grow') removeBld(S, o); S.t[i] = T.PREP; S.h[i] = avg; delete S.prepLock[i]; if (!S.occ[i]) S.zone[i] = 0; /* 조성 직후엔 구역 없음 */ if (p.auto) S.autoLand[i] = 1; else delete S.autoLand[i]; }
    log(S, `${p.name} 완료(${c.name})`); news(S, `${c.name}, 부지조성 ${p.cells.length}칸 완료`);
    if (p.village) delta(S, 'approval', -p.village * .2);
  } else {
    const f = FAC[p.fac]; removeBld(S, p.bid_bld); clearSite(S, p);
    const id = S.nextId++;
    const b = {id, kind: 'fac', fac: p.fac, x: p.x, y: p.y, w: p.w, h: p.h, done: S.day, q: p.q, builder: p.co, mayor: S.mayor.no, pop: 0, jobsFill: 0, revenue: p.revenue, pid: p.id, size: p.size, focus: p.focus, ...(p.fac === 'subway' ? {line: p.line || 1} : {})};
    S.blds[id] = b; const em = sizeOf(b).eff, fo = focusOf(b.fac, b.focus); if (fo.appr) delta(S, 'approval', fo.appr); if (b.fac === 'ic') icOpen(S, b); for (let yy = p.y; yy < p.y + p.h; yy++) for (let xx = p.x; xx < p.x + p.w; xx++) S.occ[IDX(xx, yy)] = id;
    if (f.eff?.power) S.capPower += f.eff.power * 500 * em; if (f.eff?.water) S.capWater += f.eff.water * em; if (f.eff?.sewage) S.capSewage += f.eff.sewage * em; if (f.eff?.waste) S.capWaste += f.eff.waste * em;
    if (p.plus?.k === 'park') { S.flags.freeParks = (S.flags.freeParks || 0) + 1; }
    if (p.plus?.k === 'jobs') b.bonusJobs = p.plus.v;
    S.seeds.filter(s => s.pid === p.id && s.type === 'defect').forEach(s => { s.bld = id; s.from = S.day; });
    log(S, `${f.name} 준공(${c.name})`, 'good'); news(S, `${cityName(S)} ${f.name} 준공식… ${S.mayor.name} 시장 테이프 커팅`);
    delta(S, 'approval', Math.min(4, 1 + Math.log10(1 + f.cost) * .8));
    if (f.cost >= 30 && p.fac !== 'cityhall') S.mayor.achievements.push(`${f.name} 준공`);
    if (p.fac === 'cityhall') onCityHall(S);
    if (p.fac === 'welfare') assignDong(S, b);
    if (p.fac === 'gu') guSlot(S, b);
    if (['agri', 'indus', 'hitech', 'logis'].includes(p.fac)) S.firms.sme += f.firms || 0;
    // 국장에게 일을 맡긴 뒤로는 준공식 사진을 일일이 올리지 않음(랜드마크급 큰 시설만 예외). 대신 시정 일지·뉴스에 남김
    const delegated = Object.keys(S.auto || {}).some(k => S.auto[k] && S.officials.dir[k]);
    if (!delegated || f.cat === '랜드마크' || f.super || (p.size !== 'S' && f.cost >= 3000)) card(S, {type: 'opening', fac: p.fac, bid: id});
    else { S.inbox = S.inbox.filter(c => c.type !== 'opening'); news(S, `${f.name} 준공`); }
  }
  S.dirtyCov = true; S.ver++;
}
function safetyAccident(S, p){ const c = COMPANIES.find(x => x.id === p.co); p.halt = S.day + 20; delta(S, 'approval', -3); delta(S, 'trust', -2); news(S, `${p.name} 현장 안전사고… 작업중지 명령`); log(S, `${p.name} 현장 안전사고(${c.name})`, 'bad'); }
function bankrupt(S, p, c){ p.bankrupt = true; p.status = 'tender'; p.due = S.day + TENDER + 5; p.co_prev = p.co; S.co[p.co].sites--; S.co[p.co].trust = 5; p.base = p.cost * (1 - p.prog) + 1; p.daysLeftFrac = 1 - p.prog; news(S, `${c.name} 부도… ${p.name} 공사 중단, 재입찰`); log(S, `${c.name} 부도로 ${p.name} 중단`, 'bad'); card(S, {type: 'info', title: `${c.name} 부도`, text: `${p.name} 공사가 ${Math.round(p.prog * 100)}%에서 멈췄습니다. 남은 공사를 다시 입찰합니다.`}); }
function relicCard(S, p){ p.halt = S.day + 9999; card(S, {type: 'relic', pid: p.id, pause: true}); }
export function relicChoice(S, cid, ch){
  const c = S.inbox.find(x => x.id === cid); const p = S.projects.find(q => q.id === c.pid); S.inbox = S.inbox.filter(x => x.id !== cid);
  if (ch === 0) { p.halt = S.day + 180; delta(S, 'trust', 3); log(S, `${p.name} 터파기 중 유물 발견, 발굴 조사(6개월)`); }
  if (ch === 1) { p.halt = S.day + 60; spend(S, p.cost * .1, 'build'); S.flags.museum = (S.flags.museum || 0) + 1; delta(S, 'trust', 2); log(S, `${p.name} 유물 보존 설계 변경`); }
  if (ch === 2) { p.halt = 0; delta(S, 'integ', -10); S.seeds.push({type: 'relic', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${p.name} 유물 은폐`, p: .08}); log(S, `${p.name} 유물 은폐`, 'bad'); }
}

// ---------- 성장 ----------
function dailyGrowth(S, offline){
  const b = S.bounds, eff = offline ? offlineEff(S) : 1;
  if (S._zv !== S.ver || !S._zl) { const zl = []; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (S.zone[IDX(x, y)]) zl.push(IDX(x, y)); S._zl = zl; S._zv = S.ver; }
  const zl = S._zl; if (!zl.length) return growTick(S);
  const tries = Math.ceil(Math.max(4, zl.length / 12) * eff);
  const popCap = Math.min(S.capPower, S.capWater, S.capSewage * 1, S.capWaste * 1);
  const resCap = totalHomes(S);
  for (let k = 0; k < tries; k++) {
    const i = zl[Math.floor(rng(S) * zl.length)], x = i % N, y = (i / N) | 0, z = S.zone[i];
    if (!z) continue;
    const o = S.occ[i];
    const dem = S.demand[z];
    if (!o) {
      if (dem <= 0) continue; if (rng(S) > dem / 80) continue;
      const rl = roadLevelNear(S, x, y); if (!rl) continue;
      if (z === 1 && resCap >= popCap) { S.flags.utilBlock = S.day; continue; }
      const dens = Math.max(1, Math.min(ROADS[rl].dens, densByLv(S.lv[i], z)));
      addGrow(S, x, y, z, Math.min(dens, z === 1 ? (S.stage >= 4 ? 3 : 2) : 3)); S.ver++;
    } else {
      const bl = S.blds[o]; if (bl.kind !== 'grow' || bl.prog < 1) continue;
      // 고밀도화
      const rl = roadLevelNear(S, x, y), target = Math.min(ROADS[rl || 1].dens, densByLv(S.lv[i], z), z === 1 ? (S.stage >= 4 ? 3 : 2) : 3);
      if (target > bl.dens && dem > 15 && rng(S) < .15 && !bl.aband) { const nb = addGrow(S, x, y, z, target); nb.pop = 0; delete S.blds[o]; S.occ[i] = nb.id; S.ver++; }
      else if (S.stage >= 7 && bl.dens === 3 && !bl.tall && !bl.aband && rl >= 4 && dem > 10 && rng(S) < .06) { bl.tall = true; bl.floors = RI(S, 25, 45); S.ver++; } // 광역시부터 6차로 옆 고밀 건물은 초고층으로(수용 2배)
    }
  }
  growTick(S);
}
function growTick(S){ for (const id in S.blds) { const bl = S.blds[id]; if ((bl.kind === 'grow' || bl.kind === 'corp') && bl.prog < 1) { bl.prog = Math.min(1, bl.prog + 1 / (bl.dur || 300)); if (bl.prog >= 1) S.ver++; } } }
const densByLv = (lv, z) => lv > (z === 1 ? 55 : 50) ? 3 : lv > (z === 1 ? 23 : 22) ? 2 : 1;
function totalHomes(S){ let h = 0; for (const id in S.blds) { const b = S.blds[id]; if ((b.prog === undefined || b.prog >= 1) && !b.aband) h += capOf(b).homes; } return h; }
export function offlineEff(S){ const v = S.officials.vice; return v ? .7 + .06 * v.ability : .5; }

// ---------- 월간 ----------
function monthly(S, offline){
  nbMonthly(S);
  evMonthly(S, offline); guMonthly(S); aiMonthly(S, offline); viceMonthly(S, offline); teamMonthly(S); rivalStep(S); natlMonthly(S); tourMonthly(S); renewMonthly(S); endingCheck(S);
  recompute(S, S.dirtyCov);
  population(S, offline);
  firmsAndCorps(S);
  finance(S);
  stallCheck(S, offline);
  approvalUpdate(S);
  autoOps(S, offline);
  if (!offline || true) events(S, offline);
  seedsCheck(S, offline);
  stageCheck(S);
  politics(S, offline);
  neighbors(S);
  history(S);
}
export function recompute(S, cov){
  if (cov) { coverage(S); S.dirtyCov = false; }
  landValue(S); traffic(S); demand(S); attract(S);
}
const COV_KINDS = ['school', 'health', 'police', 'fire', 'shop', 'park', 'transit', 'admin', 'culture', 'univ'];
function coverage(S){
  const b = S.bounds;
  for (const k of COV_KINDS) S.cov[k] = new Float32Array(N * N);
  S.cov.nimby = new Float32Array(N * N);
  for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind !== 'fac') continue; const f = FAC[bl.fac];
    const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
    const add = (arr, r, s) => { for (let y = Math.max(b.y0, Math.floor(cy - r)); y <= Math.min(b.y1, cy + r); y++) for (let x = Math.max(b.x0, Math.floor(cx - r)); x <= Math.min(b.x1, cx + r); x++) { const d = Math.hypot(x + .5 - cx, y + .5 - cy); if (d <= r) { const i = IDX(x, y); arr[i] = Math.min(1, arr[i] + s * (1 - d / r * .6)); } } };
    const fo = focusOf(bl.fac, bl.focus);
    if (f.cov) add(S.cov[f.kind], f.cov * sizeOf(bl).r, 1);
    if (f.nimby) add(S.cov.nimby, f.nimby * 2, fo.nimby ?? 1);
    if (f.noise) add(S.cov.nimby, f.noise * 2, .7);
  }
  // 지하철: 같은 호선 역이 2곳 이상이면 역세권이 넓어지고(운행 대수에 비례) 연결성 +
  for (const ln of metroNet(S)) { if (ln.stops.length < 2) continue; const cars = lineCars(S, 'sub:' + ln.no), use = fareOf(S, 'subway')[1];
    for (const st of ln.stops) { const cx = st.x + st.w / 2, cy = st.y + st.h / 2, R = 12 * (1.1 + .06 * cars), arr = S.cov.transit;
      for (let y = Math.max(b.y0, Math.floor(cy - R)); y <= Math.min(b.y1, cy + R); y++) for (let x = Math.max(b.x0, Math.floor(cx - R)); x <= Math.min(b.x1, cx + R); x++) { const d = Math.hypot(x + .5 - cx, y + .5 - cy); if (d <= R) { const i = IDX(x, y); arr[i] = Math.min(1, arr[i] + .35 * use * (1 - d / R)); } } } }
  // 버스: 같은 호선·같은 도로망 정류장끼리 이어짐. 노선(환승 1번 포함)에 목적지 앞 정류장이 있으면 다른 정류장 주변 주민도 버스로 감
  const net = busNet(S); S.busNet = net; const busUse = fareOf(S, 'bus')[1];
  for (const st of net.stops) for (const k in st.reach) { if (st.serves[k]) continue; const v = st.reach[k], cx = st.x + .5, cy = st.y + .5, R = BUS_WALK, arr = S.cov[k]; if (!arr) continue;
    for (let y = Math.max(b.y0, Math.floor(cy - R)); y <= Math.min(b.y1, cy + R); y++) for (let x = Math.max(b.x0, Math.floor(cx - R)); x <= Math.min(b.x1, cx + R); x++) { const d = Math.hypot(x + .5 - cx, y + .5 - cy); if (d <= R) { const i = IDX(x, y); arr[i] = Math.max(arr[i], Math.min(1, v * .75 * busUse) * (1 - d / R * .5)); } } }
}

// ---------- 노선(버스·지하철): 순서·운행 대수·광역버스 ----------
export const lineCars = (S, key) => S.lineCars?.[key] ?? (key.startsWith('sub') ? 3 : 0); // 0 = 자동(정류장 수에 맞춤)
export function setLineCars(S, key, n){ (S.lineCars = S.lineCars || {})[key] = clamp(n, 0, 8); S.dirtyCov = true; S.ver++; }
function orderStops(S, key, list){ const want = S.lineOrder?.[key] || [], out = [];
  for (const id of want) { const b = list.find(x => x.id === id); if (b && !out.includes(b)) out.push(b); }
  const rest = list.filter(b => !out.includes(b));
  if (!out.length && rest.length) { const cx = rest.reduce((a, b) => a + b.x, 0) / rest.length, cy = rest.reduce((a, b) => a + b.y, 0) / rest.length; rest.sort((u, v) => Math.hypot(v.x - cx, v.y - cy) - Math.hypot(u.x - cx, u.y - cy)); out.push(rest.shift()); }
  while (rest.length) { const a = out[out.length - 1]; rest.sort((u, v) => Math.hypot(u.x - a.x, u.y - a.y) - Math.hypot(v.x - a.x, v.y - a.y)); out.push(rest.shift()); }
  return out; }
export function metroNet(S){ // 지하철: 호선별 역 순서(직접 짠 순서 우선, 없으면 가까운 순). 옛 저장의 역은 모두 1호선
  const st = Object.values(S.blds).filter(b => b.kind === 'fac' && b.fac === 'subway' && b.done !== undefined); const L = {};
  for (const b of st) (L[b.line || 1] = L[b.line || 1] || []).push(b);
  return Object.keys(L).map(Number).sort((a, b) => a - b).map(no => { const stops = orderStops(S, 'sub:' + no, L[no]); let len = 0; for (let k = 1; k < stops.length; k++) len += Math.hypot(stops[k].x - stops[k - 1].x, stops[k].y - stops[k - 1].y); return {no, color: lineColor(no), stops, len, loop: !!S.lineLoop?.['sub:' + no]}; }); }
export function busLines(S){ // 버스: 호선별 정류장 순서
  const st = Object.values(S.blds).filter(b => b.kind === 'fac' && b.fac === 'bus'); const L = {};
  for (const b of st) (L[b.line || 1] = L[b.line || 1] || []).push(b);
  const edge = S.flags.nationalRoad, bd = S.bounds;
  return Object.keys(L).map(Number).sort((a, b) => a - b).map(no => { const stops = orderStops(S, 'bus:' + no, L[no]);
    const wide = stops.some(b => Math.abs(b.y - edge) <= 2 && (b.x - bd.x0 <= 4 || bd.x1 - b.x <= 4)); // 국도 끝(시 경계)까지 이어지면 광역버스
    return {no, color: lineColor(no), stops, wide, loop: !!S.lineLoop?.['bus:' + no]}; }); }
export function setLineRoute(S, kind, no, ids, loop){ // 노선 직접 짜기: 고른 순서대로, 다른 호선 정류장은 이 호선으로 옮김
  const key = kind + ':' + no; let cost = 0;
  if (kind === 'sub') { const old = metroNet(S).find(l => l.no === no), had = new Set(); if (old) for (let k = 1; k < old.stops.length; k++) { had.add(old.stops[k - 1].id + '-' + old.stops[k].id); had.add(old.stops[k].id + '-' + old.stops[k - 1].id); }
    for (let k = 1; k < ids.length; k++) { if (had.has(ids[k - 1] + '-' + ids[k])) continue; const a = S.blds[ids[k - 1]], c = S.blds[ids[k]]; if (a && c) cost += Math.hypot(a.x - c.x, a.y - c.y) * SUB_TUNNEL; }
    if (cost > S.money) return {ok: false, why: `터널 공사비 ${fmtMoney(cost)}가 모자랍니다`}; if (cost) spend(S, cost, 'build'); }
  for (const id of ids) { const b = S.blds[id]; if (b) b.line = no; }
  (S.lineOrder = S.lineOrder || {})[key] = ids.slice(); (S.lineLoop = S.lineLoop || {})[key] = !!loop;
  S.dirtyCov = true; S.ver++; log(S, `${no}호선 ${kind === 'sub' ? '지하철' : '버스'} 노선 변경(${ids.length}곳${cost ? `, 터널 ${fmtMoney(cost)}` : ''})`); return {ok: true, cost}; }
export const SUB_TUNNEL = 1.5; // 지하철 새 구간 칸당 공사비(억)
export function lineStats(S, kind, ln){ // 하루 이용객·월 수입·운영비(대략)
  const R = kind === 'sub' ? 12 : BUS_WALK; let pop = 0; const seen = new Set();
  for (const id in S.blds) { const b = S.blds[id]; if (!(b.kind === 'grow' && b.zone === 1 && b.prog >= 1 || FAC[b.fac]?.homes)) continue; if (ln.stops.some(s => Math.hypot(s.x - b.x, s.y - b.y) <= R)) pop += b.pop || 0; }
  const use = fareOf(S, kind === 'sub' ? 'subway' : 'bus')[1], won = fareOf(S, kind === 'sub' ? 'subway' : 'bus')[0] || 0;
  const cars = lineCars(S, kind + ':' + ln.no) || Math.min(4, Math.max(1, Math.round(ln.stops.length / 2.5)));
  const riders = ln.stops.length < 2 ? 0 : Math.round(pop * (kind === 'sub' ? .22 : .07) * use * Math.min(1.3, .7 + cars * .15));
  return {riders, cars, pop, rev: riders * 30 * won / 1e8, cost: cars * (kind === 'sub' ? .6 : .04)}; }
export function ktxDir(S, b){ if (b.rdir != null) return b.rdir; const bd = S.bounds, cx = b.x + b.w / 2, cy = b.y + b.h / 2; const d = [bd.x1 - cx, bd.y1 - cy, cx - bd.x0, cy - bd.y0]; return d.indexOf(Math.min(...d)); } // 0 동 1 남 2 서 3 북: 가장 가까운 시 경계
export function setKtxDir(S, bid, dir){ const b = S.blds[bid]; if (!b) return; b.rdir = ((dir % 4) + 4) % 4; S.ver++; }

export const BUS_WALK = 7; // 정류장까지 걸어갈 거리(칸)
// 도로 연결 덩어리 번호
function roadComps(S){ const b = S.bounds, lab = new Int32Array(N * N).fill(-1); let n = 0;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i0 = IDX(x, y); if (!S.road[i0] || lab[i0] >= 0) continue; const q = [i0]; lab[i0] = n;
    while (q.length) { const i = q.pop(), ix = i % N, iy = (i / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = ix + dx, yy = iy + dy; if (xx < b.x0 || yy < b.y0 || xx > b.x1 || yy > b.y1) continue; const j = IDX(xx, yy); if (S.road[j] && lab[j] < 0) { lab[j] = n; q.push(j); } } } n++; }
  return lab; }
export const BUS_KINDS = {school: '통학(학생)', health: '병원(어르신)', shop: '장보기', culture: '문화·체육', univ: '대학'};
const BUS_WHO = {school: S => .5 + S.ages.f * 2.5, health: S => .5 + S.ages.o * 4, shop: S => .7 + S.ages.o * 1.5, culture: () => .5, univ: S => .3 + S.ages.y};
export const LINE_COLORS = ['#27ae60', '#2f80ed', '#f39c12', '#8e44ad', '#e74c3c', '#16a085', '#d35400', '#c2185b'];
export const lineColor = n => LINE_COLORS[(n - 1) % LINE_COLORS.length];
function busDests(S){ return Object.values(S.blds).filter(bl => bl.kind === 'fac' && BUS_KINDS[FAC[bl.fac].kind] && bl.done !== undefined); }
export function busNet(S){
  const lab = roadComps(S), facs = busDests(S);
  const servesAt = (x, y) => { const o = {}; for (const f of facs) { const k = FAC[f.fac].kind; if (o[k]) continue; if (Math.hypot(x + .5 - (f.x + f.w / 2), y + .5 - (f.y + f.h / 2)) <= Math.min(FAC[f.fac].cov, BUS_WALK + 2)) o[k] = f.id; } return o; };
  const stops = Object.values(S.blds).filter(bl => bl.kind === 'fac' && bl.fac === 'bus').map(bl => ({id: bl.id, x: bl.x, y: bl.y, line: bl.line || 1, comp: lab[IDX(bl.x, bl.y)], serves: servesAt(bl.x, bl.y), reach: {}}));
  const L = {}; for (const st of stops) (L[st.line] = L[st.line] || {no: st.line, stops: [], kinds: {}}).stops.push(st);
  const lines = Object.values(L).sort((a, b) => a.no - b.no);
  // 노선이 갈 수 있는 목적지(같은 도로망 안의 같은 호선 정류장)
  const kindsOf = (ln, comp) => { const o = {}; for (const st of ln.stops) if (st.comp === comp) for (const k in st.serves) o[k] = 1; return o; };
  // 환승: 다른 호선 정류장이 3칸 안이면 갈아탐
  const xfer = (a, b) => a.stops.some(s1 => b.stops.some(s2 => s1.comp === s2.comp && Math.abs(s1.x - s2.x) + Math.abs(s1.y - s2.y) <= 3));
  for (const ln of lines) { ln.color = lineColor(ln.no); ln.xfer = lines.filter(o => o !== ln && xfer(ln, o)).map(o => o.no); for (const st of ln.stops) for (const k in st.serves) ln.kinds[k] = 1; }
  for (const st of stops) { const ln = L[st.line]; const own = kindsOf(ln, st.comp); for (const k in own) st.reach[k] = 1;
    for (const no of ln.xfer) { const o = kindsOf(L[no], st.comp); for (const k in o) st.reach[k] = Math.max(st.reach[k] || 0, .7); } }
  return {lines, stops, comp: lab, routes: lines.map(ln => ({no: ln.no, stops: ln.stops, shop: !!ln.kinds.shop}))};
}
export function nextLine(S){ return Math.max(0, ...Object.values(S.blds).filter(b => b.fac === 'bus').map(b => b.line || 1)) + 1; }
// 버스 정류장 자리 추천: 필요(장보기·통학·병원·문화)별로 가장 많은 주민이 불편한 동네 → 같은 도로망의 가장 가까운 목적지
const busCan = (S, k) => { try { return busAdvice(S, k).items.length > 0; } catch (e) { return false; } };
export function busAdvice(S, only){
  const net = busNet(S), lab = net.comp, b = S.bounds, svc = S.svc || {}, items = [], notes = [];
  const nearRoad = (x, y, R, pred) => { let o = null, od = 1e9; for (let yy = Math.max(b.y0, y - R); yy <= Math.min(b.y1, y + R); yy++) for (let xx = Math.max(b.x0, x - R); xx <= Math.min(b.x1, x + R); xx++) { const i = IDX(xx, yy); if (!S.road[i] || S.pave?.[i] || !pred(i)) continue; const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => S.road[IDX(xx + dx, yy + dy)]).length; const d = Math.hypot(xx - x, yy - y) + (nb >= 3 ? 2.5 : 0); /* 교차로는 피함 */ if (d < od) { od = d; o = [xx, yy]; } } return o; };
  const stopNear = (x, y, r) => net.stops.filter(s => Math.hypot(s.x - x, s.y - y) <= r).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
  const facs = busDests(S); let newNo = nextLine(S);
  for (const k of only ? [only] : Object.keys(BUS_KINDS)) {
    if (!only && (svc[k] ?? 1) >= .45) continue;
    const dests = facs.filter(f => FAC[f.fac].kind === k); if (!dests.length) { if (only) notes.push(`아직 ${BUS_KINDS[k]} 시설이 없어 버스로 데려갈 곳이 없습니다. 먼저 지으세요.`); continue; }
    const cell = 6, agg = {};
    for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind !== 'grow' || bl.zone !== 1 || bl.prog < 1) continue; if ((S.cov[k]?.[IDX(bl.x, bl.y)] || 0) >= .5) continue;
      const key = ((bl.x / cell) | 0) + ',' + ((bl.y / cell) | 0); const a = agg[key] = agg[key] || {n: 0, sx: 0, sy: 0}; const w = bl.dens || 1; a.n += w; a.sx += bl.x * w; a.sy += bl.y * w; }
    const cls = Object.values(agg).filter(c => c.n >= 2).sort((p, q) => q.n - p.n).slice(0, 8); if (!cls.length && only) notes.push(`${BUS_KINDS[k]}이 불편한 집이 흩어져 있어 버스로 묶을 동네가 없습니다. 가까운 곳에 시설을 하나 더 짓는 편이 낫습니다.`);
    let got = false;
    for (const cl of cls) { if (got) break;
    const from = [Math.round(cl.sx / cl.n), Math.round(cl.sy / cl.n)], a = nearRoad(from[0], from[1], 6, () => true); if (!a) { if (only) notes.push('불편한 동네 근처에 도로가 없습니다. 도로부터 이어 주세요.'); continue; }
    const c0 = lab[IDX(a[0], a[1])]; let dest = null, md = 1e9, dRoad = null;
    for (const f of dests) { const cx = Math.round(f.x + f.w / 2), cy = Math.round(f.y + f.h / 2); const r = nearRoad(cx, cy, Math.ceil(Math.max(f.w, f.h) / 2) + 3, i => lab[i] === c0); if (!r) continue; const d = Math.hypot(cx - a[0], cy - a[1]); if (d < md) { md = d; dest = f; dRoad = r; } }
    if (!dest) { if (only) notes.push(`${BUS_KINDS[k]} 시설과 그 동네가 도로로 이어져 있지 않습니다.`); continue; }
    const dn = FAC[dest.fac].name, dong = dongOf(S, from[0], from[1]) + '동';
    const oS = stopNear(a[0], a[1], 3), dS = stopNear(dRoad[0], dRoad[1], BUS_WALK);
    let line, isNew = false, stops = [];
    if (oS && dS) { if (oS.reach[k]) continue; line = oS.line; stops = [{x: dRoad[0], y: dRoad[1], why: `${dn} 앞`}]; if (dS.line !== oS.line && Math.abs(dS.x - dRoad[0]) + Math.abs(dS.y - dRoad[1]) <= 3) stops = []; if (!stops.length) continue; }
    else if (dS && !oS) { line = dS.line; stops = [{x: a[0], y: a[1], why: `${dong} 정류장`}]; }
    else if (oS && !dS) { line = oS.line; stops = [{x: dRoad[0], y: dRoad[1], why: `${dn} 앞`}]; }
    else { line = newNo; isNew = true; stops = [{x: a[0], y: a[1], why: `${dong} 정류장`}, {x: dRoad[0], y: dRoad[1], why: `${dn} 앞`}]; }
    items.push({kind: k, label: BUS_KINDS[k], from, dong, dest: {x: dest.x + dest.w / 2, y: dest.y + dest.h / 2, name: dn}, line, isNew, stops, gain: Math.round(cl.n), score: cl.n * BUS_WHO[k](S) * (1.2 - (svc[k] ?? 0)), svc: svc[k] ?? 0});
    if (isNew) newNo++; got = true; }
    if (!got && only && cls.length && !notes.length) notes.push(`${BUS_KINDS[k]}이 불편한 동네는 이미 버스 정류장이 닿아 있습니다. 남은 불편은 정류장에서 먼 집들이라 시설을 가까이 짓는 편이 낫습니다.`);
  }
  items.sort((p, q) => q.score - p.score); /* 운전 못 하는 사람(학생·어르신)이 많이 불편한 곳부터 */
  const it = items.slice(0, 4);
  const tip = it.length ? `${it[0].label}: ${it[0].dong} → ${it[0].dest.name}. 주황 표시에 ${it[0].stops.length}곳 놓으면 ${it[0].isNew ? it[0].line + '호선 신설' : it[0].line + '호선 연장'}.` : notes[0] || '지금은 버스로 이어 줄 만큼 불편한 동네가 없습니다.';
  const f0 = it[0];
  return {items: it, notes, tip, lines: net.lines.map(l => ({no: l.no, color: l.color, n: l.stops.length, kinds: Object.keys(l.kinds).map(k => BUS_KINDS[k]), xfer: l.xfer})), next: nextLine(S),
    from: f0?.from || null, sugg: f0?.stops || [], mart: f0 && {x: f0.dest.x, y: f0.dest.y, name: f0.dest.name}, marts: facs.filter(f => FAC[f.fac].kind === 'shop').length};
}
function landValue(S){
  const b = S.bounds, pol = S.pol; pol.fill(0);
  // 공해 확산
  for (const id in S.blds) { const bl = S.blds[id]; let p = 0; if (bl.kind === 'grow' && bl.zone === 3 && bl.prog >= 1) p = bl.dens === 3 ? .5 : 1; if (bl.kind === 'fac' && FAC[bl.fac].pol) p = FAC[bl.fac].pol; if (bl.kind === 'corp') p = bl.pol || 1; if (!p) continue;
    const r = Math.ceil(2 + p * 1.5), cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2;
    for (let y = Math.max(b.y0, Math.floor(cy - r)); y <= Math.min(b.y1, cy + r); y++) for (let x = Math.max(b.x0, Math.floor(cx - r)); x <= Math.min(b.x1, cx + r); x++) { const d = Math.hypot(x - cx, y - cy); if (d < r) pol[IDX(x, y)] += p * .12 * (1 - d / r); } }
  if (S.flags.envPollution) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (S.t[IDX(x, y)] === T.BANK || S.t[IDX(x, y)] === T.RIVER) pol[IDX(x, y)] += .25;
  const c = S.cov, oldAge = S.day;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y);
    let v = 18 + (S.stage - 1) * 4;
    v += nearRoad(S, x, y) * 4;
    v += (c.park?.[i] || 0) * 14 + (c.school?.[i] || 0) * 8 + (c.shop?.[i] || 0) * 9 + (c.transit?.[i] || 0) * 14 + (c.police?.[i] || 0) * 5 + (c.health?.[i] || 0) * 4 + (c.culture?.[i] || 0) * 3 + (c.univ?.[i] || 0) * 5;
    if (S.riverNear && S.riverNear[i]) v += 8;
    v -= Math.min(1.5, pol[i]) * 22 + (c.nimby?.[i] || 0) * 18 + Math.min(1.5, S.cong[i]) * 5;
    const o = S.occ[i]; if (o) { const bl = S.blds[o]; if (bl.aband) v -= 10; if (bl.kind === 'grow' && bl.age > 30 * 365) v -= Math.min(12, (bl.age - 30 * 365) / 365); }
    v *= 1 + (S.attract - 50) / 250;
    S.lv[i] = clamp(S.lv[i] * .6 + v * .4, 0, 100);
  }
  if (!S.riverNear) { S.riverNear = new Uint8Array(N * N); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < N && yy < N && (S.t[IDX(xx, yy)] === T.RIVER || S.t[IDX(xx, yy)] === T.SEA)) { S.riverNear[IDX(x, y)] = 1; dy = 9; break; } } }
}
function traffic(S){
  const b = S.bounds; S.cong.fill(0);
  const load = new Float32Array(N * N);
  for (const id in S.blds) { const bl = S.blds[id]; let trips = 0; if (bl.kind === 'grow') trips = (bl.pop || 0) * .3 + (bl.jobsFill || 0) * .35; else if (bl.kind === 'fac' || bl.kind === 'corp') trips = (bl.jobsFill || 0) * .35 + (FAC[bl.fac]?.visit || 0) * .01; if (!trips) continue;
    const r = 6, cx = bl.x, cy = bl.y; let roads = [];
    for (let y = Math.max(b.y0, cy - r); y <= Math.min(b.y1, cy + r); y++) for (let x = Math.max(b.x0, cx - r); x <= Math.min(b.x1, cx + r); x++) { const i = IDX(x, y); if (S.road[i]) roads.push(i); }
    if (!roads.length) continue; const t = (S.cov.transit?.[IDX(cx, cy)] || 0) > .3 ? .7 : 1; const per = trips * t / roads.length * 4; for (const i of roads) load[i] += per;
  }
  let sum = 0, n = 0, worst = 0, worstI = -1;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (!S.road[i]) continue; const c = load[i] / ROADS[S.road[i]].cap; S.cong[i] = c; sum += Math.min(2, c); n++; if (c > worst) { worst = c; worstI = i; } }
  let tf = 0; for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind === 'fac' && bl.focus && bl.focus !== 'std') tf += focusOf(bl.fac, bl.focus).traffic || 0; } tf = Math.min(.2, tf);
  S.trafficAvg = (n ? sum / n : 0) * (1 - tf); S.trafficWorst = {c: worst, i: worstI};
}
function demand(S){
  const homes = totalHomes(S), jobs = S.jobs, work = S.pop * .55;
  let comJobs = 0, indJobs = 0, offJobs = 0;
  for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind !== 'grow' || bl.prog < 1) continue; const c = capOf(bl).jobs; if (bl.zone === 2) comJobs += c; if (bl.zone === 3) indJobs += c; if (bl.zone === 4) offJobs += c; }
  const vac = homes ? (homes - S.pop) / homes : 0;
  const ext = extJobs(S);
  const jobGap = (jobs + ext - work) / Math.max(200, work);
  const Rd = clamp(35 * jobGap, -40, 40) + clamp(30 * (.08 - vac) / .1, -45, 30) + (S.attract - (22 + S.stage * 4)) * .6 + (S.pop < 400 ? 25 : 0) + (S.stage <= 3 ? 12 : 0);
  const shopNeed = S.pop * .09 + S.visitors * .02;
  const Cd = (shopNeed - comJobs) / Math.max(50, shopNeed) * 80 + (S.pop < 300 ? -10 : 0);
  const Id = (work - jobs) / Math.max(200, work) * 70 + S.conn * 40 + (S.stage >= 2 ? 10 : -40) - S.tax.ind * 10 + 10;
  const Od = S.stage >= 5 ? ((S.ages.y * S.pop * .15) - offJobs) / Math.max(200, S.ages.y * S.pop * .15) * 70 + (countFac(S, 'univ') ? 15 : 0) : -100;
  const tax = k => (S.tax[k] - 1) * 60;
  S.demand = {1: clamp(Math.round(Rd - tax('prop')), -100, 100), 2: clamp(Math.round(Cd - tax('com')), -100, 100), 3: clamp(Math.round(Id - tax('ind')), -100, 100), 4: clamp(Math.round(Od - tax('inc')), -100, 100)};
  S.homes = homes; S.comJobs = comJobs; S.dmInfo = {shopNeed: Math.round(shopNeed), comJobs, work: Math.round(work), jobs: Math.round(jobs), ext: Math.round(ext), vac};
}
export const extJobs = S => S.rivals ? (S.commute?.out ?? 0) + Math.round(S.conn * 800) : Math.round(S.conn * 4000 * (S.stage <= 3 ? 1 : .6)); // 라이벌로의 실제 통근 + 그 밖의 외부(수도권 등)
function resTiles(S){ const out = []; for (const id in S.blds) { const b = S.blds[id]; if (b.kind === 'grow' && b.zone === 1 && b.prog >= 1) out.push(IDX(b.x, b.y)); } return out; }
function avgCov(S, kind, tiles){ if (!tiles.length || !S.cov[kind]) return 0; let s = 0; for (const i of tiles) s += S.cov[kind][i]; return s / tiles.length; }
function attract(S){
  const tiles = resTiles(S);
  const svc = {school: avgCov(S, 'school', tiles), health: avgCov(S, 'health', tiles), police: avgCov(S, 'police', tiles), fire: avgCov(S, 'fire', tiles), shop: avgCov(S, 'shop', tiles), park: avgCov(S, 'park', tiles), transit: avgCov(S, 'transit', tiles), culture: avgCov(S, 'culture', tiles)};
  // 상업 구역 가게도 생활권에 일부 기여
  svc.shop = Math.min(1, svc.shop + (S.comJobs || 0) / Math.max(1, S.pop) * 2);
  const work = S.pop * .55, emp = work ? Math.min(1, (S.jobs + extJobs(S)) / work) : .5;
  let pol = 0; for (const i of tiles) pol += Math.min(1, S.pol[i]); pol = tiles.length ? pol / tiles.length : 0;
  S.svc = svc;
  const conn = S.conn;
  const young = 30 * emp + 15 * svc.shop + 15 * svc.transit + 10 * (countFac(S, 'univ') ? 1 : 0) + 10 * conn + (countFac(S, 'youth') ? 8 : 0) + 10 * (1 - (S.trafficAvg || 0));
  const fam = 18 * emp + 22 * svc.school + 12 * svc.park + 14 * svc.police + 8 * svc.fire + 8 * svc.shop + 10 * (1 - pol) + 6 * svc.health;
  const old = 30 * svc.health + 12 * svc.shop + 14 * (1 - pol) + 10 * svc.park + 8 * (S.flags.market ? 1 : 0) + 10 * (1 - (S.trafficAvg || 0)) + 6 * svc.culture + (countFac(S, 'market') ? 10 : 0);
  const taxPen = ((S.tax.prop + S.tax.inc) / 2 - 1) * 30;
  const eb = evBuzzAttr(S); let fb = {y: (S.bonusAttr?.y || 0) + eb.y, f: (S.bonusAttr?.f || 0) + eb.f, o: (S.bonusAttr?.o || 0) + eb.o}; for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind !== 'fac' || !bl.focus || bl.focus === 'std') continue; const a = focusOf(bl.fac, bl.focus).a; if (a) for (const k in a) fb[k] += a[k]; }
  S.focusBonus = fb = {y: Math.min(12, fb.y), f: Math.min(12, fb.f), o: Math.min(12, fb.o)};
  { let n = 0, old = 0; for (const id in S.blds) { const b = S.blds[id]; if (b.kind === 'grow' && b.zone === 1 && b.prog >= 1) { n++; if (b.age >= OLD_AGE) old++; } } S.oldRatio = n ? old / n : 0; if (S.oldRatio > .3) { fb.y -= Math.min(8, (S.oldRatio - .3) * 25); fb.f -= Math.min(4, (S.oldRatio - .3) * 10); } }
  S.attractAges = {y: clamp(young - taxPen + fb.y, 0, 100), f: clamp(fam - taxPen + fb.f, 0, 100), o: clamp(old - taxPen * .5 + fb.o, 0, 100)};
  S.attract = clamp(S.attractAges.y * S.ages.y + S.attractAges.f * S.ages.f + S.attractAges.o * S.ages.o + repBonus(S), 0, 100);
  // 연결성
  let c = .15 + Object.values(S.blds).filter(b => b.kind === 'fac').reduce((a, b) => a + (FAC[b.fac].eff?.conn || 0) * (FARES[b.fac] ? fareOf(S, b.fac)[1] : 1) * (FAC[b.fac].eff?.conn ? sizeOf(b).eff ** .5 : 1), 0);
  const wide = busLines(S).filter(l => l.wide && l.stops.length >= 2).length + (S.coopBus || []).length, subN = metroNet(S).filter(l => l.stops.length >= 2).length; c += Math.min(.15, wide * .05) + Math.min(.2, subN * .06);
  S.conn = Math.min(2, c);
  S.emp = emp; S.polRes = pol;
}
function repBonus(S){ let r = 0; for (const t of S.rep) r += t === '청렴한 도시' ? 3 : t === '시민의 도시' ? 4 : t === '부패 도시' ? -4 : t === '빚더미 도시' ? -2 : 0; return r; }

function population(S, offline){
  const eff = offline ? offlineEff(S) : 1;
  const homes = totalHomes(S); const cap = Math.min(S.capPower, S.capWater, S.capSewage, S.capWaste);
  const nb = S.rivals ? (() => { let a = 0, w = 0; for (const r of S.rivals) { const k = r.link ? 1 : .35; a += r.attr * k; w += k; } return w ? a / w : 50; })() : S.neighbors.reduce((a, n) => a + n.attr, 0) / S.neighbors.length;
  // 신도시는 집이 있으면 사람이 온다. 기준선은 단계가 오를수록 이웃 도시 수준에 가까워짐
  const base = Math.min(nb, 22 + S.stage * 4);
  const diff = S.attract - base + 15;
  const vacancy = Math.max(0, Math.min(homes, cap) - S.pop);
  let inflow = vacancy * clamp(diff / 35, .1, 1.3) * Math.min(1, .45 + S.conn) * .55 * eff;
  inflow += Math.max(0, S.jobs - S.pop * .55) * .05 * eff * (vacancy > 0 ? 1 : 0);
  const migOut = Math.max(0, (S.rivalFlow || []).reduce((a, f) => a + Math.max(0, f.mig), 0)), migIn = (S.rivalFlow || []).reduce((a, f) => a + Math.max(0, -f.mig), 0);
  inflow += migIn * eff; if ((S.rivals || []).some(r => r.coop)) inflow *= 1.06; inflow = Math.min(vacancy, inflow);
  if (S.pop < 400 && vacancy > 0) inflow = Math.max(inflow, Math.min(vacancy, 8 + vacancy * .1));
  let outflow = S.pop * (.002 + Math.max(0, -diff) / 2500 + Math.max(0, .9 - S.emp) * .02 + (S.pop > homes ? .02 : 0));
  if (S.housingPressure) outflow += S.pop * .002;
  outflow += migOut * eff;
  const net = inflow - outflow;
  S.flow = {in: Math.round(inflow), out: Math.round(outflow)};
  // 연령 비율 이동
  const A = S.attractAges, tot = A.y + A.f + A.o + 1;
  const tgt = {y: A.y / tot, f: A.f / tot, o: A.o / tot};
  const w = S.pop > 0 ? clamp(inflow / Math.max(1, S.pop), 0, .3) : 1;
  for (const k of ['y', 'f', 'o']) S.ages[k] = S.ages[k] * (1 - w) + tgt[k] * w;
  S.ages.o = S.ages.o + .0006; const s = S.ages.y + S.ages.f + S.ages.o; for (const k of ['y', 'f', 'o']) S.ages[k] /= s;
  // 집에 사람 배치: 지가 높은 곳부터 채우고, 떠나는 사람은 낡은 곳부터
  const res = Object.values(S.blds).filter(b => b.kind === 'grow' && b.zone === 1 && b.prog >= 1 || b.kind === 'fac' && FAC[b.fac].homes);
  let pop = res.reduce((a, b) => a + (b.pop || 0), 0);
  if (net > 0) { let add = net; res.sort((a, b) => S.lv[IDX(b.x, b.y)] - S.lv[IDX(a.x, a.y)]); for (const b of res) { if (add <= 0) break; const c = capOf(b).homes, free = c - (b.pop || 0); if (free <= 0 || b.aband) continue; const a = Math.min(free, Math.ceil(add * (b.kind === 'fac' ? 1 : .4)) + 1, add); b.pop = (b.pop || 0) + a; add -= a; } }
  else { let rem = -net; res.sort((a, b) => S.lv[IDX(a.x, a.y)] - S.lv[IDX(b.x, b.y)]); for (const b of res) { if (rem <= 0) break; const a = Math.min(b.pop || 0, Math.ceil(rem * .5) + 1, rem); b.pop -= a; rem -= a; } }
  S.pop = Math.round(res.reduce((a, b) => a + (b.pop || 0), 0));
  // 일자리
  let jobs = 0; const work = S.pop * .55;
  const jb = Object.values(S.blds).filter(b => (b.kind === 'grow' && b.zone !== 1 && b.prog >= 1) || b.kind === 'fac' || b.kind === 'corp');
  for (const b of jb) { const c = capOf(b).jobs + (b.bonusJobs || 0); b.jobsCap = b.kind === 'corp' ? b.jobsCap : c; jobs += c; }
  // 시청·관공서는 일부를 외부 통근자로 채움
  S.jobs = Math.round(jobs);
  const fill = jobs ? Math.min(1, (work + (S.rivals ? (S.commute?.in ?? 0) + S.conn * 500 : S.conn * 2000)) / jobs) : 0;
  for (const b of jb) b.jobsFill = (capOf(b).jobs + (b.bonusJobs || 0)) * fill;
  S.employed = Math.round(Math.min(work, jobs + extJobs(S) * .5));
  S.visitors = (Object.values(S.blds).filter(b => b.kind === 'fac').reduce((a, b) => a + (FAC[b.fac].visit || 0), 0) + (S.natlVisit || 0)) * Math.min(1, S.conn) * (1 + tourBoost(S));
  // 건물 나이·쇠퇴
  for (const b of Object.values(S.blds)) { if (b.kind !== 'grow') continue; b.age += 30;
    const d = S.demand[b.zone];
    if (d < -35 || S.pol[IDX(b.x, b.y)] > 1.2) b.lowDemand++; else b.lowDemand = Math.max(0, b.lowDemand - 1);
    const cap = capOf(b), used = b.zone === 1 ? (b.pop || 0) / Math.max(1, cap.homes) : (b.jobsFill || 0) / Math.max(1, cap.jobs);
    if (b.lowDemand > 8 && !b.aband && used < .35 && rng(S) < .15) { b.aband = 1; b.pop = 0; S.ver++; }
    if (b.aband && d > 10 && rng(S) < .2) { b.aband = 0; b.lowDemand = 0; S.ver++; }
  }
  S.housing = homes ? Math.min(1.5, homes / Math.max(1, S.pop)) : 0;
}

function firmsAndCorps(S){
  let sme = 0; for (const b of Object.values(S.blds)) if (b.kind === 'grow' && (b.zone === 2 || b.zone === 3) && b.prog >= 1) sme += b.dens === 1 ? .12 : b.dens === 2 ? .35 : .7;
  sme += Object.values(S.blds).filter(b => b.kind === 'fac' && FAC[b.fac].firms).reduce((a, b) => a + FAC[b.fac].firms, 0);
  S.firms.sme = Math.floor(sme);
  // 중견기업: 중소기업이 자람
  const midCap = Math.floor(S.firms.sme / 6) + (S.firms.midBonus || 0);
  if (S.stage >= 3 && S.firms.mid < midCap && rng(S) < .25 + (S.lvAvg || 30) / 300) { S.firms.mid++; news(S, `${pick(S, ['한솔','다온','새빛','가람','미르','솔빛','태성','동인'])}${pick(S, ['정밀','산업','테크','물산','식품','전자'])}, 중견기업으로 성장`); }
  if (S.firms.mid > midCap + 1) S.firms.mid--;
  // 중견기업 → 대기업 성장(외부 유치전 말고도 길이 있게: 우리 도시에서 큰 회사)
  if (S.stage >= 5 && S.firms.mid >= 4 && rng(S) < .01 + Math.max(0, S.traits.biz - 50) / 4000 + (countFac(S, 'univ') ? .003 : 0)) { const nm = pick(S, ['한솔', '다온', '새빛', '가람', '미르', '솔빛', '태성', '동인', '누리', '한별']) + pick(S, ['그룹', '홀딩스', '전자', '바이오', '모빌리티', '에너지']); if (!S.firms.big.some(b => b.name === nm)) { S.firms.mid--; S.firms.big.push({id: 'grown_' + S.day, name: nm, bid: null, jobs: 4000, since: S.day, deal: false, taxBreak: 0, hq: true, grown: true}); S.firms.hq++; delta(S, 'biz', 3); news(S, `${cityName(S)} 토박이 기업 ${nm}, 대기업 반열에… 본사도 그대로`); log(S, `${nm} 대기업으로 성장(본사)`, 'good'); } }
  // 대기업 유치 제안
  if (S.stage >= 4 && !S.inbox.some(c => c.type === 'corp') && !S.corpBid && rng(S) < .08 + S.attract / 800 + (S.traits.biz - 50) / 1000 + (S.evCorp > S.day ? .06 : 0)) {
    const has = new Set([...S.firms.big.map(b => b.id), ...(S.rivals || []).flatMap(r => r.corps.map(c => c.id))]); const pool = CORPS.filter(c => !has.has(c.id) && (!c.need.port || S.terrain === 'coast'));
    if (pool.length) { const cp = pick(S, pool); if (S.rivals && !S.corpBid) { const w = [{labor: .35, land: .25, hw: .2, tax: .2}, {labor: .25, land: .35, hw: .25, tax: .15}, {labor: .45, land: .15, hw: .15, tax: .25}][RI(S, 0, 2)]; S.corpBid = {corp: cp.id, until: S.day + 60, w, offer: null}; news(S, `${cp.name}, 지역에 공장 부지 찾는다… 이웃 도시들과 유치 경쟁`); card(S, {type: 'corpbid', corp: cp.id, pause: true}); } else if (!S.rivals) card(S, {type: 'corp', corp: cp.id, until: S.day + 120, pause: true}); }
  }
  // 본사 이전
  for (const c of S.firms.big) { if (!c.hq && S.day - c.since > 5 * 365 && S.traits.biz > 55 && rng(S) < .02) { c.hq = true; S.firms.hq++; news(S, `${c.name}, 본사를 ${cityName(S)}로 이전`); log(S, `${c.name} 본사 이전`, 'good'); S.mayor.achievements.push(`${c.name} 본사 유치`); } }
  // 대기업 리스크: 일자리 쏠림
  const bigJobs = S.firms.big.reduce((a, c) => a + c.jobs, 0);
  if (S.firms.big.length && bigJobs > S.jobs * .4 && rng(S) < .01) { const c = pick(S, S.firms.big); card(S, {type: 'corpthreat', corp: c.id, pause: true}); }
}
export function corpLeave(S, b, why){ S.firms.big = S.firms.big.filter(c => c.bid !== b.id); news(S, `${b.name} ${why}… 일자리 ${b.jobsCap.toLocaleString()}개 사라져`); log(S, `${b.name} 철수(${why})`, 'bad'); }

function finance(S){
  const L = S.ledger || newLedger();
  let resLv = 0, resPop = 0, comLv = 0;
  for (const b of Object.values(S.blds)) { if (b.kind === 'grow' && b.prog >= 1 && !b.aband) { const lv = S.lv[IDX(b.x, b.y)]; if (b.zone === 1) { resLv += (b.pop || 0) * (.5 + lv / 80); resPop += b.pop || 0; } else comLv += capOf(b).jobs * (.5 + lv / 80); } if (b.kind === 'fac' && FAC[b.fac].homes) resLv += (b.pop || 0) * (.5 + S.lv[IDX(b.x, b.y)] / 80); }
  const exempt = (S.flags.taxfree ? .85 : 1) * (S.flags.tax5 > S.day ? .95 : 1);
  const prop = (resLv + comLv * .8) * .00019 * S.tax.prop * exempt;
  const inc = S.employed * .00013 * S.tax.inc + S.firms.big.reduce((a, c) => a + c.jobs * .00006 * (c.taxBreak > S.day ? .3 : 1), 0) * S.tax.inc;
  const com = ((S.comJobs || 0) * .0006 + S.visitors * .00002) * S.tax.com * (1 - Math.min(.5, S.trafficAvg * .3));
  let ind = 0; for (const b of Object.values(S.blds)) if ((b.kind === 'grow' && b.zone === 3 || b.kind === 'fac' && FAC[b.fac].firms) && b.prog !== 0) ind += (b.jobsFill || 0) * .00025; ind *= S.tax.ind;
  const TB = [0, 1.8, 1.8, 2.0, 1.55, 1.35, 1.2, 1.1, 1.05][S.stage]; // 밸런스 배율: 초반 빠르게, 커지면 기획 수치(1인당 3만 원)
  earn(S, prop * TB, 'prop'); earn(S, inc * TB, 'inc'); earn(S, com * TB, 'com'); earn(S, ind * TB, 'ind');
  // 운영 수익(시설)·민자 배분
  let ops = 0; for (const b of Object.values(S.blds)) if (b.kind === 'fac' && ['subway', 'terminal', 'ktx', 'airport', 'port', 'bus'].includes(b.fac)) ops += FAC[b.fac].cost * .0012 * (FARES[b.fac] ? fareOf(S, b.fac)[2] : 1) * sizeOf(b).eff * (b.revenue ? 1 - b.revenue.pct / 100 : 1);
  earn(S, ops, 'ops');
  const tl = tollInfo(S); if (tl && tl.rev > 0) earn(S, tl.rev, 'toll');
  // 요금 정책이 민심에 주는 영향
  for (const k in FARES) if (countFac(S, k)) delta(S, 'approval', fareOf(S, k)[3]);
  // 신도시 정부 지원금: 첫 4년, 연 30억
  if (S.day <= 59 + 4 * 365) earn(S, 5, 'grant'); else if (S.day <= 59 + 8 * 365) earn(S, 2.5, 'grant'); // 지원금은 4년 뒤 절반으로 줄었다가 8년차에 끝남
  // 도비
  if (S.gov.rel > 60 && S.stage >= 2 && S.stage < 7) earn(S, (S.gov.rel - 60) * .02 * S.stage, 'grant');
  // 지출
  let upkeep = 0; for (const b of Object.values(S.blds)) if (b.kind === 'fac') { const f = FAC[b.fac]; const qf = [1.6, 1.6, 1.3, 1, .85, .7][b.q || 3]; if (b.done !== undefined) b.fage = (b.fage || 0) + 30; const ageMul = 1 + clamp(((b.fage || 0) / 365 - 10) / 20, 0, 1) * .8; /* 지은 지 10년부터 30년까지 유지비 최대 +80% */ upkeep += f.cost * sizeOf(b).cost * (focusOf(b.fac, b.focus).up || 1) * .0025 * qf * ageMul * (f.private ? .1 : 1) * (b.broken ? 0 : 1); }
  let roads = 0; for (let y = S.bounds.y0; y <= S.bounds.y1; y++) for (let x = S.bounds.x0; x <= S.bounds.x1; x++) { const r = S.road[IDX(x, y)]; if (r && y !== S.flags.nationalRoad) roads += ROADS[r].cost * .004; }
  const staff = officialsCost(S) + .02 + S.stage * .03 + S.pop * .000008;
  const interest = S.debt * (S.rate || .04) / 12;
  for (const ln of metroNet(S)) upkeep += lineStats(S, 'sub', ln).cost; for (const ln of busLines(S)) upkeep += (lineCars(S, 'bus:' + ln.no) || 0) * .04;
  // 기본 복지·행정 서비스(도시가 클수록 주민 1인당 드는 돈이 늘어남: 실제 지자체 예산의 대부분)
  const WF = [0, 0, .05, .2, .5, .8, 1, 1.15, 1.3][S.stage] || 1; spend(S, S.pop * .00038 * WF, 'welfare');
  if (S.coopBus?.length) spend(S, S.coopBus.length * .5, 'upkeep');
  if (S.whiteElephant) spend(S, S.whiteElephant, 'upkeep'); if (S.natlRent) earn(S, S.natlRent, 'ops');
  if (S.loanDue && S.day >= S.loanDue.day) { spend(S, S.loanDue.amt, 'interest'); log(S, `브로커 급전 상환 ${fmtMoney(S.loanDue.amt)}`); S.loanDue = null; }
  spend(S, upkeep, 'upkeep'); spend(S, roads * (S.flags.roadCut ? .3 : 1), 'roads'); spend(S, staff, 'staff'); spend(S, interest, 'interest');
  S.roadMaint = S.flags.roadCut ? .3 : 1;
  const inSum = Object.entries(L.in).reduce((a, [k, v]) => a + v, 0), outSum = Object.entries(L.out).reduce((a, [k, v]) => a + v, 0);
  const own = (L.in.prop || 0) + (L.in.inc || 0) + (L.in.com || 0) + (L.in.ind || 0) + (L.in.ops || 0);
  S.fiscalIndep = inSum ? own / inSum : 0;
  S.lastLedger = {in: L.in, out: L.out, inSum, outSum, net: inSum - outSum};
  S.ledgerHist = (S.ledgerHist || []).concat([{day: S.day, in: inSum, out: outSum, money: S.money, debt: S.debt}]).slice(-480);
  S.ledger = newLedger();
  // 금고가 2년치 지출을 넘게 쌓이면 시민들이 세금 인하·환원을 요구(2년에 한 번)
  if (S.stage >= 3 && S.money > Math.max(100, outSum * 24) && S.day - (S.taxcutAsk ?? -9999) > 730 && !S.inbox.some(c => c.type === 'taxcut')) { S.taxcutAsk = S.day; card(S, {type: 'taxcut', amt: Math.round(S.money * .1), months: Math.round(S.money / Math.max(1, outSum))}); news(S, `${cityName(S)} 금고 ${fmtMoney(S.money)}… "세금 깎아 달라" 목소리`); }
  // 운영 수지(기성금 제외) 흑자 연속
  const opNet = inSum - (outSum - (L.out.progress || 0) - (L.out.road || 0) - (L.out.build || 0) - (L.out.demolish || 0));
  S.surplusRun = opNet > 0 ? S.surplusRun + 1 : 0;
  // 재정 건전성
  const debtRatio = S.debt / Math.max(1, inSum * 12);
  const ft = clamp(70 - debtRatio * 60 + (opNet > 0 ? 8 : -8) + (S.money < 0 ? -20 : 0), 0, 100);
  S.traits.fiscal = clamp(S.traits.fiscal * .85 + ft * .15, 0, 100);
  S.rate = .03 + (100 - S.traits.fiscal) / 2000;
  if (S.money < 0) { S.negMonths = (S.negMonths || 0) + 1; if (S.negMonths >= 12 && !S.flags.crisis) { S.flags.crisis = true; card(S, {type: 'info', title: '재정위기단체 지정', text: '예산이 12개월째 마이너스입니다. 신규 입찰이 금지되고 지지율이 떨어집니다. 지방채·자산 매각·긴축으로 흑자를 만들어야 해제됩니다.', pause: true}); delta(S, 'approval', -8); log(S, '재정위기단체 지정', 'bad'); } }
  else { S.negMonths = 0; if (S.flags.crisis && S.money > 0 && opNet > 0) { S.flags.crisis = false; log(S, '재정위기단체 해제', 'good'); } }
}
export function officialsCost(S){ const o = S.officials; let c = 0; for (const g of S.gus || []) if (g.head) c += .04 + g.head.h.adm * .012; const sc = .25 + S.stage * .12; if (o.vice) c += .05 + o.vice.ability * .03; for (const k in o.dir) if (o.dir[k]) c += .04 + o.dir[k].ability * .025; for (const g of o.gu) if (g.head) c += .04 + g.head.ability * .025; c += Object.keys(o.dong).length * .02; return c * sc; }
export function bondInfo(S){ if (S.stage < 4) return {ok: false, why: '지방채는 중소도시(4단계)부터 발행할 수 있습니다. 그전에는 세율 조정·사업 중단으로 버텨야 합니다.'};
  const limit = (S.lastLedger?.inSum || 0) * 12 * 1.5; return {ok: S.debt < limit, limit, left: Math.max(0, limit - S.debt), why: '지방채 한도를 다 썼습니다(연 세수의 1.5배).'}; }
export function issueBond(S, amt){
  if (S.stage < 4) return {ok: false, why: '지방채는 중소도시부터'};
  const yearly = (S.lastLedger?.inSum || 0) * 12; const limit = yearly * 1.5;
  if (S.debt + amt > limit) return {ok: false, why: `한도 초과(연 세수의 1.5배 = ${fmtMoney(limit)})`};
  if (S.council.seats && amt >= 50 && !S.flags.bondVoted) { card(S, {type: 'vote', bond: amt, pause: true}); return {ok: true, vote: true}; }
  const m0 = S.money; S.debt += amt; S.money += amt; delta(S, 'fiscal', -amt / Math.max(10, yearly) * 20); log(S, `지방채 ${fmtMoney(amt)} 발행`); S.flags.bondVoted = false; return {ok: true, m0, m1: S.money};
}
export function repay(S, amt){ amt = Math.min(amt, S.debt, Math.max(0, S.money)); S.debt -= amt; S.money -= amt; if (amt) log(S, `지방채 ${fmtMoney(amt)} 상환`); return amt; }
export function setTax(S, k, v){
  const old = S.tax[k]; v = clamp(Math.round(v * 20) / 20, .5, 1.5);
  if (Math.abs(v - 1) > .1 + 1e-9 && S.council.seats && !S.flags['taxOK_' + k + v]) { card(S, {type: 'vote', tax: {k, v}, pause: true}); return {ok: true, vote: true}; }
  S.tax[k] = v; if (v > old) delta(S, 'approval', -(v - old) * 20); else delta(S, 'approval', (old - v) * 8);
  if (k === 'prop' && v < old && S.election && S.election.next - S.day < 365 && S.election.next - S.day > 0 && old - v >= .2) S.seeds.push({type: 'taxcut', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 선거 전 재산세 대폭 인하`, at: S.day + 2 * 365});
  log(S, `${{prop: '재산세', inc: '지방소득세', com: '상업 세율', ind: '산업 세율'}[k]} ${Math.round(v * 100)}%로 조정`); return {ok: true};
}

function approvalUpdate(S){
  const debt = S.debt / Math.max(1, (S.lastLedger?.inSum || 1) * 12);
  const target = 54 + (S.attract - 28 - S.stage * 4) * .4 + (S.traits.trust - 50) * .25 + (S.pop > 600 ? (S.emp - .9) * 40 : 0) - (S.trafficAvg || 0) * 8 - S.polRes * 10
    - ((S.tax.prop + S.tax.inc) / 2 - 1) * 30 - (S.flags.crisis ? 10 : 0) - Math.max(0, debt - 1) * 5 - S.inbox.filter(c => c.type === 'complaint' && S.day - c.day > 90).length * 1.5 - (S.stallPen || 0);
  S.approval = clamp(S.approval + (target - S.approval) * .08 + R(S, -.6, .6), 0, 100);
  S.traits.trust = clamp(S.traits.trust + (S.approval - S.traits.trust) * .02, 0, 100);
  S.traits.biz = clamp(S.traits.biz + (50 - S.traits.biz) * .01, 0, 100);
  // 평판 태그
  const t = [];
  if (S.traits.integ > 72 && S.traits.trust > 62) t.push('청렴한 도시');
  if ((S.flags.taxfree || 0) + S.firms.big.filter(c => c.deal).length >= 3) t.push('재벌의 도시');
  if (S.traits.integ < 30) t.push('부패 도시');
  if (S.traits.fiscal < 30) t.push('빚더미 도시');
  if (S.traits.trust > 80) t.push('시민의 도시');
  // 태그는 천천히 바뀜: 6개월 유지해야 붙고 떨어짐
  S.repCand = S.repCand || {}; for (const k of ['청렴한 도시', '재벌의 도시', '부패 도시', '빚더미 도시', '시민의 도시']) { const want = t.includes(k); S.repCand[k] = clamp((S.repCand[k] || 0) + (want ? 1 : -1), -12, 12); if (S.repCand[k] >= 6 && !S.rep.includes(k)) { S.rep.push(k); news(S, `${cityName(S)}, '${k}'로 불려`); } if (S.repCand[k] <= -6 && S.rep.includes(k)) S.rep = S.rep.filter(x => x !== k); }
}

// ---------- 자동 운영(임명한 사람) ----------
function autoOps(S, offline){
  const o = S.officials;
  // 부시장: 10억 이하 입찰 자동 낙찰
  if (o.vice) for (const p of S.projects) if (p.status === 'bids') autoAward(S, p);
  if (S.acting) return; // 권한대행 중에는 새 사업 없음(자동 운영 일부만)
  const plan = o.dir.plan, fin = o.dir.fin, tr = o.dir.traffic, wf = o.dir.welfare;
  if (plan && S.auto.plan) {
    const q = plan.ability / 5;
    for (const z of [1, 2, 3]) if (S.demand[z] > 25) autoZone(S, z, Math.round(6 * q + 2));
    if (S.stage >= 5 && S.day % 30 === 0) { const g = gridRoads(S, 300); if (g.cells.length >= 6 && S.money > g.cost * 3) { const r = buildRoads(S, g.cells, 2); if (r.ok) log(S, `도시계획국장: 조성지 구획도로 ${r.n}칸 개설(${fmtMoney(r.cost)})`); } }
    const prepared = countPrepFree(S);
    if (prepared < 20 && S.money > 30 && !S.projects.some(p => p.kind === 'prep' && p.auto && p.status !== 'done')) autoPrep(S);
  }
  if (fin && S.auto.fin) {
    const net = S.lastLedger?.net || 0;
    const lean = fin.lean;
    for (const k of ['prop', 'inc']) { if (net < 0 && S.tax[k] < 1.1) S.tax[k] = Math.round((S.tax[k] + .05) * 20) / 20; else if (net > 3 && S.money > 100 && lean !== '긴축파' && S.tax[k] > 1) S.tax[k] = Math.round((S.tax[k] - .05) * 20) / 20; }
    if (S.debt > 0 && S.money > 60 + S.debt * .2) repay(S, Math.min(S.debt, (S.money - 60) * (lean === '긴축파' ? .5 : .25)));
  }
  if (tr && S.auto.traffic && S.stage >= 3) busOfficer(S, tr);
  if (wf && S.auto.welfare && S.svc) {
    const gaps = nbOn(S) ? [] : [['school', 'elem'], ['police', 'police1'], ['fire', 'fire1'], ['health', 'clinic'], ['park', 'park1']].filter(([k, f]) => S.svc[k] < .5 && FAC[f].unlock <= S.stage).sort((a, b) => S.svc[a[0]] - S.svc[b[0]]);
    if (gaps.length && S.money > FAC[gaps[0][1]].cost * 2 && !S.projects.some(p => p.auto && p.kind === 'fac' && p.status !== 'done')) { const spot = findSpot(S, gaps[0][1], gaps[0][0]); if (spot) { const r = announce(S, {kind: 'fac', fac: gaps[0][1], x: spot[0], y: spot[1]}); if (r.ok && r.p) { r.p.auto = true; log(S, `복지국장: ${FAC[gaps[0][1]].name} 공백 메우기 공고`); } } }
  }
}

// ---------- 버스노선 전담 주무관: 주민 의견(민원·추천)대로 정류장·노선을 대신 만들고 시장에게 보고만 ----------
function busOfficer(S, p){ const rep = []; let budget = Math.min(S.money * .1, 10 + p.ability * 5); const maxStops = 1 + Math.ceil(p.ability / 2);
  const kinds = []; for (const c of S.inbox.slice()) if (c.type === 'complaint' && c.opts?.some(o => String(o[1]).startsWith('bus:'))) { const k = c.opts.find(o => String(o[1]).startsWith('bus:'))[1].slice(4); kinds.push([k, c]); }
  const tryItem = (it, why) => { let n = 0; const placed = []; for (const st of it.stops) { if (n >= maxStops || budget < FAC.bus.cost) break; const r = announce(S, {kind: 'fac', fac: 'bus', x: st.x, y: st.y, line: it.line}); if (r.ok) { n++; budget -= FAC.bus.cost; placed.push(st.why); } } if (n) rep.push(`${why}: ${it.label} ${it.dong} → ${it.dest.name}, ${it.isNew ? it.line + '호선 신설' : it.line + '호선 연장'} (${placed.join(', ')})`); return n; };
  for (const [k, c] of kinds) { const ad = busAdvice(S, k); const it = ad.items[0]; if (it && tryItem(it, `${c.dong} 민원 처리`)) { S.inbox = S.inbox.filter(x => x !== c); delta(S, 'trust', .5); } }
  if (!rep.length && S.day % 60 < 31) { const it = busAdvice(S).items[0]; if (it && it.gain >= 3) tryItem(it, '불편 동네 먼저 연결'); }
  if (rep.length) { S.busReport = {day: S.day, who: p.name, lines: rep}; log(S, `버스노선 전담 주무관 ${p.name} 보고: ${rep.join(' / ')}`); }
}
// ---------- 신뢰가 쌓인 회사·기업에 요청하기 ----------
// 건설사: 신뢰 60 이상, 1년에 한 번. 대기업: 입주 2년 이상, 1년에 한 번
export const CO_ASKS = [
  {k: 'park', t: '소공원 무상 조성(기부채납)', d: '부족한 동네에 소공원 하나를 회사 돈으로', trust: 60, cost: 15, ok: c => !c.civil || c.cats.includes('*')},
  {k: 'prep', t: '부지조성 무상 시공', d: '도로 옆 논밭 40칸 안팎을 회사 돈으로 조성', trust: 65, cost: 18, ok: c => c.civil || c.cats.includes('부지')},
  {k: 'discount', t: '다음 공사 15% 할인 약속', d: '다음 입찰에서 이 회사 제안가 15% 인하', trust: 60, cost: 10, ok: () => true},
  {k: 'fund', t: '지역 발전기금 기부', d: '회사 규모에 따라 3~12억 기부, 지지율 +1', trust: 70, cost: 15, ok: () => true},
];
export const CORP_ASKS = [
  {k: 'suppliers', t: '협력업체 동반 입주', d: '중소기업 4~8곳이 함께 들어옴(일자리)'},
  {k: 'scholar', t: '지역 장학재단 설립', d: '지지율 +2, 가족 매력 +2(영구)'},
  {k: 'dorm', t: '사원 임대주택 건립', d: '회사 돈으로 주거 블록 하나(택지 필요)'},
  {k: 'hq', t: '본사 이전 검토 요청', d: '대도시 이상, 기업 평판이 높으면 본사 이전', stage: 6},
];
export function askChance(S, co, a){ const c = S.co[co.id]; return clamp(.25 + (c.trust - a.trust) / 50 + (co.fin - .6) * .6 + (S.traits.biz - 50) / 200, .1, .9); }
export function companyAsk(S, coId, k){
  const co = COMPANIES.find(c => c.id === coId), c = S.co[coId], a = CO_ASKS.find(x => x.k === k);
  if (!co || !a || !a.ok(co)) return {ok: false, why: '이 회사에 할 수 없는 요청'};
  if (c.trust < a.trust) return {ok: false, why: `신뢰 ${a.trust} 이상 필요`}; if (S.day - (c.askDay ?? -999) < 360) return {ok: false, why: '이 회사에는 1년에 한 번만 요청할 수 있음'};
  c.askDay = S.day;
  if (rng(S) > askChance(S, co, a)) { c.trust = clamp(c.trust - 4, 0, 100); log(S, `${co.name}, '${a.t}' 요청 정중히 거절`); return {ok: true, yes: false, msg: `${co.name}이(가) 이번에는 어렵다고 합니다(신뢰 −4).`}; }
  c.trust = clamp(c.trust - a.cost, 0, 100);
  const free = (fac, x, y, cells) => { const r = cells ? announce(S, {kind: 'prep', cells}) : announce(S, {kind: 'fac', fac, x, y}); if (!r.ok) return r; const p = r.p; p.status = 'bids'; p.nb = true;
    p.bids = [{co: coId, cost: p.base, share: 0, days: Math.round(durTotal(p) * co.speed), q: co.q, req: null, plus: null, revenue: null, black: null, tag: '기부채납', risk: ''}]; award(S, p.id, 0); p.gift = true; return {ok: true, p}; };
  let msg = '';
  if (k === 'park') { const sp = findSpot(S, 'park1', 'park'); if (!sp) { c.askDay = -999; c.trust += a.cost; return {ok: false, why: '공원 지을 빈 땅이 없음'}; } free('park1', sp[0], sp[1]); msg = `${co.name}이(가) 소공원을 무상으로 짓습니다.`; }
  if (k === 'prep') { const b = S.bounds, cells = []; for (let y = b.y0; y <= b.y1 && cells.length < 40; y++) for (let x = b.x0; x <= b.x1 && cells.length < 40; x++) { const i = IDX(x, y); if (S.t[i] === T.FIELD && !S.occ[i] && !S.road[i] && !(S.prepLock && S.prepLock[i]) && nearRoad(S, x, y)) cells.push([x, y]); }
    if (!cells.length) { c.askDay = -999; c.trust += a.cost; return {ok: false, why: '도로 옆 빈 논밭이 없음'}; } free(null, 0, 0, cells); msg = `${co.name}이(가) 논밭 ${cells.length}칸을 무상으로 조성합니다.`; }
  if (k === 'discount') { c.promo = .85; msg = `${co.name}이(가) 다음 입찰에서 15% 낮춰 제안하기로 했습니다.`; }
  if (k === 'fund') { const v = Math.round((3 + co.fin * 9) * 10) / 10; earn(S, v, 'grant'); delta(S, 'approval', 1); msg = `${co.name}이(가) 지역 발전기금 ${fmtMoney(v)}을 기부했습니다.`; }
  log(S, `${co.name}: ${a.t} 수락`, 'good'); news(S, `${co.name}, ${cityName(S)}에 ${a.t.replace(/\(.*\)/, '')}`); return {ok: true, yes: true, msg};
}
export function corpAsk(S, bid, k){
  const e = S.firms.big.find(x => x.bid === bid), a = CORP_ASKS.find(x => x.k === k); if (!e || !a) return {ok: false, why: '없는 기업'};
  if (S.day - e.since < 730) return {ok: false, why: '입주 2년 뒤부터'}; if (S.day - (e.askDay ?? -999) < 360) return {ok: false, why: '1년에 한 번만'};
  if (a.stage && S.stage < a.stage) return {ok: false, why: '대도시부터'}; if (k === 'hq' && e.hq) return {ok: false, why: '이미 본사'};
  e.askDay = S.day; const ch = clamp(.35 + (S.traits.biz - 50) / 100 + (S.attract - 50) / 200 + (e.deal ? .1 : 0) - (k === 'hq' ? .25 : 0), .1, .85);
  if (rng(S) > ch) { log(S, `${e.name}, '${a.t}' 요청 보류`); return {ok: true, yes: false, msg: `${e.name}이(가) 이번에는 검토만 하겠다고 합니다.`}; }
  let msg = '';
  if (k === 'suppliers') { const n = RI(S, 4, 8); S.firms.sme += n; msg = `${e.name} 협력업체 ${n}곳이 함께 입주합니다.`; }
  if (k === 'scholar') { delta(S, 'approval', 2); S.bonusAttr = S.bonusAttr || {y: 0, f: 0, o: 0}; S.bonusAttr.f = Math.min(10, S.bonusAttr.f + 2); msg = `${e.name} 장학재단이 생겼습니다(가족 매력 +2).`; }
  if (k === 'dorm') { const sp = findSpot(S, 'apt', null); if (!FAC.apt || !sp) { e.askDay = -999; return {ok: false, why: '임대주택 지을 택지가 없음'}; } const r = announce(S, {kind: 'fac', fac: 'apt', x: sp[0], y: sp[1]}); if (r.ok) { const p = r.p; p.status = 'bids'; p.nb = true; const co = COMPANIES.find(c => c.big) || COMPANIES[0]; p.bids = [{co: co.id, cost: p.base, share: 0, days: durTotal(p), q: 4, req: null, plus: null, revenue: null, black: null, tag: `${e.name} 부담`, risk: ''}]; award(S, p.id, 0); p.gift = true; } msg = `${e.name}이(가) 사원 임대주택을 짓습니다.`; }
  if (k === 'hq') { e.hq = true; S.firms.hq++; msg = `${e.name}, 본사를 ${cityName(S)}로 옮기기로 했습니다!`; }
  log(S, `${e.name}: ${a.t} 수락`, 'good'); news(S, `${e.name}, ${a.t.replace(/ 요청| 검토/g, '')}`); return {ok: true, yes: true, msg};
}
// ---------- 동네 시설 위임(중견도시부터): 예산 안에서 담당 부서가 부족한 동네부터 짓고, 시장에게는 월간 보고 ----------
export const NB_FACS = [['park', 'park1', '공원'], ['police', 'police1', '파출소'], ['fire', 'fire1', '소방서'], ['health', 'clinic', '보건소'], ['school', 'elem', '초등학교'], ['school', 'middle', '중학교']];
export const nbOn = S => S.stage >= 5 && (S.nbPct ?? 10) > 0;
export const nbCap = S => (S.stage >= 6 ? 7 : 5) + 2 * countFac(S, 'gu');
function nbAward(S, p){ let best = -1, bs = -1e9; p.bids.forEach((b, i) => { if (b.black) return; const c = COMPANIES.find(x => x.id === b.co); if (c?.shady) return; const sc = -b.cost / p.base * 10 + b.q * 1.5 - b.days / 200; if (sc > bs) { bs = sc; best = i; } });
  if (best < 0) return false; const r = award(S, p.id, best); if (r.ok) { S.nbLog = S.nbLog || []; S.nbLog.push(`${p.name} 착공(${COMPANIES.find(c => c.id === p.bids[best].co).name})`); } return r.ok; }
function nbMonthly(S){
  if (S.stage < 5) return; if (S.nbPct === 0) { S.nbReport = null; return; } if (S.nbPct === undefined) { S.nbPct = 10; news(S, `${cityName(S)}, 동네 시설은 구청·담당 부서가 예산 안에서 직접 짓기로`); }
  const inc = (S.lastLedger?.inSum || 0); S.nbFund = Math.min((S.nbFund || 0) + inc * S.nbPct / 100, inc * 6 + 50);
  const running = S.projects.filter(p => p.nb && !['done', 'cancel'].includes(p.status)).length; let slots = nbCap(S) - running; const started = [], waiting = [];
  const gaps = NB_FACS.filter(([k, f]) => FAC[f].unlock <= S.stage && (S.svc?.[k] ?? 1) < .5).sort((a, b) => S.svc[a[0]] - S.svc[b[0]]);
  // 가장 부족한 분야부터, 같은 분야도 다른 동네에 여러 곳(분야마다 진행 중 2건까지)
  const runningOf = f => S.projects.filter(p => p.nb && p.fac === f && !['done', 'cancel'].includes(p.status)).length;
  for (let pass = 0; pass < 2; pass++) for (const [k, f, nm] of gaps) {
    if (runningOf(f) >= 3 || (pass === 1 && started.includes(nm))) continue;
    if (slots <= 0 || S.nbFund < FAC[f].cost) { if (pass === 0) waiting.push(nm); continue; }
    const spot = findSpot(S, f, k); if (!spot) { if (pass === 0) waiting.push(nm + '(부지 없음)'); continue; }
    const r = announce(S, {kind: 'fac', fac: f, x: spot[0], y: spot[1]}); if (r.ok && r.p) { r.p.auto = true; r.p.nb = true; const hd = S.dist ? guAt(S, spot[0], spot[1])?.head : null; S.nbFund -= FAC[f].cost * (hd ? 1.2 - hd.h.adm * .04 : 1); slots--; started.push(nm + (hd ? `(${guAt(S, spot[0], spot[1]).name})` : '')); } }
  S.inbox = S.inbox.filter(c => !(c.type === 'complaint' && ['park', 'police', 'health', 'school'].includes(c.k) && !/개월째 대기/.test(c.text))); // 위임 전 민원 카드 정리
  const done = S.nbLog || []; S.nbLog = [];
  S.nbWait = S.nbWait || {}; for (const [k] of NB_FACS) S.nbWait[k] = waiting.some(w => gaps.find(g => g[2] === w.replace('(부지 없음)', '') && g[0] === k)) ? (S.nbWait[k] || 0) + 1 : 0;
  S.nbReport = {day: S.day, started, waiting, done, fund: S.nbFund};
  if (started.length || done.length) log(S, `동네 시설: ${[...started.map(x => x + ' 공고'), ...done].join(', ')}${waiting.length ? ` / 대기 ${waiting.join(', ')}` : ''}`);
}
function autoAward(S, p){
  const v = S.officials.vice; if (!v) return false;
  const lim = S._offline ? Math.min(100, Math.max(10, S.money * .3)) : 10; if (p.base > lim || p.bids.some(b => b.black)) return false;
  const pol = S.vicePolicy || 'growth';
  // 능력이 높을수록 품질·가격 균형, 연줄이 있으면 그 회사
  let best = 0, bs = -1e9;
  p.bids.forEach((b, i) => { let s = -b.cost / p.base * (pol === 'fiscal' ? 18 : 10) + b.q * (v.ability / 2) * (pol === 'welfare' ? 1.4 : 1) - b.days / (pol === 'growth' ? 100 : 200); if (v.ties && v.ties === b.co) s += 20; if (s > bs) { bs = s; best = i; } });
  const r = award(S, p.id, best); if (r.ok) log(S, `부시장 ${v.name} 대결: ${p.name} → ${COMPANIES.find(c => c.id === p.bids[best].co).name}`);
  return r.ok;
}
function countPrepFree(S){ let n = 0; const b = S.bounds; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (S.t[i] === T.PREP && !S.zone[i] && !S.road[i] && !S.occ[i]) n++; } return n; }
function autoZone(S, z, n){
  const b = S.bounds, cands = [];
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (S.t[i] === T.PREP && S.autoLand?.[i] && !S.zone[i] && !S.road[i] && !S.occ[i] && !(S.site && S.site[i]) && nearRoad(S, x, y)) { /* 국장은 자기가 자동 조성한 땅에만 구역 지정 */ let sc = S.lv[i] + (z === 3 ? -S.lv[i] * 1.5 + (S.cov.nimby?.[i] || 0) * 40 : 0); cands.push([sc, x, y]); } }
  cands.sort((a, c) => c[0] - a[0]); setZone(S, cands.slice(0, n).map(c => [c[1], c[2]]), z);
}
function autoPrep(S){
  const b = S.bounds; let best = null;
  for (let k = 0; k < 40; k++) { const x = RI(S, b.x0, b.x1 - 6), y = RI(S, b.y0, b.y1 - 6); let ok = 0, near = 0; for (let yy = y; yy < y + 6; yy++) for (let xx = x; xx < x + 6; xx++) { const i = IDX(xx, yy); if (S.t[i] === T.FIELD) ok++; if (S.road[i]) near++; } if (ok >= 24 && near && (!best || ok > best[0])) best = [ok, x, y]; }
  if (!best) return;
  const cells = []; for (let yy = best[2]; yy < best[2] + 6; yy++) for (let xx = best[1]; xx < best[1] + 6; xx++) cells.push([xx, yy]);
  const r = announce(S, {kind: 'prep', cells}); if (r.ok) { r.p.auto = true; log(S, `도시계획국장: 부지조성 자동 공고`); }
}
function lineAround(S, x, y){ const out = []; for (const [dx, dy] of [[1, 0], [0, 1]]) { let n = 0; for (let k = -6; k <= 6; k++) { const xx = x + dx * k, yy = y + dy * k; if (inB(S, xx, yy) && S.road[IDX(xx, yy)] === 2) n++; } if (n >= 5) { for (let k = -6; k <= 6; k++) { const xx = x + dx * k, yy = y + dy * k; if (inB(S, xx, yy) && S.road[IDX(xx, yy)] === 2) out.push([xx, yy]); } return out; } } return [[x, y]]; }
export function findSpot(S, key, kind){
  const f = FAC[key], [w, h] = f.size, b = S.bounds; let best = null;
  for (let k = 0; k < 300; k++) { const x = RI(S, b.x0, b.x1 - w + 1), y = RI(S, b.y0, b.y1 - h + 1); const c = facCheck(S, key, x, y); if (!c.ok) continue;
    let need = 0; if (kind && S.cov[kind]) { for (let yy = y - 8; yy <= y + 8; yy += 2) for (let xx = x - 8; xx <= x + 8; xx += 2) { if (!inB(S, xx, yy)) continue; const o = S.occ[IDX(xx, yy)]; if (o && S.blds[o].kind === 'grow' && S.blds[o].zone === 1) need += 1 - S.cov[kind][IDX(xx, yy)]; } }
    const sc = need - (c.demo || 0) * 3; if (!best || sc > best[0]) best = [sc, x, y]; }
  return best && [best[1], best[2]];
}

// ---------- 사건·민원·제안 ----------
function events(S, offline){
  const m = dateOf(S).m;
  // 민원: 실제 부족에서
  const svc = S.svc || {};
  const comp = [];
  const hire = S.stage >= 3 && !S.officials.dir.traffic ? [['버스 일은 전담 주무관에게(채용)', 'hirebus']] : [];
  if (S.pop > 400 && svc.shop < .35 && S.stage >= 3) comp.push({k: 'shop', text: '마트까지 너무 멀어요', opts: [['중형마트 공고', 'build:midmart'], ...(busCan(S, 'shop') ? [['버스로 마트 잇기', 'bus:shop'], ...hire] : []), ['보류', 'hold']]});
  if (S.trafficWorst?.c > 1.2) comp.push({k: 'traffic', text: '아침마다 길이 막혀요', opts: [['4차로 확장', 'tool:road3'], ['버스 노선', 'build:bus'], ['보류', 'hold']]});
  if (S.pop > 800 && svc.school < .35 && S.stage >= 2) comp.push({k: 'school', text: '아이 학교가 너무 멀어요', opts: [['초등학교 공고', 'build:elem'], ...(S.stage >= 3 && busCan(S, 'school') ? [['버스로 학교 잇기', 'bus:school'], ...hire] : []), ['보류', 'hold']]});
  if (S.pop > 1500 && svc.park < .25 && S.stage >= 2) comp.push({k: 'park', text: '동네에 쉴 곳이 없어요', opts: [['공원 조성', 'build:park1'], ['보류', 'hold']]});
  if (S.pop > 2500 && svc.police < .3) comp.push({k: 'police', text: '밤길이 무서워요', opts: [['파출소 공고', 'build:police1'], ['보류', 'hold']]});
  if (S.pop > 2500 && svc.health < .3) comp.push({k: 'health', text: '병원이 없어요', opts: [['보건소 공고', 'build:clinic'], ...(S.stage >= 3 && busCan(S, 'health') ? [['버스로 병원 잇기', 'bus:health'], ...hire] : []), ['보류', 'hold']]});
  if (S.polRes > .35) comp.push({k: 'pollution', text: '공장 냄새 때문에 못 살겠어요', opts: [['공장 옆 주거 구역 해제(직접)', 'tool:zone0'], ['보상금 지급(2억)', 'pay:2'], ['보류', 'hold']]});
  if (S.flags.roadCut || (S.roadMaint || 1) < 1) comp.push({k: 'pothole', text: '도로에 포트홀이 생겼어요', opts: [['도로 보수 예산 복구', 'roadfix'], ['보류', 'hold']]});
  if (S.flags.utilBlock && S.day - S.flags.utilBlock < 31 && totalHomes(S) >= Math.min(S.capPower, S.capWater, S.capSewage, S.capWaste)) { // 지금도 막혀 있을 때만, 막힌 것만 짚어서
    const lim = [['capPower', '전기', 'power'], ['capWater', '수도', 'water'], ['capSewage', '하수', 'sewage'], ['capWaste', '쓰레기 처리', 'incin']].filter(([k]) => S[k] <= totalHomes(S));
    const opts = lim.filter(([, , f]) => FAC[f].unlock <= S.stage).map(([, , f]) => [FAC[f].name + ' 공고', 'build:' + f]);
    comp.push({k: 'util', text: `새 집에 ${lim.map(l => l[1]).join('·')}을(를) 못 넣는대요`, opts: [...opts, ['보류', 'hold']]}); }
  if (nbOn(S)) for (let n = comp.length - 1; n >= 0; n--) { const k = comp[n].k; if (!['park', 'police', 'health', 'school'].includes(k)) continue; // 위임된 동네 시설 민원은 담당 부서로, 오래 밀린 것만 시장에게
    if ((S.nbWait?.[k] || 0) >= 6) { comp[n].text += ` — 동네 시설 예산이 모자라 ${S.nbWait[k]}개월째 대기 중`; comp[n].opts = [['동네 시설 예산 +5%', 'nbup'], ...comp[n].opts]; } else comp.splice(n, 1); }
  const REM = {shop: /^(midmart|market|bigmart|dept|mall)$/, school: /^(elem|middle|high)$/, park: /^park/, police: /^police/, health: /^(clinic|hospital|unihosp)$/, util: /^(power|water|sewage|incin)$/};
  const underway = k => REM[k] && S.projects.some(p => p.kind === 'fac' && p.status !== 'done' && REM[k].test(p.fac)); // 해결 시설이 이미 진행 중이면 민원 안 냄
  for (const c of comp) {
    if (underway(c.k)) { S.inbox = S.inbox.filter(x => !(x.type === 'complaint' && x.k === c.k)); continue; }
    const ex = S.inbox.find(x => x.type === 'complaint' && x.k === c.k);
    if (ex) { if (S.day - ex.day > 90 && !ex.esc) { ex.esc = true; delta(S, 'approval', -2); news(S, `${ex.dong || ''} 주민들 집단 민원… "${c.text}"`); } continue; }
    if (rng(S) < .35) { // 동장이 있으면 작은 민원은 자체 처리
      const dongName = pickDongName(S);
      if (c.k === 'pothole' && Object.keys(S.officials.dong).length && rng(S) < .5) { log(S, `${dongName}동장이 민원 처리: ${c.text}`); delta(S, 'trust', .3); continue; }
      if (c.k === 'park' && Object.keys(S.officials.dong).length) { // 동장은 공원을 직접 못 만듦: 시설이 필요하다고 시장에게 건의(전엔 '처리'로만 남고 해결이 안 됐음)
        const cd = card(S, {type: 'complaint', k: c.k, text: `“${c.text}”`, dong: dongName + '동', opts: c.opts, from: 'dong'}); log(S, `${dongName}동장 건의: 공원이 필요하다는 민원(동에서는 해결 불가)`); continue; }
      const cd = card(S, {type: 'complaint', k: c.k, text: `“${c.text}”`, dong: dongName + '동', opts: c.opts}); if (BUS_KINDS[c.k]) { const ad = busAdvice(S, c.k); if (ad.from) cd.at = ad.from; }
    }
  }
  // 자연 사건
  if ((m === 8 || m === 9) && rng(S) < .12) disaster(S, '태풍', 'fire');
  if (m === 1 && rng(S) < .08) disaster(S, '폭설', 'fire');
  if (rng(S) < .006 * Math.max(1, S.pop / 20000)) { if ((S.svc?.fire || 0) < .4) { delta(S, 'approval', -2); news(S, `${pickDongName(S)}동 화재… 소방 공백 지적`); spend(S, 1 + S.stage, 'disaster'); } }
  // 경제
  if (rng(S) < .02) { const up = rng(S) < .5; S.flags.econ = {up, until: S.day + 180}; news(S, up ? '부동산 경기 호황… 지가 상승세' : '금리 인상에 부동산 침체'); }
  // 기회: 축제·행사
  if (S.stage >= 3 && rng(S) < .03 && !S.inbox.some(c => c.type === 'festival') && !evActive(S).length) { const ok = Object.keys(EVENTS).filter(k => EVENTS[k].stage <= S.stage && (!EVENTS[k].need || countFac(S, EVENTS[k].need))); card(S, {type: 'festival', ev: pick(S, ok), until: S.day + 60}); }
  // 검은 제안: 개발정보 유출, 선거 전 감세 유혹, 측근 인사 청탁 등
  const blackGap = (S.traits.integ < 40 ? 240 : 420) * (S.traits.fiscal < 40 ? .65 : 1) * (S.traits.integ > 80 ? 1.5 : 1);
  if (S.day - S.lastBlack > blackGap && rng(S) < .06 && S.stage >= 2) {
    const kinds = ['leak', 'zoningfavor']; if (S.election.next - S.day < 400 && S.election.next - S.day > 60 && !S.election.appointed) kinds.push('taxcut');
    card(S, {type: 'black', k: pick(S, kinds), co: pick(S, COMPANIES.filter(c => c.shady || c.ppp)).id, pause: true}); S.lastBlack = S.day;
  }
  // 혐오시설 쏠림 여부
  // 경제 사건 효과
  if (S.flags.econ && S.day < S.flags.econ.until) { const f = S.flags.econ.up ? 1.01 : .99; for (let i = 0; i < S.lv.length; i++) if (S.lv[i]) S.lv[i] *= f; }
  // 오래 쌓인 민원 → 지지율
  // 도지사 선거
  if (S.day % (4 * 365) < 31 && S.day > 365 && rng(S) < .5 && !S.flags['gov' + Math.floor(S.day / 1460)]) { S.flags['gov' + Math.floor(S.day / 1460)] = 1; S.gov.name = randName(S); S.gov.rel = clamp(50 + R(S, -10, 15), 0, 100); news(S, `도지사 선거… ${S.gov.name} 당선`); }
  // 도 협조 요청
  if (S.stage >= 3 && S.stage < 7 && rng(S) < .03 && !S.inbox.some(c => c.type === 'govask')) card(S, {type: 'govask', cost: Math.round(3 + S.stage * 2)});
}
function disaster(S, kind, covKind){
  const prot = S.svc?.[covKind] || 0; const dmg = (.3 + S.pop / 15000 + S.stage * .3) * (1 - prot * .6);
  spend(S, dmg, 'disaster'); news(S, `${kind}로 ${cityName(S)} 피해 ${fmtMoney(dmg)}`); log(S, `${kind} 피해 복구 ${fmtMoney(dmg)}`);
  if (prot < .3 && S.pop > 2000) delta(S, 'approval', -1.5);
  S.flags.weather = {kind, until: S.day + 4};
}
function pickDongName(S){ const ds = Object.values(S.blds).filter(b => b.kind === 'grow' && b.zone === 1); if (!ds.length) return DONG_NAMES[0]; const b = pick(S, ds); return dongOf(S, b.x, b.y); }
export function dongOf(S, x, y){ const k = ((x >> 4) * 7 + (y >> 4) * 13) % DONG_NAMES.length; return (S.dongNames?.[k]) || DONG_NAMES[k]; }

export function resolveCard(S, cid, choice){
  const c = S.inbox.find(x => x.id === cid); if (!c) return {};
  const done = () => { S.inbox = S.inbox.filter(x => x.id !== cid); if (S.pausedFor === cid) S.pausedFor = null; };
  const out = {};
  switch (c.type) {
    case 'complaint': {
      const a = c.opts[choice][1];
      if (a === 'hold') { done(); delta(S, 'trust', -.5); c.held = true; break; }
      if (a.startsWith('pay:')) { spend(S, +a.slice(4), 'build'); delta(S, 'trust', 1); done(); break; }
      if (a === 'roadfix') { S.flags.roadCut = false; done(); break; }
      if (a === 'hirebus') { let ac = S.inbox.find(x => x.type === 'appoint' && x.role === 'traffic'); if (!ac) ac = card(S, {type: 'appoint', role: 'traffic', cands: candidates(S, 'traffic')}); S.auto.traffic = true; out.ui = 'card:' + ac.id; done(); break; }
      if (a.startsWith('gugrant:')) { guGrant(S, +a.slice(8)); done(); break; }
      if (a === 'nbup') { S.nbPct = Math.min(25, (S.nbPct ?? 10) + 5); log(S, `동네 시설 예산 월 세수의 ${S.nbPct}%로`); done(); break; }
      out.ui = a; done(); delta(S, 'trust', 1); break;
    }
    case 'black': {
      const k = c.k, co = COMPANIES.find(x => x.id === c.co);
      if (choice === 0) { // 받음
        if (k === 'leak') { const amt = 3 + S.stage * 3; S.slush += amt; delta(S, 'integ', -18); S.seeds.push({type: 'leak', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 개발 예정지 정보 유출`, p: .12, amount: amt}); log(S, `개발 예정지 정보 유출, 비자금 ${fmtMoney(amt)}`, 'bad'); }
        if (k === 'zoningfavor') { const amt = 2 + S.stage * 2; S.slush += amt; delta(S, 'integ', -14); S.seeds.push({type: 'bribe', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${co.name} 용도변경 청탁`, p: .1, amount: amt}); log(S, `${co.name} 용도변경 청탁 수락`, 'bad'); }
        if (k === 'taxcut') { S.tax.prop = Math.max(.5, S.tax.prop - .3); delta(S, 'approval', 10); delta(S, 'fiscal', -10); S.seeds.push({type: 'taxcut', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 선거 전 세금 대폭 인하`, at: S.day + 2 * 365}); log(S, `선거 앞두고 재산세 30% 인하`, 'bad'); }
      } else { delta(S, 'integ', 3); if (k !== 'taxcut') S.co[c.co].trust = clamp(S.co[c.co].trust - 10, 0, 100); log(S, `${k === 'taxcut' ? '선거용 감세 제안' : co.name + '의 검은 제안'} 거절`); }
      done(); break;
    }
    case 'envskip': {
      const p = S.projects.find(q => q.id === c.pid);
      if (choice === 0 && p) { // 생략(이기적)
        p.due = Math.max(S.day + TENDER, p.due - p.permitDays); p.status = 'tender'; p.envSkipped = true; delta(S, 'integ', -6);
        S.seeds.push({type: 'env', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${p.name} 환경영향평가 생략`, at: S.day + RI(S, 365, 3 * 365)}); log(S, `${p.name} 환경영향평가 생략`, 'bad');
      }
      done(); break;
    }
    case 'nimby': {
      const p = S.projects.find(q => q.id === c.pid);
      if (choice === 0 && p) { p.due += 60; delta(S, 'trust', 4); log(S, `${p.name} 주민 설명회 개최(공기 2개월 지연)`); }
      if (choice === 1 && p) { spend(S, p.base * .1, 'build'); delta(S, 'trust', 1); log(S, `${p.name} 주변 주민 보상금 지급`); }
      if (choice === 2 && p) { delta(S, 'trust', -6); delta(S, 'approval', -4); S.seeds.push({type: 'nimby', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${p.name} 강행`, x: p.x, y: p.y, at: S.day + 730}); log(S, `${p.name} 반대 무시하고 강행`, 'bad'); }
      done(); break;
    }
    case 'relic': relicChoice(S, cid, choice); if (S.pausedFor === cid) S.pausedFor = null; break;
    case 'corp': out.corp = corpDecision(S, c, choice); done(); break;
    case 'corpthreat': {
      const corp = S.firms.big.find(x => x.id === c.corp);
      if (corp) { if (choice === 0) { corp.taxBreak = S.day + 3 * 365; delta(S, 'biz', 4); delta(S, 'fiscal', -3); corp.deal = true; log(S, `${corp.name} 추가 감세 요구 수락`); }
        else { if (rng(S) < .4) { const b = S.blds[corp.bid]; if (b) { corpLeave(S, b, '공장 이전'); removeBld(S, corp.bid); delta(S, 'approval', -6); } } else news(S, `${corp.name}, 이전 검토 철회`); } }
      done(); break;
    }
    case 'presswarn': if (choice === 0) { const back = Math.min(S.slush || 0, Math.max(0, S.money)); S.money -= back; S.slush -= back; S.seeds = S.seeds.filter(x => !(SHADY_T.includes(x.type) && x.mayor === S.mayor.no && rng(S) < .7)); delta(S, 'approval', -2); delta(S, 'integ', 6); news(S, `${S.mayor.name} 시장 "먼저 감사하겠다"… 자체 감사·환수`); log(S, `언론 취재 앞두고 자체 감사·환수(${fmtMoney(back)})`); S.press.until = S.day; } else log(S, '언론 취재에 대응하지 않음'); done(); break;
    case 'loan': if (choice === 0) { earn(S, c.amt, 'grant'); S.seeds.push({type: 'loan', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 브로커 급전 ${fmtMoney(c.amt)}`, p: .12}); S.loanDue = {day: S.day + 365, amt: c.amt * 1.5}; delta(S, 'integ', -10); log(S, `브로커에게서 급전 ${fmtMoney(c.amt)}(1년 뒤 ${fmtMoney(c.amt * 1.5)} 상환)`, 'bad'); } else delta(S, 'integ', 3); done(); break;
    case 'votedeal': if (choice === 0) { delta(S, 'approval', 4); S.seeds.push({type: 'votedeal', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 시의원 표 거래`, p: .08}); delta(S, 'integ', -8); log(S, '시의원들과 지역구 사업 표 거래', 'bad'); } else { delta(S, 'integ', 2); log(S, '시의원 표 거래 제안 거절'); } done(); break;
    case 'teamev': teamEvent(S, c, choice); done(); break;
    case 'ending': done(); break;
    case 'teamfound': if (choice === 0) teamFound(S, c.name); else S.teamLater = S.day; done(); break;
    case 'rivev': rivalEventChoice(S, c, choice); done(); break;
    case 'rivcoop': rivalCoop(S, c, choice); done(); break;
    case 'rivpoach': rivalPoach(S, c, choice); done(); break;
    case 'stall': if (choice === 1 && S.money >= c.amt) { spend(S, c.amt, 'build'); delta(S, 'approval', 4); delta(S, 'trust', 3); S.stallPen = Math.max(0, (S.stallPen || 0) - 3); S.nbPct = Math.min(25, (S.nbPct ?? 10) + 5); log(S, `시민 환원 사업 ${fmtMoney(c.amt)}: 동네 시설·생활 SOC 확충`); news(S, `${cityName(S)}, 쌓인 예산 ${fmtMoney(c.amt)} 시민 환원… 동네 시설 늘린다`); }
      if (choice === 0) out.ui = 'menu:diag'; done(); break;
    case 'taxcut': if (choice === 0 && S.tax.prop > .8) { S.tax.prop = Math.max(.8, Math.round((S.tax.prop - .1) * 100) / 100); delta(S, 'approval', 5); delta(S, 'trust', 2); log(S, `재산세 10%p 인하(지금 기준의 ${Math.round(S.tax.prop * 100)}%)`); news(S, `${cityName(S)}, 재산세 내린다… 쌓인 금고 시민에게`); }
      else if (choice === 1 && S.money >= c.amt) { spend(S, c.amt, 'build'); delta(S, 'approval', 4); delta(S, 'trust', 3); if (S.stage >= 5) S.nbPct = Math.min(25, (S.nbPct ?? 10) + 5); log(S, `시민 환원 사업 ${fmtMoney(c.amt)}`); }
      else if (choice === 2) delta(S, 'approval', -2);
      done(); break;
    case 'renego': out.renego = renegoChoice(S, c, choice); done(); break;
    case 'cpress': cpressChoice(S, c, choice); done(); break;
    case 'corpbid': done(); break;
    case 'natlcall': if (choice >= 0 && choice <= 2) natlApply(S, choice); else if (S.natl) { S.natl = null; } done(); break;
    case 'natlres': done(); break;
    case 'natllegacy': natlLegacy(S, choice); done(); break;
    case 'corpres': done(); break;
    case 'evresult': done(); break;
    case 'guhead': { const g = guList(S).find(x => x.id === c.gid); if (g) g.askAfter = S.day + 60; done(); break; }
    case 'evbid': evPickPlanner(S, c.eid, EV_PLANNERS[choice]?.id || 'hanbit'); done(); break;
    case 'evrain': evPostpone(S, c.eid, choice === 1); done(); break;
    case 'festival': if (choice === 0) out.ui = 'event:' + (c.ev || 'market'); done(); break;
    case 'govask': if (choice === 0) { spend(S, c.cost, 'build'); S.gov.rel = clamp(S.gov.rel + 12, 0, 100); log(S, '도 광역 사업 분담금 지원'); } else { S.gov.rel = clamp(S.gov.rel - 8, 0, 100); } done(); break;
    case 'scandal': out.scandal = scandalChoice(S, c, choice); done(); break;
    case 'pledge': S.election.pledges = choice; done(); break;
    case 'vote': out.vote = voteChoice(S, c, choice); if (out.vote !== 'wait') done(); break;
    case 'appoint': appoint(S, c, choice); done(); break;
    case 'review': out.review = reviewChoice(S, c, choice); done(); break;
    case 'promise': done(); break;
    case 'tutorial': c.seen = true; break;
    default: done();
  }
  if (S.pausedFor === cid) S.pausedFor = null;
  S.ver++;
  return out;
}
function nimbyCard(S, p){ card(S, {type: 'nimby', pid: p.id, text: `${p.name} 예정지 주변 주민들이 반대합니다.`}); }

// 대기업 유치
export function corpNeeds(S, corp){
  const n = corp.need, res = [];
  const land = countPrepFree(S) + zoneFree(S, 3);
  res.push([`산업용지 ${n.land}칸`, land >= n.land]);
  if (n.power) res.push([`전력 여유 ${n.power}MW`, (S.capPower - S.pop) / 500 >= n.power]);
  if (n.ic) res.push(['고속도로 IC', countFac(S, 'ic') > 0]);
  if (n.univ) res.push(['대학교', countFac(S, 'univ') > 0]);
  if (n.subway) res.push(['지하철', countFac(S, 'subway') > 0]);
  if (n.port) res.push(['항만', countFac(S, 'port') > 0]);
  if (n.airport) res.push(['공항', countFac(S, 'airport') > 0]);
  res.push([`청년 인구 ${fmtPop(n.young)}명`, S.pop * S.ages.y >= n.young]);
  return res;
}
function zoneFree(S, z){ let n = 0; const b = S.bounds; for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (S.zone[i] === z && !S.occ[i]) n++; } return n; }
function corpDecision(S, c, choice){
  const corp = CORPS.find(x => x.id === c.corp);
  if (choice === 2) { log(S, `${corp.name} 유치 제안 거절`); return 'no'; }
  const needs = corpNeeds(S, corp); const okAll = needs.every(x => x[1]);
  if (!okAll) { card(S, {type: 'info', title: `${corp.name} 유치 무산`, text: '조건을 갖추지 못했습니다: ' + needs.filter(x => !x[1]).map(x => x[0]).join(', ')}); return 'fail'; }
  if (choice === 1 && rng(S) < .5) { log(S, `${corp.name} 역제안 거절당함`); news(S, `${corp.name}, ${cityName(S)} 역제안에 난색`); return 'fail'; }
  // 부지: 산업 구역 빈 칸 또는 조성된 땅에서 크기만큼
  const [w, h] = corp.size; const spot = findFree(S, w, h);
  if (!spot) { card(S, {type: 'info', title: `${corp.name} 유치 보류`, text: `${w}×${h}칸 크기의 빈 땅이 없습니다. 기업은 빈 조성지 사이 도로는 걷어내고, 도로가 18칸 안에 있으면 진입도로도 직접 깔지만, 건물이 있는 칸은 건드리지 않습니다. 조성지를 더 넓혀 주세요.`}); return 'fail'; }
  if (spot[4] && spot[4].length) { log(S, `${corp.name}, 철거한 길 대신 부지 둘레 우회도로 ${spot[4].length}칸 자체 건설`); news(S, `${corp.name}, 공장 부지 둘레로 우회도로 ${spot[4].length}칸 내어 동네 길 다시 연결`); }
  if (spot[3] && spot[3].length) { S.dirtyCov = true; S.ver++; log(S, `${corp.name}, 부지 안 도로 ${spot[3].length}칸 철거하고 부지 통합(자체 비용)`); news(S, `${corp.name}, 빈 조성지 사이 도로 ${spot[3].length}칸 걷어내고 공장 부지로 정비`); }
  if (spot[2] && spot[2].length) { for (const i of spot[2]) { S.road[i] = 2; if (S.t[i] !== T.PREP) S.t[i] = T.PREP; S.zone[i] = 0; } S.dirtyCov = true; S.ver++; log(S, `${corp.name}, 진입도로 ${spot[2].length}칸 자체 건설(기부채납)`); news(S, `${corp.name}, 공장 진입도로 ${spot[2].length}칸 직접 깔아 시에 기부`); }
  const id = S.nextId++; const jobs = corp.jobs;
  S.blds[id] = {id, kind: 'corp', corp: corp.id, name: corp.name, x: spot[0], y: spot[1], w, h, jobsCap: jobs, pol: 2, since: S.day, prog: 0, dur: 300};
  for (let yy = spot[1]; yy < spot[1] + h; yy++) for (let xx = spot[0]; xx < spot[0] + w; xx++) { S.occ[IDX(xx, yy)] = id; S.zone[IDX(xx, yy)] = 0; }
  const deal = choice === 0; const entry = {id: corp.id, name: corp.name, bid: id, jobs, since: S.day, deal, taxBreak: deal ? S.day + 5 * 365 : 0, hq: false};
  S.firms.big.push(entry);
  if (deal) { delta(S, 'biz', 6); if (/무상/.test(corp.ask)) delta(S, 'fiscal', -4); }
  if (/환경영향평가/.test(corp.ask) && deal) S.seeds.push({type: 'env', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 ${corp.name} 환경영향평가 간소화`, at: S.day + 900});
  log(S, `${corp.name} 유치(${c.regional ? '지역 입찰 승리' : deal ? corp.ask + ' 수락' : '역제안 성사'}) 일자리 ${jobs.toLocaleString()}`, 'good'); news(S, `${corp.name}, ${cityName(S)}에 공장 짓는다… 일자리 ${jobs.toLocaleString()}개`);
  S.mayor.achievements.push(`${corp.name} 유치`); delta(S, 'approval', 5);
  // 협력업체
  S.firms.midBonus = (S.firms.midBonus || 0) + 1;
  S.ver++; S.dirtyCov = true; return 'ok';
}
// 도로 칸들을 없애도 되는지: 그 도로에 기대던 건물이 다른 도로를 잃지 않고, 남은 도로망이 둘로 끊기지 않아야 함
function roadRemovalOk(S, rem){
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]], edge = new Set();
  for (const i of rem) { const x = i % N, y = (i / N) | 0; for (const [dx, dy] of D) { const k = IDX(x + dx, y + dy); if (rem.has(k)) continue;
    if (S.road[k]) edge.add(k);
    const o = S.occ[k]; if (o) { const bl = S.blds[o]; let still = false; for (let yy = bl.y - 1; yy <= bl.y + bl.h && !still; yy++) for (let xx = bl.x - 1; xx <= bl.x + bl.w; xx++) { const j = IDX(xx, yy); if ((yy === bl.y - 1 || yy === bl.y + bl.h || xx === bl.x - 1 || xx === bl.x + bl.w) && S.road[j] && !rem.has(j)) { still = true; break; } } if (!still) return false; } } }
  if (edge.size <= 1) return true;
  const start = edge.values().next().value, seen = new Set([start]), q = [start];
  for (let h = 0; h < q.length && seen.size < 60000; h++) { const i = q[h], x = i % N, y = (i / N) | 0; for (const [dx, dy] of D) { const k = IDX(x + dx, y + dy); if (S.road[k] && !rem.has(k) && !seen.has(k)) { seen.add(k); q.push(k); } } }
  for (const k of edge) if (!seen.has(k)) return false; return true; }
// 대기업 부지 찾기: 붙은 조성지 w×h. 도로가 안 닿으면 기업이 기존 도로까지 진입도로를 직접 깔 수 있는지(최대 18칸) 봄
function accessPath(S, x, y, w, h, maxLen = 18){
  const b = S.bounds, D = [[1, 0], [-1, 0], [0, 1], [0, -1]], prev = new Map(), q = [];
  for (let xx = x; xx < x + w; xx++) for (const yy of [y - 1, y + h]) q.push([xx, yy, 1]);
  for (let yy = y; yy < y + h; yy++) for (const xx of [x - 1, x + w]) q.push([xx, yy, 1]);
  const ok = (xx, yy) => { if (xx < b.x0 || yy < b.y0 || xx > b.x1 || yy > b.y1) return false; if (xx >= x && xx < x + w && yy >= y && yy < y + h) return false; const i = IDX(xx, yy); return !S.occ[i] && !(S.site && S.site[i]) && [T.FIELD, T.HILL, T.BANK, T.PREP].includes(S.t[i]); };
  for (const [xx, yy] of q) prev.set(IDX(xx, yy), -1);
  for (let h2 = 0; h2 < q.length; h2++) { const [xx, yy, d] = q[h2], i = IDX(xx, yy);
    if (S.road[i]) { const path = []; let k = prev.get(i); while (k !== undefined && k !== -1) { path.push(k); k = prev.get(k); } return path.reverse().concat([]).filter(j => !S.road[j]); }
    if (!ok(xx, yy) || d > maxLen) continue;
    for (const [dx, dy] of D) { const j = IDX(xx + dx, yy + dy); if (prev.has(j)) continue; prev.set(j, i); q.push([xx + dx, yy + dy, d + 1]); } }
  return null; }
export function findFree(S, w, h){ const b = S.bounds; let best = null, alt = null;
  for (let y = b.y0; y <= b.y1 - h + 1; y++) for (let x = b.x0; x <= b.x1 - w + 1; x++) { let ok = true, ind = 0, road = false;
    for (let yy = y; yy < y + h && ok; yy++) for (let xx = x; xx < x + w; xx++) { const i = IDX(xx, yy); if (S.t[i] !== T.PREP || S.road[i] || (S.occ[i] && S.blds[S.occ[i]].kind !== 'grow') || (S.site && S.site[i])) { ok = false; break; } if (S.zone[i] === 3) ind++; if (S.occ[i]) ind -= 2; }
    if (!ok) continue; for (let xx = x - 1; xx <= x + w; xx++) if (S.road[IDX(xx, y - 1)] || S.road[IDX(xx, y + h)]) road = true; for (let yy = y; yy < y + h; yy++) if (S.road[IDX(x - 1, yy)] || S.road[IDX(x + w, yy)]) road = true;
    if (road) { if (!best || ind > best[0]) best = [ind, x, y]; } else if (!best && (!alt || ind > alt[0])) alt = [ind, x, y]; }
  let path = null;
  if (!best && alt) { // 도로가 닿는 자리가 없으면, 진입도로를 깔 수 있는 자리 중 하나
    const cands = []; for (let y = b.y0; y <= b.y1 - h + 1; y++) for (let x = b.x0; x <= b.x1 - w + 1; x++) { let ok = true; for (let yy = y; yy < y + h && ok; yy++) for (let xx = x; xx < x + w; xx++) { const i = IDX(xx, yy); if (S.t[i] !== T.PREP || S.road[i] || (S.occ[i] && S.blds[S.occ[i]].kind !== 'grow') || (S.site && S.site[i])) { ok = false; break; } } if (ok) cands.push([x, y]); }
    for (const [x, y] of cands.slice(0, 400)) { const pth = accessPath(S, x, y, w, h); if (pth && (!path || pth.length < path.length)) { path = pth; best = [0, x, y]; } } }
  let removed = null, detour = null;
  if (!best) { // 빈 조성지가 도로로 잘게 나뉘어 있으면: 빈 땅 사이 도로를 기업이 철거하고 부지를 합침(건물 있는 칸은 제외, 길이 끊기지 않을 때만)
    const cands = [];
    for (let y = b.y0; y <= b.y1 - h + 1; y++) for (let x = b.x0; x <= b.x1 - w + 1; x++) { let ok = true, r = 0, prep = 0, ind = 0;
      for (let yy = y; yy < y + h && ok; yy++) for (let xx = x; xx < x + w; xx++) { const i = IDX(xx, yy); if (S.occ[i] || (S.site && S.site[i]) || S.t[i] === T.RIVER) { ok = false; break; }
        if (S.road[i]) { if (S.road[i] > 3) { ok = false; break; } r++; } else if (S.t[i] === T.PREP) { prep++; if (S.zone[i] === 3) ind++; } else { ok = false; break; } }
      if (ok && r && r <= w * h * .6) cands.push({x, y, r, ind}); }
    cands.sort((p, q) => p.r - q.r || q.ind - p.ind);
    for (const c of cands.slice(0, 40)) { const rem = new Set(); for (let yy = c.y; yy < c.y + h; yy++) for (let xx = c.x; xx < c.x + w; xx++) { const i = IDX(xx, yy); if (S.road[i]) rem.add(i); }
      if (roadRemovalOk(S, rem)) { best = [0, c.x, c.y]; removed = [...rem]; break; }
      // 길이 끊기면: 부지 둘레로 우회도로를 새로 깔아 다시 이어 봄
      const ring = []; for (let yy = c.y - 1; yy <= c.y + h; yy++) for (let xx = c.x - 1; xx <= c.x + w; xx++) { if (xx >= c.x && xx < c.x + w && yy >= c.y && yy < c.y + h) continue; if (xx < b.x0 || xx > b.x1 || yy < b.y0 || yy > b.y1) continue; const i = IDX(xx, yy);
        if (S.road[i] || S.occ[i] || (S.site && S.site[i]) || ![T.FIELD, T.HILL, T.PREP, T.BANK].includes(S.t[i])) continue; ring.push(i); }
      if (!ring.length) continue;
      for (const i of ring) S.road[i] = 2;
      if (roadRemovalOk(S, rem)) { // 꼭 필요한 우회도로만 남김: 하나씩 빼 보고 여전히 이어지면 뺌
        for (const i of ring.slice()) { S.road[i] = 0; if (!roadRemovalOk(S, rem)) S.road[i] = 2; }
        detour = ring.filter(i => S.road[i]); for (const i of detour) { if (S.t[i] !== T.PREP) S.t[i] = T.PREP; S.zone[i] = 0; }
        best = [0, c.x, c.y]; removed = [...rem]; break; }
      for (const i of ring) S.road[i] = 0; }
    if (removed) for (const i of removed) { S.road[i] = 0; if (S.pave) S.pave[i] = 0; }
  }
  if (best) for (let yy = best[2]; yy < best[2] + h; yy++) for (let xx = best[1]; xx < best[1] + w; xx++) { const o = S.occ[IDX(xx, yy)]; if (o) removeBld(S, o); }
  return best && [best[1], best[2], path, removed, detour];
}


// ---------- 행사(축제·대회): 장소를 고르면 방문객 → 상권 매출 → 세수·평판 ----------
export const evCap = S => S.stage <= 4 ? 1 : S.stage === 5 ? 2 : Math.max(2, countFac(S, 'gu'));
export const evActive = S => (S.events || []).filter(e => ['bid', 'prep', 'live'].includes(e.status));
const EV_RAIN = [.12, .12, .18, .25, .3, .45, .6, .5, .3, .18, .12, .12];
const EV_REF = [0, 1000, 1500, 1500, 6000, 40000, 150000, 500000, 1500000];
export function evSite(S, type, x, y){ // 장소 분석: 반경 안 상가·주민·도로·물가·시설
  const d = EVENTS[type], r = d.r, b = S.bounds; let com = 0, comN = 0, res = 0, road = 0, water = 0;
  for (let yy = Math.max(b.y0, y - r); yy <= Math.min(b.y1, y + r); yy++) for (let xx = Math.max(b.x0, x - r); xx <= Math.min(b.x1, x + r); xx++) { if (Math.hypot(xx - x, yy - y) > r) continue; const i = IDX(xx, yy);
    if (S.road[i]) road++; const t = S.t[i]; if (t === T.RIVER || t === T.SEA || t === T.BANK) water++; }
  const near = [], shopFac = ['market', 'midmart', 'bigmart', 'dept', 'mall'];
  for (const id in S.blds) { const bl = S.blds[id]; const dd = Math.hypot(bl.x + bl.w / 2 - x - .5, bl.y + bl.h / 2 - y - .5); if (dd > r + Math.max(bl.w, bl.h) / 2) continue;
    if (bl.kind === 'grow' && (bl.prog ?? 1) >= 1 && !bl.aband) { if (bl.zone === 2) { com += capOf(bl).jobs; comN++; } else if (bl.zone === 1) res += bl.pop || 0; }
    if (bl.kind === 'fac' && bl.done !== undefined) { near.push(bl.fac); if (shopFac.includes(bl.fac)) { com += capOf(bl).jobs || 60; comN++; } if (FAC[bl.fac].homes) res += bl.pop || 0; } }
  let fit = 1; const why = [];
  if (d.near) { const hit = d.near.find(k => near.includes(k)); if (hit) { fit *= d.nearW || 1.35; why.push(`+ ${FAC[hit].name} 옆`); } else { fit *= .65; why.push(`− 근처에 ${d.near.map(k => FAC[k].name).join('·')} 없음`); } }
  if (d.water) { if (water >= 6) { fit *= 1.3; why.push('+ 강변·물가'); } else { fit *= .5; why.push('− 물가가 아님'); } }
  if (d.parks) { const p = near.find(k => FAC[k].kind === 'park' || k === 'dome'); if (p) { fit *= 1.2; why.push(`+ ${FAC[p].name}`); } else { fit *= .85; why.push('− 근처에 공원 없음'); } }
  if (d.roads) { if (road >= 70) { fit *= 1.25; why.push('+ 도로망이 넓어 코스가 좋음'); } else if (road < 30) { fit *= .6; why.push('− 도로가 적어 코스가 짧음'); } }
  if (d.com) { const k = clamp(.4 + com / 350, .45, 1.6); fit *= k; why.push(k >= 1 ? '+ 상가 밀집' : '− 상가가 적음'); }
  if (comN < 3 && !d.com) why.push('− 반경 안 상가가 적어 돈이 밖으로 샘');
  if (res > 1500 * (d.noise || 0) && d.noise >= .8) why.push('− 주거지 한가운데(소음 민원)');
  return {com, comN, res, road, water, near, fit, why};
}
function evRecog(S, type, x, y){ const r = S.evRep?.[type]; if (!r) return {mul: 1, streak: 0, same: false}; const same = Math.hypot(r.x - x, r.y - y) <= 4; const st = same ? r.streak : Math.floor(r.streak * .4); return {mul: 1 + .15 * Math.min(7, st), streak: st, same, moved: !same && r.streak >= 2}; }
export function evSponsors(S){ const out = [];
  for (const c of COMPANIES) { const t = S.co[c.id]?.trust || 0; if (t >= 60 && !c.shady) out.push({id: c.id, name: c.name, share: .3, chance: clamp(.3 + (t - 60) / 50 + (S.traits.biz - 50) / 200, .2, .9), trust: t}); }
  for (const c of S.firms.big || []) out.push({id: 'corp:' + c.id, name: c.name, share: .4, chance: clamp(.4 + (S.traits.biz - 50) / 150, .2, .85), trust: 0});
  return out.sort((a, b) => b.chance - a.chance).slice(0, 4); }
export function evStart(S, m, prep){ const from = S.day + Math.round(prep * 30) - 5; for (let d = from; d < from + 400; d++) { const t = dateOf(S, d); if (t.m === m && t.d === 10) return d; } return null; }
export function evPlan(S, o){
  const d = EVENTS[o.type], site = evSite(S, o.type, o.x, o.y), tier = EV_TIERS[o.tier || 'M'], pl = o.planner ? EV_PLANNERS.find(p => p.id === o.planner) : null;
  const cost = d.cost * tier.cost * (o.promo ? 1.2 : 1) * (o.safety ? 1.08 : 1) * (pl ? pl.cost : 1);
  const rec = evRecog(S, o.type, o.x, o.y);
  const scale = clamp(Math.sqrt(Math.max(500, S.pop) / EV_REF[d.stage]), .35, 3);
  const outer = clamp(S.conn || .2, .15, 1.6) * clamp((S.attract || 50) / 55, .5, 1.5);
  const gh = S.dist ? guAt(S, o.x, o.y)?.head : null;
  const vis = Math.round(d.vis * tier.vis * (o.promo ? 1.3 : 1) * site.fit * rec.mul * (pl ? pl.vis : 1) * (gh ? .88 + gh.h.biz * .03 : 1) * ((1 - d.out) * scale + d.out * outer * Math.sqrt(scale)));
  const absorb = (site.com * 80 + (d.size === 'L' ? 5000 : 2500)) * Math.sqrt(d.days) * (o.promo ? 1.25 : 1); const capture = clamp(absorb / Math.max(1, vis), .45, 1); // 홍보는 주변 상권 연계(쿠폰·제휴)로 받아낼 수 있는 손님도 늘림
  const sales = vis * d.spend * .0001 * capture * (pl?.local ? 1.15 : 1);
  const tax = sales * .3 * (d.ret || 1), after = sales * .26 * (d.ret || 1);
  const sponsor = o.sponsorOk ? cost * (o.sponsorShare || 0) : 0;
  const noise = Math.round(site.res * (d.noise || 0) * tier.vis / 900);
  const daily = vis / d.days, cong = clamp(daily / Math.max(1, site.road * 700), 0, 3);
  const ci = IDX(o.x, o.y), safe = ((S.cov.police?.[ci] || 0) + (S.cov.fire?.[ci] || 0)) / 2;
  const rx = (d.risk || .1) * daily / 150000 * (o.safety ? .15 : 1) * (pl ? pl.risk : 1) * (1.3 - safe); const risk = clamp(.25 * (1 - Math.exp(-rx)) + .002, .002, .25);
  return {cost, vis, sales, capture, tax, after, ret: tax + after, ratio: (tax + after) / Math.max(.01, cost - sponsor), sponsor, noise, cong, risk, site, rec};
}

// 행사 장소 제한: 종류마다 '기준'이 되는 곳(전통시장·물가·공원·상권·넓은 도로망 등) 근처에서만 열 수 있음
const EV_ANCHOR = {market: {fac: ['market'], r: 6, label: '전통시장'}, flower: {water: 1, fac: ['park1', 'park2', 'park3'], r: 6, label: '강변·공원'}, night: {com: 8, r: 6, label: '상가 밀집지'}, local: {fac: ['agri', 'market'], r: 8, label: '농공단지·전통시장'}, marathon: {roads: 60, r: 10, label: '도로가 넓게 깔린 곳'},
  fire: {water: 1, r: 5, label: '강변·해변'}, esports: {fac: ['convention', 'sports', 'univ'], r: 7, label: '컨벤션·체육센터·대학'}, music: {fac: ['park3', 'dome', 'park2'], r: 7, label: '큰 공원·돔구장'}, jobfair: {fac: ['convention', 'univ', 'indus', 'hitech'], r: 7, label: '컨벤션·대학·산단'},
  sportsday: {fac: ['sports', 'dome'], r: 7, label: '체육센터·돔구장'}, biennale: {fac: ['library', 'convention', 'arts', 'museum'], r: 7, label: '도서관·컨벤션·예술의전당'}, film: {fac: ['convention', 'arts'], r: 8, label: '컨벤션·예술의전당'}};
export const evAnchorInfo = k => EV_ANCHOR[k];
export function evZone(S, type){ const key = type + ':' + S.ver; if (S._evZoneKey === key) return S._evZone; const A = EV_ANCHOR[type], b = S.bounds, mask = new Uint8Array(N * N), anchors = [];
  const paint = (cx, cy, r) => { for (let y = Math.max(b.y0, Math.floor(cy - r)); y <= Math.min(b.y1, Math.ceil(cy + r)); y++) for (let x = Math.max(b.x0, Math.floor(cx - r)); x <= Math.min(b.x1, Math.ceil(cx + r)); x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) <= r) mask[IDX(x, y)] = 1; };
  if (A.fac) for (const id in S.blds) { const bl = S.blds[id]; if (bl.kind === 'fac' && bl.done !== undefined && A.fac.includes(bl.fac)) { const cx = bl.x + bl.w / 2, cy = bl.y + bl.h / 2; paint(cx, cy, A.r + Math.max(bl.w, bl.h) / 2); anchors.push({x: cx, y: cy, name: FAC[bl.fac].name}); } }
  if (A.water) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const t = S.t[IDX(x, y)]; if ((t === T.RIVER || t === T.SEA) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const tt = S.t[IDX(x + dx, y + dy)]; return tt !== T.RIVER && tt !== T.SEA; })) paint(x + .5, y + .5, A.r); }
  if (A.com || A.roads) { const W = b.x1 - b.x0 + 1, H = b.y1 - b.y0 + 1, P = new Int32Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = IDX(b.x0 + x, b.y0 + y); let v = 0; if (A.roads) v = S.road[i] ? 1 : 0; else { const o = S.occ[i], bl = o && S.blds[o]; v = bl && ((bl.kind === 'grow' && bl.zone === 2 && bl.prog >= 1) || ['market', 'midmart', 'bigmart', 'dept', 'mall'].includes(bl.fac)) && bl.x === b.x0 + x && bl.y === b.y0 + y ? 1 : 0; } P[(y + 1) * (W + 1) + x + 1] = v + P[y * (W + 1) + x + 1] + P[(y + 1) * (W + 1) + x] - P[y * (W + 1) + x]; }
    const sum = (x0, y0, x1, y1) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1); return P[(y1 + 1) * (W + 1) + x1 + 1] - P[y0 * (W + 1) + x1 + 1] - P[(y1 + 1) * (W + 1) + x0] + P[y0 * (W + 1) + x0]; };
    const need = A.com || A.roads, r = A.r; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (sum(x - r, y - r, x + r, y + r) >= need * (A.roads ? 1 : 1)) mask[IDX(b.x0 + x, b.y0 + y)] = 1; }
  S._evZoneKey = key; S._evZone = {mask, anchors, n: mask.reduce((a, v) => a + v, 0)}; return S._evZone; }
export function evCheck(S, type, x, y){ const d = EVENTS[type];
  if (!d) return {ok: false, why: '없는 행사'}; if (S.stage < d.stage) return {ok: false, why: `${STAGES[d.stage - 1].name}부터 열 수 있습니다`};
  if (d.need && !countFac(S, d.need)) return {ok: false, why: `${FAC[d.need].name}이 있어야 열 수 있습니다`};
  if (!inB(S, x, y)) return {ok: false, why: '시 경계 밖'};
  if (evActive(S).length >= evCap(S)) return {ok: false, why: `지금 단계에서 동시에 준비·개최할 수 있는 행사는 ${evCap(S)}개입니다`};
  const A = EV_ANCHOR[type]; if (A) { const z = evZone(S, type); if (!z.n) return {ok: false, why: `${A.label}이(가) 없어 열 수 없습니다`}; if (!z.mask[IDX(x, y)]) return {ok: false, why: `${A.label} 근처(밝은 곳)에서만 열 수 있습니다`}; }
  return {ok: true}; }
export function evAnnounce(S, o){ // o: {type, x, y, tier, promo, safety, month, sponsor, cal, auto}
  S.events = S.events || []; const d = EVENTS[o.type]; const ck = evCheck(S, o.type, o.x, o.y); if (!ck.ok) return ck;
  if (d.months && !d.months.includes(o.month)) return {ok: false, why: `${d.name}는 ${d.months.join('·')}월에만 열 수 있습니다`};
  const start = evStart(S, o.month, d.prep); if (start == null) return {ok: false, why: '날짜를 정할 수 없음'};
  let sp = null; if (o.sponsor) { sp = evSponsors(S).find(x => x.id === o.sponsor); }
  const sponsorOk = !!sp && rng(S) < sp.chance;
  const plan = evPlan(S, {...o, sponsorOk, sponsorShare: sp?.share});
  const pay = plan.cost - plan.sponsor; if (d.size !== 'L' && pay > S.money) return {ok: false, why: `예산 부족(${fmtMoney(pay)} 필요)`};
  const e = {id: S.nextId++, type: o.type, x: o.x, y: o.y, tier: o.tier || 'M', promo: !!o.promo, safety: !!o.safety, month: o.month, start, end: start + d.days, status: d.size === 'L' ? 'bid' : 'prep', cost: plan.cost, paid: 0,
    sponsor: sponsorOk ? sp.name : null, sponsorId: sponsorOk ? sp.id : null, sponsorShare: sponsorOk ? sp.share : 0, dong: dongOf(S, o.x, o.y) + '동', name: (sponsorOk ? sp.name + '와 함께하는 ' : '') + d.name, auto: !!o.auto};
  if (e.status === 'bid') e.bidDue = S.day + 10; else { e.paid = pay; spend(S, pay, 'event'); }
  S.events.push(e);
  if (o.cal) { S.evCal = S.evCal || []; if (!S.evCal.some(c => c.type === o.type)) S.evCal.push({type: o.type, x: o.x, y: o.y, m: o.month, tier: e.tier, promo: e.promo, safety: e.safety, sponsor: o.sponsor || null, lastYear: dateOf(S, start).y}); }
  if (sp && !sponsorOk) log(S, `${sp.name}, ${d.name} 후원 요청 거절`);
  if (sponsorOk && !sp.id.startsWith('corp:')) S.co[sp.id].trust = Math.min(100, S.co[sp.id].trust + 2);
  log(S, `${e.dong} ${e.name} 공고(${dateStr(S, start)} 개막${e.status === 'bid' ? ', 기획사 입찰' : ''})`); news(S, `${cityName(S)}, ${dateOf(S, start).m}월 ${e.dong}에서 ${d.name} 연다`);
  S.ver++; return {ok: true, e, sponsorFail: sp && !sponsorOk ? sp.name : null};
}
export function evCancel(S, id){ const e = (S.events || []).find(x => x.id === id); if (!e || !['bid', 'prep'].includes(e.status)) return; const back = e.paid * (S.day < e.start - 30 ? .5 : .2); if (back) earn(S, back, 'event'); e.status = 'cancel'; S.inbox = S.inbox.filter(c => c.eid !== id); log(S, `${e.name} 취소(환급 ${fmtMoney(back)})`); delta(S, 'approval', -1); S.ver++; }
export function evPickPlanner(S, id, pid){ const e = (S.events || []).find(x => x.id === id); if (!e || e.status !== 'bid') return; const b = (e.bids || []).find(x => x.id === pid) || e.bids?.[1]; if (!b) return;
  e.planner = b.id; e.cost = b.cost; const pay = Math.max(0, e.cost - e.cost * e.sponsorShare); e.paid = pay; spend(S, pay, 'event'); e.status = 'prep'; S.inbox = S.inbox.filter(c => !(c.eid === id && c.type === 'evbid')); log(S, `${e.name} 기획사: ${b.name}(${fmtMoney(b.cost)})`); }
export function evPostpone(S, id, go){ const e = (S.events || []).find(x => x.id === id); if (!e) return; S.inbox = S.inbox.filter(c => !(c.eid === id && c.type === 'evrain'));
  if (go) { e.rainGo = true; log(S, `${e.name} 비 예보에도 강행`); return; }
  const extra = e.cost * .1; spend(S, extra, 'event'); e.paid += extra; e.start += 14; e.end += 14; e.forecast = null; e.postponed = (e.postponed || 0) + 1; log(S, `${e.name} 비 예보로 2주 연기(추가 비용 ${fmtMoney(extra)})`); news(S, `${e.name}, 비 예보로 2주 연기`); }
function evDaily(S, offline){
  const list = S.events; if (!list || !list.length) return;
  for (const e of list) { const d = EVENTS[e.type];
    if (e.status === 'bid') {
      if (!e.bids && S.day >= e.bidDue) { e.bids = EV_PLANNERS.map(p => ({id: p.id, name: p.name, cost: Math.round(e.cost * p.cost * (.95 + rng(S) * .1) * 10) / 10, desc: p.desc})); if (offline) evPickPlanner(S, e.id, 'hanbit'); else card(S, {type: 'evbid', eid: e.id}); }
      else if (e.bids && S.day >= e.bidDue + 20) { evPickPlanner(S, e.id, 'hanbit'); log(S, `${e.name} 기획사를 부시장이 정함`); }
      continue; }
    if (e.status === 'prep') {
      if (!e.forecast && S.day >= e.start - 7) { const m = dateOf(S, e.start).m; e.forecast = rng(S) < EV_RAIN[m - 1] ? 'rain' : 'clear';
        if (e.forecast === 'rain' && !e.rainGo) { if (offline || S.events.filter(x => x.forecast).length > 3) { const post = S.money > e.cost * .1 && (e.postponed || 0) < 1; evPostpone(S, e.id, !post); log(S, `(부시장) ${e.name} 비 예보: ${post ? '2주 연기' : '강행'}`); } else card(S, {type: 'evrain', eid: e.id}); }
        else news(S, `${e.name} 개막 일주일 앞으로… ${e.dong} 상인들 손님 맞을 준비`); }
      if (S.day >= e.start) { if (S.inbox.some(c => c.eid === e.id && c.type === 'evrain')) evPostpone(S, e.id, S.money < e.cost * .1 || (e.postponed || 0) >= 1);
        if (S.day >= e.start) { e.status = 'live'; S.ver++; news(S, `${e.name} 개막! ${e.dong} 일대 인파`); log(S, `${e.name} 개막`); } }
      continue; }
    if (e.status === 'live' && S.day >= e.end) evSettle(S, e);
  }
  if (list.length > 40) S.events = list.filter(e => !['done', 'cancel'].includes(e.status) || e.id > list[list.length - 30].id);
}
function evSettle(S, e){
  const d = EVENTS[e.type], m = dateOf(S, e.start).m;
  const P = evPlan(S, {...e, sponsorOk: !!e.sponsor, sponsorShare: e.sponsorShare});
  let wx = 1, wtxt = '맑음'; if (e.forecast === 'rain' && e.rainGo) { wx = .55; wtxt = '비(강행)'; } else if (rng(S) < EV_RAIN[m - 1] * .25) { wx = .8; wtxt = '예보에 없던 소나기'; }
  const vis = Math.round(P.vis * wx), k = vis / Math.max(1, P.vis), sales = P.sales * k, tax = P.tax * k, after = P.after * k;
  const acc = rng(S) < P.risk * (e.rainGo ? 1.3 : 1);
  earn(S, tax, 'event'); (S.evAfter = S.evAfter || []).push({until: S.day + 95, per: after / 3, name: d.name});
  const net = tax + after - (e.paid || 0), ratio = (tax + after) / Math.max(.01, e.paid || e.cost);
  delta(S, 'approval', clamp(.5 + ratio * 1.2, 0, 4) - Math.min(3, P.noise * .35) - (acc ? 5 : 0));
  if (d.trust) delta(S, 'trust', d.trust); if (d.biz) delta(S, 'biz', d.biz); if (acc) delta(S, 'trust', -3);
  if (P.noise >= 3) delta(S, 'trust', -1);
  (S.evGlow = S.evGlow || []).push({x: e.x, y: e.y, r: d.r, until: S.day + (d.long ? 365 : 95), amt: clamp(3 + ratio * 3, 2, 12)});
  if (d.ages) (S.evBuzz = S.evBuzz || []).push({until: S.day + (d.long ? 365 : 180), a: d.ages});
  if (d.corp) S.evCorp = S.day + 365;
  const rp = (S.evRep = S.evRep || {}); const old = rp[e.type], same = old && Math.hypot(old.x - e.x, old.y - e.y) <= 4, y = dateOf(S, e.start).y;
  rp[e.type] = {x: e.x, y: e.y, year: y, streak: same && y - old.year <= 1 ? Math.min(7, old.streak + 1) : same ? Math.max(0, old.streak - 1) : Math.floor((old?.streak || 0) * .4)};
  if (e.sponsorId && !e.sponsorId.startsWith('corp:') && S.co[e.sponsorId]) S.co[e.sponsorId].trust = Math.min(100, S.co[e.sponsorId].trust + 3);
  e.status = 'done'; e.res = {vis, sales, tax, after, net, ratio, noise: P.noise, acc, wtxt, capture: P.capture, outside: Math.round(vis * d.out), streak: rp[e.type].streak, cong: P.cong};
  (S.evHist = S.evHist || []).push({day: S.day, type: e.type, name: e.name, dong: e.dong, vis, net, ratio}); if (S.evHist.length > 60) S.evHist.shift();
  const sum = `${e.dong} 상인 매출 +${fmtMoney(sales)}, 세수 +${fmtMoney(tax + after)}${P.noise ? `, 소음 민원 ${P.noise}건` : ''}`;
  log(S, `${e.name} 폐막: 방문객 ${fmtPop(vis)}명 · ${sum}${acc ? ' · 안전사고' : ''}`, net >= 0 ? 'good' : '');
  news(S, acc ? `${e.name} 인파 속 안전사고… 책임론` : `${e.name} 방문객 ${fmtPop(vis)}명, ${e.dong} 상권 활짝`);
  card(S, {type: 'evresult', eid: e.id}); S.ver++;
}
function evMonthly(S, offline){
  if (S.evAfter?.length) { for (const a of S.evAfter) earn(S, a.per, 'event'); S.evAfter = S.evAfter.filter(a => a.until > S.day + 1); }
  if (S.evGlow?.length) { const b = S.bounds; for (const g of S.evGlow) for (let yy = Math.max(b.y0, g.y - g.r); yy <= Math.min(b.y1, g.y + g.r); yy++) for (let xx = Math.max(b.x0, g.x - g.r); xx <= Math.min(b.x1, g.x + g.r); xx++) { const dd = Math.hypot(xx - g.x, yy - g.y); if (dd <= g.r) { const i = IDX(xx, yy); S.lv[i] = clamp(S.lv[i] + g.amt * (1 - dd / g.r) * .5, 0, 100); } }
    S.evGlow = S.evGlow.filter(g => g.until > S.day); }
  if (S.evBuzz?.length) S.evBuzz = S.evBuzz.filter(z => z.until > S.day);
  // 행사 달력: 개막 달 - 준비 기간이 되면 자동 공고(부시장)
  const now = dateOf(S);
  for (const c of S.evCal || []) { const d = EVENTS[c.type]; const trig = ((c.m - 1 - d.prep) % 12 + 12) % 12 + 1; if (now.m !== trig) continue;
    const yr = now.y + (c.m <= now.m ? 1 : 0); if (c.lastYear >= yr) continue; c.lastYear = yr;
    const r = evAnnounce(S, {type: c.type, x: c.x, y: c.y, tier: c.tier, promo: c.promo, safety: c.safety, month: c.m, sponsor: c.sponsor, auto: true});
    log(S, r.ok ? `(행사 달력) 올해 ${d.name} 자동 공고` : `(행사 달력) 올해 ${d.name} 건너뜀: ${r.why}`); }
}
export function evBuzzAttr(S){ const o = {y: 0, f: 0, o: 0}; for (const z of S.evBuzz || []) if (z.until > S.day) for (const k in z.a) o[k] += z.a[k]; return {y: Math.min(8, o.y), f: Math.min(8, o.f), o: Math.min(8, o.o)}; }


// ---------- 구(區): 시장이 그린 경계, 평판·소문으로 고르는 구청장, 구 성적표 ----------
export const GU_COLORS = ['#e67e22', '#2f80ed', '#27ae60', '#9b51e0', '#eb5757', '#16a085', '#d4a017', '#c2185b'];
export const guCanDraw = S => S.pop >= 200000 || S.stage >= 6;
export const guCanHead = S => S.stage >= 6;
export const guMax = S => S.stage >= 8 ? 8 : S.stage >= 7 ? 5 : 2;
export const guList = S => S.gus || [];
export const guDist = S => S.dist || (S.dist = new Uint8Array(N * N));
export const guAt = (S, x, y) => { const d = S.dist?.[IDX(x, y)]; return d ? guList(S).find(g => g.id === d) : null; };
export function guNew(S, name){ S.gus = S.gus || []; if (S.gus.length >= guMax(S)) return {ok: false, why: `지금 단계에서 구는 ${guMax(S)}개까지입니다`};
  let id = 1; while (S.gus.some(g => g.id === id)) id++; const g = {id, name: name || `${id}구`, color: GU_COLORS[(id - 1) % GU_COLORS.length], made: S.day, hall: null, head: null, hist: [], grant: 0};
  S.gus.push(g); S.ver++; return {ok: true, g}; }
export function guRename(S, id, name){ const g = guList(S).find(x => x.id === id); if (g && name) { log(S, `${g.name} → ${name}로 이름 변경`); g.name = name; S.ver++; } }
export function guRemove(S, id){ const g = guList(S).find(x => x.id === id); if (!g) return; const D = guDist(S); for (let i = 0; i < D.length; i++) if (D[i] === id) D[i] = 0; S.gus = S.gus.filter(x => x !== g); log(S, `${g.name} 폐지(시 직할로)`); S.ver++; }
export function guPaint(S, id, cells, erase, roadStop, start){ const D = guDist(S), set = new Set(); for (const [x, y] of cells) if (inB(S, x, y)) set.add(IDX(x, y));
  let pick = set; if (roadStop && start && !erase) { pick = new Set(); const s0 = IDX(start.x, start.y); if (set.has(s0) && !S.road[s0]) { const q = [s0]; pick.add(s0); for (let h = 0; h < q.length; h++) { const i = q[h], x = i % N, y = (i / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = IDX(x + dx, y + dy); if (set.has(j) && !pick.has(j) && !S.road[j] && S.t[j] !== T.RIVER) { pick.add(j); q.push(j); } } } } }
  const g = guList(S).find(x => x.id === id); if (g?.head && !erase) { /* 출범한 구의 경계 조정은 시의회 표결 대상이지만, 여기서는 지지율 소폭 영향만 */ }
  let n = 0, moved = 0; for (const i of pick) { if (erase) { if (D[i] === id) { D[i] = 0; n++; } } else if (D[i] !== id) { if (D[i]) moved++; D[i] = id; n++; } }
  if (moved && guList(S).some(x => x.head)) delta(S, 'approval', -Math.min(2, moved / 400));
  S.ver++; return {n, moved}; }
export function guStats(S, id){ const D = guDist(S); let pop = 0, jobs = 0, com = 0, tiles = 0, res = 0; const facs = {}; const cov = {school: 0, health: 0, park: 0, police: 0};
  for (let i = 0; i < D.length; i++) if (D[i] === id) tiles++;
  for (const k in S.blds) { const b = S.blds[k]; if (D[IDX(b.x, b.y)] !== id) continue; if (b.kind === 'grow' && (b.prog ?? 1) >= 1) { if (b.zone === 1) { pop += b.pop || 0; res++; for (const c in cov) cov[c] += S.cov[c]?.[IDX(b.x, b.y)] || 0; } else { jobs += b.jobsFill || 0; if (b.zone === 2) com += capOf(b).jobs; } }
    if (b.kind === 'fac' && b.done !== undefined) { facs[FAC[b.fac].kind || b.fac] = (facs[FAC[b.fac].kind || b.fac] || 0) + 1; jobs += b.jobsFill || 0; pop += FAC[b.fac].homes ? b.pop || 0 : 0; } if (b.kind === 'corp') jobs += b.jobsCap || 0; }
  for (const c in cov) cov[c] = res ? cov[c] / res : 0;
  const sat = Math.round((cov.school + cov.health + cov.park + cov.police) / 4 * 100), share = S.pop ? pop / S.pop : 0;
  const lack = Object.entries({school: '학교', health: '병원', park: '공원', police: '치안'}).filter(([k]) => cov[k] < .35 && res > 10).map(([, v]) => v);
  return {pop, jobs: Math.round(jobs), com, tiles, sat, share, tax: (S.lastLedger?.inSum || 0) * (share * .6 + (S.comJobs ? com / Math.max(1, S.comJobs) : 0) * .4), lack, facs}; }
export function guParts(S, id){ const D = guDist(S), b = S.bounds, seen = new Uint8Array(N * N); let parts = 0; // 끊긴 조각 수(도로·강·다리로 이어지면 하나)
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i0 = IDX(x, y); if (D[i0] !== id || seen[i0]) continue; parts++; const q = [i0]; seen[i0] = 1;
    for (let h = 0; h < q.length; h++) { const i = q[h], xx = i % N, yy = (i / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = xx + dx, ny = yy + dy; if (!inB(S, nx, ny)) continue; const j = IDX(nx, ny); if (seen[j]) continue; if (D[j] === id || (!D[j] && (S.road[j] || S.t[j] === T.RIVER) && D[i] === id)) { seen[j] = 1; q.push(j); } } } }
  return parts; }
export function guAuto(S, k){ // 자동 추천: 사람 사는 곳을 k개로 묶고(가중 k-평균), 큰 도로·강을 넘을 때 비용을 크게 해 경계가 거기에 걸리게
  if (guList(S).some(g => g.head)) return {ok: false, why: '구청장이 있는 구가 있어 자동으로 다시 나눌 수 없습니다'};
  k = clamp(k || Math.round(S.pop / 150000) || 2, 2, guMax(S)); const pts = [];
  for (const id in S.blds) { const b = S.blds[id]; if (b.kind === 'grow' && (b.prog ?? 1) >= 1) pts.push([b.x + .5, b.y + .5, (b.pop || 0) + capOf(b).jobs * .5 + 1]); }
  if (pts.length < k * 5) return {ok: false, why: '아직 나눌 만큼 시가지가 크지 않습니다'};
  const C0 = [pts.reduce((a, p) => a + p[0] * p[2], 0) / pts.reduce((a, p) => a + p[2], 0), pts.reduce((a, p) => a + p[1] * p[2], 0) / pts.reduce((a, p) => a + p[2], 0)];
  let cs = [pts.reduce((m, p) => Math.hypot(p[0] - C0[0], p[1] - C0[1]) > Math.hypot(m[0] - C0[0], m[1] - C0[1]) ? p : m, pts[0]).slice(0, 2)];
  while (cs.length < k) cs.push(pts.reduce((m, p) => { const d = Math.min(...cs.map(c => Math.hypot(p[0] - c[0], p[1] - c[1]))); return d > m[0] ? [d, p] : m; }, [-1, null])[1].slice(0, 2));
  for (let it = 0; it < 12; it++) { const acc = cs.map(() => [0, 0, 0]); for (const p of pts) { let bi = 0, bd = 1e9; cs.forEach((c, n) => { const d = Math.hypot(p[0] - c[0], p[1] - c[1]); if (d < bd) { bd = d; bi = n; } }); acc[bi][0] += p[0] * p[2]; acc[bi][1] += p[1] * p[2]; acc[bi][2] += p[2]; } cs = acc.map((a, n) => a[2] ? [a[0] / a[2], a[1] / a[2]] : cs[n]); }
  // 여러 출발점 다익스트라(칸 비용 1, 4차로 이상·국도·강을 넘으면 +25)
  const b = S.bounds, own = new Int8Array(N * N).fill(-1), dist = new Float32Array(N * N).fill(1e9), heap = [];
  const push = (d, i, o) => { heap.push([d, i, o]); let j = heap.length - 1; while (j > 0) { const p = (j - 1) >> 1; if (heap[p][0] <= heap[j][0]) break; [heap[p], heap[j]] = [heap[j], heap[p]]; j = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let j = 0; for (;;) { const l = j * 2 + 1, r = l + 1; let m = j; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === j) break; [heap[m], heap[j]] = [heap[j], heap[m]]; j = m; } } return top; };
  cs.forEach((c, n) => { const i = IDX(Math.round(c[0] - .5), Math.round(c[1] - .5)); dist[i] = 0; push(0, i, n); });
  const ry = S.flags.nationalRoad;
  while (heap.length) { const [d, i, o] = pop(); if (d > dist[i] || own[i] >= 0) continue; own[i] = o; const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (!inB(S, nx, ny)) continue; const j = IDX(nx, ny); if (own[j] >= 0) continue; const bar = (S.road[j] >= 3 || ny === ry && S.road[j] || S.t[j] === T.RIVER) ? 25 : 0; const nd = d + 1 + bar; if (nd < dist[j]) { dist[j] = nd; push(nd, j, o); } } }
  // 이름: 가운데 = 중구, 나머지 = 방위(강이 있으면 강동·강서)
  const river = S.terrain === 'river', mid = cs.reduce((m, c, n) => Math.hypot(c[0] - C0[0], c[1] - C0[1]) < Math.hypot(cs[m][0] - C0[0], cs[m][1] - C0[1]) ? n : m, 0), used = new Set();
  const nameOf = n => { if (n === mid && k >= 3) return '중구'; const dx = cs[n][0] - C0[0], dy = cs[n][1] - C0[1]; const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? '동' : '서') : (dy > 0 ? '남' : '북'); let nm = (river && (dir === '동' || dir === '서') ? '강' : '') + dir + '구'; if (used.has(nm)) nm = dongOf(S, Math.round(cs[n][0]), Math.round(cs[n][1])) + '구'; used.add(nm); return nm; };
  S.gus = []; const D = guDist(S); D.fill(0); const ids = cs.map((c, n) => guNew(S, nameOf(n)).g.id);
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y); if (own[i] >= 0 && S.t[i] !== T.RIVER && S.t[i] !== T.SEA) D[i] = ids[own[i]]; }
  for (const id in S.blds) { const bl = S.blds[id]; if (bl.fac === 'gu' && bl.done !== undefined) { const g = guAt(S, bl.x, bl.y); if (g && !g.hall) g.hall = bl.id; } }
  log(S, `구 경계 자동 추천: ${S.gus.map(g => g.name).join(', ')}`); S.ver++; return {ok: true, n: k}; }
const GU_ORIGIN = ['전 구 상인회장', '구의원 출신', '시청 국장 출신', '시민단체 대표', '건설사 임원 출신', '초등학교 교장 출신', '동장 출신', '청년 창업가'];
const GU_PLEDGE = {'개발 중시': ['역세권 개발', '도로 넓히기', '대형 상가 유치'], '복지 중시': ['학교 앞 안전', '어르신 돌봄 센터', '공원 늘리기'], '상권 중시': ['전통시장 살리기', '골목 상권 축제', '주차장 확충']};
const RUMORS = [['integ', -1, '건설사 사장과 골프를 친다더라'], ['integ', 1, '공짜 밥 한 끼도 안 얻어먹는다더라'], ['adm', 1, '민원 전화는 꼭 다시 걸어 준다더라'], ['adm', -1, '결재 서류가 몇 달씩 쌓인다더라'], ['loyal', -1, '다음엔 시장 선거에 나간다더라'], ['loyal', 1, '시장님과 오래 함께 일했다더라'], ['biz', 1, '상인들 사정은 손바닥 보듯 안다더라'], ['biz', -1, '가게 한 번 안 해 봤다더라']];
export function guCands(S){ const out = [], n = rng(S) < .5 ? 3 : 4; const leans = Object.keys(GU_PLEDGE);
  for (let k = 0; k < n; k++) { const g = rng(S) < .45 ? 'f' : 'm', p = randPortrait(S, g), h = {adm: RI(S, 2, 10), biz: RI(S, 2, 10), integ: RI(S, 1, 10), loyal: RI(S, 2, 10)}, lean = pick(S, leans);
    const star = v => clamp(Math.round(v / 2 + R(S, -1.2, 1.2)), 1, 5), mer = star(h.biz), resi = star(h.adm);
    const rumors = []; const m = RI(S, 0, 2);
    for (let r = 0; r < m; r++) { const cred = pick(S, [['낮음', .25], ['보통', .5], ['높음', .8]]), truth = rng(S) < cred[1]; const fit = RUMORS.filter(([key, sgn]) => truth ? (sgn > 0 ? h[key] >= 7 : h[key] <= 4) : (sgn > 0 ? h[key] <= 5 : h[key] >= 6)); const rr = fit.length ? pick(S, fit) : pick(S, RUMORS); if (rumors.some(x => x.t === rr[2])) continue; rumors.push({t: rr[2], cred: cred[0], src: pick(S, ['시장 상인', '동네 주민 모임', '구청 직원', '지역 신문 기자'])}); }
    const merLine = mer >= 4 ? pick(S, ['장사 아는 사람', '상인회와 손발이 맞음']) : mer <= 2 ? pick(S, ['시장에 얼굴 한 번 안 비침', '상권엔 관심 없음']) : '그럭저럭', resLine = resi >= 4 ? pick(S, ['일 하나는 확실함', '민원을 끝까지 챙김']) : resi <= 2 ? pick(S, ['동네 일에 관심 없음', '말만 앞섬']) : '무난함';
    out.push({name: randName(S), gender: g, portrait: p[0], origin: pick(S, GU_ORIGIN), lean, pledge: pick(S, GU_PLEDGE[lean]), mer, resi, merLine, resLine, rumors, h, rev: {}}); }
  return out; }
function guAskHead(S, g){ if (!guCanHead(S) || g.head || (g.askAfter || 0) > S.day || S.inbox.some(c => c.type === 'guhead' && c.gid === g.id) || S.guElect?.gid === g.id) return; g.cands = guCands(S); card(S, {type: 'guhead', gid: g.id, pause: true}); }
export function guAppoint(S, gid, k){ const g = guList(S).find(x => x.id === gid); if (!g?.cands?.[k]) return; const c = g.cands[k]; c.h.loyal = Math.min(10, c.h.loyal + 2); g.head = {...c, appointed: true, since: S.day, term: S.day + 4 * 365, scandals: 0}; g.cands = null;
  S.inbox = S.inbox.filter(x => !(x.type === 'guhead' && x.gid === gid)); delta(S, 'approval', -.5); log(S, `${g.name}청장 ${c.name} 임명(${c.origin})`); news(S, `${g.name}청장에 ${c.name} 임명… "${c.pledge}"`); S.ver++; }
export function guElectStart(S, gid){ const g = guList(S).find(x => x.id === gid); if (!g?.cands || S.guElect) return {ok: false, why: S.guElect ? '이미 다른 구청장 선거가 진행 중입니다' : '후보가 없습니다'}; const cost = 2 + S.stage * .4; if (cost > S.money) return {ok: false, why: '선거 비용이 모자랍니다'};
  spend(S, cost, 'build'); S.guElect = {gid, start: S.day, end: S.day + 30, endorse: null, polls: []}; S.inbox = S.inbox.filter(x => !(x.type === 'guhead' && x.gid === gid)); delta(S, 'approval', 1); news(S, `${g.name}청장 선거 공고… 후보 ${g.cands.length}명 30일 유세 돌입`); log(S, `${g.name}청장 선거 주최(${fmtMoney(cost)})`); return {ok: true}; }
export function guEndorse(S, k){ if (!S.guElect) return; S.guElect.endorse = k; const g = guList(S).find(x => x.id === S.guElect.gid); news(S, `${S.mayor.name} 시장, ${g.name}청장 선거에서 ${g.cands[k].name} 후보 공개 지지`); }
function guShares(S, g, el, noise){ const sc = g.cands.map((c, k) => c.resi * 1.2 + c.mer * .8 + c.h.adm * .12 + (noise ? R(S, -2.5, 2.5) : 0) + (el.endorse === k ? (S.approval - 50) / 15 : 0)); const ex = sc.map(v => Math.exp(v / 3.2)), tot = ex.reduce((a, v) => a + v, 0); return ex.map(v => v / tot); }
export function guProbe(S, gid, k){ const g = guList(S).find(x => x.id === gid); const c = g?.cands?.[k]; if (!c) return {ok: false}; if (S.money < 1) return {ok: false, why: '예산 부족'}; spend(S, 1, 'build'); (S.guProbes = S.guProbes || []).push({gid, k, name: c.name, until: S.day + 15}); return {ok: true}; }
export function guTalk(S, gid, k){ const c = guList(S).find(x => x.id === gid)?.cands?.[k]; if (!c) return ''; c.talked = true; const L = c.h.loyal;
  return L >= 8 ? '“시장님 시정 방향에 전적으로 함께하겠습니다. 공약도 시 계획에 맞춰 조정할 수 있어요.”' : L >= 5 ? '“큰 방향은 따르겠지만, 우리 구 사정은 제가 제일 잘 압니다.”' : L >= 3 ? '“구민이 뽑아 주시면 구민 뜻대로 하겠습니다. 시청과 다르더라도요.”' : '“솔직히 시정에 아쉬운 점이 많습니다. 언젠가는 제가 더 큰 일을 해 보고 싶네요.”'; }
export function guDismiss(S, gid){ const g = guList(S).find(x => x.id === gid); if (!g?.head?.appointed) return; log(S, `${g.name}청장 ${g.head.name} 교체`); g.head = null; delta(S, 'approval', -2); guAskHead(S, g); }
export function guGrant(S, gid){ const g = guList(S).find(x => x.id === gid); if (!g) return {ok: false}; const amt = Math.max(5, Math.round((S.lastLedger?.inSum || 50) * .1)); if (amt > S.money) return {ok: false, why: '예산 부족'};
  spend(S, amt, 'build'); g.grant += amt; g.grantFund = (g.grantFund || 0) + amt; for (const o of guList(S)) if (o !== g && o.head) o.head.h.loyal = Math.max(1, o.head.h.loyal - .5); delta(S, 'approval', -.3); log(S, `${g.name}에 특별교부금 ${fmtMoney(amt)}`); news(S, `${g.name}에 특별교부금 ${fmtMoney(amt)}… 다른 구 "우리는?"`); return {ok: true, amt}; }
function guDaily(S){
  if (S.guProbes?.length) { for (const pr of S.guProbes) if (S.day >= pr.until) { const g = guList(S).find(x => x.id === pr.gid), c = g?.cands?.[pr.k]; if (c) { const keys = ['adm', 'biz', 'integ', 'loyal'].filter(k => !c.rev[k]); if (keys.length) { const k = pick(S, keys), v = c.h[k]; c.rev[k] = v >= 7 ? '높음' : v >= 4 ? '보통' : '낮음'; log(S, `평판 조사: ${c.name} ${({adm: '행정력', biz: '상권 감각', integ: '청렴도', loyal: '충성도'})[k]} ${c.rev[k]}`); } } } S.guProbes = S.guProbes.filter(p => S.day < p.until); }
  const el = S.guElect; if (!el) return; const g = guList(S).find(x => x.id === el.gid); if (!g) { S.guElect = null; return; }
  if ((S.day - el.start) % 7 === 6) { const sh = guShares(S, g, el, true); el.polls.push(sh); news(S, `[여론조사] ${g.name}청장: ` + g.cands.map((c, k) => `${c.name} ${Math.round(sh[k] * 100)}%`).join(', ')); }
  if (S.day >= el.end) { const sh = guShares(S, g, el, true), w = sh.indexOf(Math.max(...sh)), c = g.cands[w];
    g.head = {...c, appointed: false, since: S.day, term: S.day + 4 * 365, scandals: 0, share: Math.round(sh[w] * 100)}; g.cands = null; S.guElect = null;
    if (el.endorse === w) { g.head.h.loyal = Math.min(10, g.head.h.loyal + 3); } else if (el.endorse != null) delta(S, 'approval', -3); else delta(S, 'approval', 1);
    delta(S, 'trust', 1); news(S, `${g.name}청장 선거, ${c.name} 당선(득표 ${g.head.share}%)`); log(S, `${g.name}청장 ${c.name} 당선(${g.head.share}%)${el.endorse != null ? (el.endorse === w ? ', 시장 지지 후보' : ', 시장 지지 후보 낙선') : ''}`);
    card(S, {type: 'info', title: `${g.name}청장 선거 결과`, text: `${c.name}(${c.origin}) 후보가 득표율 ${g.head.share}%로 당선됐습니다. 공약: ${c.pledge}.${el.endorse != null ? (el.endorse === w ? ' 시장이 지지한 후보라 시정에 협조적입니다.' : ' 시장이 지지한 후보가 떨어져 지지율이 깎였습니다.') : ' 시장이 중립을 지켜 좋은 평가를 받았습니다.'}`}); S.ver++; }
}
function guMonthly(S){ const gs = guList(S); if (!gs.length) return; const now = dateOf(S);
  for (const g of gs) { const hd = g.head;
    if (!g.hall) { const hb = Object.values(S.blds).find(b => b.fac === 'gu' && b.done !== undefined && guAt(S, b.x, b.y) === g); if (hb) { g.hall = hb.id; news(S, `${g.name} 출범, 구청 문 열어`); log(S, `${g.name} 출범`); } }
    if (g.hall && !hd) guAskHead(S, g);
    if (!hd) continue;
    if (rng(S) < (10 - hd.h.integ) / 10 * .006) { hd.scandals++; delta(S, 'approval', hd.appointed ? -3 : -1.5); delta(S, 'trust', -1); news(S, `${g.name}청장 ${hd.name}, ${pick(S, ['업무추진비 사적 사용', '공사 수주 청탁', '인사 청탁'])} 의혹`); log(S, `${g.name}청장 비리 의혹`, 'bad');
      card(S, {type: 'info', title: `${g.name}청장 비리 의혹`, text: `${hd.name} 구청장에게 비리 의혹이 제기됐습니다.${hd.appointed ? ' 시장이 임명한 사람이라 시장 책임론이 나옵니다. 구 화면에서 교체할 수 있습니다.' : ' 주민이 뽑은 구청장이라 시장 책임은 적지만, 시정 신뢰가 조금 깎였습니다.'}`});
      if (!hd.appointed && hd.scandals >= 2) { news(S, `${g.name}청장 ${hd.name} 사퇴`); g.head = null; continue; } }
    if (hd.h.loyal <= 3 && rng(S) < .06) { news(S, `${g.name}청장 ${hd.name}, 시장 정책 공개 비판`); delta(S, 'approval', -.8); }
    if (g.grantFund > 0) { const st = guStats(S, g.id); if (st.lack.length) { const map = {'학교': ['school', 'elem'], '병원': ['health', 'clinic'], '공원': ['park', 'park2'], '치안': ['police', 'police1']}, [kind, f] = map[st.lack[0]]; if (FAC[f].unlock <= S.stage) { const sp = guSpot(S, g.id, f, kind); if (sp) { const r = announce(S, {kind: 'fac', fac: f, x: sp[0], y: sp[1]}); if (r.ok && r.p) { r.p.auto = true; r.p.nb = true; g.grantFund = Math.max(0, g.grantFund - FAC[f].cost); log(S, `${g.name}청, 특별교부금으로 ${FAC[f].name} 공고`); } } } } }
    if (S.day >= hd.term) { log(S, `${g.name}청장 ${hd.name} 임기 만료`); news(S, `${g.name}청장 ${hd.name} 임기 마쳐`); g.head = null; guAskHead(S, g); } }
  if (now.m === 12) { const rows = gs.map(g => ({g, ...guStats(S, g.id)})); rows.sort((a, b) => b.sat - a.sat);
    rows.forEach((r, n) => { const last = r.g.hist[r.g.hist.length - 1]; r.g.hist.push({y: now.y, sat: r.sat, pop: r.pop, com: r.com, rank: n + 1, dpop: last ? r.pop - last.pop : 0}); if (r.g.hist.length > 30) r.g.hist.shift(); });
    if (rows.length >= 2) { news(S, `[구 성적표] 주민 만족 1위 ${rows[0].g.name}(${rows[0].sat}점), 꼴찌 ${rows[rows.length - 1].g.name}(${rows[rows.length - 1].sat}점)`);
      const lo = rows[rows.length - 1].g; if (lo.hist.slice(-3).length === 3 && lo.hist.slice(-3).every(h => h.rank === rows.length)) card(S, {type: 'complaint', k: 'gubal', dong: lo.name, text: `${lo.name} 주민들이 3년째 꼴찌라며 균형발전을 요구합니다`, opts: [['특별교부금 주기', 'gugrant:' + lo.id], ['그 구에서 행사 열기', 'event:market'], ['보류', 'hold']]}); } }
}
function guSpot(S, gid, key, kind){ const f = FAC[key], [w, h] = f.size, D = guDist(S), b = S.bounds; let best = null;
  for (let k = 0; k < 400; k++) { const x = RI(S, b.x0, b.x1 - w + 1), y = RI(S, b.y0, b.y1 - h + 1); if (D[IDX(x, y)] !== gid) continue; const c = facCheck(S, key, x, y); if (!c.ok) continue;
    let need = 0; if (kind && S.cov[kind]) for (let yy = y - 8; yy <= y + 8; yy += 2) for (let xx = x - 8; xx <= x + 8; xx += 2) { if (!inB(S, xx, yy)) continue; const o = S.occ[IDX(xx, yy)]; if (o && S.blds[o].kind === 'grow' && S.blds[o].zone === 1) need += 1 - S.cov[kind][IDX(xx, yy)]; }
    const sc = need - (c.demo || 0) * 3; if (!best || sc > best[0]) best = [sc, x, y]; } return best && [best[1], best[2]]; }
export function guBestSpot(S, gid, type){ const D = guDist(S), b = S.bounds, z = type && EV_ANCHOR[type] ? evZone(S, type).mask : null; let best = null, bs = -1; for (let y = b.y0; y <= b.y1; y += 2) for (let x = b.x0; x <= b.x1; x += 2) { if (D[IDX(x, y)] !== gid || (z && !z[IDX(x, y)])) continue; const st = evSite(S, 'night', x, y); if (st.com > bs) { bs = st.com; best = [x, y]; } } return best; }


// ---------- 상황별 AI: 청렴·재정·지지율에 따라 세상이 반응 ----------
const SHADY_T = ['bribe', 'leak', 'crony', 'relic', 'votedeal', 'loan'];
export function shadyScore(S){ return S.seeds.filter(x => SHADY_T.includes(x.type) && x.mayor === S.mayor.no).reduce((a, x) => a + (x.type === 'crony' ? 5 : 8), 0) + (S.slush || 0) / 5; }
export function riskLabel(S){ const v = shadyScore(S) + (S.press && S.day < S.press.until ? 25 : 0); return v >= 25 ? '높음' : v >= 10 ? '보통' : '낮음'; }
function aiMonthly(S, offline){ const now = dateOf(S), integ = S.traits.integ, fis = S.traits.fiscal;
  // 공소시효: 10년 넘은 비리 씨앗은 사라짐
  S.seeds = S.seeds.filter(x => !(SHADY_T.includes(x.type) && S.day - x.day > 3650));
  // 언론 탐사보도 예고: 뒷거래가 쌓이면 기자가 냄새를 맡음
  const sh = shadyScore(S);
  if (!offline && sh > 0 && !(S.press && S.day < S.press.until + 365) && rng(S) < Math.min(.25, sh / 160)) { const paper = pick(S, ['한빛일보', '새날신문', '시민의소리', '바른경제']); S.press = {day: S.day, until: S.day + 180, paper};
    news(S, `[예고] ${paper}, ${cityName(S)} 시청 계약 관련 취재 중`); card(S, {type: 'presswarn', paper, pause: true}); }
  // 재정 위기 + 낮은 청렴 → 사채·브로커
  if (!offline && (S.money < 0 || fis < 35) && integ < 60 && S.stage >= 3 && !S.inbox.some(c => c.type === 'loan') && S.day - (S.lastLoan || -9999) > 540 && rng(S) < .12) { S.lastLoan = S.day; card(S, {type: 'loan', amt: Math.round(20 + S.stage * 15), pause: true}); }
  // 지지율 낮고 선거가 다가오면 의원 표 거래 제안
  if (!offline && !S.election.appointed && S.approval < 42 && S.election.next - S.day < 300 && S.election.next - S.day > 30 && S.election.voteDealTerm !== S.election.next && rng(S) < .25) { S.election.voteDealTerm = S.election.next; card(S, {type: 'votedeal', pause: true}); }
  // 한 회사에 낙찰이 몰리면 유착 의혹
  const al = (S.awardLog || []).slice(-8); if (al.length >= 6) { const cnt = {}; for (const c of al) cnt[c] = (cnt[c] || 0) + 1; const [top, n] = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; if (n / al.length >= .5 && S.day - (S.lastMono || -9999) > 240) { S.lastMono = S.day; const c = COMPANIES.find(x => x.id === top); news(S, `${c?.name || '특정 업체'}, 최근 시 공사 ${n}건 독식… 유착 의혹`); delta(S, 'approval', -1.5); delta(S, 'trust', -1); S.monoUntil = S.day + 180; S.monoCo = top; } }
  // 돈만 쌓아 두면 시민단체·의회가 문제 삼음
  const active = S.projects.filter(x => !['done', 'cancel'].includes(x.status)).length;
  if (S.money > Math.max(400, (S.lastLedger?.inSum || 0) * 14) && active < 2 && rng(S) < .2) { news(S, pick(S, ['시민단체 "시 금고에 돈만 쌓아 둔다"', '시의회 "남는 돈은 세금 깎아라"'])); delta(S, 'approval', -.6); }
  // 재정 위기: 회사들이 공기를 늦추고 단가를 깎음(부실 위험 ↑)
  if (fis < 25 && rng(S) < .2) news(S, '자금 사정 나빠진 시 공사 현장, 협력업체 대금 지연 호소');
}
// ---------- 방치 운영: 부시장 정책 방향 ----------
export const VICE_POL = {growth: ['성장 우선', '산업·상업 구역, 기업 유치, 도로', '인구·세수 ↑, 민원·공해 ↑'], welfare: ['복지 우선', '학교·병원·공원, 민원 처리', '지지율·가족 ↑, 재정 ↓'], fiscal: ['재정 건전', '싼 입찰, 큰 사업 미룸, 빚 갚기', '금고 ↑, 성장 느림'], culture: ['문화·관광', '행사 달력 실행, 행사 자동 개최', '방문객·청년 ↑, 비용 ↑']};
export function setVicePolicy(S, k){ if (!VICE_POL[k]) return; S.vicePolicy = k; log(S, `부시장 운영 방향: ${VICE_POL[k][0]}`); }
function viceMonthly(S, offline){ const v = S.officials.vice; if (!v || !offline) return; const pol = S.vicePolicy || 'growth', lim = Math.min(100, S.money * .3);
  S.awayLog = S.awayLog || [];
  for (const c of S.inbox.slice()) { // 방치 중 작은 결정은 부시장이 방향대로
    if (c.type === 'complaint') { const opt = c.opts.findIndex(([, a]) => pol === 'fiscal' ? a === 'hold' : a.startsWith('build:') && FAC[a.slice(6)] && FAC[a.slice(6)].cost < lim); if (opt >= 0 && c.opts[opt][1] !== 'hold') { const f = c.opts[opt][1].slice(6), sp = findSpot(S, f, FAC[f].kind); if (sp) { const r = announce(S, {kind: 'fac', fac: f, x: sp[0], y: sp[1]}); if (r.ok && r.p) { r.p.auto = true; S.awayLog.push(`(부시장) ${c.dong} 민원 ${c.text} → ${FAC[f].name} 공고`); } } } S.inbox = S.inbox.filter(x => x !== c); }
    else if (c.type === 'festival' && pol === 'culture') { const sp = guBestSpot(S, 0) || null; S.inbox = S.inbox.filter(x => x !== c); }
    else if (c.type === 'corp' && pol === 'growth') { resolveCard(S, c.id, 1); S.awayLog.push('(부시장) 대기업 유치 제안에 혜택 없이 역제안'); } }
  if (pol === 'growth' && S.demand && S.money > 50) for (const z of [1, 2, 3]) if (S.demand[z] > 15) autoZone(S, z, 6);
  if (pol === 'fiscal') { if (S.debt > 0 && S.money > 40) { const r = repay(S, Math.min(S.debt, S.money * .3)); if (r) S.awayLog.push(`(부시장) 지방채 ${fmtMoney(r)} 상환`); } }
  if (pol === 'welfare' && S.nbPct !== undefined && S.nbPct < 20) S.nbPct = 20;
  if (pol === 'culture' && !evActive(S).length && dateOf(S).m === 4 && S.money > 30) { // 달력이 비어 있으면 봄에 상권 중심가에서 행사 하나
    const k = S.stage >= 4 ? 'night' : 'market'; const b = S.bounds; let best = null, bs = -1; for (let y = b.y0 + 3; y < b.y1 - 3; y += 3) for (let x = b.x0 + 3; x < b.x1 - 3; x += 3) { const st = evSite(S, k, x, y); if (st.com > bs) { bs = st.com; best = [x, y]; } }
    if (best) { const r = evAnnounce(S, {type: k, x: best[0], y: best[1], tier: 'M', month: (dateOf(S).m + EVENTS[k].prep) % 12 + 1, auto: true}); if (r.ok) S.awayLog.push(`(부시장) ${r.e.dong}에서 ${EVENTS[k].name} 공고`); } }
}


// ---------- 시민 프로구단(돔구장): 시즌마다 순위, 우승하면 카퍼레이드 ----------
export const TEAM_SUP = [['최소 지원', 2], ['보통', 6], ['과감한 투자', 14]];
export function teamFound(S, name){ if (S.team || !countFac(S, 'dome')) return; S.team = {name: name || cityName(S).replace(/시$/, '') + ' 다이노스', sup: 1, hist: [], since: dateOf(S).y}; log(S, `시민 프로야구단 ${S.team.name} 창단`); news(S, `${S.team.name} 창단! 돔구장에 첫 홈 팬들`); delta(S, 'approval', 2); S.ver++; }
export function teamSupport(S, lv){ if (S.team) S.team.sup = clamp(lv, 0, 2); }
const POS = ['투수', '포수', '유격수', '중견수', '4번 타자', '마무리 투수'];
function newStar(S){ return {name: randName(S), pos: pick(S, POS), power: pick(S, [1, 1, 2, 2, 3]), years: 0}; }
function teamHomeless(S){ const t = S.team; if (!t) return; // 돔구장이 사라지면 임시 구장 → 18개월 안에 다시 안 지으면 연고 이전
  t.homeless = (t.homeless || 0) + 1;
  if (t.homeless === 1) { news(S, `${t.name}, 홈구장 잃고 임시 구장 신세`); delta(S, 'approval', -2); card(S, {type: 'info', title: `${t.name} 홈구장 없음`, text: `돔구장이 사라져 ${t.name}가 낡은 임시 구장에서 경기합니다. 관중 수입이 끊기고 팬심이 매달 식습니다. 18개월 안에 돔구장을 다시 짓지 않으면 구단이 다른 도시로 연고를 옮깁니다.`}); }
  else if (t.homeless < 18) { delta(S, 'approval', -.2); if (t.homeless === 12) news(S, `${t.name} "6개월 안에 구장 없으면 떠난다"`); }
  else { news(S, `${t.name}, 끝내 연고 이전… "${cityName(S)}에 야구가 사라졌다"`); delta(S, 'approval', -6); log(S, `${t.name} 연고 이전`); S.teamHist = (S.teamHist || []).concat([{name: t.name, gone: S.day}]); S.team = null; S.teamLater = S.day + 365 * 2; }
}
function teamMonthly(S){ if (!countFac(S, 'dome')) { teamHomeless(S); return; }
  if (S.team?.homeless) { news(S, `${S.team.name}, 새 돔구장으로 돌아왔다… 팬들 환호`); delta(S, 'approval', 2); log(S, `${S.team.name} 홈구장 복귀`, 'good'); S.team.homeless = 0; } if (!S.team) { if (!S.inbox.some(c => c.type === 'teamfound') && S.day - (S.teamLater || -9999) > 365) card(S, {type: 'teamfound', pause: true}); return; }
  const t = S.team, m = dateOf(S).m, cost = TEAM_SUP[t.sup][1] / 12; spend(S, cost, 'build'); t.stars = t.stars || [newStar(S)];
  if (m >= 4 && m <= 9) { const last = t.hist[t.hist.length - 1]?.rank || 6; const gate = Math.round((S.pop * .02 + 8000) * (1.25 - last * .05)); earn(S, gate * 2.5e-5 * 30 * .3, 'event');
    // 시즌 중 사건: 부상·구설수(지원금과 상관없이)
    if (rng(S) < .025 * t.stars.length) { const st = pick(S, t.stars.filter(x => !x.hurt)); if (st) { st.hurt = true; news(S, `${t.name} ${st.pos} ${st.name}, 부상으로 시즌 아웃`); } }
    if (rng(S) < .01 && t.stars.length && !S.inbox.some(c => c.type === 'teamev')) card(S, {type: 'teamev', k: 'scandal', star: pick(S, t.stars).name}); }
  if (m === 10) { const last = t.hist[t.hist.length - 1]?.rank || 6; const sp = t.stars.reduce((a, x) => a + (x.hurt ? 0 : x.power), 0);
    const power = sp * .9 + t.sup * .7 + R(S, -2.5, 2.5) + (11 - last) * .15 + (S.attract || 50) / 60; const rank = clamp(Math.round(8.2 - power * .75 + R(S, -1.5, 1.5)), 1, 10);
    t.hist.push({y: dateOf(S).y, rank}); if (t.hist.length > 40) t.hist.shift();
    if (rank === 1) { news(S, `🏆 ${t.name} 우승! 시내 카퍼레이드`); delta(S, 'approval', 4); (S.evBuzz = S.evBuzz || []).push({until: S.day + 365, a: {y: 3, f: 2}}); log(S, `${t.name} 우승`, 'good'); card(S, {type: 'info', title: `🏆 ${t.name} 우승`, text: `${t.name}가 우승했습니다! 시내에서 카퍼레이드가 열리고 시민 자부심과 청년 매력이 1년 동안 오릅니다. 다만 우승 팀 선수들에게는 다른 구단의 영입 제안이 몰립니다.`}); }
    else if (rank <= 3) { news(S, `${t.name} ${rank}위로 가을야구`); delta(S, 'approval', 1); }
    else if (rank >= 9) { news(S, `${t.name} ${rank}위… 팬들 한숨`); const bad = t.hist.slice(-3).filter(h => h.rank >= 9).length; if (bad >= 3) { news(S, '시민단체 "꼴찌 구단 지원금은 낭비"'); delta(S, 'approval', -1.5); } }
    else news(S, `${t.name} 정규시즌 ${rank}위`);
    if (t.sup === 2 && rank >= 6) { news(S, `"투자는 최고, 성적은 ${rank}위"… ${t.name} 지원금 논란`); delta(S, 'approval', -1.5); }
    t.pressure = rank <= 2 ? 1 : 0; }
  if (m === 11) { // 비시즌: 나이·은퇴, 부상 회복, 영입, 빼가기
    for (const st of t.stars.slice()) { st.hurt = false; st.years++; if (st.years >= 7 && rng(S) < .35) { t.stars = t.stars.filter(x => x !== st); news(S, `${t.name} 프랜차이즈 스타 ${st.name} 은퇴`); } }
    if (t.stars.length < 3 && rng(S) < [.12, .3, .55][t.sup]) { const st = newStar(S); t.stars.push(st); news(S, `${t.name}, ${st.pos} ${st.name} 영입`); }
    const best = t.stars.filter(x => x.power >= 2).sort((a, b) => b.power - a.power)[0]; const richer = (S.rivals || []).filter(r => r.pop > S.pop * .8 || r.metro);
    if (best && richer.length && rng(S) < .18 + (t.pressure ? .25 : 0) + best.power * .05) { const r = pick(S, richer); card(S, {type: 'teamev', k: 'poach', star: best.name, pos: best.pos, power: best.power, rival: r.name, fee: Math.round((3 + best.power * 4) * (r.metro ? 1.6 : 1)), keep: Math.round((4 + best.power * 5) * (r.metro ? 1.5 : 1)), pause: true}); } }
}
export function teamEvent(S, c, ch){ const t = S.team; if (!t) return; const st = t.stars?.find(x => x.name === c.star);
  if (c.k === 'poach') { if (!st) return; if (ch === 0) { if (S.money < c.keep) { ch = 1; } else { spend(S, c.keep, 'build'); if (rng(S) < .7) { news(S, `${t.name}, ${st.name} 붙잡았다… 연봉 대폭 인상`); log(S, `${st.name} 재계약(${fmtMoney(c.keep)})`); delta(S, 'approval', 1); return; } news(S, `${st.name}, 돈보다 더 큰 무대로… ${c.rival} 이적`); } }
    t.stars = t.stars.filter(x => x !== st); if (ch === 1) { earn(S, c.fee, 'event'); news(S, `${t.name} ${st.name}, ${c.rival} 구단으로 이적(이적료 ${fmtMoney(c.fee)})`); delta(S, 'approval', -1); } log(S, `${st.name} ${c.rival}로 이적`); }
  if (c.k === 'scandal') { if (ch === 0) { if (st) t.stars = t.stars.filter(x => x !== st); delta(S, 'trust', 1); news(S, `${t.name}, 구설수 ${c.star} 방출`); } else { delta(S, 'approval', -1.5); news(S, `${t.name}, ${c.star} 감싸기… 팬들 싸늘`); } } }


// ---------- AI 라이벌 도시: 숫자로 돌아가는 이웃 도시, 연결·통근·이사·유치 경쟁·거래·우호도·통합 ----------
export const RIVAL_TYPES = {growth: {name: '성장형', jobs: .78, w: {ind: .5, road: .3, edu: .1, com: .1}, desc: '산업단지·감세로 대기업 유치에 강함, 공해·복지 약함'}, edu: {name: '교육·복지형', jobs: .45, w: {edu: .6, com: .1, ind: .1, road: .2}, desc: '학교·병원으로 가족·노년을 끌어감, 일자리 적음'}, tour: {name: '관광·상업형', jobs: .62, w: {com: .6, road: .2, edu: .1, ind: .1}, desc: '축제·상권으로 방문객, 주거 부족'}, bed: {name: '베드타운형', jobs: .25, w: {house: .6, road: .3, edu: .1}, desc: '아파트가 많고 집값이 쌈, 일자리 거의 없음'}, decline: {name: '쇠퇴형', jobs: .5, w: {debt: .6, edu: .2, ind: .2}, desc: '옛 공업도시, 넓은 땅·빚, 인구 감소'}};
const RIVAL_NAMES = {동: '미리내시', 서: '솔빛시', 남: '솔뫼시', 북: '한양대도시'};
export function ensureRivals(S){ if (S.rivals && S.rivals.length) return S.rivals; const types = ['growth', 'edu', 'tour', 'bed', 'decline']; const pickT = []; while (pickT.length < 3) { const t = pick(S, types); if (!pickT.includes(t)) pickT.push(t); } if (!pickT.some(t => t === 'growth' || t === 'edu')) pickT[0] = 'growth';
  const base = Math.max(3000, S.pop);
  S.rivals = ['동', '서', '남'].map((dir, k) => { const g = rng(S) < .5 ? 'f' : 'm', p = randPortrait(S, g); const pop = Math.round(base * R(S, .5, 1.25) + (pickT[k] === 'decline' ? base * .6 + 20000 : 0));
    return {id: dir, dir, name: RIVAL_NAMES[dir], type: pickT[k], mayor: {name: randName(S), portrait: p[0]}, pop, jobs: Math.round(pop * RIVAL_TYPES[pickT[k]].jobs * .9), lv: {ind: .3, road: .3, edu: .3, com: .3, house: .3}, money: 50, debt: pickT[k] === 'decline' ? Math.round(pop / 2000) : 0, friend: 50, why: [], corps: [], elect: S.day + RI(S, 400, 1460), hist: [], attr: 45, ages: {y: .25, f: .45, o: .3}};
  });
  S.rivals.push({id: '북', dir: '북', name: '한양대도시', type: 'metro', metro: true, mayor: {name: randName(S), portrait: randPortrait(S, 'm')[0]}, pop: 2400000, jobs: 1500000, lv: {}, money: 9999, debt: 0, friend: 50, why: [], corps: [], elect: S.day + 900, hist: [], attr: 62, ages: {y: .3, f: .45, o: .25}});
  return S.rivals; }
export function rivalLink(S, r){ // 0 없음 1 국도·도로 2 고속도로 3 철도
  const b = S.bounds, ry = S.flags.nationalRoad; let lv = 0;
  if (r.dir === '동' || r.dir === '서') { const x = r.dir === '동' ? b.x1 : b.x0; if (ry != null && S.road[IDX(x, ry)]) lv = 1; else for (let y = b.y0; y <= b.y1; y++) if (S.road[IDX(x, y)]) { lv = 1; break; } }
  else { const y = r.dir === '남' ? b.y1 : b.y0; for (let x = b.x0; x <= b.x1; x++) if (S.road[IDX(x, y)]) { lv = 1; break; } }
  if (lv && Object.values(S.blds).some(bl => bl.fac === 'ic' && bl.done !== undefined)) lv = 2;
  const kd = {동: 0, 남: 1, 서: 2, 북: 3}[r.dir]; if (Object.values(S.blds).some(bl => (bl.fac === 'ktx' || bl.fac === 'mrail') && bl.done !== undefined && ktxDir(S, bl) === kd)) lv = 3;
  return lv; }
const LINK_CAP = [0, 2500, 12000, 25000];
export function rivalFlows(S){ const out = []; const ourSpare = Math.max(0, S.jobs - S.pop * .55), ourUnemp = Math.max(0, S.pop * .55 - S.jobs);
  let leftU = ourUnemp, leftJ = ourSpare;
  for (const r of S.rivals || []) { const lk = rivalLink(S, r); r.link = lk; if (!lk) { out.push({r, lk, outC: 0, inC: 0, mig: 0}); continue; }
    const cap = LINK_CAP[lk] * (lk === 2 ? fareOf(S, 'ic')[1] : 1) * (r.metro ? 2 : 1), rSpare = Math.max(0, r.jobs - r.pop * .55), rUnemp = Math.max(0, r.pop * .55 - r.jobs);
    const outC = Math.round(Math.min(leftU, rSpare, cap)); leftU -= outC; const inC = Math.round(Math.min(leftJ, rUnemp, cap)); leftJ -= inC;
    const mig = Math.round(clamp((r.attr - (S.attract || 50)) * S.pop * .00005 * [0, .6, 1, 1.3][lk], -r.pop * .003, S.pop * .004)); // + 면 우리 주민이 그 도시로
    out.push({r, lk, outC, inC, mig}); }
  return out; }
function rivalStep(S){ ensureRivals(S); const F = rivalFlows(S); S.rivalFlow = F.map(f => ({id: f.r.id, lk: f.lk, outC: f.outC, inC: f.inC, mig: f.mig}));
  for (const f of F) { const r = f.r; if (r.metro) { r.pop = Math.round(r.pop * 1.0004); r.jobs = Math.round(r.pop * .62); r.attr = clamp(r.attr + R(S, -.1, .12), 50, 75); continue; }
    const T0 = RIVAL_TYPES[r.type]; const budget = r.pop * .00004 * (r.type === 'growth' ? .9 : 1.05);
    r.money += budget * .3 - r.debt * .004; if (r.money < 0 && rng(S) < .1) { r.debt += 5; r.money += 5; }
    // AI 판단: 플레이어가 앞서는 세대(청년·가족·노년)를 보고 그쪽에 투자를 몰아 경쟁. 크게 뒤처지면 균형발전 국비로 따라잡기
    const PA = S.attractAges || {y: 50, f: 50, o: 50}, RA = r.attrA || {y: 45, f: 45, o: 45}; const gaps = {y: PA.y - RA.y, f: PA.f - RA.f, o: PA.o - RA.o}; const focus = Object.keys(gaps).sort((a, b) => gaps[b] - gaps[a])[0];
    const W = {...T0.w}; if (gaps[focus] > 3) { const add = {y: ['com', 'ind'], f: ['edu', 'house'], o: ['edu']}[focus]; for (const k of add) W[k] = (W[k] || 0) + .25; if (r.focus !== focus && S.day - (r.focusDay || -9999) > 365) { r.focus = focus; r.focusDay = S.day; if (f.lk) news(S, `${r.name}, ${{y: '상권·일자리', f: '학교·주거', o: '병원·복지'}[focus]} 투자 늘려 ${{y: '청년', f: '가족', o: '어르신'}[focus]} 유치전`); } }
    const catchUp = r.pop < S.pop * .45 ? 1.6 : r.pop < S.pop * .7 ? 1.25 : 1;
    for (const k in W) { if (k === 'debt') { const pay = Math.min(r.debt, budget * W[k]); r.debt -= pay; continue; } r.lv[k] = Math.min(1.3, (r.lv[k] || 0) + budget * W[k] * catchUp / (r.pop / 10000 + 5) * .03); }
    for (const k in r.lv) r.lv[k] *= .997; // 시설도 낡음
    const jr = r.jobs / Math.max(1, r.pop * .55), poll = r.type === 'growth' ? r.lv.ind * .5 : r.lv.ind * .2;
    const ay = 28 + 22 * Math.min(1.3, jr) + 10 * (r.lv.com || 0) + 5 * (r.lv.edu || 0) - 6 * poll, af = 26 + 22 * (r.lv.edu || 0) + 10 * (r.lv.house || 0) + 8 * (1 - poll) + 6 * Math.min(1, jr), ao = 32 + 18 * (r.lv.edu || 0) + (r.type === 'growth' ? 0 : 8) - 4 * poll;
    r.attrA = {y: ay, f: af, o: ao}; r.attr = clamp(ay * r.ages.y + af * r.ages.f + ao * r.ages.o, 10, 95);
    // 성장 = 기본 + 지역 평균보다 매력이 높으면 + (상부상조: 연결·우호 이웃끼리 성장을 나눔) + 약한 지역 균형(멀어지면 국비·이주로 조금 당겨짐)
    const regAttr = ((S.attract || 50) + S.rivals.filter(x => !x.metro).reduce((a, x) => a + x.attr, 0)) / (1 + S.rivals.filter(x => !x.metro).length);
    const coop = f.lk && r.friend >= 60 ? .0015 + (S.flow?.in || 0) / Math.max(1, S.pop) * .2 : 0;
    const spill = f.lk ? Math.min(.004, (f.inC + f.outC) / Math.max(1, r.pop) * .02) : 0;
    const pull = .007 * clamp(Math.log(Math.max(6000, S.pop) * (r.fac || (r.fac = R(S, .6, 1.2))) / r.pop), -1, 1);
    const g = (.006 + .008 * clamp((r.attr - regAttr) / 15, -1, 1)) / (1 + r.pop / 400000) + coop + spill + pull + (r.type === 'bed' ? .001 : 0) + (r.type === 'decline' ? -.002 : 0);
    r.coop = coop > 0;
    r.pop = Math.max(2000, Math.round(r.pop * (1 + g) + f.mig)); r.jobs = Math.max(500, Math.round(r.pop * T0.jobs * (1 + (r.lv.ind || 0) * .25) + r.corps.reduce((a, c) => a + c.jobs, 0) * .6));
    const tot = ay + af + ao; for (const k of ['y', 'f', 'o']) r.ages[k] = r.ages[k] * .98 + (r.attrA[k] / tot) * .02;
    r.friend += (50 - r.friend) * .02; // 매달 조금씩 중립으로
    if (f.lk && !r.wasLinked) { r.wasLinked = true; friendDelta(S, r, 8, '연결도로 개통'); news(S, `${cityName(S)}–${r.name} 길이 이어졌다`); }
    if (f.lk && (f.inC + f.outC) > 0) r.friend = Math.min(100, r.friend + .35); // 출퇴근 교류가 있으면 조금씩 가까워짐
    const st = STAGES.filter(x => r.pop >= x.pop).length; if (st > (r.stage || 1) && r.stage) news(S, `${r.name}, ${STAGES[st - 1].name}으로 승격`); r.stage = st;
    if (S.day >= r.elect) { r.elect = S.day + 1460; if (r.attr < 46 || rng(S) < .25) { const old = r.mayor.name, g2 = rng(S) < .5 ? 'f' : 'm'; r.mayor = {name: randName(S), portrait: randPortrait(S, g2)[0]}; r.friend = 50 + (r.friend - 50) * .5; if (r.type === 'decline' && rng(S) < .6) { r.type = 'growth'; news(S, `${r.name} 새 시장 ${r.mayor.name} 당선… "공업도시 부활" 개발파 성향`); } else news(S, `${r.name} 시장 선거, ${old} 시장 낙선·${r.mayor.name} 당선`); } }
    if (dateOf(S).m === 12) { r.hist.push({y: dateOf(S).y, pop: r.pop}); if (r.hist.length > 40) r.hist.shift(); }
    // 라이벌 사건(도시당 1년에 많아야 2번)
    if (S.day - (r.lastEv || -9999) > 180 && rng(S) < .05 && !S.inbox.some(c => c.rid === r.id)) rivalEvent(S, r, f.lk); }
  // 도시 정체성: 베드타운 / 일자리 도시
  const outC = F.reduce((a, f) => a + f.outC, 0), inC = F.reduce((a, f) => a + f.inC, 0);
  S.commute = {out: outC, in: inC};
  const tag = (k, on) => { const has = S.rep.includes(k); if (on && !has) { S.rep.push(k); news(S, `${cityName(S)}, 이제 '${k}'`); if (k === '일자리 도시' && S.wasBed) { S.mayor.achievements.push('베드타운에서 일자리 도시로'); log(S, '업적: 베드타운에서 일자리 도시로', 'big'); } } if (!on && has) S.rep = S.rep.filter(x => x !== k); if (on && k === '베드타운') S.wasBed = true; };
  if (S.pop > 3000) { tag('베드타운', outC > S.pop * .55 * .3); tag('일자리 도시', inC > Math.max(1, S.jobs) * .3); }
  // 경계 가까이 혐오·공해 시설 → 그쪽 이웃 우호도 −
  if (dateOf(S).m === 6) for (const r of S.rivals) { if (r.metro) continue; const b = S.bounds; const near = Object.values(S.blds).some(bl => (bl.fac === 'incin' || bl.kind === 'corp') && (r.dir === '동' ? b.x1 - bl.x < 8 : r.dir === '서' ? bl.x - b.x0 < 8 : r.dir === '남' ? b.y1 - bl.y < 8 : bl.y - b.y0 < 8)); if (near) friendDelta(S, r, -1.5, '경계 가까이 공장·소각장'); }
  // 거래 계약 만기
  for (const c of (S.contracts || []).slice()) { const r = S.rivals.find(x => x.id === c.rid); if (!r) continue; if (rivalLink(S, r) === 0) { contractEnd(S, c, '연결이 끊겨 공급 중단'); continue; } spend(S, c.price, 'build'); if (c.kind === 'hosp' || c.kind === 'aid') {} if (S.day >= c.until) { contractEnd(S, c, '만기'); friendDelta(S, r, 3, '계약을 끝까지 지킴'); continue; }
    if (!c.renewAsked && S.day >= c.until - 31) { c.renewAsked = true; card(S, {type: 'renego', rid: r.id, kind: c.kind, price: c.price, quote: contractQuote(S, r, c.kind, c.years)}); continue; }
    if (!c.pressed && ['power', 'water', 'waste'].includes(c.kind) && (r.friend < 35 || r.pop > S.pop * 1.5) && S.day < c.until - 90 && rng(S) < .03) { c.pressed = true; card(S, {type: 'cpress', rid: r.id, kind: c.kind, price: c.price, up: Math.round(c.price * 1.4 * 10) / 10}); } }
  if (S.rivalLoan) { const r = S.rivals.find(x => x.id === S.rivalLoan.rid); if (r && S.day >= S.rivalLoan.until) { earn(S, S.rivalLoan.amt * 1.1, 'grant'); log(S, `${r.name} 대출 원리금 ${fmtMoney(S.rivalLoan.amt * 1.1)} 회수`); S.rivalLoan = null; } }
}
export function friendDelta(S, r, v, why){ r.friend = clamp(r.friend + v, 0, 100); r.why.unshift(`${v > 0 ? '+' : ''}${Math.round(v)} ${why}`); r.why = r.why.slice(0, 5); }
function rivalEvent(S, r, lk){ const m = dateOf(S).m; r.lastEv = S.day;
  if (lk && r.friend >= 65 && rng(S) < .5) { const k = pick(S, ['fest', 'bus', 'bid'].filter(x => !(x === 'bus' && (S.coopBus || []).includes(r.id)))); card(S, {type: 'rivcoop', k, rid: r.id}); return; }
  if (lk && S.firms.big.length && (r.friend < 40 || r.type === 'growth' || r.pop < S.pop * .6) && rng(S) < .35) { const c = pick(S, S.firms.big.filter(x => !String(x.id).startsWith('gov_') && x.id !== 'expo_biz')); if (c) { card(S, {type: 'rivpoach', rid: r.id, corp: c.id, name: c.name, pause: true}); return; } }
  if (r.type === 'growth' && S.terrain === 'river' && lk && r.lv.ind > .5 && rng(S) < .5) { card(S, {type: 'rivev', k: 'pollute', rid: r.id}); return; }
  if (r.type === 'tour' && lk && m >= 9 && m <= 10) { card(S, {type: 'rivev', k: 'fest', rid: r.id}); return; }
  if ((r.type === 'decline' || r.debt > r.pop / 3000) && lk) { card(S, {type: 'rivev', k: 'crisis', rid: r.id, amt: Math.round(10 + r.pop / 20000)}); return; }
  if (r.corps.length && rng(S) < .3) { const c = r.corps.shift(); r.jobs -= c.jobs; card(S, {type: 'rivev', k: 'exodus', rid: r.id, n: Math.round(c.jobs * .4), corp: c.name}); return; }
  if (r.friend >= 60 && lk) card(S, {type: 'rivev', k: 'drill', rid: r.id}); }
export function rivalEventChoice(S, c, ch){ const r = S.rivals.find(x => x.id === c.rid); if (!r) return;
  if (c.k === 'pollute') { if (ch === 0) { earn(S, 8 + S.stage * 3, 'grant'); friendDelta(S, r, 2, '폐수 보상 협상'); log(S, `${r.name} 폐수 사고 보상금 받음`); } else if (ch === 1) { if (rng(S) < .55) { earn(S, 20 + S.stage * 6, 'grant'); log(S, `${r.name} 상대 폐수 소송 승소`); } else log(S, `${r.name} 상대 폐수 소송 패소`); friendDelta(S, r, -12, '폐수 소송'); } else delta(S, 'approval', -3); }
  if (c.k === 'fest') { if (ch === 0) { spend(S, 2, 'build'); S.evAfter = S.evAfter || []; S.evAfter.push({until: S.day + 35, per: 1 + S.stage * .6, name: r.name + ' 축제 셔틀'}); friendDelta(S, r, 4, '축제 셔틀 지원'); log(S, `${r.name} 축제에 셔틀버스 지원, 방문객이 우리 상권으로`); } }
  if (c.k === 'crisis') { if (ch === 0) { if (S.money < c.amt) return; spend(S, c.amt, 'build'); S.rivalLoan = {rid: r.id, amt: c.amt, until: S.day + 730}; r.debt = Math.max(0, r.debt - c.amt); friendDelta(S, r, 14, '재정 위기 때 저리 대출'); r.helped = true; log(S, `${r.name}에 저리 대출 ${fmtMoney(c.amt)}(2년 뒤 10% 이자)`); } else if (ch === 2) { friendDelta(S, r, -4, '시설 인수 제안'); S.capWaste += 20000; S.capWater += 8000; spend(S, c.amt * .6, 'build'); log(S, `${r.name}의 정수·소각 시설 일부 인수`); } }
  if (c.k === 'exodus') { if (ch === 0) { S.housingPressure = false; S.demand[1] = Math.min(100, S.demand[1] + 30); delta(S, 'approval', 1); log(S, `${r.name} ${c.corp} 폐쇄로 떠나는 ${c.n.toLocaleString()}명 받아들이기(주거 수요 ↑)`); } }
  if (c.k === 'drill') { if (ch === 0) { spend(S, 1, 'build'); S.drillUntil = S.day + 730; friendDelta(S, r, 5, '합동 방재 훈련'); } } }
function contractEnd(S, c, why){ S.contracts = (S.contracts || []).filter(x => x !== c); S.inbox = S.inbox.filter(x => !(['renego', 'cpress'].includes(x.type) && x.rid === c.rid && x.kind === c.kind)); if (c.kind === 'power') S.capPower -= c.amt; if (c.kind === 'water') S.capWater -= c.amt; if (c.kind === 'waste') S.capWaste -= c.amt; const r = S.rivals.find(x => x.id === c.rid); log(S, `${r?.name} ${CONTRACTS[c.kind].name} 계약 종료(${why})`); }
export const CONTRACTS = {power: {name: '전기 구입', amt: 6000, unit: 'power'}, water: {name: '수도 구입', amt: 6000, unit: 'water'}, waste: {name: '쓰레기 위탁', amt: 30000, unit: 'waste'}, hosp: {name: '병원·학교 공유', amt: 0}, aid: {name: '구급·소방 상호지원', amt: 0}};
export function contractQuote(S, r, kind, years){ const k = CONTRACTS[kind]; const base = {power: 1.2, water: 1, waste: 1.4, hosp: .8, aid: .1}[kind] * (1 + S.stage * .3); const disc = r.friend >= 70 ? .8 : r.friend < 30 ? 1.3 : 1; return Math.round(base * disc * (years >= 5 ? .85 : 1) * 10) / 10; }
export function contractSign(S, rid, kind, years){ const r = (S.rivals || []).find(x => x.id === rid); if (!r || !rivalLink(S, r)) return {ok: false, why: '연결도로가 없으면 거래할 수 없습니다'}; if ((S.contracts || []).some(c => c.rid === rid && c.kind === kind)) return {ok: false, why: '이미 같은 계약이 있습니다'};
  if (r.type === 'bed' && (kind === 'power' || kind === 'water')) return {ok: false, why: `${r.name}도 남는 용량이 없습니다`};
  const price = contractQuote(S, r, kind, years), c = {rid, kind, years, price, until: S.day + years * 365, amt: CONTRACTS[kind].amt}; (S.contracts = S.contracts || []).push(c);
  if (kind === 'power') S.capPower += c.amt; if (kind === 'water') S.capWater += c.amt; if (kind === 'waste') S.capWaste += c.amt; friendDelta(S, r, 2, '거래 계약');
  log(S, `${r.name}와 ${CONTRACTS[kind].name} ${years}년 계약(월 ${fmtMoney(price)})`); S.dirtyCov = true; return {ok: true, c}; }
export function renegoChoice(S, c, ch){ const r = (S.rivals || []).find(x => x.id === c.rid), k = (S.contracts || []).find(x => x.rid === c.rid && x.kind === c.kind); if (!r || !k) return;
  if (ch === 0) { k.price = c.quote; k.until += k.years * 365; k.renewAsked = false; k.pressed = false; friendDelta(S, r, 2, '계약 연장'); log(S, `${r.name} ${CONTRACTS[k.kind].name} ${k.years}년 연장(월 ${fmtMoney(k.price)})`); return 'renew'; }
  if (ch === 1) { if (rng(S) < .35 + (r.friend - 50) / 100) { k.price = Math.round(c.quote * .85 * 10) / 10; k.until += k.years * 365; k.renewAsked = false; k.pressed = false; log(S, `${r.name}, ${CONTRACTS[k.kind].name} 단가 인하 받아들임(월 ${fmtMoney(k.price)})`); return 'cut'; } friendDelta(S, r, -4, '무리한 단가 인하 요구'); log(S, `${r.name}, 단가 인하 거절… 만기에 계약 종료`); return 'refused'; }
  log(S, `${r.name} ${CONTRACTS[k.kind].name} 만기에 끝내기로`); return 'end'; }
export function cpressChoice(S, c, ch){ const r = (S.rivals || []).find(x => x.id === c.rid), k = (S.contracts || []).find(x => x.rid === c.rid && x.kind === c.kind); if (!r || !k) return;
  if (ch === 0) { k.price = c.up; delta(S, 'approval', -1); log(S, `${r.name} 요구대로 ${CONTRACTS[k.kind].name} 단가 40% 인상(월 ${fmtMoney(k.price)})`); news(S, `${cityName(S)}, ${r.name}에 ${CONTRACTS[k.kind].name} 웃돈… "자립 서둘러야"`); return; }
  contractEnd(S, k, `${r.name}의 인상 요구 거절로 공급 중단`); friendDelta(S, r, -6, '인상 요구 거절'); news(S, `${r.name}, ${cityName(S)}에 ${CONTRACTS[k.kind].name} 공급 끊어`); }
export function contractBreak(S, rid, kind){ const c = (S.contracts || []).find(x => x.rid === rid && x.kind === kind); if (!c) return; spend(S, c.price * 6, 'build'); contractEnd(S, c, '중도 해지(위약금 6개월분)'); friendDelta(S, S.rivals.find(x => x.id === rid), -12, '계약 중도 해지'); }

export function rivalCoop(S, c, ch){ const r = S.rivals.find(x => x.id === c.rid); if (!r) return; if (ch !== 0) { friendDelta(S, r, -2, '협력 제안 거절'); return; }
  if (c.k === 'fest') { if (S.money < 3) return; spend(S, 3, 'build'); (S.evAfter = S.evAfter || []).push({until: S.day + 95, per: 1 + S.stage * .5, name: '광역 공동 축제'}); delta(S, 'approval', 1); friendDelta(S, r, 5, '공동 축제'); log(S, `${r.name}와 광역 공동 축제`); news(S, `${cityName(S)}·${r.name} 공동 축제… 두 도시 상권 함께 들썩`); }
  if (c.k === 'bus') { (S.coopBus = S.coopBus || []).push(r.id); friendDelta(S, r, 6, '광역버스 공동 운영'); S.dirtyCov = true; log(S, `${r.name}와 광역버스 공동 운영(월 0.5억)`); }
  if (c.k === 'bid') { S.coopBid = r.id; friendDelta(S, r, 4, '공동 유치 약속'); log(S, `${r.name}와 다음 대기업 공동 유치 약속(사원 주택은 ${r.name})`); } }
export function rivalPoach(S, c, ch){ const r = S.rivals.find(x => x.id === c.rid), e = S.firms.big.find(x => x.id === c.corp); if (!r || !e) return;
  if (ch === 0) { e.taxBreak = Math.max(e.taxBreak || 0, S.day + 3 * 365); delta(S, 'fiscal', -2); log(S, `${e.name} 잔류: 3년 감세`); news(S, `${e.name}, ${r.name} 유혹 뿌리치고 잔류`); return; }
  if (rng(S) < .4) { S.firms.big = S.firms.big.filter(x => x !== e); if (e.bid && S.blds[e.bid]) S.blds[e.bid].aband = 1; r.corps.push({id: e.id, name: e.name, jobs: e.jobs}); r.jobs += e.jobs; friendDelta(S, r, -5, '기업 빼가기'); news(S, `${e.name}, ${r.name}로 공장 이전… 일자리 ${e.jobs.toLocaleString()}개 빠져나가`); log(S, `${e.name} ${r.name}로 이전`, 'bad'); delta(S, 'approval', -3); }
  else { news(S, `${e.name}, ${r.name} 제안 검토 끝에 잔류`); log(S, `${e.name} 잔류(혜택 없이)`); } }
// 대기업 지역 입찰: 기업이 여러 도시 조건을 비교해 고름
export function corpBidScores(S, corpId, offer){ const corp = CORPS.find(x => x.id === corpId), w = S.corpBid?.w || {labor: .35, land: .25, hw: .2, tax: .2};
  const labor = S.pop * (S.ages?.y || .25) + (S.commute?.in || 0) + (S.rivals || []).filter(r => rivalLink(S, r)).reduce((a, r) => a + Math.max(0, r.pop * .55 - r.jobs) * .3, 0);
  const land = countPrepFree(S) + zoneFree(S, 3), hasIC = countFac(S, 'ic') > 0;
  const us = {labor: clamp(labor / (corp.need.young * 2.5), 0, 1), land: clamp(land / (corp.size[0] * corp.size[1] * 3), 0, 1) * (offer.land === 2 ? 1.3 : offer.land === 1 ? 1.15 : 1), hw: hasIC ? 1 : .35, tax: [0, .45, .7, 1][offer.tax] + (offer.infra ? .1 : 0)};
  const total = c => Object.keys(w).reduce((a, k) => a + Math.min(1.3, c[k]) * w[k], 0) * 100; const partner = S.coopBid ? (S.rivals || []).find(r => r.id === S.coopBid) : null;
  const rivals = (S.rivals || []).filter(r => !r.metro && (r.stage || 1) >= 3).map(r => { const sc = {labor: clamp(r.pop * r.ages.y * .7 / (corp.need.young * 2.5), 0, 1), land: clamp((r.type === 'decline' ? .8 : .35 + (r.lv.ind || 0) * .4), 0, 1.1), hw: r.type === 'growth' || r.pop > 150000 ? 1 : .5, tax: r.type === 'growth' ? .8 : r.type === 'decline' ? .6 : .35};
    for (const k in sc) sc[k] *= R(S, .85, 1.1); return {name: r.name, id: r.id, sc, total: total(sc)}; });
  const rv = rivals.filter(r => r.id !== partner?.id), pt = rivals.find(r => r.id === partner?.id);
  return {us, usTotal: total(us) + (pt ? pt.total * .3 : 0), rivals: rv, w, partner: pt?.name}; }
export function corpBidResolve(S, offer){ const cb = S.corpBid; if (!cb) return; const corp = CORPS.find(x => x.id === cb.corp); const res = corpBidScores(S, cb.corp, offer); S.corpBid = null;
  const best = res.rivals.reduce((m, r) => r.total > m.total ? r : m, {total: -1}); if (S.coopBid) { const p = S.rivals.find(r => r.id === S.coopBid); if (p && res.usTotal >= best.total) { p.jobs += Math.round(corp.jobs * .2); friendDelta(S, p, 5, '공동 유치 성공'); } S.coopBid = null; }
  if (res.usTotal >= best.total) { const out = corpDecision(S, {corp: cb.corp, regional: true}, 0); const e = S.firms.big.find(x => x.id === cb.corp); if (e) { e.taxBreak = offer.tax ? S.day + [0, 3, 5, 10][offer.tax] * 365 : 0; e.deal = !!offer.tax; } if (offer.land === 1) earn(S, corp.size[0] * corp.size[1] * .3, 'grant'); if (offer.land === 0) earn(S, corp.size[0] * corp.size[1] * .6, 'grant'); if (offer.infra) S.corpInfra = {corp: cb.corp, until: S.day + 365};
    for (const r of S.rivals || []) if (res.rivals.some(x => x.id === r.id)) friendDelta(S, r, -2, `${corp.name} 유치전에서 짐`); res.win = 'us'; if (out === 'ok' || out === undefined) news(S, `${corp.name}, 지역 입찰 끝에 ${cityName(S)} 선택`); }
  else { const r = S.rivals.find(x => x.id === best.id); r.corps.push({id: corp.id, name: corp.name, jobs: corp.jobs}); r.jobs += corp.jobs; res.win = r.name; news(S, `${corp.name}, ${r.name}에 공장… ${cityName(S)} 고배`); log(S, `${corp.name} 유치전 패배(${r.name})`, 'bad'); }
  card(S, {type: 'corpres', corp: cb.corp, res, offer}); return res; }
// 통합시: 우호적 통합 또는 흡수 통합
export function unionCheck(S, r){ if (r.metro) return {ok: false, why: '한양대도시는 통합 대상이 아닙니다'}; const lk = rivalLink(S, r); const friendly = r.friend >= 80 && lk >= 2 && S.pop > r.pop && S.money > r.debt; const absorb = (r.type === 'decline' || r.debt > r.pop / 3000) && r.helped && lk >= 1 && S.pop > r.pop * .8;
  if (!friendly && !absorb) return {ok: false, why: `우호도 80·고속도로 연결·인구와 재정이 더 클 것(지금 우호도 ${Math.round(r.friend)}, 연결 ${['없음', '국도', '고속도로', '철도'][lk]}) 또는 재정 위기 때 도와준 쇠퇴 도시`};
  return {ok: true, kind: friendly ? '우호적 통합' : '흡수 통합'}; }
export function unionYes(S, r, promises){ const ours = clamp(45 + (S.approval - 50) * .5 + (promises || 0) * 3, 5, 95), theirs = clamp(30 + (r.friend - 50) * .6 + ((S.attract || 50) - r.attr) * .6 + (promises || 0) * 5 + (r.helped ? 8 : 0), 5, 95); return {ours: Math.round(ours), theirs: Math.round(theirs)}; }
export function unionStart(S, rid, promises){ const r = S.rivals.find(x => x.id === rid); const ck = unionCheck(S, r); if (!ck.ok) return ck; if (S.union) return {ok: false, why: '이미 통합 논의 중'}; S.union = {rid, start: S.day, vote: S.day + 180, promises: promises || 0}; news(S, `${cityName(S)}·${r.name} 통합 논의 시작… 6개월 뒤 주민투표`); log(S, `${r.name}와 통합 논의 시작(${ck.kind})`, 'big'); return {ok: true}; }
function unionDaily(S){ const u = S.union; if (!u || S.day < u.vote) return; const r = S.rivals.find(x => x.id === u.rid); S.union = null; if (!r) return; const y = unionYes(S, r, u.promises), ours = y.ours + R(S, -6, 6), theirs = y.theirs + R(S, -6, 6);
  if (ours < 50 || theirs < 50) { news(S, `${r.name} 통합 주민투표 부결(우리 ${Math.round(ours)}%, ${r.name} ${Math.round(theirs)}%)`); friendDelta(S, r, -6, '통합 무산'); card(S, {type: 'info', title: '통합 주민투표 부결', text: `찬성률: ${cityName(S)} ${Math.round(ours)}%, ${r.name} ${Math.round(theirs)}%. 둘 다 50%를 넘어야 합니다.`}); return; }
  // 통합 실행: 그 방향으로 시 경계를 넓히고 새 땅을 조성·구획·구역 지정, 인구·빚 인수
  const b = S.bounds, add = 24, dir = r.dir; const nb = {...b}; if (dir === '동') nb.x1 = Math.min(N - 2, b.x1 + add); if (dir === '서') nb.x0 = Math.max(1, b.x0 - add); if (dir === '남') nb.y1 = Math.min(N - 2, b.y1 + add); if (dir === '북') nb.y0 = Math.max(1, b.y0 - add); S.bounds = nb;
  const cells = []; for (let y = nb.y0; y <= nb.y1; y++) for (let x = nb.x0; x <= nb.x1; x++) { if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) continue; const i = IDX(x, y); if (S.t[i] === T.RIVER || S.t[i] === T.SEA || S.t[i] === T.MOUNT) continue; S.t[i] = T.PREP; cells.push([x, y]); }
  const g = gridRoads(S, 20000); buildRoads(S, g.cells, 2); for (const [x, y] of cells) { const i = IDX(x, y); if (!S.road[i] && !S.occ[i]) S.zone[i] = (x * 7 + y * 3) % 10 < 7 ? 1 : (x + y) % 10 < 8 ? 2 : 3; }
  let want = Math.round(r.pop * .3); for (const [x, y] of cells) { if (want <= 0) break; const i = IDX(x, y); if (S.occ[i] || S.road[i] || !S.zone[i]) continue; if (!(S.road[IDX(x + 1, y)] || S.road[IDX(x - 1, y)] || S.road[IDX(x, y + 1)] || S.road[IDX(x, y - 1)])) continue; const z = S.zone[i], dens = rng(S) < .4 ? 2 : 1; const bl = addGrow(S, x, y, z, dens, true); bl.age = RI(S, 3000, 9000); if (z === 1) { bl.pop = Math.round(capOf(bl).homes * .85); want -= bl.pop; } }
  S.pop += Math.round(r.pop * .3) - Math.max(0, want);
  S.debt += r.debt; S.rivals = S.rivals.filter(x => x !== r);
  const far = {id: dir + '2', dir, name: pick(S, ['새솔시', '가람시', '누리시', '한별시']), type: pick(S, ['growth', 'edu', 'tour', 'bed']), mayor: {name: randName(S), portrait: randPortrait(S, 'f')[0]}, pop: Math.round(S.pop * .6), jobs: Math.round(S.pop * .35), lv: {ind: .4, road: .4, edu: .4, com: .4, house: .4}, money: 80, debt: 0, friend: 50, why: [], corps: [], elect: S.day + 900, hist: [], attr: 50, ages: {y: .27, f: .45, o: .28}};
  S.rivals.push(far); S.mayor.achievements.push(`${r.name} 통합`); news(S, `${cityName(S)}·${r.name} 통합시 출범! 새 이웃 ${far.name} 등장`); log(S, `${r.name}와 통합(경계 확장, 빚 ${fmtMoney(r.debt)} 인수)`, 'big'); delta(S, 'approval', 4); S.dirtyCov = true; S.ver++;
  card(S, {type: 'info', title: '통합시 출범', text: `${r.name}와 통합했습니다. ${dir}쪽으로 시 경계가 넓어지고 새 땅에 구획도로와 구역이 깔렸습니다. ${r.name} 주민 일부가 바로 편입되고, 빚 ${fmtMoney(r.debt)}을 인수했습니다. 더 멀리 있던 ${far.name}가 새 이웃이 됩니다.`, pause: true}); }


// ---------- 국가사업·국제행사: 공모 → 유치전 → 발표 → 준비(국비 절반) → 개최 → 사후 활용 ----------
export const NATL = {
  innov: {name: '혁신도시(공공기관 이전)', stage: 5, kind: 'jobs', prep: 2, jobs: 12000, need: [['빈 조성지 150칸', S => countPrepFree(S) >= 150], ['고속도로 IC', S => countFac(S, 'ic') > 0], ['고등학교', S => countFac(S, 'high') > 0]], gift: '공공기관 일자리 1.2만, 가족 유입'},
  natind: {name: '국가산업단지 지정', stage: 5, kind: 'ind', prep: 2, need: [['산업 구역 빈 칸 120', S => zoneFree(S, 3) >= 120], ['변전소 2곳', S => countFac(S, 'power') >= 2], ['고속도로 IC', S => countFac(S, 'ic') > 0]], gift: '5년간 대기업 유치 확률 크게 ↑, 산업 수요 ↑(공해 관리 숙제)'},
  sports: {name: '전국체전', stage: 6, kind: 'event', prep: 3, vis: 250000, days: 7, need: [['체육센터 또는 돔구장', S => countFac(S, 'sports|dome') > 0], ['숙박(상업 일자리 5천)', S => (S.comJobs || 0) >= 5000], ['종합병원', S => countFac(S, 'hospital|unihosp') > 0]], gift: '체육 시설, 1주일 방문객', legacy: [['시민 체육시설로 개방', '시민 신뢰 +, 가족 매력 +'], ['프로구단 훈련장으로 임대', '연 임대 수입']]},
  garden: {name: '국제정원박람회', stage: 6, kind: 'event', prep: 3, vis: 400000, days: 30, need: [['호수공원', S => countFac(S, 'park3') > 0], ['강·바다', S => S.terrain === 'river' || S.terrain === 'coast'], ['지하철 또는 버스터미널', S => countFac(S, 'subway|terminal') > 0]], gift: '국가정원(영구 관광지)', legacy: [['국가정원 지정', '방문객이 영구히 늘어남, 유지비'], ['일반 공원으로 축소', '유지비 적음']]},
  asian: {name: '아시안게임', stage: 7, kind: 'event', prep: 4, vis: 1500000, days: 16, need: [['돔구장', S => countFac(S, 'dome') > 0], ['공항', S => countFac(S, 'airport') > 0], ['선수촌(아파트 단지)', S => countFac(S, 'apt') > 0]], gift: '국제 인지도, 선수촌', legacy: [['선수촌 → 임대주택', '청년·가족 주거 +'], ['경기장 → 프로구단 홈', '구단 수입 +'], ['그대로 둔다', '흰 코끼리: 유지비만 나감']]},
  expo: {name: '세계박람회(엑스포)', stage: 8, kind: 'event', prep: 5, vis: 6000000, days: 90, need: [['국제공항', S => countFac(S, 'intlairport') > 0], ['컨벤션센터', S => countFac(S, 'convention') > 0], ['숙박(상업 일자리 3만)', S => (S.comJobs || 0) >= 30000]], gift: '특별시 인지도, 엑스포 부지', legacy: [['부지 → 업무지구', '일자리 +'], ['기념 공원', '관광 +'], ['그대로 둔다', '흰 코끼리']]}
};
export function natlScore(S, id, camp){ const d = NATL[id], met = d.need.filter(([, f]) => f(S)).length / d.need.length; return Math.round(met * 50 + [0, 8, 16][camp || 0] + (S.gov.rel - 50) * .3 + (S.approval - 50) * .2 + (S.natlBonus?.[id] || 0)); }
function natlMonthly(S){ const n = S.natl; const now = dateOf(S);
  if (!n) { if (S.day - (S.natlLast || 0) < 3 * 365 || S.stage < 5) return; const ok = Object.keys(NATL).filter(k => NATL[k].stage <= S.stage && !(S.natlDone || []).includes(k)); if (!ok.length || rng(S) > .08) return; const id = pick(S, ok); S.natl = {id, phase: 'call', until: S.day + 60}; S.natlLast = S.day; news(S, `정부, ${NATL[id].name} 후보지 공모… ${cityName(S)}도 자격 검토`); card(S, {type: 'natlcall', nid: id, pause: true}); return; }
  const d = NATL[n.id];
  if (n.phase === 'call' && S.day > n.until) { S.natl = null; log(S, `${d.name} 공모 신청 안 함`); return; }
  if (n.phase === 'bid' && S.day >= n.until) { const us = natlScore(S, n.id, n.camp); const rivals = (S.rivals || []).filter(r => !r.metro).slice(0, 3).map(r => ({name: r.name, sc: Math.round(40 + (r.stage || 3) * 4 + R(S, -8, 12))})); const best = Math.max(...rivals.map(r => r.sc), 0); const win = us >= best;
    n.board = [{name: cityName(S), sc: us}, ...rivals].sort((a, b) => b.sc - a.sc); card(S, {type: 'natlres', nid: n.id, win, board: n.board});
    if (win) { n.phase = 'prep'; n.until = S.day + d.prep * 365; const grant = 50 + S.stage * 40; earn(S, grant, 'grant'); news(S, `${cityName(S)}, ${d.name} 유치 확정!`); log(S, `${d.name} 유치(국비 ${fmtMoney(grant)})`, 'big'); delta(S, 'approval', 4); }
    else { (S.natlBonus = S.natlBonus || {})[n.id] = (S.natlBonus[n.id] || 0) + 10; news(S, `${d.name}, ${n.board[0].name}로… ${cityName(S)} 고배`); log(S, `${d.name} 유치 실패(다음 공모 가산점 +10)`, 'bad'); delta(S, 'approval', -2); S.natl = null; }
    return; }
  if (n.phase === 'prep') { const miss = d.need.filter(([, f]) => !f(S)).map(([t]) => t); n.miss = miss;
    if (S.day >= n.until) { if (miss.length) { if (!n.late) { n.late = true; n.until = S.day + 180; news(S, `${d.name} 준비 차질… 정부 "반년 안에 못 맞추면 취소"`); delta(S, 'approval', -3); return; } news(S, `${d.name} 취소… 준비 부족`); log(S, `${d.name} 준비 실패로 취소`, 'bad'); delta(S, 'approval', -8); delta(S, 'trust', -5); S.natl = null; return; }
      if (d.kind === 'jobs') { S.firms.big.push({id: 'gov_' + n.id, name: '이전 공공기관', bid: null, jobs: d.jobs, since: S.day, deal: false, taxBreak: 0, hq: false}); S.bonusAttr = S.bonusAttr || {y: 0, f: 0, o: 0}; S.bonusAttr.f = Math.min(10, S.bonusAttr.f + 3); natlFinish(S, n, `공공기관이 옮겨 와 일자리 ${d.jobs.toLocaleString()}개가 생겼습니다.`); return; }
      if (d.kind === 'ind') { S.evCorp = S.day + 5 * 365; S.demand[3] = Math.min(100, S.demand[3] + 40); natlFinish(S, n, '국가산단으로 지정돼 5년간 대기업 유치 제안이 잦아집니다. 공해 관리가 숙제입니다.'); return; }
      n.phase = 'host'; n.until = S.day + d.days; news(S, `${d.name} 개막! 전국·해외 방문객 몰려`); log(S, `${d.name} 개막`, 'big'); S.ver++; }
    return; }
  if (n.phase === 'host' && S.day >= n.until) { const vis = Math.round(d.vis * clamp(S.conn, .5, 1.5) * R(S, .85, 1.1)), money = vis * 3e-4 * .5; earn(S, money, 'event'); delta(S, 'approval', 5); (S.evBuzz = S.evBuzz || []).push({until: S.day + 730, a: {y: 3, f: 2}}); n.vis = vis; n.money = money;
    (S.evGlow = S.evGlow || []).push({x: (S.bounds.x0 + S.bounds.x1) >> 1, y: (S.bounds.y0 + S.bounds.y1) >> 1, r: 30, until: S.day + 365, amt: 6});
    n.phase = 'legacy'; card(S, {type: 'natllegacy', nid: n.id, vis, money, pause: true}); news(S, `${d.name} 폐막, 방문객 ${fmtPop(vis)}명`); }
}
function natlFinish(S, n, text){ (S.natlDone = S.natlDone || []).push(n.id); S.mayor.achievements.push(NATL[n.id].name); card(S, {type: 'info', title: `${NATL[n.id].name} 완료`, text, pause: true}); log(S, `${NATL[n.id].name} 완료`, 'big'); S.natl = null; }
export function natlApply(S, camp){ const n = S.natl; if (!n || n.phase !== 'call') return {ok: false}; const cost = [0, 10, 30][camp] * (1 + S.stage * .2); if (cost > S.money) return {ok: false, why: '예산 부족'}; spend(S, cost, 'build'); n.phase = 'bid'; n.camp = camp; n.until = S.day + RI(S, 180, 360); news(S, `${cityName(S)}, ${NATL[n.id].name} 유치 신청`); log(S, `${NATL[n.id].name} 유치 신청(유치 활동 ${fmtMoney(cost)})`); return {ok: true}; }
export function natlLegacy(S, ch){ const n = S.natl; if (!n || n.phase !== 'legacy') return; const d = NATL[n.id], opt = d.legacy?.[ch]?.[0] || '';
  if (/그대로/.test(opt)) { S.whiteElephant = (S.whiteElephant || 0) + 2 + S.stage; news(S, `${d.name} 시설, 쓰임 없이 유지비만… "흰 코끼리"`); }
  else if (/체육시설/.test(opt)) { delta(S, 'trust', 4); S.bonusAttr = S.bonusAttr || {y: 0, f: 0, o: 0}; S.bonusAttr.f = Math.min(10, S.bonusAttr.f + 2); }
  else if (/훈련장|프로구단/.test(opt)) { S.natlRent = (S.natlRent || 0) + 1 + S.stage * .3; }
  else if (/국가정원|기념 공원/.test(opt)) { S.natlVisit = (S.natlVisit || 0) + (/국가정원/.test(opt) ? 20000 : 12000); S.whiteElephant = (S.whiteElephant || 0) + 1; }
  else if (/임대주택/.test(opt)) { S.demand[1] = Math.min(100, S.demand[1] + 30); S.bonusAttr = S.bonusAttr || {y: 0, f: 0, o: 0}; S.bonusAttr.y = Math.min(10, S.bonusAttr.y + 3); }
  else if (/업무지구/.test(opt)) { S.firms.big.push({id: 'expo_biz', name: '엑스포 업무지구', bid: null, jobs: 20000, since: S.day, deal: false, taxBreak: 0, hq: false}); }
  else if (/축소/.test(opt)) {}
  log(S, `${d.name} 사후 활용: ${opt}`); natlFinish(S, n, `방문객 ${fmtPop(n.vis)}명, 지역 경제 효과 ${fmtMoney(n.money)}. 사후 활용: ${opt}.`); }


// ---------- 관광 코스: 랜드마크·시장·공원을 이어 관광객이 돌며 돈을 씀 ----------
const TOUR_OK = b => b && b.kind === 'fac' && b.done !== undefined && (FAC[b.fac].visit || ['market', 'park2', 'park3', 'library', 'sports', 'fountain', 'cable', 'arts', 'theme', 'museum', 'dome', 'convention', 'tower', 'dept', 'mall'].includes(b.fac));
export const tourOk = TOUR_OK;
export function tourSet(S, ids){ S.tour = ids.filter(id => TOUR_OK(S.blds[id])).slice(0, 5); S.ver++; log(S, `관광 코스 ${S.tour.length}곳: ${S.tour.map(id => FAC[S.blds[id].fac].name).join(' → ')}`); }
export function tourInfo(S){ const st = (S.tour || []).map(id => S.blds[id]).filter(TOUR_OK); if (st.length < 2) return {n: st.length, q: 0, stay: 0, why: '두 곳 이상 이어야 관광 코스가 됩니다'};
  let dist = 0; for (let k = 1; k < st.length; k++) dist += Math.hypot(st[k].x - st[k - 1].x, st[k].y - st[k - 1].y); const avg = dist / (st.length - 1);
  const tr = st.reduce((a, b) => a + (S.cov.transit?.[IDX(b.x, b.y)] || 0), 0) / st.length, land = st.filter(b => FAC[b.fac].cat === '랜드마크').length;
  const q = clamp((.3 + st.length * .14 + land * .1) * (avg > 30 ? .6 : avg > 18 ? .85 : 1) * (.7 + tr * .5), 0, 1.5);
  const hotel = (S.comJobs || 0) > 4000 || countFac(S, 'convention') ? 1 : .5; const why = []; if (avg > 18) why.push('코스 사이가 멂'); if (tr < .3) why.push('대중교통이 약함'); if (hotel < 1) why.push('숙박이 부족해 당일치기');
  return {n: st.length, q, stay: hotel, avg, why}; }
export function tourBoost(S){ const t = S.tour?.length >= 2 ? tourInfo(S) : null; return t ? t.q * .25 * t.stay : 0; }
function tourMonthly(S){ const t = S.tour?.length >= 2 ? tourInfo(S) : null; if (!t) return; earn(S, (S.visitors || 0) * 2.2e-5 * t.q * (t.stay > .5 ? 1.6 : 1) * S.tax.com, 'event'); }
// ---------- 노화·재개발·도시재생 ----------
export const OLD_AGE = 25 * 365;
export function areaInfo(S, cells){ let n = 0, old = 0, pop = 0, lv = 0, res = 0; const ids = new Set();
  for (const [x, y] of cells) { if (!inB(S, x, y)) continue; const o = S.occ[IDX(x, y)]; if (!o || ids.has(o)) continue; const b = S.blds[o]; if (b.kind !== 'grow' || b.prog < 1) continue; ids.add(o); n++; if (b.age >= OLD_AGE) old++; if (b.zone === 1) { pop += b.pop || 0; res++; } lv += S.lv[IDX(b.x, b.y)]; }
  const oldR = n ? old / n : 0, lvA = n ? lv / n : 0; const after = Math.min(100, lvA + 25 + (S.stage - 3) * 4); const consent = Math.round(clamp(35 + oldR * 45 + (after - lvA) * .4 - (S.renewHot || 0) * 5, 10, 95));
  return {n, old, oldR, pop, res, lv: lvA, after, consent, ids: [...ids]}; }
export function renewStart(S, cells, mode, o = {}){ const a = areaInfo(S, cells); if (a.n < 6) return {ok: false, why: '건물이 6채 이상인 동네를 골라 주세요'}; if ((S.renews || []).some(r => r.status !== 'done' && r.cells.some(([x, y]) => cells.some(([x2, y2]) => x === x2 && y === y2)))) return {ok: false, why: '이미 사업 중인 구역과 겹칩니다'};
  if (mode === 'regen' && (S.renews || []).some(r => r.mode === 'regen' && S.day - r.day < 4 * 365 && r.cells.some(([x, y]) => cells.some(([x2, y2]) => x === x2 && y === y2)))) return {ok: false, why: '4년 안에 도시재생을 한 동네와 겹칩니다'};
  if (mode === 'regen') { const cost = 2 + a.n * .15; if (cost > S.money) return {ok: false, why: '예산 부족'}; spend(S, cost, 'build'); (S.renews = S.renews || []).push({id: S.nextId++, mode, cells, status: 'done', day: S.day, dong: dongOf(S, cells[0][0], cells[0][1]) + '동'}); for (const id of a.ids) { const b = S.blds[id]; if (b) b.age = Math.max(0, b.age - 8 * 365); } (S.evGlow = S.evGlow || []).push({x: cells[0][0], y: cells[0][1], r: 6, until: S.day + 1460, amt: 5}); (S.evBuzz = S.evBuzz || []).push({until: S.day + 1095, a: {y: 2}}); log(S, `${dongOf(S, cells[0][0], cells[0][1])}동 도시재생(벽화·카페거리·청년창업 공간, ${fmtMoney(cost)})`); news(S, `${dongOf(S, cells[0][0], cells[0][1])}동 골목, 도시재생으로 새 단장`); S.ver++; return {ok: true}; }
  if (a.consent + (o.brief ? 10 : 0) < 75) return {ok: false, why: `주민 동의율 ${a.consent + (o.brief ? 10 : 0)}%로 조합 설립 기준(75%)에 못 미칩니다. 설명회를 열거나 더 낡은 동네를 고르세요`};
  const cost = (o.brief ? 1 + a.n * .05 : 0) + a.n * .3 * (1 + (o.rent || 0) * 2); if (cost > S.money) return {ok: false, why: '예산 부족(시 부담분)'}; spend(S, cost, 'build');
  const r = {id: S.nextId++, mode: 'renew', cells: cells.filter(([x, y]) => inB(S, x, y)), status: 'move', day: S.day, until: S.day + 365, done: S.day + (2 + (o.far ? 1 : 0)) * 365 + 365, rent: o.rent || 0, far: !!o.far, n: a.n, pop: a.pop, dong: dongOf(S, cells[0][0], cells[0][1]) + '동'};
  (S.renews = S.renews || []).push(r); S.renewHot = (S.renewHot || 0) + 1; log(S, `${r.dong} 재개발 조합 설립(동의율 ${a.consent + (o.brief ? 10 : 0)}%, 임대 ${Math.round(r.rent * 100)}%, 용적률 ${r.far ? '높음' : '보통'})`, 'big'); news(S, `${r.dong} 재개발 확정… 1년간 이주·철거`); return {ok: true, r}; }
function renewMonthly(S){ for (const r of S.renews || []) { if (r.mode !== 'renew' || r.status === 'done') continue;
    if (r.status === 'move' && S.day >= r.until) { // 이주·철거: 건물을 비우고 공사장으로
      let n = 0; for (const [x, y] of r.cells) { const o = S.occ[IDX(x, y)]; if (o && S.blds[o]?.kind === 'grow') { removeBld(S, o); n++; } if (!S.road[IDX(x, y)]) { S.zone[IDX(x, y)] = 0; (S.renewLock = S.renewLock || {})[IDX(x, y)] = r.id; } } r.status = 'build'; S.dirtyCov = true; S.ver++; news(S, `${r.done && r.dong} 철거 끝, 새 단지 공사 시작… 주변 전셋값 들썩`);
      if (!S.inbox.some(c => c.type === 'complaint' && c.k === 'rent')) card(S, {type: 'complaint', k: 'rent', dong: r.dong, text: '재개발 이주 수요로 주변 전셋값이 올랐어요', opts: [['임대주택 긴급 공급(10억)', 'pay:10'], ['보류', 'hold']]}); }
    if (r.status === 'build' && S.day >= r.done) { r.status = 'done'; let n = 0; for (const [x, y] of r.cells) { const i = IDX(x, y); if (S.renewLock?.[i] === r.id) delete S.renewLock[i]; if (S.road[i] || S.occ[i]) continue; S.zone[i] = 1; if (S.road[IDX(x + 1, y)] || S.road[IDX(x - 1, y)] || S.road[IDX(x, y + 1)] || S.road[IDX(x, y - 1)]) { const bl = addGrow(S, x, y, 1, r.far ? 3 : 2, false); bl.renew = true; n++; } }
      if (r.rent) { S.bonusAttr = S.bonusAttr || {y: 0, f: 0, o: 0}; S.bonusAttr.y = Math.min(10, S.bonusAttr.y + r.rent * 8); } S.dirtyCov = true; S.ver++; log(S, `${r.dong} 재개발 입주 시작(새 동 ${n}채)`, 'good'); news(S, `${r.dong} 새 단지 입주… 청년·가족 몰려`); delta(S, 'approval', 2); } } }


// ---------- 엔딩: 결과 리포트·주민 롤링페이퍼 ----------
export function endingData(S){ const now = dateOf(S), yrs = Math.round((S.day) / 365), sv = S.svc || {}, appr = Math.round(S.approval), trust = Math.round(S.traits.trust);
  const score = appr * .5 + trust * .3 + S.traits.integ * .2 - S.mayors.reduce((a, m) => a + m.scandals.length, 0) * 1.5;
  const verdict = score >= 72 ? ['주민들은 당신을 사랑했습니다', '떠나는 날 시청 앞에 꽃다발이 쌓였습니다.'] : score >= 58 ? ['주민들은 당신을 좋아했습니다', '“그래도 그 시장 때가 좋았지” 하는 말이 오래 남을 겁니다.'] : score >= 45 ? ['주민들은 고마워했지만 아쉬움도 남았습니다', '잘한 일도, 못다 한 일도 함께 기억될 겁니다.'] : ['주민들의 평가는 엇갈렸습니다', '도시는 컸지만, 마음까지 얻지는 못했습니다.'];
  const pick2 = (good, bad, cond) => cond ? good : bad, notes = [];
  notes.push({who: '초등학생 지우(9살)', col: '#fff3b0', text: pick2('시장님 덕분에 학교가 집 앞으로 왔어요! 이제 비 오는 날도 안 젖어요. 고맙습니다 ♡', '학교가 너무 멀어서 아침마다 버스를 두 번 타요. 그래도 우리 동네 좋아요!', (sv.school || 0) >= .5)});
  notes.push({who: '노부부 김순자·박만복', col: '#ffd6e0', text: pick2('병원이 가까워져서 영감 무릎 치료를 꾸준히 받았어요. 공원 산책길도 고마웠습니다. 건강하세요.', '병원 가는 길이 멀어 고생은 했지만, 그래도 손주들이 이 도시에 자리 잡아 다행이에요.', (sv.health || 0) >= .5)});
  notes.push({who: '청년 직장인 이서준', col: '#cdeffd', text: pick2(`일자리 찾아 서울 갈 줄 알았는데, 여기서 취직했어요. ${S.rep.includes('일자리 도시') ? '이제 옆 도시에서 우리 도시로 출근하더라고요!' : '월급날마다 시장님 생각해요(진짜로).'}`, '출근하려면 옆 도시까지 가야 해서 아쉬웠어요. 다음 시장님은 일자리 좀 부탁드려요!', (S.emp || 0) >= .92)});
  const evN = (S.evHist || []).length; notes.push({who: '전통시장 상인 정말순', col: '#d7f5d1', text: pick2(`축제 열릴 때마다 손님이 바글바글했어요. ${evN}번이나 열어 주셨죠. 떡 한 판 보내 드립니다!`, '장사가 조금 더 잘되게 축제라도 한번 열어 주시지… 그래도 고생 많으셨어요.', evN >= 3)});
  notes.push({who: '버스 기사 최기동', col: '#e6dcff', text: pick2('노선 짜 주신 덕에 학생, 어르신들 태우는 보람이 있었습니다. 안전 운행 계속할게요.', '길이 자주 막혀서 손님들이 늦는다고 혼났어요. 그래도 수고하셨습니다.', (sv.transit || 0) >= .4)});
  if (S.team) { const w = S.team.hist.filter(h => h.rank === 1).length; notes.push({who: `${S.team.name} 응원단장`, col: '#ffe0c2', text: w ? `우승 ${w}번! 카퍼레이드 때 시장님 손 흔들던 거 아직도 기억나요. 영원한 ${S.team.name} 팬으로!` : '우승은 못 했지만 돔구장에서 함께 외친 응원가는 평생 못 잊어요.'}); }
  const fr = (S.rivals || []).filter(r => !r.metro).sort((a, b) => b.friend - a.friend)[0]; if (fr) notes.push({who: `${fr.name} ${fr.mayor.name} 시장`, col: '#f0f0f0', text: fr.friend >= 65 ? '이웃으로 함께 커 와서 든든했습니다. 서로 도우며 경쟁한 시간이 즐거웠어요.' : fr.friend < 35 ? '솔직히 많이 부딪혔지요. 그래도 덕분에 우리도 더 열심히 했습니다.' : '좋은 경쟁자였습니다. 수고 많으셨습니다.'});
  if ((S.gus || []).some(g => g.head)) { const g = S.gus.find(x => x.head); notes.push({who: `${g.name}청장 ${g.head.name}`, col: '#fff3b0', text: '구를 맡겨 주셔서 감사했습니다. 구민들과 함께 만든 시간이 자랑스럽습니다.'}); }
  if (S.mayors.some(m => m.scandals.length)) notes.push({who: '익명의 시민', col: '#eeeeee', text: '좋은 일도 많았지만, 신문에 났던 그 일은 아직 좀 서운해요. 다음엔 더 깨끗하게!'});
  const stats = [['시정 기간', `${yrs}년 (${S.startYear}~${now.y})`], ['도시', `${cityName(S)} · ${STAGES[S.stage - 1].name}`], ['인구', fmtPop(S.pop) + '명'], ['일자리', fmtPop(S.jobs)], ['지지율', appr + '%'], ['시민 신뢰', trust], ['청렴도', Math.round(S.traits.integ)], ['역대 시장', S.mayors.length + 1 + '명'], ['열린 행사', (S.evHist || []).length + '번'], ['국가사업', (S.natlDone || []).map(k => NATL[k].name).join(', ') || '없음'], ['대기업', S.firms.big.length + '곳'], ['구', (S.gus || []).length + '개']];
  const rank = [{name: cityName(S), pop: S.pop}, ...(S.rivals || []).filter(r => !r.metro)].sort((a, b) => b.pop - a.pop).findIndex(x => x.name === cityName(S)) + 1;
  stats.push(['지역 순위', `${rank}위 / ${(S.rivals || []).filter(r => !r.metro).length + 1}개 도시`]);
  return {verdict, notes, stats, ach: [...new Set(S.mayors.flatMap(m => m.achievements || []).concat(S.mayor.achievements || []))].slice(-10)}; }
function endingCheck(S){ if (S.endShown) return; if (S.stage >= 8) { S.endShown = true; log(S, `${cityName(S)}, 특별시가 되다 — 엔딩`, 'big'); card(S, {type: 'ending', pause: true}); } }

// ---------- 결과의 씨앗 ----------
function seedsCheck(S, offline){
  if (offline) return; // 위기는 방치 중에 터지지 않음
  for (const s of S.seeds.slice()) {
    let fire = false;
    if (s.type === 'defect' && s.from) { const yrs = (S.day - s.from) / 365; if (yrs > .5 && yrs < 5.5) { const q = S.blds[s.bld]?.q || 3; const base = q <= 1 ? .3 : q === 2 ? .15 : q === 3 ? .05 : 0; if (rng(S) < base * s.mult / 60) fire = true; } if (yrs > 6) drop(S, s); }
    if (['bribe', 'leak', 'crony', 'relic', 'votedeal', 'loan'].includes(s.type)) { const yrs = (S.day - s.day) / 365; const p = (s.p || .1) * (1 + yrs * .3) * (1 + (S.officials.dir.fin?.integ || 3) * .05) / 12 * (S.flags.audit ? 2 : 1) * (S.press && S.day < S.press.until ? 2.2 : 1); if (rng(S) < p) fire = true; }
    if ((s.type === 'taxcut' || s.type === 'env' || s.type === 'nimby') && S.day >= s.at) fire = true;
    if (s.type === 'retail' && S.day - s.day > 365 && rng(S) < .05) fire = true;
    if (fire) { drop(S, s); seedFire(S, s); break; }
  }
}
const drop = (S, s) => { S.seeds = S.seeds.filter(x => x !== s); };
function mayorLabel(S, no){ return no === S.mayor.no ? '현 시장' : `${no}대 시장`; }
function seedFire(S, s){
  const who = mayorLabel(S, s.mayor);
  if (s.type === 'defect') { const b = S.blds[s.bld]; if (!b) return; b.broken = S.day + 90; const cost = FAC[b.fac].cost * .3; spend(S, cost, 'disaster'); delta(S, 'approval', -10); delta(S, 'trust', -6);
    card(S, {type: 'info', title: `${FAC[b.fac].name} 부실공사 적발`, text: `보수비 ${fmtMoney(cost)}, 3개월간 폐쇄합니다.`, cause: `원인: ${s.cause} (${who})`, pause: true}); news(S, `${FAC[b.fac].name} 부실시공 드러나… 원인은 ${s.cause}`); log(S, `${FAC[b.fac].name} 부실공사 적발(${s.cause})`, 'bad'); recordScandal(S, s, `${FAC[b.fac].name} 부실공사`); S.dirtyCov = true; }
  if (['bribe', 'leak', 'crony', 'relic', 'votedeal', 'loan'].includes(s.type)) {
    const label = {bribe: '뒷돈 수수', leak: '개발정보 유출', crony: '측근 수의계약', relic: '유물 은폐', votedeal: '시의원 표 거래', loan: '브로커 급전'}[s.type];
    if (s.mayor === S.mayor.no) { card(S, {type: 'scandal', stage: 0, label, cause: s.cause, amount: s.amount || 0, pause: true}); delta(S, 'approval', -12); news(S, `[단독] ${cityName(S)} 시장 ${label} 의혹… ${s.cause}`); }
    else { delta(S, 'trust', -4); news(S, `${s.mayor}대 시장 재임 중 ${label} 드러나… ${s.cause}`); log(S, `전임(${s.mayor}대) 비리 드러남: ${s.cause}`, 'bad'); const m = S.mayors.find(x => x.no === s.mayor); if (m) { m.scandals.push(label + ' — ' + s.cause); m.legacy -= 15; } }
    if (s.type === 'leak') { spend(S, 5 + S.stage * 5, 'disaster'); }
    if (s.type === 'crony') { S.flags.cronyUntil = S.day + 2 * 365; }
  }
  if (s.type === 'taxcut') { S.flags.roadCut = true; delta(S, 'fiscal', -8); card(S, {type: 'info', title: '세수 구멍으로 도로 보수 밀림', text: '포트홀과 교통사고가 늘고 있습니다. 재정 화면에서 도로 보수 예산을 복구하세요.', cause: `원인: ${s.cause} (${who})`}); log(S, `도로 보수 예산 부족(${s.cause})`, 'bad'); }
  if (s.type === 'env') { S.flags.envPollution = true; spend(S, 10 + S.stage * 5, 'disaster'); delta(S, 'approval', -6); card(S, {type: 'info', title: '하천 오염', text: '하천이 오염돼 주거·관광 매력이 떨어지고 정화 비용이 청구됐습니다.', cause: `원인: ${s.cause} (${who})`, pause: true}); news(S, `하천 오염… ${s.cause}의 대가`); log(S, `하천 오염(${s.cause})`, 'bad'); setTimeout0(() => { }); }
  if (s.type === 'nimby') { S.flags.slum = (S.flags.slum || 0) + 1; delta(S, 'trust', -5); card(S, {type: 'info', title: '혐오시설 주변 슬럼화', text: '혐오시설이 몰린 동네의 지가가 떨어지고 범죄가 늘었습니다.', cause: `원인: ${s.cause} (${who})`}); }
  if (s.type === 'retail') { delta(S, 'approval', -4); card(S, {type: 'info', title: '전통시장 몰락', text: '대형마트 면세 특혜로 구도심 상권이 비어 갑니다. 세수에도 구멍이 났습니다.', cause: `원인: ${s.cause} (${who})`}); for (const b of Object.values(S.blds)) if (b.kind === 'grow' && b.zone === 2 && b.dens === 1 && rng(S) < .3) { b.aband = 1; } S.ver++; }
}
const setTimeout0 = () => {};
function recordScandal(S, s, label){ const m = s.mayor === S.mayor.no ? S.mayor : S.mayors.find(x => x.no === s.mayor); if (m) { m.scandals.push(label); m.legacy -= 8; } }
function scandalChoice(S, c, choice){
  // 사건 체인: 의혹 보도 → (정면 돌파 / 측근 꼬리 자르기 / 사과와 환수)
  if (c.stage === 0) {
    if (choice === 0) { delta(S, 'approval', -8); if (rng(S) < .55) { card(S, {type: 'scandal', stage: 1, label: c.label, cause: c.cause, pause: true}); news(S, `검찰, ${S.mayor.name} 시장 수사 착수`); } else { news(S, `${S.mayor.name} 시장 의혹, 증거 불충분으로 일단락`); delta(S, 'integ', -3); } }
    if (choice === 1) { const o = S.officials; const victim = o.vice || Object.values(o.dir).find(Boolean); if (victim) { victim.fired = true; if (o.vice === victim) o.vice = null; else for (const k in o.dir) if (o.dir[k] === victim) o.dir[k] = null; } delta(S, 'trust', -10); delta(S, 'integ', -5); if (rng(S) < .5) card(S, {type: 'scandal', stage: 1, label: c.label, cause: c.cause, pause: true}); else news(S, `측근 경질로 ${c.label} 의혹 수습`); }
    if (choice === 2) { delta(S, 'approval', -6); delta(S, 'integ', 6); S.money += S.slush; S.slush = 0; if (rng(S) < .2) card(S, {type: 'scandal', stage: 1, label: c.label, cause: c.cause, pause: true}); else { news(S, `${S.mayor.name} 시장 대국민 사과, 비자금 전액 환수`); S.mayor.scandals.push(c.label + '(사과·환수)'); } }
    log(S, `${c.label} 의혹 대응: ${['정면 돌파', '측근 꼬리 자르기', '사과와 환수'][choice]}`);
    return;
  }
  if (c.stage === 1) { // 수사: 협조 / 버티기
    const p = choice === 0 ? .55 : .7;
    if (rng(S) < p) { S.mayor.scandals.push(c.label + ' — 구속'); arrest(S, c); } else { news(S, `${S.mayor.name} 시장 무혐의 처분`); delta(S, 'approval', 4); S.mayor.scandals.push(c.label + '(무혐의)'); }
  }
}
function arrest(S, c){ news(S, `${S.mayor.name} 시장 구속… ${c.cause}`); log(S, `${S.mayor.name} 시장 구속(${c.cause})`, 'bad'); endMayor(S, '비리로 구속', true); }

// ---------- 인사 ----------
export function candidates(S, role){
  const out = [];
  const leans = ['성장파', '복지파', '긴축파'];
  for (let k = 0; k < 3; k++) {
    const g = rng(S) < .45 ? 'f' : 'm', p = randPortrait(S, g);
    let ability = RI(S, 1, 5), integ = RI(S, 1, 5), loyal = RI(S, 1, 5), ties = null, tieLabel = '없음';
    if (k === 0) { ability = RI(S, 4, 5); integ = RI(S, 3, 5); loyal = RI(S, 1, 3); }
    if (k === 1) { loyal = 5; ability = RI(S, 2, 3); integ = RI(S, 1, 3); tieLabel = '시장 측근'; ties = 'mayor'; }
    if (k === 2) { const co = pick(S, COMPANIES.filter(c => !c.civil || true)); ties = co.id; tieLabel = `${co.name} 출신`; ability = RI(S, 3, 4); integ = RI(S, 1, 3); }
    out.push({name: randName(S), gender: g, portrait: p[0], ability, integ, loyal, lean: pick(S, leans), ties, tieLabel, role, salary: Math.round((.04 + ability * .025 + integ * .01) * 1000) / 1000});
  }
  return out;
}
function onCityHall(S){ card(S, {type: 'appoint', role: 'vice', cands: candidates(S, 'vice'), pause: true}); if (!S.mayor.achievements.includes('정식 시청 준공')) S.mayor.achievements.push('정식 시청 준공'); }
function assignDong(S, b){ const d = dongOf(S, b.x, b.y); const c = candidates(S, 'dong')[RI(S, 0, 2)]; S.officials.dong[d] = c; log(S, `${d}동장 ${c.name} 배치(부시장)`); }
function guSlot(S, b){ const g = guAt(S, b.x, b.y); if (g) { if (!g.hall) { g.hall = b.id; news(S, `${g.name} 출범, 구청 문 열어`); log(S, `${g.name} 출범`); } guAskHead(S, g); if (!guCanHead(S)) log(S, `${g.name}청장은 대도시가 되면 뽑을 수 있습니다`); return; }
  if (guList(S).length) { log(S, '구청이 어느 구에도 속하지 않음(시 직할)'); return; } const name = ['중앙', '강변', '새들', '햇살', '솔밭'][S.officials.gu.length] + '구'; S.officials.gu.push({name, bid: b.id, head: null}); card(S, {type: 'appoint', role: 'gu:' + (S.officials.gu.length - 1), cands: candidates(S, 'gu'), pause: true}); }
export const ROLE_NAME = {vice: '부시장', plan: '도시계획국장', fin: '재정국장', traffic: '버스노선 전담 주무관', welfare: '복지국장'};
function appoint(S, c, choice){
  const p = c.cands[choice]; if (!p) return;
  if (c.role === 'vice') S.officials.vice = p; else if (c.role.startsWith('gu:')) S.officials.gu[+c.role.slice(3)].head = p; else S.officials.dir[c.role] = p;
  if (p.ties === 'mayor') { delta(S, 'integ', -2); }
  if (p.integ <= 2) S.seeds.push({type: 'officialScandal', who: p.name, role: c.role, day: S.day, mayor: S.mayor.no});
  const rn = c.role.startsWith('gu:') ? S.officials.gu[+c.role.slice(3)].name + '청장' : ROLE_NAME[c.role];
  log(S, `${rn}에 ${p.name} 임명(능력 ${p.ability}, 청렴 ${p.integ}, ${p.tieLabel})`);
  if (c.role !== 'vice' && !c.role.startsWith('gu:')) S.auto[c.role] = true;
}
export function fire(S, role){
  let p; if (role === 'vice') { p = S.officials.vice; S.officials.vice = null; } else if (role.startsWith('gu:')) { const g = S.officials.gu[+role.slice(3)]; p = g.head; g.head = null; } else { p = S.officials.dir[role]; S.officials.dir[role] = null; }
  if (!p) return; delta(S, 'trust', -1); S.flags.moraleUntil = S.day + 180; news(S, `${p.name} 전격 해임`); log(S, `${p.name} 해임`);
  card(S, {type: 'appoint', role, cands: candidates(S, role)});
}
export function openSlots(S){
  if (S.stage >= 3) for (const r of ['plan', 'fin', 'traffic', 'welfare']) if (!S.officials.dir[r] && !S.inbox.some(c => c.type === 'appoint' && c.role === r)) card(S, {type: 'appoint', role: r, cands: candidates(S, r)});
}

// ---------- 승격 ----------
export function stageChecklist(S, n = S.stage + 1){
  const st = STAGES[n - 1]; if (!st) return null;
  const items = [];
  const fp = (v, t) => v < t && fmtPop(v) === fmtPop(t) ? (v / 10000).toFixed(2).replace(/0$/, '') + '만' : fmtPop(v); // 모자라는데 반올림으로 같아 보이면 소수 둘째 자리까지
  items.push(['인구', `${fp(S.pop, st.pop)} / ${fmtPop(st.pop)}`, S.pop >= st.pop]);
  if (st.jobs) items.push(['일자리', `${fp(S.jobs, st.jobs)} / ${fmtPop(st.jobs)}`, S.jobs >= st.jobs]);
  if (st.sme) items.push(['중소기업', `${S.firms.sme} / ${st.sme}`, S.firms.sme >= st.sme]);
  if (st.mid) items.push(['중견기업', `${S.firms.mid} / ${st.mid}`, S.firms.mid >= st.mid]);
  if (st.big) items.push(['대기업', `${S.firms.big.length} / ${st.big}`, S.firms.big.length >= st.big]);
  if (st.hq) items.push(['본사', `${S.firms.hq} / ${st.hq}`, S.firms.hq >= st.hq]);
  const cnt = {}; for (const k of st.need) cnt[k] = (cnt[k] || 0) + 1;
  for (const k in cnt) { const have = k.split('|').reduce((a, f) => a + countFac(S, f), 0); const label = k.split('|').map(f => FAC[f].name).join(' 또는 '); items.push([label + (cnt[k] > 1 ? ` ${cnt[k]}곳` : ''), `${have} / ${cnt[k]}`, have >= cnt[k]]); }
  if (st.other) { const v = otherOk(S, st.other); items.push([{surplus3: '3개월 연속 흑자', approval40: '지지율 40% 이상', fiscal40: '재정자립도 40%', housing95: '주택보급률 95%', fiscal55hold: '재정자립도 55% · 인구 2년 유지', world50: '세계도시지수 50위 안'}[st.other], v[1], v[0]]); }
  return {stage: st, items, ok: items.every(i => i[2])};
}
function otherOk(S, k){
  if (k === 'surplus3') return [S.surplusRun >= 3, `${S.surplusRun}개월`];
  if (k === 'approval40') return [S.approval >= 40, `${Math.round(S.approval)}%`];
  if (k === 'fiscal40') return [S.fiscalIndep >= .4, `${Math.round(S.fiscalIndep * 100)}%`];
  if (k === 'housing95') return [S.housing >= .95, `${Math.round(S.housing * 100)}%`];
  if (k === 'fiscal55hold') return [S.fiscalIndep >= .55 && S.popHold >= 24, `${Math.round(S.fiscalIndep * 100)}% · ${S.popHold}개월`];
  if (k === 'world50') { const r = worldRank(S); return [r <= 50, `${r}위`]; }
  return [false, ''];
}
export function worldRank(S){
  const eco = Math.min(1, S.jobs / 9e5) * 25 + Math.min(1, S.firms.hq / 6) * 10, life = (S.attract / 100) * 25, tr = Math.min(1, S.conn / 2) * 20, cul = Math.min(1, (S.visitors || 0) / 60000) * 20;
  S.worldIdx = eco + life + tr + cul; return Math.max(1, Math.round(101 - S.worldIdx * 1.15));
}
function stageCheck(S){
  if (S.stage >= 6) S.popHold = S.pop >= STAGES[6].pop ? S.popHold + 1 : 0;
  const next = stageChecklist(S);
  if (next && next.ok) promote(S);
  // 강등: 현재 단계 조건에 2년 연속 미달
  if (S.stage >= 2) { const cur = stageChecklist(S, S.stage); const bad = cur.items.filter(i => !i[2] && !/흑자|지지율/.test(i[0])).length; if (bad) { S.stageWarn++; if (S.stageWarn === 18) card(S, {type: 'info', title: '강등 경고', text: `${STAGES[S.stage - 1].name} 조건에 1년 반째 못 미칩니다. 6개월 안에 회복하지 못하면 한 단계 내려갑니다.`, pause: true}); if (S.stageWarn >= 24) demote(S); } else S.stageWarn = 0; }
  if (S.stage === 8) worldRank(S);
}
function promote(S){
  const old = cityName(S); S.stage++; const st = STAGES[S.stage - 1];
  S.bounds = boundsFor(st.map); S.stageWarn = 0;
  S.council.seats = st.seats; if (!S.council.pro && st.seats) seatCouncil(S);
  else { const r = st.seats / Math.max(1, S.council.pro + S.council.mid + S.council.anti); S.council.pro = Math.round(S.council.pro * r); S.council.anti = Math.round(S.council.anti * r); S.council.mid = st.seats - S.council.pro - S.council.anti; }
  log(S, old === cityName(S) ? `${cityName(S)} ${st.name} 승격` : `${st.name} 승격: ${old} → ${cityName(S)}`, "big"); news(S, `${cityName(S)} 승격! ${st.name}으로`);
  S.mayor.achievements.push(`${st.name} 승격`);
  card(S, {type: 'promote', stage: S.stage, pause: true});
  delta(S, 'approval', 6); openSlots(S); S.dirtyCov = true; S.ver++; S.riverNear = null;
  if (S.stage === 7) { S.gov.rel = 100; news(S, `${cityName(S)}, 도에서 독립`); }
}
function demote(S){ const st = STAGES[S.stage - 2]; S.stage--; S.stageWarn = 0; log(S, `${STAGES[S.stage].name}에서 ${st.name}으로 강등`, 'bad'); news(S, `${cityName(S)} 강등… ${st.name}으로`); S.mayor.scandals.push(`${st.name}으로 강등`); delta(S, 'approval', -8); card(S, {type: 'info', title: '강등', text: `${cityName(S)}가 ${st.name}으로 내려갔습니다. 이 단계의 특혜(국비·임명 자리·신규 편입 개발)를 잃습니다.`, pause: true}); S.ver++; }
function seatCouncil(S){ const s = S.council.seats; if (S.election.appointed) { S.council.pro = Math.round(s * .3); S.council.anti = Math.round(s * .15); S.council.mid = s - S.council.pro - S.council.anti; return; } const pro = Math.round(s * clamp(S.approval / 100 * .8, .1, .7)), anti = Math.round(s * clamp((100 - S.approval) / 100 * .6, .1, .6)); S.council.pro = pro; S.council.anti = Math.min(anti, s - pro); S.council.mid = s - S.council.pro - S.council.anti; }

// ---------- 시의회 표결 ----------
export function voteOdds(S, c){
  const cn = S.council; const half = cn.seats / 2;
  const easy = c.budget ? .3 : 0;
  let midYes = cn.mid * clamp(.3 + easy + (S.approval - 50) / 100 + (c.hearing ? .25 : 0) + (c.promise ? .2 : 0) + (c.modified ? .15 : 0), 0, 1);
  const yes = Math.min(cn.seats, cn.pro * .95 + Math.min(cn.mid, midYes + (c.deal ? cn.mid * .4 : 0)) + cn.anti * Math.min(1, (c.budget ? .25 : 0) + (c.deal ? .3 : 0))); // 찬성이 의석 수를 넘지 않게
  return {yes: Math.round(yes), no: Math.round(cn.seats - yes), pass: yes > half};
}
function voteChoice(S, c, choice){
  if (choice === 0 && c.waitUntil && S.day < c.waitUntil) return 'wait';
  // 0: 표결, 1: 공청회(1개월), 2: 지역구 사업 약속, 3: 뒷거래, 4: 철회
  if (choice === 1) { c.hearing = true; c.day = S.day; c.wait = S.day + 30; card(S, {...c, type: 'vote', hearing: true, waitUntil: S.day + 30}); log(S, '공청회 개최(표결 1개월 연기)'); return 'ok'; }
  if (choice === 2) { c.promise = true; const d = pickDongName(S); S.council.promises.push({dong: d, until: S.day + 365, done: false}); card(S, {...c, type: 'vote', promise: true}); log(S, `${d}동 지역구 사업 약속`); return 'ok'; }
  if (choice === 3) { c.deal = true; delta(S, 'integ', -10); S.seeds.push({type: 'bribe', day: S.day, mayor: S.mayor.no, cause: `${dateOf(S).y}년 시의회 뒷거래`, p: .08}); card(S, {...c, type: 'vote', deal: true}); log(S, '시의원 뒷거래', 'bad'); return 'ok'; }
  if (choice === 4) { if (c.pid) { const p = S.projects.find(q => q.id === c.pid); if (p) { p.status = 'bids'; card(S, {type: 'bids', pid: p.id}); } } return 'ok'; }
  const r = voteOdds(S, c);
  if (r.pass) {
    log(S, `시의회 가결(찬성 ${r.yes}, 반대 ${r.no})`);
    if (c.pid) award(S, c.pid, c.bi, {voted: true});
    if (c.bond) { S.flags.bondVoted = true; const m0 = S.money, rb = issueBond(S, c.bond);
      card(S, {type: 'info', title: rb.ok ? `지방채 ${fmtMoney(c.bond)} 입금` : '지방채 발행 실패', text: rb.ok ? `시의회 가결로 금고가 ${fmtMoney(m0)} → ${fmtMoney(S.money)}가 됐습니다.${m0 < 0 ? ' 적자를 메우는 데 먼저 쓰여서 남는 돈은 적습니다.' : ''} 빚은 매달 이자가 붙습니다.` : `가결됐지만 발행하지 못했습니다: ${rb.why}`}); }
    if (c.tax) { S.flags['taxOK_' + c.tax.k + c.tax.v] = 1; setTax(S, c.tax.k, c.tax.v); }
    if (c.budget) { S.flags.budgetOK = dateOf(S).y; }
  } else {
    log(S, `시의회 부결(찬성 ${r.yes}, 반대 ${r.no})`, 'bad'); if (c.bond) card(S, {type: 'info', title: '지방채 발행 부결', text: `시의회가 지방채 ${fmtMoney(c.bond)} 발행을 부결해(찬성 ${r.yes}, 반대 ${r.no}) 돈이 들어오지 않았습니다. 지지율을 올리거나 공청회·지역구 사업 약속으로 다시 올려 보세요.`}); news(S, `시의회, ${c.pid ? S.projects.find(q => q.id === c.pid)?.name : c.bond ? '지방채 발행' : c.tax ? '세율 변경' : '예산안'} 부결`);
    if (c.pid) { const p = S.projects.find(q => q.id === c.pid); if (p) { p.status = 'bids'; card(S, {type: 'bids', pid: p.id, voteFail: {yes: r.yes, no: r.no}}); } }
    if (c.budget) { S.flags.budgetFail = dateOf(S).y; card(S, {type: 'info', title: '예산안 부결', text: '올해는 전년 예산으로 운영합니다. 신규 사업 공고가 막힙니다.'}); }
  }
  return r.pass ? 'pass' : 'fail';
}

// ---------- 선거·시장 교체 ----------
function politics(S, offline){
  const m = dateOf(S).m;
  // 연 예산안(1월)
  if (m === 1 && S.council.seats && S.flags.budgetAsked !== dateOf(S).y && !offline) { S.flags.budgetAsked = dateOf(S).y; card(S, {type: 'vote', budget: true, pause: true}); }
  // 지역구 약속 이행 확인
  for (const pr of S.council.promises) if (!pr.done && S.day > pr.until) { pr.done = true; S.council.mid = Math.max(0, S.council.mid - 1); S.council.anti++; news(S, `${pr.dong}동 지역구 약속 불이행… 시의원 반발`); }
  // 공약 선택(선거 6개월 전)
  if (!S.election.appointed && S.election.next - S.day <= 180 && S.election.next - S.day > 150 && !S.inbox.some(c => c.type === 'pledge') && !S.election.pledgesAsked) { S.election.pledgesAsked = true; card(S, {type: 'pledge', options: pledgeOptions(S), pause: !offline}); }
  if (S.election.appointed && S.election.next - S.day <= 180 && S.election.next - S.day > 150 && !S.election.pledgesAsked) { S.election.pledgesAsked = true; card(S, {type: 'pledge', options: pledgeOptions(S), pause: !offline}); }
  if (S.day >= S.election.next && !offline && !S.acting && !S.mayor.ended) election(S);
  // 주민소환
  if (S.approval < 20) S.election.recallMonths++; else S.election.recallMonths = Math.max(0, S.election.recallMonths - 1);
  if (S.election.recallMonths >= 6 && !offline && !S.acting) { news(S, `주민소환 투표 가결… ${S.mayor.name} 시장 직무 정지`); endMayor(S, '주민소환', true); }
  // 권한대행 종료 → 보궐선거
  if (S.acting && S.day >= S.acting.until && !offline && !S.inbox.some(c => c.type === 'successor')) { card(S, {type: 'successor', reason: S.acting.reason, pause: true}); }
  // 임명 인물 비리
  for (const s of S.seeds.filter(x => x.type === 'officialScandal')) if (rng(S) < .01) { drop(S, s); delta(S, 'approval', -5); card(S, {type: 'info', title: `${s.who} 비리 의혹`, text: `${s.who}의 친인척 회사 일감 몰아주기 의혹이 보도됐습니다. 임명권자인 시장 책임론이 나옵니다.`, cause: `원인: ${dateOf(S, s.day).y}년 청렴도 낮은 인사 임명`}); recordScandal(S, s, `${s.who} 인사 비리`); }
  // 신임 시장 전임 사업 재검토 기한
  // 성향 기록
  if (m === 6 || m === 12) S.mayor.traitHist.push({day: S.day, ...S.traits, approval: S.approval});
}
function pledgeOptions(S){
  const opts = PLEDGES.filter(p => !p.minStage || p.minStage <= S.stage).map(p => { let v = 0; if (p.kind === 'pop') v = Math.round(S.pop * 1.4 / 1000) * 1000 || 2000; if (p.kind === 'jobs') v = Math.round(S.jobs * 1.4 / 500) * 500 || 1000; return {id: p.id, v, text: p.text(v), bold: p.kind === 'pop' || p.kind === 'corp' || p.kind === 'fac' ? 2 : 1}; });
  return opts.sort(() => rng(S) - .5).slice(0, 6);
}
function pledgeDone(S, p){ const def = PLEDGES.find(x => x.id === p.id); if (!def) return false;
  if (def.kind === 'pop') return S.pop >= p.v; if (def.kind === 'jobs') return S.jobs >= p.v; if (def.kind === 'fac') return countFac(S, def.fac) > (p.base || 0) || S.projects.some(q => q.fac === def.fac && q.status === 'build');
  if (def.kind === 'facn') return countFac(S, def.fac) - (p.base || 0) >= def.n; if (def.kind === 'parks') return Object.values(S.blds).filter(b => b.kind === 'fac' && /^park/.test(b.fac) && b.done > p.day).length >= 3;
  if (def.kind === 'tax') return S.tax.prop <= (p.taxBase || 1); if (def.kind === 'corp') return S.firms.big.some(c => c.since > p.day); if (def.kind === 'debt') return S.debt < (p.debtBase || 0) || S.debt === 0; if (def.kind === 'traffic') return (S.trafficAvg || 0) < .5; return false; }
function election(S){
  const e = S.election;
  if ((S.mayor.elected || 0) >= 3) { // 3선 연임 제한: 출마 불가, 후임 선출
    log(S, `${S.mayor.name} 시장 3선 임기 만료`, 'big'); news(S, `${S.mayor.name} 시장 12년 임기 마치고 퇴임`); S.mayor.achievements.push('3선 임기 완주');
    e.next = S.day + 4 * 365; e.pledgesAsked = false; endMayor(S, '임기 만료(3선)', false); return;
  }
  // 지난 공약 평가
  const prev = e.active || []; const kept = prev.filter(p => pledgeDone(S, p)).length; const broken = prev.length - kept;
  // 상대 후보: 약점을 파고듦
  const weak = (S.trafficAvg || 0) > .8 ? '교통' : S.emp < .85 ? '일자리' : S.traits.integ < 40 ? '청렴' : S.debt > 0 && S.traits.fiscal < 40 ? '재정' : '복지';
  const rival = {name: randName(S), slogan: `${weak} 시장`, portrait: randPortrait(S)[0]};
  const pledges = (e.pledges || []).map(i => e.lastOptions?.[i]).filter(Boolean);
  let share = S.approval * .75 + 12 + pledges.reduce((a, p) => a + (p.bold || 1) * 1.6, 0) - broken * 4 + kept * 1.5 + (S.rep.includes('부패 도시') ? -6 : 0) + R(S, -5, 5);
  share = clamp(share, 5, 85);
  const win = share > 50;
  S.lastElection = {day: S.day, share: Math.round(share), rival, win, kept, broken};
  seatCouncil(S);
  if (win) {
    e.appointed = false; S.mayor.elected = (S.mayor.elected || 0) + 1; e.term = S.mayor.elected;
    e.next = S.day + 4 * 365; e.pledgesAsked = false; e.active = pledges.map(p => ({...p, day: S.day, base: countFac(S, PLEDGES.find(x => x.id === p.id)?.fac || '_'), taxBase: S.tax.prop, debtBase: S.debt}));
    log(S, `시장 선거 당선(득표 ${Math.round(share)}%, ${S.mayor.elected}선)`, 'big'); news(S, `${S.mayor.name} 시장 재선… 득표율 ${Math.round(share)}%`);
    card(S, {type: 'election', win: true, share: Math.round(share), rival, pause: true});
    if (e.term > 4) { /* 안전 */ }
  } else {
    log(S, `시장 선거 낙선(득표 ${Math.round(share)}%)`, 'big'); news(S, `${rival.name} 후보 당선… ${S.mayor.name} 시장 낙선`);
    card(S, {type: 'election', win: false, share: Math.round(share), rival, pause: true});
    endMayor(S, '선거 낙선', false, rival);
  }
}
// 임기 만료(3선) 확인: 선거 시점에 연임 불가면 후임 선출
export function canRun(S){ return (S.mayor.elected || 0) < 3; }
export function endMayor(S, reason, acting, winner){
  if (S.mayor.ended) return; const m = S.mayor; m.endDay = S.day; m.reason = reason; m.popEnd = S.pop; m.stageEnd = S.stage; m.debtEnd = S.debt; m.legacy += legacyScore(S, m);
  S.mayors.push(m);
  S.inbox = S.inbox.filter(c => !['pledge', 'black', 'scandal'].includes(c.type));
  if (acting) { const v = S.officials.vice; S.acting = {name: v ? v.name : '행정부시장', portrait: v ? v.portrait : 'q36', until: S.day + 180, reason}; log(S, `부시장 권한대행 체제(6개월)`); card(S, {type: 'info', title: '시장 권한대행', text: `${reason}로 ${S.acting.name} 부시장이 6개월간 권한대행을 맡습니다. 새 대형 사업은 멈추고 자동 운영만 돌아갑니다. 그동안 다음 시장을 준비하세요.`, pause: true}); }
  else card(S, {type: 'successor', reason, winner, pause: true});
  S.mayor = {...m, no: m.no, ended: true};
}
function legacyScore(S, m){ return Math.round((S.pop - m.popStart) / Math.max(1000, m.popStart) * 10 + (S.stage - m.stageStart) * 15 - Math.max(0, S.debt - m.debtStart) / 200 - m.scandals.length * 6); }
export function newMayor(S, o){ // o: {name, gender, portrait, origin, pledges}
  const no = S.mayors.length + 1;
  S.seeds = S.seeds.filter(x => !SHADY_T.includes(x.type) || rng(S) < .5); S.press = null;
  S.mayor = makeMayorRec(S, no, o); applyOrigin(S, o.origin);
  S.acting = null; S.traits.integ = Math.max(S.traits.integ, 45); // 새 시장 = 시정 쇄신: 전임의 바닥난 청렴도가 그대로 이어져 소환이 연달아 나던 것 방지
  S.election.term = 0; S.election.appointed = false; S.election.next = S.day + 4 * 365; S.election.pledgesAsked = false; S.election.recallMonths = 0; S.approval = clamp(Math.max(S.approval, 50) + 5, 0, 100);
  S.election.active = [];
  if (o.origin === 'vice') S.flags.moraleUntil = 0;
  S.reviewUntil = S.day + 365;
  log(S, `${no}대 ${o.name} 시장 취임`, 'big'); news(S, `${no}대 ${o.name} 시장 취임… "${cityName(S)}를 다시 뛰게 하겠다"`);
  seatCouncil(S);
  // 전임 사업 재검토 카드
  const prevContracts = S.projects.filter(p => p.status === 'build' && p.mayor !== no);
  if (prevContracts.length || S.seeds.some(s => s.mayor !== no)) card(S, {type: 'review', pids: prevContracts.map(p => p.id)});
  S.inbox = S.inbox.filter(c => c.type !== 'successor');
  S.pausedFor = null; S.ver++;
}
function reviewChoice(S, c, choice){
  // 0: 감사 의뢰(전임 비리를 먼저 터뜨림), 1: 불리한 계약 해지(위약금), 2: 그대로
  if (choice === 0) { const old = S.seeds.filter(s => s.mayor !== S.mayor.no && ['bribe', 'leak', 'crony', 'relic', 'defect'].includes(s.type)); for (const s of old) { drop(S, s); if (s.type === 'defect') { const b = S.blds[s.bld]; if (b) { b.broken = S.day + 60; spend(S, FAC[b.fac].cost * .15, 'disaster'); } } const m = S.mayors.find(x => x.no === s.mayor); if (m) { m.scandals.push('감사 적발: ' + s.cause); m.legacy -= 10; } }
    delta(S, 'trust', 6 + old.length * 2); delta(S, 'biz', -6); log(S, `전임 사업 감사 의뢰: ${old.length}건 적발`); news(S, `${S.mayor.name} 시장, 전임 시정 감사… ${old.length}건 적발`); return old.length; }
  if (choice === 1) { let pen = 0; for (const id of c.pids) { const p = S.projects.find(q => q.id === id); if (p && p.q <= 2 && p.status === 'build') { pen += p.cityCost * .1; p.status = 'tender'; p.due = S.day + TENDER + 5; S.co[p.co].sites--; S.co[p.co].trust = clamp(S.co[p.co].trust - 25, 0, 100); p.base = p.cost * (1 - p.prog); S.seeds = S.seeds.filter(s => s.pid !== p.id); } } spend(S, pen, 'build'); delta(S, 'biz', -8); log(S, `전임 불리한 계약 해지(위약금 ${fmtMoney(pen)})`); return pen; }
  return 0;
}

// ---------- 이웃 도시·기록 ----------
function neighbors(S){ for (const k in S.co) { const c = S.co[k]; if (c.trust < 40) c.trust += .8; } for (const n of S.neighbors) n.attr = clamp(n.attr + R(S, -.05, .12), 20, 90); }
function history(S){
  S.hist.push({day: S.day, pop: S.pop, money: S.money, debt: S.debt, approval: Math.round(S.approval), jobs: S.jobs, mayor: S.mayor.no, stage: S.stage, ...Object.fromEntries(Object.entries(S.traits).map(([k, v]) => [k, Math.round(v)]))});
  if (S.hist.length > 1200) S.hist = S.hist.filter((_, i) => i % 2 === 0);
  S.lvAvg = 0; let n = 0; for (const b of Object.values(S.blds)) if (b.kind === 'grow') { S.lvAvg += S.lv[IDX(b.x, b.y)]; n++; } S.lvAvg = n ? S.lvAvg / n : 0;
}

// ---------- 진단: 왜 안 크지? ----------
function zoneStats(S){ const b = S.bounds, all = {}, free = {1: 0, 2: 0, 3: 0, 4: 0}, noRoad = {1: 0, 2: 0, 3: 0, 4: 0}; let idle = 0;
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) { const i = IDX(x, y), z = S.zone[i];
    if (z) { all[z] = (all[z] || 0) + 1; if (!S.occ[i]) (roadLevelNear(S, x, y) ? free : noRoad)[z]++; }
    else if (S.t[i] === T.PREP && !S.road[i] && !S.occ[i] && !(S.site && S.site[i])) idle++; }
  return {all, free, noRoad, idle}; }

// ---------- 정체·곳간 압박: 성장이 1년 넘게 멈췄는데 금고만 불면 언론·지지율 압박과 쓸 곳 제안 ----------
export function stallInfo(S){ const inc = (S.lastLedger?.inSum || 0) * 12; return {years: S.stallYears || 0, hoard: S.money > Math.max(60, inc * 1.5), inc}; }
function stallCheck(S, offline){
  if (S.stage >= 8 || S.day < 3 * 365) return;
  const ref = S.stallRef || (S.stallRef = {day: S.day, pop: S.pop});
  if (S.day - ref.day < 365) return;
  const grew = S.pop / Math.max(1, ref.pop) - 1; S.stallRef = {day: S.day, pop: S.pop};
  S.stallYears = grew < .015 ? (S.stallYears || 0) + 1 : 0;
  const st = stallInfo(S);
  if (!S.stallYears) { S.stallPen = 0; return; }
  S.stallPen = st.hoard ? Math.min(8, 2 + S.stallYears * 1.5) : Math.min(2, S.stallYears * .5);
  if (st.hoard) news(S, `"곳간만 채우는 시청"… ${cityName(S)} ${S.stallYears}년째 제자리, 금고엔 ${fmtMoney(S.money)}`);
  else news(S, `${cityName(S)} 인구 ${S.stallYears}년째 정체… "성장 동력 잃었다"`);
  if (!S.inbox.some(c => c.type === 'stall')) { const d = diagnose(S)[0]; card(S, {type: 'stall', years: S.stallYears, hoard: st.hoard, top: d ? d[1] : '', amt: Math.round(Math.max(5, S.money * .1))}); }
}
export function diagnose(S){
  const out = [];
  const homes = S.homes || 0, vac = homes - S.pop;
  const cap = Math.min(S.capPower, S.capWater, S.capSewage, S.capWaste);
  if (homes >= cap * .95) { // 가장 먼저 막히는 것만 정확히 짚음
    const L = [['capPower', '전기', 'power'], ['capWater', '수도', 'water'], ['capSewage', '하수 처리', 'sewage'], ['capWaste', '쓰레기 처리', 'incin']].map(([k, n, f]) => [S[k], n, f]).sort((a, b) => a[0] - b[0]);
    const tight = L.filter(l => l[0] <= cap * 1.05), names = tight.map(l => l[1]).join('·');
    const fix = tight.map(([, , f]) => FAC[f].unlock <= S.stage ? `${FAC[f].name}을 지으세요` : `${FAC[f].name}은 ${STAGES[FAC[f].unlock - 1].name}부터 지을 수 있어 그때까지는 이 인원이 한도입니다`).join(' / ');
    out.push([90, `${names} 용량 부족`, `지금 한도: 전기 ${fmtPop(S.capPower)} · 수도 ${fmtPop(S.capWater)} · 하수 ${fmtPop(S.capSewage)} · 쓰레기 ${fmtPop(S.capWaste)}명. 이 중 가장 낮은 것(${names} ${fmtPop(cap)}명)이 도시 전체의 한계입니다. ${fix}.`]); }
  if (vac < S.pop * .03 + 20) out.push([80, '살 집이 없음', '빈집이 거의 없어 사람이 들어오지 못합니다. 주거 구역을 늘리고 도로를 이어 주세요.' + (S.stage >= 4 ? ' 땅이 모자라면 주거지 옆 도로를 4차로로 넓히거나(다세대·오피스텔까지 올라감) 사업 공고 → 아파트 단지로 같은 땅에 더 많이 살게 하세요.' : '')]);
  if (S.demand[1] > 20 && countPrepFree(S) < 10) out.push([75, '지을 땅이 없음', '조성된 빈 땅이 거의 없습니다. 부지조성을 공고하세요.']);
  if (S.emp < .85) out.push([70, '일자리 부족', `일할 사람의 ${Math.round(S.emp * 100)}%만 일자리가 있습니다. 상업·산업 구역, ${S.stage >= 2 ? '농공단지' : '산업'}를 늘리세요.`]);
  const s = S.svc || {};
  if (S.stage >= 2 && s.school < .4) out.push([60, '학교 부족(가족층)', '학교 범위 안에 사는 가구가 적습니다.']);
  if (s.shop < .4 && S.pop > 500) out.push([55, '상권 부족', S.demand[2] < 0 ? '가게가 주거지에서 멉니다. 상업 구역을 따로 크게 두기보다 주거지 사이사이에 작게 섞거나 마트를 지으세요.' : '가게가 멀어 생활이 불편합니다. 상업 구역이나 마트를 두세요.']);
  const needConn = S.stage <= 3 ? .3 : .4; // 소도시까지는 터미널이면 충분(IC는 중소도시부터)
  if (S.conn < needConn && S.stage >= 2) { const have = ['terminal', 'ic', 'subway', 'ktx'].filter(k => FAC[k] && countFac(S, k)).map(k => FAC[k].name); out.push([50, '외부 연결 약함', have.length ? `${have.join('·')}만으로는 부족합니다(연결 ${Math.round(S.conn * 100)}%). 다음 단계에서 열리는 IC·역을 더하세요.` : '터미널·IC·역이 없어 바깥에서 사람이 잘 오지 않습니다.']); }
  // 구역 상태: 도로에 닿은 빈 칸, 남는 구역
  const zs = zoneStats(S);
  if (S.demand[1] > 10 && zs.free[1] < 5 && (zs.idle || zs.noRoad[1])) out.push([78, '집 지을 자리가 없음', `주거 수요(${S.demand[1]})는 있는데 도로에 닿은 빈 주거 칸이 ${zs.free[1] ? zs.free[1] + '칸뿐입니다' : '하나도 없습니다'}.` + (zs.noRoad[1] ? ` 도로가 안 닿은 ${zs.noRoad[1]}칸에 길을 내거나,` : '') + (zs.idle ? ` 놀고 있는 조성지 ${zs.idle}칸에 도로와 주거 구역을 지정하세요.` : ' 부지조성을 더 공고하세요.')]);
  if (S.demand[2] < -15 && zs.free[2] > 10) out.push([35, '상업 구역이 남음', `상업 수요가 없는데(${S.demand[2]}) 빈 상업 칸이 ${zs.free[2] + zs.noRoad[2]}칸입니다. 일부를 주거·산업 구역으로 바꾸세요.`]);
  // 다음 승격을 막는 조건
  const ck = stageChecklist(S); if (ck && ck.items) { const miss = ck.items.filter(it => !it[2]);
    const jobMiss = miss.filter(it => it[0] === '일자리' || it[0] === '중소기업');
    if (jobMiss.length && S.stage >= ZONES[3].unlock) out.push([72, `승격 조건: ${jobMiss.map(it => it[0] + ' ' + it[1]).join(', ')}`, zs.all[3] ? `산업 구역(수요 ${S.demand[3]})과 상업 구역을 늘리세요. 농공단지 같은 산업 시설도 일자리와 기업 수를 늘립니다.` : `산업 구역이 하나도 없습니다. 산업 구역(수요 ${S.demand[3]})을 주거지에서 조금 떨어진 곳에 지정하세요. 일자리·중소기업이 함께 늘어납니다.`]);
    if (jobMiss.length && S.stage >= 4) out[out.length - 1][2] += ' 땅이 꽉 찼다면 업무 구역(오피스)이나 도로 확장으로 밀도를 올리고, 남는 주거 구역 일부를 산업·업무로 바꾸세요.';
    for (const k0 of (ck.stage.need || [])) { const ks = k0.split('|'); if (ks.some(f => countFac(S, f) || S.projects.some(p => p.fac === f && p.status !== 'done'))) continue; const k = ks.find(f => FAC[f] && FAC[f].unlock <= S.stage && (!FAC[f].coast || S.terrain === 'coast')) || ks[0]; if (!FAC[k] || FAC[k].unlock > S.stage) continue; if (!findSpot(S, k)) { const [w, h] = FAC[k].size || [2, 2]; out.push([74, `${FAC[k].name} 지을 자리가 없음`, `승격에 ${FAC[k].name}(${w}×${h}칸)이 필요한데 들어갈 빈 땅이 없습니다. 외곽의 낮은 주택·논밭 쪽을 철거해 자리를 만드세요(철거로 깎이는 지지율은 한 달 최대 8).`]); } }
    const popMiss = miss.find(it => it[0] === '인구'); if (popMiss) out.push([68, `승격 조건: 인구 ${popMiss[1]}`, '주거 구역을 넓히고 학교·공원·상권으로 매력을 올리세요.']); 
    const bigMiss = miss.find(it => it[0] === '대기업' || it[0] === '본사'); if (bigMiss) { const land = countPrepFree(S) + zoneFree(S, 3), tips = []; if (!countFac(S, 'ic')) tips.push('고속도로 IC'); if (land < 40) tips.push(`비워 둔 산업용지(지금 ${land}칸, 큰 공장은 20~50칸)`); if (!countFac(S, 'univ')) tips.push('대학교'); if (S.stage >= 5 && !countFac(S, 'subway')) tips.push('지하철');
      out.push([70, `승격 조건: ${bigMiss[0]} ${bigMiss[1]}`, bigMiss[0] === '본사' ? '대기업이 5년 넘게 머물고 기업 평판이 55를 넘으면 본사를 옮겨 옵니다. 기업 평판을 올리세요(유치 약속 지키기·채용 박람회).' : `대기업은 유치전(결재함 카드)으로만 오고, 이웃 도시와 조건을 비교해 고릅니다. ${tips.length ? '먼저 갖출 것: ' + tips.join(', ') + '. ' : ''}제안 때 세금 감면·부지 지원을 크게 걸수록 유리합니다.`]); } }
  if ((S.trafficAvg || 0) > .8) out.push([50, '교통 체증', '도로가 막혀 상권 매출과 지가가 떨어집니다. 넓은 도로와 버스가 필요합니다.']);
  if (S.polRes > .3) out.push([45, '공해', '주거지에 공장 공해가 닿습니다.']);
  if (S.attract < 40) out.push([40, '도시 매력 낮음', `이웃 도시보다 매력이 낮습니다(우리 ${Math.round(S.attract)}).`]);
  if (S.money < 5) out.push([65, '돈이 없음', '예산이 바닥났습니다. 세율·지방채·사업 속도를 점검하세요.']);
  const young = S.attractAges?.y || 0; if (young < 40 && S.stage >= 3) out.push([42, '청년이 오지 않음', '사무·첨단 일자리, 원룸·오피스텔, 상권, 대중교통이 부족합니다.']);
  return out.sort((a, b) => b[0] - a[0]);
}
export {IDX, clamp};

// 사업 중단: 공고·입찰 단계는 위약금 없이 취소, 공사 중이면 남은 계약금의 10%를 위약금으로(이미 낸 기성금은 돌려받지 못함)
export function cancelQuote(S, pid){ const p = S.projects.find(q => q.id === pid); if (!p || p.status === 'done') return null;
  const building = p.status === 'build' || p.status === 'prep';
  const penalty = building ? Math.round((1 - (p.paid || 0)) * (p.cityCost || 0) * .1 * 10) / 10 : 0;
  return {building, penalty, sunk: building ? Math.round((p.paid || 0) * (p.cityCost || 0) * 10) / 10 : 0}; }
export function cancelProject(S, pid){
  const p = S.projects.find(q => q.id === pid); if (!p || p.status === 'done') return {ok: false, why: '중단할 사업이 없음'};
  const q = cancelQuote(S, pid);
  if (q.penalty) spend(S, q.penalty, 'progress');
  if (p.bid_bld && S.blds[p.bid_bld]) removeBld(S, p.bid_bld); // 공사장 정리
  clearSite(S, p);
  S.projects = S.projects.filter(x => x !== p);
  S.inbox = S.inbox.filter(c => c.pid !== p.id);
  if (q.building) { const co = S.co[p.co]; if (co) { co.sites = Math.max(0, co.sites - 1); co.trust = clamp(co.trust - 3, 0, 100); } delta(S, 'trust', -1); news(S, `${p.name} 공사 중단… 위약금 ${fmtMoney(q.penalty)}`); }
  log(S, `${p.name} ${q.building ? '공사 중단' : '공고 취소'}${q.penalty ? ` (위약금 ${fmtMoney(q.penalty)})` : ''}`);
  S.ver++; return {ok: true, ...q};
}

// 수요 막대 설명(왜 건물이 안/더 들어오는지)
export function demandWhy(S, z){
  if (S._zsDay !== S.day || !S._zs) { S._zs = zoneStats(S); S._zsDay = S.day; }
  const d = S.demand[z], I = S.dmInfo || {}, zs = S._zs, free = zs.free[z] || 0, nr = zs.noRoad[z] || 0;
  const land = free ? `도로에 닿은 빈 칸 ${free}칸` : nr ? `빈 칸 ${nr}칸이 모두 도로에 안 닿음` : '지정된 빈 칸 없음';
  const tax = S.tax[{1: 'prop', 2: 'com', 3: 'ind', 4: 'inc'}[z]] > 1 ? ' · 세율이 높아 수요 감소' : '';
  let why;
  if (z === 1) { const cap = Math.min(S.capPower, S.capWater, S.capSewage, S.capWaste); why = d > 0 ? '이사 오려는 사람이 있음' : I.vac > .08 && S.pop >= cap * .97 ? `빈 집이 ${Math.round(I.vac * 100)}% 남았지만 전기·수도 한도(${fmtPop(cap)}명)에 막혀 입주를 못 함 → 변전소·정수장 등 기반시설이 먼저` : I.vac > .08 ? `빈 집이 ${Math.round(I.vac * 100)}% 남음` : '일자리·도시 매력이 부족해 이사 수요가 적음'; }
  else if (z === 2) why = `가게 일자리 ${I.comJobs ?? 0}개 / 주민·방문객이 필요로 하는 만큼 ${I.shopNeed ?? 0}개` + (d <= 0 ? ' → 가게가 이미 충분(인구가 늘면 다시 생김)' : ' → 가게가 더 들어옴');
  else if (z === 3) why = `일할 사람 ${I.work ?? 0}명 · 시내 일자리 ${I.jobs ?? 0}개 · 외부 연결 ${Math.round(S.conn * 100)}%` + (d <= 0 ? ' → 공장이 더 올 이유가 적음' : ' → 공장이 더 들어옴');
  else why = S.stage < 5 ? '대도시(5단계)부터 사무실 수요가 생김' : `청년 인구와 대학이 사무실 수요를 만듦`;
  return `${['', '주거', '상업', '산업', '업무'][z]} 수요 ${d}: ${why}${tax}. ${land}. 건물은 수요가 플러스일 때 조금씩, 도로에 닿은 칸부터 들어섭니다.`;
}
