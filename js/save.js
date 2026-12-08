// 저장: IndexedDB 슬롯 3개, 자동 저장, 저장 코드(압축 문자열), 방치 계산
const DB = 'woorisi', STORE = 'slots';
const ARR = {h: Float32Array, t: Uint8Array, road: Uint8Array, zone: Uint8Array, occ: Int32Array, lv: Float32Array, pol: Float32Array, cong: Float32Array, dist: Uint8Array};
function open(){ return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function tx(mode, fn){ try { const db = await open(); return await new Promise((res, rej) => { const t = db.transaction(STORE, mode); const st = t.objectStore(STORE); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); } catch (e) { return memFallback(mode, fn); } }
const MEM = {}; // IndexedDB가 막힌 환경(일부 미리보기)용
function memFallback(mode, fn){ const st = {get: k => ({result: MEM[k]}), put: (v, k) => { MEM[k] = v; return {}; }, delete: k => { delete MEM[k]; return {}; }, getAll: () => ({result: Object.values(MEM)})}; const r = fn(st); return r && r.result; }

const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
export function pack(S){
  const o = {}; for (const k in S) { if (k === 'cov' || k === 'riverNear' || k === '_zs' || k === '_zl' || k === '_zv' || k === 'busNet') continue; /* 계산용 캐시는 저장 안 함 */ if (ARR[k]) o[k] = {__a: k, d: b64(new Uint8Array(S[k].buffer))}; else o[k] = S[k]; }
  o.savedAt = Date.now(); return o;
}
export function unpack(o){
  const S = {}; for (const k in o) { const v = o[k]; if (v && v.__a) { const u = unb64(v.d); S[k] = new ARR[v.__a](u.buffer); } else S[k] = v; }
  S.cov = {}; S.dirtyCov = true; S.riverNear = null; S.pausedFor = null; return S;
}
export const saveSlot = (n, S) => tx('readwrite', st => st.put({slot: n, meta: meta(S), data: pack(S)}, 'slot' + n));
export const loadSlot = async n => { const r = await tx('readonly', st => st.get('slot' + n)); return r ? {...r, S: unpack(r.data)} : null; };
export const deleteSlot = n => tx('readwrite', st => st.delete('slot' + n));
export async function listSlots(){ const out = []; for (let n = 1; n <= 3; n++) { const r = await tx('readonly', st => st.get('slot' + n)); out.push(r ? {slot: n, meta: r.meta, savedAt: r.data.savedAt} : {slot: n}); } return out; }
function meta(S){ return {city: S.cityName, stage: S.stage, pop: S.pop, day: S.day, startYear: S.startYear, mayor: S.mayor.name, no: S.mayor.no, portrait: S.mayor.portrait}; }
// 저장 코드: gzip → base64
export async function exportCode(S){
  const json = JSON.stringify(pack(S));
  if (typeof CompressionStream === 'undefined') return 'R' + btoa(unescape(encodeURIComponent(json)));
  const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(cs).arrayBuffer()); return 'Z' + b64(buf);
}
export async function importCode(code){
  code = code.trim();
  if (code[0] === 'R') return unpack(JSON.parse(decodeURIComponent(escape(atob(code.slice(1))))));
  const u = unb64(code.slice(1)); const ds = new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'));
  return unpack(JSON.parse(await new Response(ds).text()));
}
// 방치: 창을 닫은 동안 1배속의 1/4, 최대 8시간 → 게임 일수
export function offlineDays(savedAt, now = Date.now()){ const min = Math.min(730, Math.max(0, (now - savedAt) / 60000)); return Math.floor(min / 2); } // 자리 비운 2분 = 하루(최대 약 12시간 = 1년)
