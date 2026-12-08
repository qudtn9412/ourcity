// 화면: 시작 화면, 상단 바, 도구, 결재함, 모달, 메뉴, 게임 루프
import * as G from './sim.js';
import {STAGES, ROADS, ZONES, TERRAIN, FAC, FAC_CATS, COMPANIES, CORPS, PORTRAITS, ALL_PORTRAITS, ORIGINS, PLEDGES, fmtPop, fmtMoney, OTHER_LABEL, SIZES, FOCUS, focusOf, FARES, EVENTS, EV_TIERS, EV_PLANNERS} from './data.js';
import {Renderer} from './render.js';
import * as SV from './save.js';
import {Sound} from './sound.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const pimg = (id, cls = '') => `<img class="${cls}" src="img/${id}.webp" alt="" loading="lazy">`;
const stars = n => `<span class="stars" aria-label="품질 ${n}점">${'★'.repeat(n)}<s>${'★'.repeat(5 - n)}</s></span>`;
const coOf = id => COMPANIES.find(c => c.id === id);
let S = null, R = null, slot = 1, speed = 1, dayAcc = 0, last = performance.now(), tool = null, drag = null, hoverT = null, settings = loadSettings();
const snd = new Sound();
function loadSettings(){ try { return Object.assign({autoPause: true, sound: true, tilt: true}, JSON.parse(localStorage.getItem('woorisi-set') || '{}')); } catch (e) { return {autoPause: true, sound: true, tilt: true}; } }
function saveSettings(){ try { localStorage.setItem('woorisi-set', JSON.stringify(settings)); } catch (e) {} }
function toast(t, ms = 2600){ const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => e.style.display = 'none', ms); }

// ================= 시작 화면 =================
async function startScreen(){
  const st = $('start'); st.style.display = 'flex';
  const slots = await SV.listSlots();
  st.innerHTML = `<div class="wrap"><h1>우리 시는 하루아침에</h1><p class="lead">허허벌판 신도시의 시장이 되어, 대를 이어 도시를 키우는 방치형 도시 경영 게임</p>
  <div class="slots">${slots.map(s => s.meta ? `<div class="slot"><div class="who">${pimg(s.meta.portrait)}<div><b style="font-size:17px">${esc(s.meta.city)}${['시','시','시','시','시','시','광역시','특별시'][s.meta.stage - 1]}</b><br><small>${STAGES[s.meta.stage - 1].name} · 인구 ${fmtPop(s.meta.pop)}</small></div></div>
    <div style="font-size:13px;color:var(--sub)">${s.meta.no}대 ${esc(s.meta.mayor)} 시장<br>${new Date(Date.UTC(s.meta.startYear, 0, 1) + s.meta.day * 864e5).getUTCFullYear()}년 · 저장 ${new Date(s.savedAt).toLocaleString('ko-KR')}</div>
    <div class="btns" style="margin-top:auto"><button class="btn pri" data-load="${s.slot}">이어하기</button><button class="btn danger" data-del="${s.slot}">삭제</button></div></div>`
    : `<div class="slot"><b style="font-size:16px">슬롯 ${s.slot}</b><p style="color:var(--sub);margin:0">비어 있음</p><div class="btns" style="margin-top:auto"><button class="btn pri" data-new="${s.slot}">새 도시</button></div></div>`).join('')}</div>
  <div class="btns" style="margin-top:18px"><button class="btn" id="importBtn">저장 코드 불러오기</button></div></div>`;
  st.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.new) { slot = +b.dataset.new; wizard(); }
    if (b.dataset.load) { slot = +b.dataset.load; const r = await SV.loadSlot(slot); if (r) { const days = SV.offlineDays(r.data.savedAt); begin(r.S, days); } }
    if (b.dataset.del) { if (await confirmBox('이 슬롯을 지울까요? 되돌릴 수 없습니다.', {ok: '삭제', danger: true})) { await SV.deleteSlot(+b.dataset.del); startScreen(); } }
    if (b.id === 'importBtn') { const code = await dialog('저장 코드를 붙여넣으세요', {ok: '불러오기', input: true}); if (!code) return; try { const s2 = await SV.importCode(code); const sl = (await SV.listSlots()).find(x => !x.meta)?.slot || 3; slot = sl; begin(s2, 0); toast(`슬롯 ${sl}에 불러왔습니다`); } catch (er) { toast('저장 코드를 읽을 수 없습니다'); } }
  };
}
// 브라우저 기본 확인창(confirm/prompt)은 아티팩트 화면에서 막히므로 화면 안 대화상자를 씀
function dialog(text, {ok = '확인', danger = false, input = false} = {}){
  return new Promise(res => {
    let d = document.getElementById('dlg'); if (!d) { d = document.createElement('div'); d.id = 'dlg'; document.body.appendChild(d); }
    d.innerHTML = `<div class="dbox" role="alertdialog" aria-modal="true"><p>${esc(text)}</p>${input ? '<textarea id="dlgIn" rows="4" style="width:100%;font:inherit;font-size:12px;border:1px solid var(--line);border-radius:8px;padding:8px"></textarea>' : ''}<div class="btns"><button class="btn" data-a="0">취소</button><button class="btn ${danger ? 'danger' : 'pri'}" data-a="1">${ok}</button></div></div>`;
    d.style.display = 'flex'; const inp = d.querySelector('#dlgIn'); (inp || d.querySelector('[data-a="1"]')).focus();
    d.onclick = e => { const b = e.target.closest('[data-a]'); if (!b && e.target !== d) return; const yes = b && b.dataset.a === '1'; const v = inp ? inp.value.trim() : null; d.style.display = 'none'; res(input ? (yes ? v : null) : !!yes); };
  });
}
const confirmBox = (t, o) => dialog(t, o);
function placeTip(tip, e){ const w = tip.offsetWidth || 300, h = tip.offsetHeight || 30; let x = e.clientX + 16, y = e.clientY + 14; if (x + w > innerWidth - 8) x = Math.max(8, e.clientX - w - 12); if (y + h > innerHeight - 8) y = Math.max(8, e.clientY - h - 10); tip.style.left = x + 'px'; tip.style.top = y + 'px'; }
const promptBox = (t, v) => { const pr = dialog(t, {input: true}); const i = $('dlgIn'); if (i) { i.value = v || ''; i.rows = 1; i.style.fontSize = '15px'; i.maxLength = 8; i.select(); } return pr; };
document.addEventListener('click', async e => { // 부지조성: 빈 땅 전체 한 번에
  const b = e.target.closest('[data-prepall]'); if (!b || !S) return; e.stopPropagation();
  const ts = b.dataset.prepall.split(',').map(Number), bd = S.bounds, cells = [];
  for (let y = bd.y0; y <= bd.y1; y++) for (let x = bd.x0; x <= bd.x1; x++) { const i = G.IDX(x, y); if (ts.includes(S.t[i]) && !S.road[i] && !S.occ[i] && !S.site?.[i] && !S.prepLock?.[i]) cells.push([x, y]); }
  const q = G.prepQuote(S, cells); if (!q.n) { toast('조성할 빈 땅이 없습니다'); return; }
  R.setPreview(cells.map(([x, y]) => [x, y, true]));
  const ok = await confirmBox(`빈 ${ts.length > 1 ? '논밭·구릉' : '논밭'} ${q.n.toLocaleString()}칸을 한 번에 부지조성 공고합니다. 기준 사업비 ${fmtMoney(q.cost)}, 공사 약 ${Math.max(1, Math.round(q.days / 30))}개월${q.env ? ', 환경영향평가 2개월' : ''}. 지금 금고 ${fmtMoney(S.money)}이며 실제 금액은 입찰 제안서에 따라 달라집니다.`, {ok: '공고'});
  R.setPreview([]); if (!ok) return;
  const r = G.announce(S, {kind: 'prep', cells}); if (r.ok) { snd.ok(); toast(`${r.p.name} 공고. 토목회사 제안서가 약 열흘 뒤 도착합니다`, 3500); hud(true); } else { snd.no(); toast(r.why); }
}, true);
document.addEventListener('click', async e => { // 넓은 조성지에 구획도로 자동
  const b = e.target.closest('[data-gridroads]'); if (!b || !S) return; e.stopPropagation();
  const g = G.gridRoads(S); if (!g.cells.length) { toast('도로가 필요한 빈 조성지가 없습니다(이미 도로가 닿거나, 기존 도로와 이어질 수 없음)', 3500); return; }
  R.setPreview(g.cells.map(([x, y]) => [x, y, true]));
  const ok = await confirmBox(`도로가 닿지 않는 빈 조성지에 6칸 간격 구획도로 ${g.cells.length}칸을 기존 도로망에 이어 깝니다. 비용 ${fmtMoney(g.cost)}. 그 뒤 구역을 지정하면 도로를 따라 집·가게·공장이 들어섭니다.`, {ok: '깔기'});
  R.setPreview([]); if (!ok) return;
  const r = G.buildRoads(S, g.cells, 2); if (r.ok) { snd.ok(); toast(`구획도로 ${r.n}칸 착공(${fmtMoney(r.cost)})`); hud(true); } else { snd.no(); toast(r.why); }
}, true);
document.addEventListener('click', async e => { // 회사·기업에 요청하기
  const b = e.target.closest('[data-ask],[data-cask],[data-askgo]'); if (!b || !S) return; e.stopPropagation();
  if (b.dataset.askgo) { const [t, id, k] = b.dataset.askgo.split(':'); const r = t === 'co' ? G.companyAsk(S, id, k) : G.corpAsk(S, +id, k); closeModal(); if (!r.ok) { snd.no(); toast(r.why); } else { (r.yes ? snd.ok : snd.no)(); toast(r.msg, 4000); hud(true); } return; }
  if (b.dataset.ask) { const co = COMPANIES.find(c => c.id === b.dataset.ask); const opts = G.CO_ASKS.filter(a => a.ok(co));
    modal(`<h2>${co.name}에 요청하기</h2><p class="lead">신뢰 ${Math.round(S.co[co.id].trust)}. 수락하면 신뢰가 조금 줄고, 거절당하면 신뢰 −4. 1년에 한 번.</p><div class="choices" style="display:grid;gap:8px">${opts.map(a => { const ok = S.co[co.id].trust >= a.trust; return `<button class="choice" data-askgo="co:${co.id}:${a.k}" ${ok ? '' : 'disabled'}><b>${a.t}</b><small>${a.d} · ${ok ? `수락 확률 ${Math.round(G.askChance(S, co, a) * 100)}% · 신뢰 −${a.cost}` : `신뢰 ${a.trust}부터`}</small></button>`; }).join('')}</div><div class="btns" style="margin-top:10px"><button class="btn" data-close>닫기</button></div>`); return; }
  if (b.dataset.cask) { const c = S.firms.big.find(x => x.bid === +b.dataset.cask); const opts = G.CORP_ASKS.filter(a => !(a.k === 'hq' && c.hq));
    modal(`<h2>${c.name}에 요청하기</h2><p class="lead">입주 ${Math.floor((S.day - c.since) / 365)}년째. 기업 평판·도시 매력이 높을수록 잘 들어줍니다. 1년에 한 번.</p><div class="choices" style="display:grid;gap:8px">${opts.map(a => { const ok = !a.stage || S.stage >= a.stage; return `<button class="choice" data-askgo="corp:${c.bid}:${a.k}" ${ok ? '' : 'disabled'}><b>${a.t}</b><small>${a.d}${ok ? '' : ' · 대도시부터'}</small></button>`; }).join('')}</div><div class="btns" style="margin-top:10px"><button class="btn" data-close>닫기</button></div>`); return; }
}, true);
let lastInsp = null;
// 모든 창에 닫기: 꼭 정해야 하는 결정 창도 ×로 닫을 수 있음(결재함에 남아 다시 열 수 있음)
document.addEventListener('click', e => { if (e.target.closest('#mbox [data-xclose]')) { e.stopPropagation(); closeModal(); if (S && S.pausedFor) toast('결재함에 남겨 두었습니다. 결정할 때까지 시간은 멈춰 있습니다', 3000); return; }
  if (e.target.closest('#sub [data-subclose]')) { e.stopPropagation(); if (typeof openTool === 'function') openTool(null); $('sub').style.display = 'none'; } }, true);
new MutationObserver(() => { const sub = $('sub'); if (sub) alignTables(sub); if (sub && sub.firstElementChild && !sub.querySelector(':scope > [data-subclose]')) { const x = document.createElement('button'); x.className = 'x'; x.dataset.subclose = '1'; x.setAttribute('aria-label', '닫기'); x.textContent = '×'; sub.prepend(x); } }).observe(document.getElementById('sub') || document.body, {childList: true});
document.addEventListener('click', e => { const b = e.target.closest('#info [data-ktxdir]'); if (!b || !S) return; e.stopPropagation(); const bl = S.blds[+b.dataset.ktxdir]; G.setKtxDir(S, bl.id, G.ktxDir(S, bl) + 1); if (lastInsp) inspect(lastInsp); }, true);
document.addEventListener('click', e => { // 살펴보기 창의 요금 올림·내림
  const b = e.target.closest('#info [data-fare]'); if (!b || !S) return; e.stopPropagation(); const [k, d] = b.dataset.fare.split(':'); G.setFare(S, k, G.fareLv(S, k) + +d); toast(`${FARES[k].name}: ${(FARES[k].lv[G.fareLv(S, k)][0] || 0).toLocaleString()}원`); if (lastInsp) inspect(lastInsp);
}, true);
document.addEventListener('click', async e => { // 사업 중단(공사 현황·공사장 살펴보기)
  const b = e.target.closest('[data-cancel]'); if (!b || !S || b.dataset.cancel === '') return; e.stopPropagation(); // 값 없는 data-cancel(입찰 카드)은 그쪽에서 처리
  const pid = +b.dataset.cancel, p = S.projects.find(q => q.id === pid), q = G.cancelQuote(S, pid); if (!p || !q) return;
  const msg = q.building ? `${p.name} 공사를 중단합니다. 이미 낸 기성금 ${fmtMoney(q.sunk)}은 돌려받지 못하고, 남은 계약금의 10%인 ${fmtMoney(q.penalty)}을 위약금으로 냅니다. 공사장은 철거되고 시민 신뢰가 조금 떨어집니다.` : `${p.name} 공고를 취소합니다. 아직 계약 전이라 위약금은 없습니다.`;
  if (!(await confirmBox(msg, {ok: q.building ? '공사 중단' : '공고 취소', danger: true}))) return;
  const r = G.cancelProject(S, pid); if (!r.ok) return toast(r.why);
  toast(q.building ? `${p.name} 공사를 중단했습니다` : `${p.name} 공고를 취소했습니다`); closeModal(); $('info').style.display = 'none'; hud(true);
}, true);

// 새 게임: 도시 이름 → 시장 이름 → 모습 → 지형
function wizard(){
  const st = $('start');
  const w = {city: '', name: '', gender: 'f', hair: null, outfit: null, acc: null, terrain: 'river', origin: 'official', step: 0};
  const draw = () => {
    const L = PORTRAITS[w.gender]; const uniq = a => [...new Set(a)];
    const hairs = uniq(L.map(x => x[1])); if (!hairs.includes(w.hair)) w.hair = hairs[0];
    const outs = uniq(L.filter(x => x[1] === w.hair).map(x => x[2])); if (!outs.includes(w.outfit)) w.outfit = outs[0];
    const accs = L.filter(x => x[1] === w.hair && x[2] === w.outfit).map(x => x[3]); if (!accs.includes(w.acc)) w.acc = accs[0];
    const pic = L.find(x => x[1] === w.hair && x[2] === w.outfit && x[3] === w.acc); w.portrait = pic[0];
    st.innerHTML = `<div class="wrap"><div class="wiz"><h2 style="margin:0">새 도시 만들기</h2>
    <label for="wCity">1. 도시 이름 <small style="color:var(--sub);font-weight:500">(‘시’는 빼고. 커지면 광역시·특별시로 바뀝니다)</small></label><input id="wCity" type="text" maxlength="8" placeholder="예: 햇빛" value="${esc(w.city)}">
    <label for="wName">2. 1대 시장 이름</label><input id="wName" type="text" maxlength="6" placeholder="예: 한서윤" value="${esc(w.name)}">
    <label>3. 시장 모습</label>
    <div class="maker"><div>${pimg(w.portrait, 'pv')}<button class="btn" id="wRand" style="width:100%;margin-top:8px">무작위로 만들기</button></div><div>
      <div class="pills" style="margin-bottom:10px">${[['f', '여성'], ['m', '남성']].map(([v, t]) => `<button class="pill" data-g="${v}" aria-pressed="${w.gender === v}">${t}</button>`).join('')}</div>
      <div class="tiles">${hairs.map(h => { const f = L.find(x => x[1] === h); return `<button data-h="${esc(h)}" aria-pressed="${w.hair === h}">${pimg(f[0])}${esc(h)}</button>`; }).join('')}</div>
      <div style="margin:10px 0 4px;font-weight:700;font-size:13px">의상</div><div class="pills">${outs.map(o => `<button class="pill" data-o="${esc(o)}" aria-pressed="${w.outfit === o}">${esc(o)}</button>`).join('')}</div>
      <div style="margin:10px 0 4px;font-weight:700;font-size:13px">액세서리</div><div class="pills">${accs.map(a => `<button class="pill" data-a="${esc(a)}" aria-pressed="${w.acc === a}">${esc(a)}</button>`).join('')}</div>
    </div></div>
    <label>4. 지형</label><div class="terr">${[['river', '강변 평야', '가운데로 강이 흐르는 넓은 들. 무난하게 시작'], ['basin', '산자락 분지', '산에 둘러싸인 분지. 땅을 만들기 비싸지만 아늑함'], ['coast', '해안', '동쪽이 바다. 나중에 항만을 지을 수 있음']].map(([v, t, d]) => `<button data-t="${v}" aria-pressed="${w.terrain === v}"><b>${t}</b><br><small style="color:var(--sub)">${d}</small></button>`).join('')}</div>
    <div class="btns" style="margin-top:20px"><button class="btn" id="wBack">뒤로</button><button class="btn pri" id="wGo">시작하기</button></div></div></div>`;
    $('wCity').oninput = e => w.city = e.target.value.trim(); $('wName').oninput = e => w.name = e.target.value.trim();
  };
  st.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.g) { w.gender = b.dataset.g; w.hair = null; }
    if (b.dataset.h) w.hair = b.dataset.h; if (b.dataset.o) w.outfit = b.dataset.o; if (b.dataset.a) w.acc = b.dataset.a; if (b.dataset.t) w.terrain = b.dataset.t;
    if (b.id === 'wRand') { const L = PORTRAITS[w.gender]; const p = L[Math.floor(Math.random() * L.length)]; w.hair = p[1]; w.outfit = p[2]; w.acc = p[3]; }
    if (b.id === 'wBack') return startScreen();
    if (b.id === 'wGo') { const city = (w.city || '햇빛').replace(/(시|광역시|특별시)$/, ''); const name = w.name || '한서윤';
      const s0 = G.newGame({cityName: city, terrain: w.terrain, mayor: {name, gender: w.gender, portrait: w.portrait, origin: 'official'}}); begin(s0, 0); return; }
    draw();
  };
  draw();
}

// ================= 게임 시작 =================
function begin(s, offDays){
  S = s; $('start').style.display = 'none';
  for (const id of ['top', 'tools', 'inbox', 'bottom']) $(id).hidden = false;
  if (!R) { R = new Renderer($('view'), S); bindCanvas(); requestAnimationFrame(loop); } else { R.setState(S); R.focus(S.village?.x ?? 128, S.village?.y ?? 128, 46); }
  buildStatic();
  if (offDays > 0) offline(offDays);
  setSpeed(S.pausedFor ? 0 : 1);
  hud(true);
  SV.saveSlot(slot, S);
  $('tilt').style.display = settings.tilt ? 'block' : 'none';
}
function offline(days){
  const before = {pop: S.pop, money: S.money, day: S.day, approval: S.approval, sites: S.projects.filter(p => p.status === 'build').map(p => [p.id, p.prog]), log: S.log.length};
  S.awayLog = []; G.step(S, days, true); S.pausedFor = null;
  const lines = [];
  lines.push(`${G.cityName(S)} 인구 ${fmtPop(before.pop)} → <b>${fmtPop(S.pop)}</b>`);
  lines.push(`금고 ${fmtMoney(before.money)} → <b>${fmtMoney(S.money)}</b>`);
  for (const [id, pr] of before.sites) { const p = S.projects.find(q => q.id === id); if (!p) continue; if (p.status === 'done') lines.push(`${p.name} 준공`); else if (p.phases) { const f = FAC[p.fac]; const fl = p.phase === 2 ? Math.floor(f.floors * (p.phaseP || 0)) : p.phase > 2 ? f.floors : 0; lines.push(`${p.name} ${fl ? fl + '층까지 올라감' : p.phases[p.phase][0] + ' 중'} (${Math.round(pr * 100)}% → ${Math.round(p.prog * 100)}%)`); } }
  lines.push(`지지율 ${Math.round(before.approval)}% → <b>${Math.round(S.approval)}%</b>`);
  const newLog = S.log.slice(before.log), done = newLog.filter(l => /준공|개통|출범/.test(l.text)).map(l => l.text), evs = newLog.filter(l => /폐막/.test(l.text)).map(l => l.text), vice = [...newLog.filter(l => /부시장|\(행사 달력\)|청장 .*당선/.test(l.text)).map(l => l.text), ...(S.awayLog || [])].slice(-8), bad = newLog.filter(l => l.kind === 'bad').map(l => l.text).slice(-4);
  const waiting = S.inbox.length, dp = S.pop - before.pop, dm = S.money - before.money, mo = Math.max(1, Math.round(days / 30));
  const head = dp > before.pop * .05 ? `자리 비운 ${mo}달, ${G.cityName(S)}는 부쩍 커졌다` : dm < -50 ? `자리 비운 ${mo}달, 금고가 눈에 띄게 줄었다` : evs.length ? `자리 비운 ${mo}달, 축제로 북적였던 ${G.cityName(S)}` : `자리 비운 ${mo}달, ${G.cityName(S)}는 조용히 굴러갔다`;
  const sec = (t, arr) => arr.length ? `<h3 style="font-size:14px;margin:12px 0 4px">${t}</h3><div style="font-size:13px;line-height:1.7">${arr.map(x => '· ' + esc(x)).join('<br>')}</div>` : '';
  modal(`<h2>자리 비운 동안 보고서</h2><p class="lead" style="font-size:17px;font-weight:800;color:var(--ink)">“${esc(head)}”</p><p style="color:var(--sub);font-size:13px">게임 시간으로 ${days}일(닫아둔 2분 = 하루, 최대 1년). 부시장 운영 방향: ${G.VICE_POL[S.vicePolicy || 'growth'][0]}</p>
  <div style="background:#f6f7f9;border-radius:12px;padding:12px 16px;line-height:1.9">${lines.map(l => '📰 ' + l).join('<br>')}</div>${sec('지어진 것', done.slice(-8))}${sec('열린 행사', evs)}${sec('부시장·구청장이 정한 것', vice)}${sec('안 좋은 일', bad)}
  <p style="margin-top:12px">📥 시장님 결정을 기다리는 일 <b>${waiting}건</b></p>${waiting ? `<div class="choices" style="margin-top:4px">${S.inbox.slice(0, 8).map(c => { const f = CARD_META[c.type] || (() => ['•', c.type, '']); const [ic, t, sm] = f(c); return `<button class="choice" data-opencard="${c.id}"><b>${ic} ${esc(t)}</b><small>${esc(sm || '')}</small></button>`; }).join('')}${waiting > 8 ? `<small style="color:var(--sub)">외 ${waiting - 8}건은 결재함에</small>` : ''}</div>` : ''}<div class="btns"><button class="btn pri" data-close>확인</button></div>`);
}

// ================= 정적 UI =================
const TOOLS = [['info', '🔍', '살펴보기'], ['road', '🛣️', '도로'], ['prep', '🚜', '부지조성'], ['zone', '🏘️', '구역'], ['build', '🏛️', '사업 공고'], ['event', '🎪', '행사'], ['demo', '🧱', '철거']];
const MENUS = [['promo', '승격'], ['diag', '도시 진단'], ['fin', '재정'], ['sites', '공사 현황'], ['lines', '노선'], ['gu', '구'], ['region', '광역'], ['staff', '인사'], ['corps', '회사·기업'], ['journal', '시정 일지'], ['hall', '역대 시장'], ['set', '설정']];
const LAYERS = [['', '없음'], ['lv', '지가'], ['traffic', '교통량'], ['school', '학교 범위'], ['health', '의료 범위'], ['police', '치안 범위'], ['fire', '소방 범위'], ['shop', '상권 범위'], ['park', '공원 범위'], ['transit', '대중교통'], ['subway', '지하철 노선(땅속 보기)'], ['gu', '구 경계'], ['age', '노후도'], ['pol', '공해'], ['nimby', '혐오시설'], ['terrain', '지형·조성 상태']];
function buildStatic(){
  $('tools').innerHTML = TOOLS.map(([k, ic, t]) => `<button class="tool" data-tool="${k}" aria-pressed="false"><span>${ic}</span>${t}</button>`).join('');
  $('tools').onclick = e => { const b = e.target.closest('[data-tool]'); if (!b) return; snd.click(); openTool(b.dataset.tool); };
  $('speed').innerHTML = [[0, '⏸'], [1, '1×'], [2, '2×'], [3, '4×']].map(([v, t]) => `<button data-sp="${v}" aria-label="${v ? [0, 1, 2, 4][v] + '배속' : '일시정지'}">${t}</button>`).join('');
  $('speed').onclick = e => { const b = e.target.closest('[data-sp]'); if (!b) return; const v = +b.dataset.sp;
    if (v > 0 && S && S.pausedFor) { const c = S.inbox.find(x => x.id === S.pausedFor); if (c) { lastSpeed = v; pauseReason = S.pausedFor; toast('결재가 필요한 안건이 있어 멈춰 있습니다. 먼저 처리해 주세요.'); openCard(c.id); return; } S.pausedFor = null; } // 결재 대기 중이면 배속이 튕기지 않게 이유를 알려 줌
    setSpeed(v); };
  $('menuBtns').innerHTML = MENUS.map(([k, t]) => `<button data-menu="${k}">${t}</button>`).join('');
  $('menuBtns').onclick = e => { const b = e.target.closest('[data-menu]'); if (b) { snd.click(); menu(b.dataset.menu); } };
  $('layer').innerHTML = LAYERS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  $('layer').onchange = e => R.setLayer(e.target.value || null);
  $('cards').onclick = e => { const b = e.target.closest('[data-card]'); if (b) { snd.click(); openCard(+b.dataset.card); } };
  $('miniC').onclick = e => { const r = e.target.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * G.N, y = (e.clientY - r.top) / r.height * G.N; R.focus(x, y, R.cam.position.distanceTo(R.ctrl.target)); };
  $('modal').onclick = e => { if (e.target.id === 'modal' && !$('mbox').dataset.lock) closeModal(); if (e.target.closest('[data-close]')) closeModal(); if (e.target.closest('[data-godiag]')) menu('diag'); const oc = e.target.closest('[data-opencard]'); if (oc) { closeModal(); openCard(+oc.dataset.opencard); } };
  addEventListener('keydown', e => { if (['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'Escape') { if ($('modal').style.display === 'flex' && !$('mbox').dataset.lock) closeModal(); else if (lineUI.focus && !lineUI.edit) unfocusLine(); else openTool(null); } if (e.key === ' ') { setSpeed(speed ? 0 : 1); e.preventDefault(); } if (e.key === 'q' || e.key === 'Q') rotate(-1); if (e.key === 'e' || e.key === 'E') rotate(1); if ('123'.includes(e.key)) setSpeed(+e.key); });
  addEventListener('beforeunload', () => { if (S) SV.saveSlot(slot, S); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S) SV.saveSlot(slot, S); });
}
function rotate(dir){ const c = R.ctrl, t = c.target, p = R.cam.position.clone().sub(t); p.applyAxisAngle({x: 0, y: 1, z: 0, isVector3: true}, dir * .35); R.cam.position.copy(t).add(p); }
const DAY_RATE = [0, 1 / 12, 1 / 6, 1 / 3]; let visAcc = .1;
function setSpeed(v){ speed = v; for (const b of $('speed').children) b.setAttribute('aria-pressed', +b.dataset.sp === v); }

// ================= 도구 =================
function openTool(k){
  for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === k && k !== 'info');
  const sub = $('sub'); sub.style.display = 'none'; tool = null; R && R.setPreview([]); R && R.setEvHint(null); R && R.setEvZone(null); if (R && (lineUI.edit || lineUI.focus)) { lineUI.edit = null; unfocusLine(); } R && R.setGuShow(false); $('tip').style.display = 'none';
  if (!k || k === 'info') return;
  $('info').style.display = 'none'; // 도구를 들면 살펴보기 창은 닫기
  if (k === 'road') { sub.innerHTML = `<h4>도로 <small style="color:var(--sub);font-weight:500">드래그해서 긋기</small></h4><div class="grid">${Object.entries(ROADS).map(([l, r]) => `<button class="opt" data-road="${l}" ${r.unlock > S.stage ? 'disabled' : ''}><b><span class="sw" style="background:#${r.color.toString(16).padStart(6, '0')}"></span>${r.name}</b><small>${fmtMoney(r.cost)}/칸 · ${r.unlock > S.stage ? STAGES[r.unlock - 1].name + '부터' : ['','저밀도까지','중밀도까지','고밀도·용량 ×2.5','용량 ×5·소음'][l]}</small></button>`).join('')}</div><p style="font-size:12px;color:var(--sub);margin:8px 2px 0">조성된 땅·평지에만 깔 수 있습니다. 강은 중소도시부터 다리(칸당 15억).</p>`; sub.style.display = 'block'; pickSub('road', 2); }
  if (k === 'zone') { sub.innerHTML = `<h4>구역 지정 <small style="color:var(--sub);font-weight:500">드래그로 사각형</small></h4><div class="grid">${Object.entries(ZONES).map(([z, d]) => `<button class="opt" data-zone="${z}" ${d.unlock > S.stage ? 'disabled' : ''}><b><span class="sw" style="background:#${d.color.toString(16).padStart(6, '0')}"></span>${d.name}</b><small>수요 ${S.demand[z]}${d.unlock > S.stage ? ' · ' + STAGES[d.unlock - 1].name + '부터' : ''}</small></button>`).join('')}<button class="opt" data-zone="0"><b>해제</b><small>빈 칸의 구역 지우기</small></button></div><p style="font-size:12px;color:var(--sub);margin:8px 2px 0">구역은 조성된 땅에만 지정됩니다. 도로에 닿은 칸부터 민간이 집과 가게를 짓습니다. 고밀도 아파트 단지는 택지개발 입찰로만 생깁니다.</p><div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-gridroads="1">빈 조성지에 구획도로 깔기</button>${S.stage >= 5 ? '<button class="btn" data-renew="1">🏗 재개발·도시재생 구역 고르기</button>' : ''}</div>${S.stage >= 5 ? `<p style="font-size:12px;color:var(--sub);margin:4px 2px">25년 넘은 건물이 많은 동네는 매력이 떨어집니다(정보 레이어 ‘노후도’). 노후 주택 ${Math.round((S.oldRatio || 0) * 100)}%</p>` : ''}`; sub.style.display = 'block'; pickSub('zone', 1); }
  if (k === 'prep') { tool = {type: 'prep'}; sub.innerHTML = `<h4>부지조성 공고</h4><p style="font-size:13px;line-height:1.55;margin:0">논밭·구릉·산·하천변을 드래그로 고르면 토목회사들이 입찰합니다. 조성이 끝난 땅은 구역이 없는 빈 땅이 됩니다. 그 뒤에 구역(주거·상업·산업)을 직접 지정하거나 시설을 지으세요.</p><table class="t" style="margin-top:8px">${[0, 1, 2, 4, 5].map(t => `<tr><td>${TERRAIN[t].name}</td><td class="num">${fmtMoney(TERRAIN[t].cost)}/칸</td><td class="num">${TERRAIN[t].days >= 30 ? Math.round(TERRAIN[t].days / 30) + '개월' : TERRAIN[t].days + '일'}</td></tr>`).join('')}</table><div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-prepall="0">빈 논밭 전체 조성</button><button class="btn" data-prepall="0,1">논밭+구릉 전체</button><button class="btn" data-gridroads="1">빈 조성지에 구획도로</button></div><p style="font-size:12px;color:var(--sub);margin:4px 0 0">건물·도로·이미 조성한 땅·공사 중인 땅은 빼고 고릅니다.</p>`; sub.style.display = 'block'; }
  if (k === 'demo') { tool = {type: 'demo'}; sub.innerHTML = `<h4>철거·수용</h4><p style="font-size:13px;line-height:1.55;margin:0">드래그한 칸의 건물과 도로를 철거합니다. 건물 가치의 50%를 보상금으로 냅니다. 한꺼번에 많이 수용하면 지지율이 떨어집니다.</p>`; sub.style.display = 'block'; }
  if (k === 'build') { sub.innerHTML = catalog(); sub.style.display = 'block'; }
  if (k === 'event') { if (S.stage < 3) { toast('행사는 소도시부터 열 수 있습니다'); openTool(null); return; } sub.innerHTML = evPanel(); sub.style.display = 'block'; }
  sub.onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return; snd.click();
    if (b.dataset.road) pickSub('road', +b.dataset.road); if (b.dataset.zone) pickSub('zone', +b.dataset.zone);
    if (b.dataset.renew) { tool = {type: 'renew'}; toast('재개발·도시재생할 동네를 드래그로 고르세요'); R.setLayer('age'); $('layer').value = 'age'; return; }
    if (b.dataset.fac) { tool = {type: 'fac', key: b.dataset.fac}; for (const o of sub.querySelectorAll('[data-fac]')) o.setAttribute('aria-pressed', o === b); }
    if (b.dataset.cat) { sub.innerHTML = catalog(b.dataset.cat); }
    if (b.dataset.ev) { tool = {type: 'event', key: b.dataset.ev}; for (const o of sub.querySelectorAll('[data-ev]')) o.setAttribute('aria-pressed', o === b); const A = G.evAnchorInfo(b.dataset.ev), z = G.evZone(S, b.dataset.ev); R.setEvZone(z); if (z.anchors.length) { const a = z.anchors[0]; R.focus(a.x, a.y, 50); } toast(`${EVENTS[b.dataset.ev].name}: ${A ? A.label + ' 근처 밝은 곳에서만' : '지도에서'} 열 수 있습니다. 원 안이 행사 효과 범위입니다`, 3500); }
    if (b.dataset.teamsup) { G.teamSupport(S, +b.dataset.teamsup); sub.innerHTML = evPanel(); return; }
    if (b.dataset.renew) { tool = {type: 'renew'}; toast('재개발·도시재생할 동네를 드래그로 고르세요'); R.setLayer('age'); $('layer').value = 'age'; return; }
    if (b.dataset.evgu) { if (!tool || tool.type !== 'event') { toast('행사 종류를 먼저 고르세요'); return; } const sp = G.guBestSpot(S, +b.dataset.evgu, tool.key); if (!sp) { toast('그 구에 열 만한 곳이 없습니다'); return; } const ck = G.evCheck(S, tool.key, sp[0], sp[1]); if (!ck.ok) { toast(ck.why); return; } R.focus(sp[0], sp[1], 34); evForm(tool.key, sp[0], sp[1]); return; }
    if (b.dataset.evcancel) { G.evCancel(S, +b.dataset.evcancel); sub.innerHTML = evPanel(); hud(true); }
    if (b.dataset.calrm !== undefined) { S.evCal.splice(+b.dataset.calrm, 1); sub.innerHTML = evPanel(); }
    if (b.dataset.evgo) { const e = S.events.find(x => x.id === +b.dataset.evgo); if (e) R.focus(e.x, e.y, 34); } };
}
// ================= 구 =================
function openGu(){ closeModal(); openTool(null); const sub = $('sub'); sub.innerHTML = guPanel(); sub.style.display = 'block'; sub.onclick = guClick; R.setGuShow(true); }
const starsTxt = n => '★'.repeat(n) + '☆'.repeat(5 - n);
function guCard(g){ const st = G.guStats(S, g.id), hd = g.head, parts = G.guParts(S, g.id), el = S.guElect && S.guElect.gid === g.id ? S.guElect : null;
  const hall = g.hall ? '구청 있음' : `<span class="no">구청 없음</span> <button class="btn" data-guhall="${g.id}">구청 공고</button>`;
  const head = hd ? `<div style="display:flex;gap:8px;align-items:center;margin-top:6px">${pimg(hd.portrait, '')}<div style="font-size:12.5px"><b>${esc(hd.name)}</b> 구청장 · ${esc(hd.origin)} · ${hd.appointed ? '임명' : `선출(${hd.share}%)`}<br>공약 “${esc(hd.pledge)}” · 임기 ${Math.max(0, Math.round((hd.term - S.day) / 365 * 10) / 10)}년 남음${hd.scandals ? ` · <span class="no">의혹 ${hd.scandals}건</span>` : ''}</div></div>`
    : el ? `<div style="font-size:12.5px;margin-top:6px"><b>구청장 선거 중</b> · ${el.end - S.day}일 남음${el.polls.length ? ' · 최근 여론조사 ' + g.cands.map((c, k) => `${esc(c.name)} ${Math.round(el.polls[el.polls.length - 1][k] * 100)}%`).join(', ') : ''}<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${g.cands.map((c, k) => `<button class="btn" data-guend="${k}" ${el.endorse != null ? 'disabled' : ''}>${el.endorse === k ? '✔ ' : ''}${esc(c.name)} 공개 지지</button>`).join('')}</div><small style="color:var(--sub)">지지한 후보가 이기면 충성도 +, 지면 시장 지지율 −. 끝까지 중립이면 좋은 평가.</small></div>`
    : g.cands ? `<button class="btn" data-guc="${g.id}" style="margin-top:6px">구청장 후보 보기</button>` : `<div style="font-size:12px;color:var(--sub);margin-top:4px">${G.guCanHead(S) ? (g.hall ? '곧 후보가 나옵니다' : '구청이 서면 구청장 후보가 나옵니다') : '구청장은 대도시가 되면 뽑습니다'}</div>`;
  return `<div style="border:1.5px solid ${g.color};border-radius:10px;padding:8px 10px;margin:6px 0"><div style="display:flex;align-items:center;gap:6px"><i style="width:14px;height:14px;border-radius:4px;background:${g.color};display:inline-block"></i><b>${esc(g.name)}</b><small style="color:var(--sub)">인구 ${fmtPop(st.pop)} · 일자리 ${fmtPop(st.jobs)} · 주민 만족 ${st.sat}점</small></div>
    <div style="font-size:12px;color:var(--sub);margin-top:3px">${hall}${st.lack.length ? ` · 부족: ${st.lack.join('·')}` : ''}${parts > 1 ? ` · <span class="no">땅이 ${parts}조각으로 끊김</span>` : ''}${st.pop < Math.max(30000, S.pop * .1) ? ' · <span class="no">구청 하나 두기엔 작음</span>' : ''}${g.hist.length ? ` · 작년 순위 ${g.hist[g.hist.length - 1].rank}위` : ''}</div>${head}
    <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px"><button class="btn" data-gupaint="${g.id}">경계 고치기</button><button class="btn" data-guname="${g.id}">이름</button>${hd ? `<button class="btn" data-gugrant="${g.id}">특별교부금</button>` : ''}<button class="btn" data-guev="${g.id}">구 행사</button>${hd?.appointed ? `<button class="btn" data-gufire="${g.id}">교체</button>` : ''}${!hd ? `<button class="btn" data-gudel="${g.id}">폐지</button>` : ''}</div></div>`; }
function guPanel(){
  if (S && !S.cov?.school) G.recompute(S, true);
  if (!G.guCanDraw(S)) return `<h4>구 나누기</h4><p style="font-size:13px;line-height:1.55">인구 20만이 되면 구 경계를 미리 그려 둘 수 있습니다(지금 ${fmtPop(S.pop)}명). 구청장은 대도시가 되면 뽑습니다.</p>`;
  if (tool?.type === 'gupaint') { const g = G.guList(S).find(x => x.id === tool.id); if (!g) { tool = null; return guPanel(); } const st = G.guStats(S, g.id), parts = G.guParts(S, g.id);
    return `<h4><i style="width:12px;height:12px;border-radius:3px;background:${g.color};display:inline-block"></i> ${esc(g.name)} 경계 그리기</h4><p style="font-size:12.5px;margin:0 2px 6px">지도를 드래그해 사각형으로 칠합니다. 여러 번 더해 모양을 만들고, 지우개로 덜어냅니다.</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn" data-gumode="0" aria-pressed="${!tool.erase}" style="${!tool.erase ? 'border-color:#1b2430;font-weight:800' : ''}">🖌 칠하기</button><button class="btn" data-gumode="1" aria-pressed="${!!tool.erase}" style="${tool.erase ? 'border-color:#1b2430;font-weight:800' : ''}">🧽 지우개</button></div>
      <label style="display:flex;gap:6px;align-items:center;font-size:13px;margin:8px 2px"><input type="checkbox" data-guroad ${tool.road ? 'checked' : ''}> 도로까지만 칠하기(드래그 시작 칸에서 도로를 넘지 않음)</label>
      <table class="t"><tr><td>인구</td><td class="num">${fmtPop(st.pop)}명 (시의 ${Math.round(st.share * 100)}%)</td></tr><tr><td>일자리</td><td class="num">${fmtPop(st.jobs)}</td></tr><tr><td>상권</td><td class="num">상업 일자리 ${fmtPop(st.com)}</td></tr><tr><td>세수(추정)</td><td class="num">월 ${fmtMoney(st.tax)}</td></tr><tr><td>주민 만족</td><td class="num">${st.sat}점${st.lack.length ? ` · 부족 ${st.lack.join('·')}` : ''}</td></tr><tr><td>면적</td><td class="num">${st.tiles}칸${parts > 1 ? ` · <b class="no">${parts}조각(한 덩어리여야 함)</b>` : ''}</td></tr></table>
      ${st.pop < Math.max(30000, S.pop * .1) ? '<p class="no" style="font-size:12.5px">인구 3만 또는 시의 10%보다 작으면 구청 하나 두기엔 작습니다.</p>' : ''}
      <div style="display:flex;gap:6px;margin-top:8px"><button class="btn primary" data-gudone>다 그렸음</button></div>`; }
  const gs = G.guList(S);
  return `<h4>구 <small style="color:var(--sub);font-weight:500">${gs.length}/${G.guMax(S)}개 · 어느 구에도 안 든 땅은 시 직할</small></h4>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px"><button class="btn" data-guauto>자동 추천으로 나누기</button><button class="btn" data-gunew ${gs.length >= G.guMax(S) ? 'disabled' : ''}>+ 새 구 그리기</button></div>
    <p style="font-size:12px;color:var(--sub);margin:2px">자동 추천은 큰 도로·강·국도를 경계로, 사람 사는 곳을 비슷하게 나눕니다. 그린 뒤 경계를 손으로 고칠 수 있습니다.</p>
    ${gs.map(guCard).join('')}`; }
async function guClick(e){ const b = e.target.closest('button, input'); if (!b || b.disabled) return; snd.click(); const sub = $('sub');
  if (b.dataset.guauto !== undefined) { if (G.guList(S).length && !(await confirmBox('지금 그려 둔 구를 모두 지우고 자동으로 다시 나눕니다.', {ok: '다시 나누기'}))) return; const r = G.guAuto(S); toast(r.ok ? `${r.n}개 구로 나눴습니다. 이름과 경계를 다듬어 보세요` : r.why); }
  if (b.dataset.gunew !== undefined) { const used = new Set(G.guList(S).map(g => g.name)); const sug = ['중구', '동구', '서구', '남구', '북구', '강동구', '강서구'].find(n => !used.has(n)) || '새구'; const name = await promptBox('새 구 이름', sug); if (!name) return; const r = G.guNew(S, name.endsWith('구') ? name : name + '구'); if (!r.ok) { toast(r.why); return; } tool = {type: 'gupaint', id: r.g.id, erase: false, road: true}; }
  if (b.dataset.gupaint) { tool = {type: 'gupaint', id: +b.dataset.gupaint, erase: false, road: true}; }
  if (b.dataset.gumode) tool.erase = b.dataset.gumode === '1';
  if (b.dataset.guroad !== undefined) { tool.road = b.checked; return; }
  if (b.dataset.gudone !== undefined) { const g = G.guList(S).find(x => x.id === tool.id); tool = null; if (g && G.guParts(S, g.id) > 1) toast(`${g.name} 땅이 끊겨 있습니다. 한 덩어리가 되게 이어 주세요`, 3500); else if (g && !g.hall) toast(`${g.name}: 구 안에 구청을 공고하면 출범합니다`, 3500); }
  if (b.dataset.guname) { const g = G.guList(S).find(x => x.id === +b.dataset.guname); const name = await promptBox('구 이름', g.name); if (name) G.guRename(S, g.id, name.endsWith('구') ? name : name + '구'); }
  if (b.dataset.gudel) { if (await confirmBox('이 구를 없애고 시 직할로 돌립니다.', {ok: '폐지', danger: true})) G.guRemove(S, +b.dataset.gudel); }
  if (b.dataset.guhall) { const g = G.guList(S).find(x => x.id === +b.dataset.guhall); openTool('build'); $('sub').style.display = 'none'; tool = {type: 'fac', key: 'gu'}; R.setGuShow(true); toast(`${g.name} 안에 구청 자리를 고르세요`); return; }
  if (b.dataset.guc) { const c = S.inbox.find(x => x.type === 'guhead' && x.gid === +b.dataset.guc); if (c) openCard(c.id); else { const g = G.guList(S).find(x => x.id === +b.dataset.guc); guHeadModal({id: -1, gid: g.id}); } return; }
  if (b.dataset.guend) { G.guEndorse(S, +b.dataset.guend); }
  if (b.dataset.gugrant) { const r = G.guGrant(S, +b.dataset.gugrant); toast(r.ok ? `특별교부금 ${fmtMoney(r.amt)}. 구청이 부족한 시설부터 짓습니다. 다른 구는 서운해합니다` : r.why); hud(true); }
  if (b.dataset.gufire) { if (await confirmBox('임명한 구청장을 교체합니다. 지지율 −2, 구 주민 불만.', {ok: '교체', danger: true})) G.guDismiss(S, +b.dataset.gufire); }
  if (b.dataset.guev) { openTool('event'); toast('행사 종류를 고른 뒤 아래 구 버튼을 누르세요'); return; }
  sub.innerHTML = guPanel(); R.setGuShow(true); }
function guHeadModal(c){ const g = G.guList(S).find(x => x.id === c.gid); if (!g?.cands) { modal(`<h2>구청장</h2><p class="lead">후보가 없습니다.</p>`); return; } let talk = {};
  const draw = () => { const cost = 2 + S.stage * .4;
    const cards = g.cands.map((p, k) => `<div class="person" style="text-align:left;cursor:default">${pimg(p.portrait)}<b style="font-size:15px">${esc(p.name)}</b><div style="font-size:12.5px;color:var(--sub)">${esc(p.origin)} · ${p.lean}</div><div style="font-size:13px;margin:4px 0">“${esc(p.pledge)}”</div>
      <dl><dt>상인 평판</dt><dd>${starsTxt(p.mer)}<br><small>“${esc(p.merLine)}”</small></dd><dt>주민 평판</dt><dd>${starsTxt(p.resi)}<br><small>“${esc(p.resLine)}”</small></dd>
      ${p.rumors.map(r => `<dt>소문</dt><dd style="font-size:12px">“${esc(r.t)}”<br><small style="color:var(--sub)">${esc(r.src)} · 신빙도 ${r.cred}</small></dd>`).join('')}
      ${Object.entries(p.rev).map(([k, v]) => `<dt>${({adm: '행정력', biz: '상권 감각', integ: '청렴도', loyal: '충성도'})[k]}</dt><dd><b>${v}</b> (조사)</dd>`).join('')}</dl>
      ${talk[k] ? `<p style="font-size:12.5px;background:#f6f8fa;border-radius:8px;padding:6px 8px">${esc(talk[k])}</p>` : ''}
      <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px"><button class="btn pri" data-gap="${k}">임명</button><button class="btn" data-gpr="${k}" ${(S.guProbes || []).some(x => x.gid === g.id && x.k === k) ? 'disabled' : ''}>${(S.guProbes || []).some(x => x.gid === g.id && x.k === k) ? '조사 중(15일)' : '평판 조사 1억'}</button><button class="btn" data-gtk="${k}">면담</button></div></div>`).join('');
    modal(`<h2>${esc(g.name)}청장 정하기</h2><p class="lead">진짜 실력은 고른 뒤에야 드러납니다. 상인 평판은 상권 감각, 주민 평판은 행정력과 대체로 맞고, 소문은 신빙도가 높을수록 사실일 가능성이 큽니다.</p><div class="people">${cards}</div>
      <div class="btns" style="margin-top:12px"><button class="btn" data-gel>구청장 선거 열기 (${fmtMoney(cost)}, 30일)</button><button class="btn" data-glater>나중에</button></div><p style="font-size:12px;color:var(--sub)">임명하면 고른 사람이 되고 충성도가 오르지만, 잘못되면 시장 책임입니다. 선거를 열면 주민 지지율이 오르지만 누가 될지 모릅니다.</p>`, !!S.pausedFor);
    $('mbox').onclick = e => { const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.gap) { G.guAppoint(S, g.id, +b.dataset.gap); closeModal(); unpause(); snd.ok(); hud(true); if ($('sub').style.display === 'block' && $('sub').innerHTML.includes('구 <small')) $('sub').innerHTML = guPanel(); return; }
      if (b.dataset.gpr) { const r = G.guProbe(S, g.id, +b.dataset.gpr); if (!r.ok) toast(r.why || '조사할 수 없음'); else toast('평판 조사를 맡겼습니다. 15일 뒤 결과가 나옵니다'); draw(); return; }
      if (b.dataset.gtk) { talk[+b.dataset.gtk] = G.guTalk(S, g.id, +b.dataset.gtk); draw(); return; }
      if (b.dataset.gel !== undefined) { const r = G.guElectStart(S, g.id); if (!r.ok) { toast(r.why); return; } closeModal(); unpause(); toast('구청장 선거를 공고했습니다. 30일 뒤 결과가 나옵니다. 구 화면에서 후보를 공개 지지할 수 있습니다', 4000); hud(true); return; }
      if (b.dataset.glater !== undefined) { if (c.id > 0) resolve(c.id, 0); else closeModal(); return; } }; };
  draw(); }
// ================= 광역(라이벌 도시) =================
const LINK_NM = ['연결 안 됨', '국도', '고속도로', '철도'];
function regionMenu(sel){ G.ensureRivals(S); const rs = S.rivals, F = S.rivalFlow || [];
  const pos = {동: [470, 160], 서: [70, 160], 남: [270, 290], 북: [270, 30]}; const rad = p => 14 + Math.sqrt(p) / 18;
  const col = f => f >= 70 ? '#27ae60' : f < 30 ? '#e74c3c' : '#f2a33a';
  let svg = `<svg viewBox="0 0 540 320" style="width:100%;max-width:640px;display:block;margin:0 auto">`;
  for (const r of rs) { const [x, y] = pos[r.dir] || [270, 160], f = F.find(q => q.id === r.id) || {}, lk = f.lk || 0; if (lk) svg += `<line x1="270" y1="160" x2="${x}" y2="${y}" stroke="#7f8c8d" stroke-width="${[0, 2, 6, 4][lk]}" ${lk === 3 ? 'stroke-dasharray="8 6"' : ''}/>`;
    const mx = (270 + x) / 2, my = (160 + y) / 2; if (lk) svg += `<text x="${mx}" y="${my - 6}" font-size="11" text-anchor="middle" fill="#34495e">${f.outC ? '→' + fmtPop(f.outC) + ' 출근 ' : ''}${f.inC ? '←' + fmtPop(f.inC) + ' 출근 ' : ''}${f.mig ? (f.mig > 0 ? '이사 →' : '이사 ←') + fmtPop(Math.abs(f.mig)) + '/월' : ''}</text>`; }
  svg += `<circle cx="270" cy="160" r="${rad(S.pop)}" fill="#1d3f73"/><text x="270" y="${160 + rad(S.pop) + 14}" font-size="13" font-weight="800" text-anchor="middle">${esc(G.cityName(S))}</text>`;
  for (const r of rs) { const [x, y] = pos[r.dir] || [270, 160]; svg += `<g data-rv="${r.id}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${Math.min(60, rad(r.pop))}" fill="${col(r.friend)}" opacity=".85"/><text x="${x}" y="${y + 4}" font-size="12" font-weight="800" text-anchor="middle" fill="#fff">${esc(r.name)}</text><text x="${x}" y="${y + Math.min(60, rad(r.pop)) + 13}" font-size="11" text-anchor="middle" fill="#5b6673">${fmtPop(r.pop)} · ${r.metro ? '수도권' : G.RIVAL_TYPES[r.type].name}</text></g>`; }
  svg += '</svg>';
  const rows = [{name: G.cityName(S), pop: S.pop, jobs: S.jobs, attr: S.attract, corps: S.firms.big.length, me: true}, ...rs.filter(r => !r.metro).map(r => ({name: r.name, pop: r.pop, jobs: r.jobs, attr: r.attr, corps: r.corps.length}))].sort((a, b) => b.pop - a.pop);
  const r = sel && rs.find(x => x.id === sel);
  let card = ''; if (r) { const f = F.find(q => q.id === r.id) || {}, uc = G.unionCheck(S, r), my = (S.contracts || []).filter(c => c.rid === r.id);
    card = `<div style="border:1.5px solid var(--line);border-radius:12px;padding:12px;margin-top:10px"><div style="display:flex;gap:12px;align-items:center">${pimg(r.mayor.portrait)}<div><b style="font-size:16px">${esc(r.name)}</b> · ${r.metro ? '수도권 대도시' : G.RIVAL_TYPES[r.type].name} · ${STAGES[(r.stage || 1) - 1]?.name || ''}<br><small>${esc(r.mayor.name)} 시장 · ${r.metro ? '' : G.RIVAL_TYPES[r.type].desc}</small><br><small>인구 ${fmtPop(r.pop)} · 일자리 ${fmtPop(r.jobs)} · 매력 ${Math.round(r.attr)} · 대기업 ${r.corps.length} · 연결: <b>${LINK_NM[f.lk || 0]}</b></small></div></div>
      <p style="margin:8px 0 4px">우호도 <b style="color:${col(r.friend)}">${Math.round(r.friend)}</b>${r.coop ? ' · <b class="ok">상부상조 중(서로 성장 +)</b>' : ''}${r.focus ? ` · 지금 ${({y: '청년', f: '가족', o: '어르신'})[r.focus]} 유치에 집중` : ''} ${r.why.length ? `<small style="color:var(--sub)">(${r.why.slice(0, 3).map(esc).join(' · ')})</small>` : ''}</p>
      ${!f.lk ? `<p style="font-size:12.5px;color:var(--sub)">${r.dir === '동' || r.dir === '서' ? '국도가 시 경계에 닿아 있으면 연결됩니다.' : `시 ${r.dir}쪽 경계까지 도로를 내면 연결됩니다.`} 연결되지 않으면 거래·통근·이사가 거의 없습니다.</p>` : ''}
      ${my.length ? `<p style="font-size:13px">거래 중: ${my.map(c => `${G.CONTRACTS[c.kind].name}(월 ${fmtMoney(c.price)}, ${G.dateStr(S, c.until)}까지) <button class="btn" data-ckill="${r.id}:${c.kind}" style="padding:0 6px">해지</button>`).join(' · ')}</p>` : ''}
      ${f.lk && !r.metro ? `<h4 style="margin:8px 0 4px">거래 제안</h4><div style="display:flex;flex-wrap:wrap;gap:6px">${Object.entries(G.CONTRACTS).map(([k, c]) => `<button class="btn" data-csign="${r.id}:${k}:5">${c.name} · 월 ${fmtMoney(G.contractQuote(S, r, k, 5))}(5년)</button>`).join('')}</div><small style="color:var(--sub)">우호도 70 이상이면 20% 할인, 30 미만이면 비쌉니다. 중도 해지하면 위약금과 우호도 −.</small>` : ''}
      ${!r.metro ? `<h4 style="margin:10px 0 4px">통합</h4>${uc.ok ? (() => { const y = G.unionYes(S, r, 2); return `<p style="font-size:13px">${uc.kind} 가능 · 약속 2개(세율 5년 동결, 구청 설치) 기준 예상 찬성률: 우리 ${y.ours}%, ${esc(r.name)} ${y.theirs}%</p><button class="btn primary" data-union="${r.id}">통합 논의 시작(6개월 뒤 주민투표)</button>`; })() : `<p style="font-size:12.5px;color:var(--sub)">${esc(uc.why)}</p>`}` : ''}</div>`; }
  modal(`<h2>광역</h2><p class="lead">지도 밖 이웃 도시들도 자라고 있습니다. 원 크기는 인구, 색은 우호도(초록 협력 · 주황 중립 · 빨강 냉랭). 도시를 누르면 자세히 봅니다.</p>${svg}
    <table class="t" style="margin-top:8px"><tr><th>순위</th><th>도시</th><th>인구</th><th>일자리</th><th>매력</th><th>대기업</th></tr>${rows.map((x, k) => `<tr style="${x.me ? 'font-weight:800' : ''}"><td>${k + 1}</td><td>${esc(x.name)}</td><td class="num">${fmtPop(x.pop)}</td><td class="num">${fmtPop(x.jobs)}</td><td class="num">${Math.round(x.attr)}</td><td class="num">${x.corps}</td></tr>`).join('')}</table>
    <p style="font-size:12.5px;color:var(--sub)">밖으로 출근 ${fmtPop(S.commute?.out || 0)}명 · 들어오는 출근 ${fmtPop(S.commute?.in || 0)}명${S.rep.includes('베드타운') ? ' · <b>베드타운</b>' : ''}${S.rep.includes('일자리 도시') ? ' · <b>일자리 도시</b>' : ''}${S.union ? ` · 통합 주민투표 ${G.dateStr(S, S.union.vote)}` : ''}</p>${card}`);
  $('mbox').onclick = e => { const g = e.target.closest('[data-rv]'); if (g) { regionMenu(g.dataset.rv); return; } const b = e.target.closest('button'); if (!b) return; if (e.target.closest('[data-close]')) return closeModal();
    if (b.dataset.csign) { const [rid, k, y] = b.dataset.csign.split(':'); const res = G.contractSign(S, rid, k, +y); toast(res.ok ? `${G.CONTRACTS[k].name} 계약` : res.why); regionMenu(rid); hud(true); }
    if (b.dataset.ckill) { const [rid, k] = b.dataset.ckill.split(':'); G.contractBreak(S, rid, k); regionMenu(rid); }
    if (b.dataset.union) { const res = G.unionStart(S, b.dataset.union, 2); toast(res.ok ? '통합 논의를 시작했습니다. 6개월 뒤 양쪽 주민투표' : res.why); regionMenu(b.dataset.union); } };
  for (const im of $('mbox').querySelectorAll('img')) im.style.cssText = 'width:64px;height:64px;border-radius:10px;object-fit:cover;object-position:50% 20%'; }
function endingModal(c){ const E = G.endingData(S);
  modal(`<div style="text-align:center"><div style="font-size:13px;letter-spacing:.2em;color:var(--sub)">THE END</div><h2 style="font-size:26px;margin:6px 0">${esc(G.cityName(S))}, 여기까지입니다</h2><p class="lead" style="font-size:16px">플레이해 주셔서 고맙습니다.</p>
    <div style="margin:14px auto;padding:14px 18px;background:#1b2430;color:#fff;border-radius:14px;max-width:560px"><div style="font-size:20px;font-weight:800">${esc(E.verdict[0])}</div><div style="opacity:.85;margin-top:4px">${esc(E.verdict[1])}</div></div></div>
    <h3 style="font-size:15px">결과 리포트</h3><table class="t">${E.stats.map(([a, b]) => `<tr><td>${a}</td><td class="num">${esc(b)}</td></tr>`).join('')}</table>
    ${E.ach.length ? `<p style="font-size:13px;margin-top:8px">🏅 ${E.ach.map(esc).join(' · ')}</p>` : ''}
    <h3 style="font-size:15px;margin-top:14px">주민들이 보낸 롤링페이퍼</h3>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;padding:10px;background:#f4efe6;border-radius:14px">${E.notes.map((n, k) => `<div style="background:${n.col};padding:14px 14px 12px;border-radius:4px;box-shadow:0 3px 8px rgba(0,0,0,.12);transform:rotate(${[-2, 1.5, -1, 2, -1.5, 1][k % 6]}deg);font-family:'Nanum Pen Script','Gaegu',cursive,sans-serif;font-size:17px;line-height:1.45">${esc(n.text)}<div style="text-align:right;font-size:14px;margin-top:8px;color:#555">— ${esc(n.who)}</div></div>`).join('')}</div>
    <div class="btns" style="margin-top:14px;justify-content:center"><button class="btn pri" data-endgo>계속 플레이하기</button><button class="btn" data-endtitle>처음 화면으로</button></div>`, true);
  $('mbox').onclick = async e => { if (e.target.closest('[data-endgo]')) { if (c && c.id > 0) resolve(c.id, 0); else closeModal(); unpause(); return; } if (e.target.closest('[data-endtitle]')) { if (c && c.id > 0) G.resolveCard(S, c.id, 0); await SV.saveSlot(slot, S); closeModal(); for (const id of ['top', 'tools', 'inbox', 'bottom']) $(id).hidden = true; $('sub').style.display = 'none'; $('info').style.display = 'none'; S = null; startScreen(); } }; }
function corpBidModal(c){ const corp = CORPS.find(x => x.id === c.corp), cb = S.corpBid; if (!cb) { modal('<h2>유치전 종료</h2>'); return; } const st = cb.offer || {tax: 1, land: 0, infra: false};
  const draw = () => { const sc = G.corpBidScores(S, c.corp, st), W = sc.w, nm = {labor: '인력', land: '부지', hw: '고속도로', tax: '세금 혜택'};
    const opt = (g, v, t, sub) => `<button class="choice" data-cbo="${g}:${v}" style="${st[g] === v ? 'border-color:#1b2430;background:#f1f4f7' : ''}"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    modal(`<h2>🏭 ${corp.name} 지역 유치전</h2><p class="lead">${corp.name}(일자리 ${corp.jobs.toLocaleString()}개)가 지역에서 공장 부지를 찾습니다. 이웃 도시들도 제안서를 냈습니다(내용은 비공개). ${G.dateStr(S, cb.until)}에 발표합니다.</p>
      <p style="font-size:13px">기업이 보는 것: ${Object.entries(W).map(([k, v]) => `${nm[k]} ${Math.round(v * 100)}%`).join(' · ')}</p>
      <h3 style="font-size:15px">법인세 감면</h3><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${[['없음', '세수 그대로'], ['3년', ''], ['5년', ''], ['10년', '그동안 산업 세수 없음']].map(([t, d], k) => opt('tax', k, t, d)).join('')}</div>
      <h3 style="font-size:15px;margin-top:10px">부지</h3><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">${opt('land', 0, '분양가대로', '분양 수입')}${opt('land', 1, '반값', '')}${opt('land', 2, '무상', '수입 없음')}</div>
      <h3 style="font-size:15px;margin-top:10px">인프라 약속</h3><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px">${opt('infra', false, '약속 안 함', '')}${opt('infra', true, '진입로 4차로·전력 전용선', '1년 안에 안 지키면 벌칙')}</div>
      <div style="margin-top:12px;padding:10px 12px;background:#f6f8fa;border-radius:10px;font-size:13.5px">우리 예상 점수 <b>${Math.round(sc.usTotal)}점</b> (${Object.entries(sc.us).map(([k, v]) => `${nm[k]} ${Math.round(Math.min(1.3, v) * 100)}`).join(' · ')})<br><small style="color:var(--sub)">인력은 약속이 아니라 지금 값(청년 인구 + 연결된 이웃에서 출근 가능 인원)입니다.</small></div>
      <div class="btns" style="margin-top:10px"><button class="btn pri" data-cbgo>이 조건으로 제출</button><button class="btn" data-cbno>참가 안 함</button></div>`, !!S.pausedFor);
    $('mbox').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.cbo) { const [g, v] = b.dataset.cbo.split(':'); st[g] = g === 'infra' ? v === 'true' : +v; draw(); return; }
      if (b.dataset.cbgo !== undefined) { cb.offer = {...st}; resolve(c.id, 0); toast('제안서를 냈습니다. 발표일에 점수표가 나옵니다'); }
      if (b.dataset.cbno !== undefined) { cb.offer = {tax: 0, land: 0, infra: false, skip: true}; S.corpBid = null; resolve(c.id, 1); } }; };
  draw(); }
function renewForm(cells){ const a = G.areaInfo(S, cells); if (a.n < 6) { toast('건물이 6채 이상인 동네를 골라 주세요'); return; } const st = {mode: 'renew', rent: .15, far: false, brief: false};
  const draw = () => { const cons = a.consent + (st.brief ? 10 : 0), cost = st.mode === 'regen' ? 2 + a.n * .15 : (st.brief ? 1 + a.n * .05 : 0) + a.n * .3 * (1 + st.rent * 2);
    const opt = (g, v, t, sub) => `<button class="choice" data-rf="${g}:${v}" style="${st[g] === v ? 'border-color:#1b2430;background:#f1f4f7' : ''}"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    modal(`<h2>🏗 ${G.dongOf(S, cells[0][0], cells[0][1])}동 정비</h2><p class="lead">건물 ${a.n}채 중 25년 넘은 노후 건물 ${Math.round(a.oldR * 100)}% · 주민 ${fmtPop(a.pop)}명 · 지금 지가 ${Math.round(a.lv)} → 재개발 뒤 예상 ${Math.round(a.after)}</p>
      <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">${opt('mode', 'renew', '재개발', '철거 후 고밀도 새 단지. 1년 이주·2~3년 공사 동안 인구 감소, 완공 때 크게 회복')}${opt('mode', 'regen', '도시재생', '벽화·카페거리·청년창업 공간. 인구는 덜 늘지만 반발 없음, 청년 매력·행사장 효과')}</div>
      ${st.mode === 'renew' ? `<h3 style="font-size:15px;margin-top:10px">임대주택 비율</h3><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">${[0, .15, .3].map(v => opt('rent', v, Math.round(v * 100) + '%', v ? '청년 매력 +, 시 부담 ↑' : '시 부담 적음')).join('')}</div>
      <h3 style="font-size:15px;margin-top:10px">용적률</h3><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px">${opt('far', false, '보통', '중밀도')}${opt('far', true, '높음', '고밀도, 공사 1년 더, 혼잡 ↑')}</div>
      <label style="display:flex;gap:6px;align-items:center;margin-top:10px"><input type="checkbox" data-rbrief ${st.brief ? 'checked' : ''}> 주민 설명회 열기(동의율 +10%)</label>
      <p>예상 주민 동의율 <b class="${cons >= 75 ? 'ok' : 'no'}">${cons}%</b> (조합 설립 기준 75%)</p>` : ''}
      <p>시 부담 <b>${fmtMoney(cost)}</b></p><div class="btns"><button class="btn pri" data-rgo>시작</button><button class="btn" data-close>취소</button></div>`);
    $('mbox').onclick = e => { const cb = e.target.closest('[data-rbrief]'); if (cb) { st.brief = cb.checked; draw(); return; } const b = e.target.closest('button'); if (!b) return; if (b.dataset.rf) { const [g, v] = b.dataset.rf.split(':'); st[g] = g === 'rent' ? +v : g === 'far' ? v === 'true' : v; draw(); return; }
      if (b.dataset.rgo !== undefined) { const r = G.renewStart(S, cells, st.mode, st); closeModal(); if (r.ok) { snd.ok(); toast(st.mode === 'regen' ? '도시재생 사업을 시작했습니다' : '재개발 조합이 섰습니다. 1년 이주 뒤 철거·신축'); tool = null; hud(true); } else { snd.no(); toast(r.why, 4000); } }
      if (b.dataset.close !== undefined) closeModal(); }; };
  draw(); }
// ================= 노선 탭 =================
const lineUI = {focus: null, edit: null};
function stopAt(kind, t){ if (!t) return null; if (kind === 'tour') { const o = S.occ[G.IDX(t.x, t.y)], b = o && S.blds[o]; return G.tourOk(b) ? b : null; } if (kind === 'bus') return Object.values(S.blds).find(b => b.fac === 'bus' && b.x === t.x && b.y === t.y); const o = S.occ[G.IDX(t.x, t.y)], b = o && S.blds[o]; return b && b.fac === 'subway' ? b : null; }
function roadPath(a, b){ // 두 칸 사이 도로 최단 경로
  const N = G.N, s0 = nearRoadTile(a), t0 = nearRoadTile(b); if (s0 < 0 || t0 < 0) return [[a.x, a.y], [b.x, b.y]];
  const prev = new Int32Array(N * N).fill(-1); prev[s0] = s0; const q = [s0];
  for (let h = 0; h < q.length && prev[t0] < 0; h++) { const i = q[h], x = i % N, y = (i / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = G.IDX(x + dx, y + dy); if (S.road[j] && prev[j] < 0) { prev[j] = i; q.push(j); } } }
  if (prev[t0] < 0) return [[a.x, a.y], [b.x, b.y]]; const out = []; for (let i = t0; ; i = prev[i]) { out.push([i % N, (i / N) | 0]); if (i === s0) break; } return out.reverse(); }
function nearRoadTile(b){ const w = b.w || 1, h = b.h || 1; for (let r = 0; r <= 2; r++) for (let y = b.y - r; y < b.y + h + r; y++) for (let x = b.x - r; x < b.x + w + r; x++) { const i = G.IDX(x, y); if (S.road[i]) return i; } return -1; }
function lineFocusData(kind, no, stops, color){ if (kind === 'tour') color = '#8e44ad'; const pts = stops.map(b => [b.x + (b.w || 1) / 2 - .5, b.y + (b.h || 1) / 2 - .5]); let path = [];
  if (kind === 'bus' || kind === 'tour') for (let k = 1; k < stops.length; k++) path = path.concat(roadPath(stops[k - 1], stops[k]));
  return {kind: kind === 'tour' ? 'bus' : kind, no, color, stops: pts, path}; }
function focusLine(kind, no, keepCam){ const ln = (kind === 'bus' ? G.busLines(S) : G.metroNet(S)).find(l => l.no === no); if (!ln) { R.setLineFocus(null); lineUI.focus = null; return; }
  lineUI.focus = {kind, no}; R.setLineFocus(lineFocusData(kind, no, ln.stops, ln.color));
  if (!keepCam && ln.stops.length) { const xs = ln.stops.map(b => b.x), ys = ln.stops.map(b => b.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); R.focus(cx, cy, Math.max(30, ext * 1.6 + 16)); } }
function unfocusLine(){ lineUI.focus = null; R.setLineFocus(null); if (R.labelBox) R.labelBox.style.opacity = ''; }
function openLines(){ closeModal(); openTool(null); const sub = $('sub'); sub.innerHTML = linesPanel(); sub.style.display = 'block'; sub.onclick = linesClick; }
function lineRow(kind, ln){ const st = G.lineStats(S, kind, ln), key = kind + ':' + ln.no, cars = G.lineCars(S, key), on = lineUI.focus && lineUI.focus.kind === kind && lineUI.focus.no === ln.no;
  const kinds = kind === 'bus' ? (S.busNet?.lines.find(l => l.no === ln.no)?.kinds || {}) : {}; const dest = Object.keys(kinds).map(k => ({school: '학교', health: '병원', shop: '마트', culture: '문화', univ: '대학'}[k])).filter(Boolean).join('·');
  const nw = 'white-space:nowrap;flex-shrink:0';
  return `<div style="border:${on ? 2.5 : 1.5}px solid ${on ? ln.color : 'var(--line)'};border-radius:10px;padding:8px 10px;margin:6px 0;${on ? 'background:#fafbfc' : ''}"><div style="display:flex;align-items:center;gap:6px"><i style="width:14px;height:14px;border-radius:50%;background:${ln.color};display:inline-block;${nw}"></i><b style="${nw}">${ln.no}호선</b>${ln.wide ? `<span style="background:#e7f1fb;color:#1f4fa3;border-radius:6px;padding:1px 6px;font-size:11.5px;font-weight:700;${nw}">광역</span>` : ''}<span style="flex:1"></span><button class="btn" data-lf="${key}" style="${nw};padding:4px 10px;${on ? `background:${ln.color};color:#fff;border-color:${ln.color}` : ''}">${on ? '끄기' : '보기'}</button><button class="btn" data-le="${key}" style="${nw};padding:4px 10px">편집</button></div>
    <div style="font-size:12px;color:var(--sub);margin-top:3px">${ln.stops.length}${kind === 'sub' ? '역' : '곳'}${dest ? ' · ' + dest : ''}${ln.loop ? ' · 순환' : ''}</div>
    <div style="font-size:12px;color:var(--sub);margin-top:3px;display:flex;align-items:center;gap:4px;flex-wrap:wrap"><span style="${nw}">하루 ${fmtPop(st.riders)}명</span>·<span style="${nw}">운행 ${cars ? cars + '대' : `자동 ${st.cars}대`}</span><button class="btn" data-lc="${key}:-1" style="padding:0 8px;${nw}">−</button><button class="btn" data-lc="${key}:1" style="padding:0 8px;${nw}">+</button>·<span style="${nw}">운영비 월 ${fmtMoney(st.cost)}</span>${kind === 'sub' ? `·<span style="${nw}">길이 ${Math.round(ln.len)}칸</span>` : ''}</div></div>`; }
function busOfficerBox(){ const p = S.officials.dir.traffic; if (S.stage < 3) return ''; const box = 'background:#f6f8fa;border-radius:10px;padding:8px 10px;font-size:12.5px;margin:4px 0;line-height:1.5';
  if (!p) return `<div style="${box}">🧑‍💼 노선 짜기가 번거로우면 <b>버스노선 전담 주무관</b>을 채용하세요. 주민 민원과 추천대로 정류장·노선을 대신 만들고 보고만 올립니다.<br><button class="btn" data-hirebus style="margin-top:4px">채용 후보 보기</button></div>`;
  const r = S.busReport; return `<div style="${box}">🧑‍💼 <b>버스노선 전담 주무관 ${esc(p.name)}</b> <label style="float:right;white-space:nowrap"><input type="checkbox" data-autobus ${S.auto.traffic ? 'checked' : ''}> 맡기기</label><br>${r ? `최근 보고(${G.dateStr(S, r.day)}): ${r.lines.map(esc).join(' / ')}` : '아직 보고 없음. 민원이 오거나 불편한 동네가 생기면 알아서 잇습니다.'}</div>`; }
function linesPanel(){
  if (lineUI.edit) return lineEditPanel();
  const bl = G.busLines(S), ml = G.metroNet(S), tm = G.countFac(S, 'terminal'), adv = S.stage >= 3 ? G.busAdvice(S) : null;
  return `<h4>노선 <small style="color:var(--sub);font-weight:500">노선을 누르면 그 노선만 보입니다</small></h4>
    ${busOfficerBox()}
    <h4 style="margin-top:6px">🚌 버스</h4>${bl.length ? bl.map(l => lineRow('bus', l)).join('') : '<p style="font-size:12.5px;color:var(--sub);margin:2px">아직 버스 정류장이 없습니다.</p>'}
    ${S.stage >= 3 ? `<button class="btn" data-lnew="bus">+ 새 버스 노선 짜기</button>${adv?.items?.[0] ? ` <button class="btn" data-ladv>추천: ${adv.items[0].label} ${adv.items[0].dong} → ${adv.items[0].dest.name}</button>` : ''}` : ''}
    ${tm ? `<p style="font-size:12.5px;margin:8px 2px">🚍 <b>시외버스</b> 터미널 ↔ 국도 끝(라이벌 도시 방향) 운행 중${S.stage >= 4 ? ' · 버스 노선 정류장을 국도 끝(시 경계)까지 이으면 <b>광역버스</b>가 됩니다(연결성 +)' : ''}</p>` : S.stage >= 3 ? '<p style="font-size:12px;color:var(--sub);margin:8px 2px">버스터미널을 지으면 라이벌 도시로 가는 시외버스가 다닙니다.</p>' : ''}
    <h4 style="margin-top:10px">🚇 지하철</h4>${ml.length ? ml.map(l => lineRow('sub', l)).join('') : `<p style="font-size:12.5px;color:var(--sub);margin:2px">${S.stage >= 5 ? '사업 공고 → 교통 → 지하철역을 지으면 호선이 생깁니다.' : '중견도시부터 지하철역을 지을 수 있습니다.'}</p>`}
    ${ml.length ? `<button class="btn" data-lnew="sub">+ 새 지하철 노선 짜기</button> <small style="color:var(--sub)">새 구간은 칸당 ${fmtMoney(G.SUB_TUNNEL)} 터널 공사비</small>` : ''}
    <h4 style="margin-top:10px">🎒 관광 코스</h4>${(() => { const t = G.tourInfo(S); return S.tour?.length ? `<p style="font-size:12.5px;margin:2px">${S.tour.map(id => S.blds[id] ? FAC[S.blds[id].fac].name : '').filter(Boolean).join(' → ')} · 만족도 ${Math.round(t.q * 100)}점${t.why?.length ? ' · ' + t.why.join(', ') : ''}</p>` : '<p style="font-size:12.5px;color:var(--sub);margin:2px">랜드마크·시장·공원을 이어 관광 코스를 만들면 관광버스가 돌고 관광 수입이 늘어납니다.</p>'; })()}<button class="btn" data-ltour>관광 코스 짜기</button>
    <p style="font-size:12px;color:var(--sub);margin-top:8px">정보 레이어에서 ‘지하철 노선(땅속 보기)’을 고르면 모든 호선과 달리는 열차가 보입니다.</p>`; }
function tourPanel(){ const E = lineUI.edit, list = E.seq.map(id => S.blds[id]).filter(Boolean), ti = (() => { const keep = S.tour; S.tour = E.seq; const t = G.tourInfo(S); S.tour = keep; return t; })();
  return `<h4>🎒 관광 코스 편집 <small style="color:var(--sub);font-weight:500">최대 5곳</small></h4><p style="font-size:12.5px;margin:0 2px 6px">지도에서 랜드마크·전통시장·공원·백화점 등을 차례로 누르세요. 관광객이 그 순서로 돌며 돈을 씁니다.</p>
    <ol style="margin:4px 0;padding-left:22px;font-size:13px">${list.map((b, k) => `<li>${FAC[b.fac].name} <button class="btn" data-lmv="${k}:-1" style="padding:0 6px">↑</button><button class="btn" data-lmv="${k}:1" style="padding:0 6px">↓</button><button class="btn" data-lrm="${k}" style="padding:0 6px">✕</button></li>`).join('') || '<li style="color:var(--sub)">아직 없음</li>'}</ol>
    <p style="font-size:13px;margin:4px 2px">코스 만족도 <b>${Math.round(ti.q * 100)}점</b>${ti.why?.length ? ` · ${ti.why.join(', ')}` : ''}${ti.n < 2 ? ' · 두 곳 이상 필요' : ''}</p>
    <div style="display:flex;gap:6px;margin-top:6px"><button class="btn primary" data-lsave>저장</button><button class="btn" data-lcancel>취소</button></div>`; }
function lineEditPanel(){ if (lineUI.edit?.kind === 'tour') return tourPanel(); const E = lineUI.edit, list = E.seq.map(id => S.blds[id]).filter(Boolean), col = G.lineColor(E.no);
  let cost = 0; if (E.kind === 'sub') { const old = G.metroNet(S).find(l => l.no === E.no), had = new Set(); if (old) for (let k = 1; k < old.stops.length; k++) { had.add(old.stops[k - 1].id + '-' + old.stops[k].id); had.add(old.stops[k].id + '-' + old.stops[k - 1].id); } for (let k = 1; k < list.length; k++) if (!had.has(list[k - 1].id + '-' + list[k].id)) cost += Math.hypot(list[k].x - list[k - 1].x, list[k].y - list[k - 1].y) * G.SUB_TUNNEL; }
  return `<h4><i style="width:12px;height:12px;border-radius:50%;background:${col};display:inline-block"></i> ${E.no}호선 ${E.kind === 'sub' ? '지하철' : '버스'} 노선 편집</h4>
    <p style="font-size:12.5px;line-height:1.5;margin:0 2px 6px">지도에서 ${E.kind === 'sub' ? '역' : '정류장'}을 차례로 누르면 그 순서가 경로가 됩니다. 다른 호선 ${E.kind === 'sub' ? '역' : '정류장'}을 누르면 이 호선으로 옮겨집니다.${E.kind === 'bus' ? ' 빈 도로를 누르면 새 정류장(5억)을 놓고 넣습니다.' : ' 빈 땅을 누르면 새 역을 공고합니다.'}</p>
    <ol style="margin:4px 0;padding-left:22px;font-size:13px">${list.map((b, k) => `<li style="margin:3px 0">${G.dongOf(S, b.x, b.y)}동 ${E.kind === 'sub' ? '역' : '정류장'}${b.line && b.line !== E.no ? ` <small style="color:var(--sub)">(${b.line}호선에서 옮김)</small>` : ''} <button class="btn" data-lmv="${k}:-1" style="padding:0 6px">↑</button><button class="btn" data-lmv="${k}:1" style="padding:0 6px">↓</button><button class="btn" data-lrm="${k}" style="padding:0 6px">✕</button></li>`).join('') || '<li style="color:var(--sub)">아직 없음</li>'}</ol>
    <label style="display:flex;gap:6px;align-items:center;font-size:13px;margin:6px 2px"><input type="checkbox" data-lloop ${E.loop ? 'checked' : ''}> 순환선(끝에서 처음으로 이어짐). 끄면 왕복</label>
    ${cost ? `<p style="font-size:13px;margin:4px 2px">새 구간 터널 공사비 <b>${fmtMoney(cost)}</b></p>` : ''}
    <div style="display:flex;gap:6px;margin-top:6px"><button class="btn primary" data-lsave>저장</button><button class="btn" data-lcancel>취소</button></div>`; }
function linesClick(e){ const b = e.target.closest('button, input'); if (!b || b.disabled) return; const sub = $('sub'); snd.click();
  if (b.dataset.lf) { const [k, n] = b.dataset.lf.split(':'); if (lineUI.focus && lineUI.focus.kind === k && lineUI.focus.no === +n) unfocusLine(); else focusLine(k, +n); }
  if (b.dataset.lc) { const [k, n, d] = b.dataset.lc.split(':'), key = k + ':' + n; const cur = G.lineCars(S, key) || G.lineStats(S, k, (k === 'bus' ? G.busLines(S) : G.metroNet(S)).find(l => l.no === +n)).cars; G.setLineCars(S, key, cur + +d); }
  if (b.dataset.le || b.dataset.lnew) { let k, no; if (b.dataset.le) { [k, no] = b.dataset.le.split(':'); no = +no; } else { k = b.dataset.lnew; no = k === 'bus' ? G.nextLine(S) : Math.max(0, ...G.metroNet(S).map(l => l.no)) + 1; }
    const ln = (k === 'bus' ? G.busLines(S) : G.metroNet(S)).find(l => l.no === no); lineUI.edit = {kind: k, no, seq: ln ? ln.stops.map(s => s.id) : [], loop: !!ln?.loop}; tool = {type: 'lineedit'}; refreshEdit(true); }
  if (b.dataset.autobus !== undefined) { S.auto.traffic = b.checked; return; }
  if (b.dataset.hirebus !== undefined) { let ac = S.inbox.find(x => x.type === 'appoint' && x.role === 'traffic'); if (!ac) { ac = {type: 'appoint', role: 'traffic', cands: G.candidates(S, 'traffic'), id: S.nextId++, day: S.day}; S.inbox.push(ac); } S.auto.traffic = true; openCard(ac.id); return; }
  if (b.dataset.ltour !== undefined) { lineUI.edit = {kind: 'tour', no: 0, seq: (S.tour || []).slice(), loop: true}; tool = {type: 'lineedit'}; refreshEdit(true); return; }
  if (b.dataset.ladv !== undefined) { openTool('build'); $('sub').style.display = 'none'; tool = {type: 'fac', key: 'bus'}; busGo(); return; }
  if (b.dataset.lmv) { const [k, d] = b.dataset.lmv.split(':').map(Number), a = lineUI.edit.seq, j = k + d; if (j >= 0 && j < a.length) [a[k], a[j]] = [a[j], a[k]]; refreshEdit(); }
  if (b.dataset.lrm) { lineUI.edit.seq.splice(+b.dataset.lrm, 1); refreshEdit(); }
  if (b.dataset.lloop !== undefined) { lineUI.edit.loop = b.checked; refreshEdit(); return; }
  if (b.dataset.lsave !== undefined && lineUI.edit?.kind === 'tour') { G.tourSet(S, lineUI.edit.seq); lineUI.edit = null; tool = null; unfocusLine(); snd.ok(); toast('관광 코스를 저장했습니다. 관광버스가 이 순서로 돕니다'); sub.innerHTML = linesPanel(); return; }
  if (b.dataset.lsave !== undefined) { const E = lineUI.edit; if (E.seq.length < 1) { toast('정류장을 하나 이상 고르세요'); return; } const r = G.setLineRoute(S, E.kind, E.no, E.seq, E.loop); if (!r.ok) { snd.no(); toast(r.why); return; } snd.ok(); toast(`${E.no}호선 노선을 저장했습니다${r.cost ? ` · 터널 공사비 ${fmtMoney(r.cost)}` : ''}`); lineUI.edit = null; tool = null; focusLine(E.kind, E.no, true); hud(true); }
  if (b.dataset.lcancel !== undefined) { lineUI.edit = null; tool = null; unfocusLine(); }
  sub.innerHTML = linesPanel(); }
function fitStops(list){ if (!list.length) return; const xs = list.map(b => b.x), ys = list.map(b => b.y), ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)); R.focus((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, Math.max(30, ext * 1.6 + 16)); }
function refreshEdit(cam){ const E = lineUI.edit; const list = E.seq.map(id => S.blds[id]).filter(Boolean); R.setLineFocus(lineFocusData(E.kind, E.no, list, G.lineColor(E.no || 1)));
  if (cam) fitStops(list); $('sub').innerHTML = linesPanel(); }
function lineEditClick(t){ const E = lineUI.edit; if (!E) return; const st = stopAt(E.kind, t);
  if (st) { const k = E.seq.indexOf(st.id); if (k >= 0) E.seq.splice(k, 1); else if (E.kind !== 'tour' || E.seq.length < 5) E.seq.push(st.id); snd.click(); refreshEdit(); return; }
  if (E.kind === 'tour') { toast('랜드마크·시장·공원 같은 관광지를 누르세요'); return; }
  if (E.kind === 'bus') { if (!S.road[G.IDX(t.x, t.y)]) { toast('정류장은 도로 위에 놓습니다'); return; } const r = G.announce(S, {kind: 'fac', fac: 'bus', x: t.x, y: t.y, line: E.no}); if (!r.ok) { snd.no(); toast(r.why); return; } const nb = stopAt('bus', t); if (nb) E.seq.push(nb.id); snd.ok(); refreshEdit(); hud(true); return; }
  const a = facAt('subway', t), ck = G.facCheck(S, 'subway', a.x, a.y); if (!ck.ok) { snd.no(); toast(ck.why); return; } tool = {type: 'fac', key: 'subway', line: E.no}; specForm('subway', a.x, a.y); tool = {type: 'lineedit'}; }
function evStatus(e){ const d = e.start - S.day; return e.status === 'bid' ? '기획사 입찰 중' : e.status === 'prep' ? `준비 중 · 개막 D-${Math.max(0, d)}${e.forecast === 'rain' ? ' · ☔ 비 예보' : ''}` : e.status === 'live' ? `🎉 개최 중 · ${e.end - S.day}일 남음` : ''; }
function evPanel(){
  const act = G.evActive(S), cap = G.evCap(S);
  const types = Object.entries(EVENTS).map(([k, d]) => { const lock = d.stage > S.stage, A = G.evAnchorInfo(k), none = !lock && A && !G.evZone(S, k).n, need = (d.need && !G.countFac(S, d.need)) || none;
    return `<button class="opt" data-ev="${k}" ${lock || need ? 'disabled' : ''} aria-pressed="${tool?.key === k}" style="width:100%;text-align:left;display:block"><div style="display:flex;justify-content:space-between;gap:8px"><b style="white-space:nowrap">${d.icon} ${d.name}</b><small style="white-space:nowrap">${fmtMoney(d.cost)}~ · ${d.days}일</small></div><small>${lock ? `🔒 ${STAGES[d.stage - 1].name}부터 · ` : none ? `<b style="color:var(--bad)">${A.label} 없음</b> · ` : ''}${A ? `📍 ${A.label} 근처 · ` : ''}준비 ${d.prep}개월${d.months ? ` · ${d.months.join('·')}월만` : ''}</small><br><small style="color:var(--sub)">${d.desc}</small></button>`; }).join('');
  const cur = act.map(e => `<tr><td><a href="#" data-evgo="${e.id}" style="color:inherit">${EVENTS[e.type].icon} ${esc(e.name)}</a><br><small style="color:var(--sub)">${e.dong} · ${evStatus(e)}</small></td><td style="text-align:right">${e.status !== 'live' ? `<button class="btn" data-evcancel="${e.id}">취소</button>` : ''}</td></tr>`).join('');
  const cal = (S.evCal || []).map((c, n) => `<tr><td>${c.m}월</td><td>${EVENTS[c.type].icon} ${EVENTS[c.type].name}<br><small style="color:var(--sub)">${G.dongOf(S, c.x, c.y)}동 · ${EV_TIERS[c.tier].name}</small></td><td style="text-align:right"><button class="btn" data-calrm="${n}">빼기</button></td></tr>`).join('');
  const past = (S.evHist || []).slice(-4).reverse().map(h => `<tr><td>${EVENTS[h.type].icon} ${esc(h.name)}<br><small style="color:var(--sub)">${h.dong} · ${G.dateStr(S, h.day)}</small></td><td class="num">${fmtPop(h.vis)}명<br><small class="${h.net >= 0 ? 'ok' : 'no'}">${h.net >= 0 ? '+' : ''}${fmtMoney(h.net)}</small></td></tr>`).join('');
  const gus = G.guList(S); const guRow = gus.length ? `<div style="margin:8px 2px"><small style="color:var(--sub)">종류를 고른 뒤 구를 누르면 구청장이 정한 그 구 중심가에서 엽니다(지도에서 직접 골라도 됨)</small><div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px">${gus.map(g => `<button class="btn" data-evgu="${g.id}"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${g.color};margin-right:4px"></i>${esc(g.name)}</button>`).join('')}</div></div>` : '';
  return `<h4>행사 열기 <small style="color:var(--sub);font-weight:500">동시 ${act.length}/${cap}</small></h4><p style="font-size:12px;color:var(--sub);margin:0 2px 6px">종류를 고르면 열 수 있는 곳이 지도에 밝게 표시됩니다. 장소에 따라 손익이 갈립니다.</p><div style="display:flex;flex-direction:column;gap:6px">${types}</div>${guRow}
    ${cur ? `<h4 style="margin-top:10px">진행 중</h4><table class="t">${cur}</table>` : ''}
    <h4 style="margin-top:10px">행사 달력 <small style="color:var(--sub);font-weight:500">넣어 두면 해마다 그 달에 자동으로 열림</small></h4>${cal ? `<table class="t">${cal}</table>` : '<p style="font-size:12px;color:var(--sub);margin:2px">아직 없음. 행사를 열 때 ‘해마다 열기’를 고르세요.</p>'}
    ${past ? `<h4 style="margin-top:10px">지난 행사</h4><table class="t">${past}</table>` : ''}
    ${S.team ? `<h4 style="margin-top:10px">⚾ ${esc(S.team.name)}</h4><p style="font-size:12.5px;margin:2px">${S.team.hist.length ? '최근 순위 ' + S.team.hist.slice(-5).map(h => `${h.y} ${h.rank}위`).join(' · ') : '첫 시즌 진행 중'}<br>주전 스타: ${(S.team.stars || []).map(x => `${esc(x.pos)} ${esc(x.name)} ${'★'.repeat(x.power)}${x.hurt ? '(부상)' : ''}`).join(', ') || '없음'}</p><div style="display:flex;gap:6px;flex-wrap:wrap">${G.TEAM_SUP.map(([n, c], k) => `<button class="btn" data-teamsup="${k}" style="${S.team.sup === k ? 'border-color:#1b2430;font-weight:800' : ''}">${n} · 연 ${fmtMoney(c)}</button>`).join('')}</div>` : ''}`;
}
function evTipText(k, t){ const ck = G.evCheck(S, k, t.x, t.y); if (!ck.ok) return {ok: false, text: '✕ ' + ck.why};
  const P = G.evPlan(S, {type: k, x: t.x, y: t.y, tier: 'M'}), w = P.site.why.slice(0, 3).join(' ');
  return {ok: true, text: `${EVENTS[k].name} · 상가 ${P.site.comN}곳 · 주민 ${fmtPop(P.site.res)}명 · 예상 방문객 ${fmtPop(P.vis)}명 · 세수·상권 ${fmtMoney(P.ret)} (비용 ${fmtMoney(P.cost)})${P.noise ? ` · 소음 민원 ${P.noise}건` : ''}${w ? ' · ' + w : ''} · 클릭해서 기획`}; }
function evForm(k, x, y){
  const d = EVENTS[k], spons = G.evSponsors(S), now = G.dateOf(S);
  const months = []; for (let n = 0; n < 13; n++) { const m = (now.m - 1 + n) % 12 + 1; if (months.includes(m)) continue; const st = G.evStart(S, m, d.prep); if (st == null) continue; months.push(m); }
  const okM = months.filter(m => !d.months || d.months.includes(m));
  if (!okM.length) { toast(`${d.name}는 ${d.months.join('·')}월에만 열 수 있습니다`); return; }
  const st = {tier: 'M', month: okM[0], promo: false, safety: d.size === 'L', sponsor: '', cal: false};
  const draw = () => { const sp = spons.find(z => z.id === st.sponsor); const P = G.evPlan(S, {type: k, x, y, ...st, sponsorOk: !!sp, sponsorShare: sp?.share || 0}); const start = G.evStart(S, st.month, d.prep);
    const opt = (grp, v, title, sub, on, dis) => `<button class="choice" data-ef="${grp}:${v}" ${dis ? 'disabled' : ''} aria-pressed="${on}" style="${on ? 'border-color:#1b2430;background:#f1f4f7' : ''}"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    const grid = n => `display:grid;grid-template-columns:repeat(${n},1fr);gap:8px`;
    const rec = P.rec.streak ? `<br>🏆 같은 곳 ${P.rec.streak}년째 → 방문객 +${Math.round(P.rec.streak * 15)}%` : P.rec.moved ? '<br><span class="no">장소를 옮기면 그동안 쌓인 인지도가 크게 깎입니다</span>' : '';
    modal(`<h2>${d.icon} ${d.name} 기획 · ${G.dongOf(S, x, y)}동</h2><p class="lead">${d.desc}</p>
      <div style="background:#f6f8fa;border-radius:10px;padding:8px 12px;font-size:13px">${P.site.why.join(' · ') || '특별한 장소 조건 없음'} · 반경 ${d.r}칸 안 상가 ${P.site.comN}곳, 주민 ${fmtPop(P.site.res)}명</div>
      <h3 style="font-size:15px;margin-top:12px">규모</h3><div style="${grid(3)}">${Object.entries(EV_TIERS).map(([t, v]) => opt('tier', t, `${v.name} · ${fmtMoney(d.cost * v.cost)}`, v.desc, st.tier === t)).join('')}</div>
      <h3 style="font-size:15px;margin-top:12px">개막 달 <small style="color:var(--sub);font-weight:500">준비 ${d.prep}개월 이상</small></h3><div style="display:flex;flex-wrap:wrap;gap:6px">${months.map(m => `<button class="btn" data-ef="month:${m}" ${d.months && !d.months.includes(m) ? 'disabled' : ''} aria-pressed="${st.month === m}" style="${st.month === m ? 'border-color:#1b2430;font-weight:800' : ''}">${m}월</button>`).join('')}</div>
      <h3 style="font-size:15px;margin-top:12px">옵션</h3><div style="${grid(2)}">${opt('promo', st.promo ? 0 : 1, `📣 홍보 ${st.promo ? '켬' : '끔'}`, '비용 +20% · 방문객 +30% · 상권 제휴로 받는 손님 +25%', st.promo)}${opt('safety', st.safety ? 0 : 1, `🦺 안전 대책 ${st.safety ? '켬' : '끔'}`, `비용 +8% · 사고 위험 ${Math.round(P.risk * 100)}%`, st.safety)}</div>
      ${spons.length ? `<h3 style="font-size:15px;margin-top:12px">후원 요청 <small style="color:var(--sub);font-weight:500">수락되면 행사명에 이름이 붙고 비용 일부를 냄</small></h3><div style="display:flex;flex-wrap:wrap;gap:6px">${opt('sponsor', '', '없음', '', !st.sponsor)}${spons.map(z => opt('sponsor', z.id, z.name, `비용 ${Math.round(z.share * 100)}% · 수락 ${Math.round(z.chance * 100)}%`, st.sponsor === z.id)).join('')}</div>` : ''}
      <label style="display:flex;gap:8px;align-items:center;margin-top:12px;font-size:14px"><input type="checkbox" data-efcal ${st.cal ? 'checked' : ''}> 행사 달력에 넣어 해마다 ${st.month}월에 열기(부시장이 공고)</label>
      <div style="margin-top:12px;padding:10px 12px;background:#f6f8fa;border-radius:10px;font-size:13.5px;line-height:1.6">개막 <b>${G.dateStr(S, start)}</b> · ${d.days}일간 · 비용 <b>${fmtMoney(P.cost)}</b>${sp ? ` (후원 수락 시 ${fmtMoney(P.cost * sp.share)} 절감)` : ''}${d.size === 'L' ? ' · 큰 행사라 기획사 입찰' : ''}<br>
        예상 방문객 <b>${fmtPop(P.vis)}명</b>(외부인 ${Math.round(d.out * 100)}%) · 상가가 받아낼 수 있는 몫 ${Math.round(P.capture * 100)}%<br>
        상인 매출 +${fmtMoney(P.sales)} → 세수·상권 효과 <b class="${P.ratio >= 1 ? 'ok' : 'no'}">${fmtMoney(P.ret)}</b> (비용의 ${P.ratio.toFixed(1)}배, 3개월에 걸쳐)${P.noise ? ` · 소음 민원 약 ${P.noise}건` : ''}${P.cong > 1 ? ' · 주변 도로 크게 혼잡' : ''}${rec}
        <br><span style="color:var(--sub);font-size:12px">날씨·사고에 따라 달라집니다. 개막 일주일 전에 날씨 예보를 보고 연기할 수 있습니다.</span></div>
      <div class="btns" style="margin-top:12px"><button class="btn primary" data-efgo>공고하기</button> <button class="btn" data-close>취소</button></div>`);
    $('mbox').onclick = e => { const cb = e.target.closest('[data-efcal]'); if (cb) { st.cal = cb.checked; return; }
      const b = e.target.closest('[data-ef]'); if (b && !b.disabled) { const [g, v] = b.dataset.ef.split(':'); st[g] = g === 'month' ? +v : g === 'promo' || g === 'safety' ? v === '1' : v; draw(); return; }
      if (e.target.closest('[data-efgo]')) { const r = G.evAnnounce(S, {type: k, x, y, ...st}); closeModal(); if (r.ok) { snd.ok(); toast(r.sponsorFail ? `${r.sponsorFail}가 후원을 거절했습니다. 시 예산으로 ${d.name}를 엽니다` : `${r.e.name} 공고. ${G.dateStr(S, r.e.start)} 개막`, 3500); openTool('event'); hud(true); } else { snd.no(); toast(r.why); } return; }
      if (e.target.closest('[data-close]')) closeModal(); }; };
  draw();
}
function pickSub(type, v){ tool = type === 'road' ? {type, lvl: v} : {type, z: v}; for (const o of $('sub').querySelectorAll(`[data-${type}]`)) o.setAttribute('aria-pressed', +o.dataset[type] === v); }
function catalog(cat){
  cat = cat || catalog.last || '행정'; catalog.last = cat;
  const items = Object.entries(FAC).filter(([, f]) => f.cat === cat && !f.river);
  return `<h4>사업 공고 <small style="color:var(--sub);font-weight:500">동시 사업 ${S.projects.filter(p => ['permit', 'tender', 'bids', 'vote', 'build', 'prep'].includes(p.status)).length}/${G.adminCap(S)} · 지금 <b>${STAGES[S.stage - 1].name}</b></small></h4><div class="tabs">${FAC_CATS.map(c => `<button data-cat="${c}" aria-pressed="${c === cat}">${c}</button>`).join('')}</div><div class="grid">${items.map(([k, f]) => { const lock = f.unlock > S.stage; return `<button class="opt" data-fac="${k}" ${lock ? 'disabled' : ''} aria-pressed="${tool?.key === k}"><b>${f.name}</b><small>${fmtMoney(f.cost)} · ${f.size[0]}×${f.size[1]}${lock ? ` · 🔒 ${STAGES[f.unlock - 1].name} 승격 후` : ''}</small><br><small>${f.desc}</small></button>`; }).join('')}</div>`;
}

// ================= 캔버스 입력 =================
function bindCanvas(){
  const cv = $('view');
  cv.addEventListener('pointermove', e => {
    const t = R.pick(e.clientX, e.clientY); hoverT = t;
    let rect = null; if (t && (!tool || tool.type === 'info')) { const o = S.occ[G.IDX(t.x, t.y)], b = o && S.blds[o]; if (b && b.w * b.h > 1) rect = b; } R.setHover(t, rect); // 시설·공사장은 부지 전체 강조
    if (drag) { drag.b = t || drag.b; previewTool(e); } else if (tool) previewTool(e); else $('tip').style.display = 'none';
  });
  cv.addEventListener('pointerdown', e => { // 캡처 단계: 도구를 든 상태면 카메라(OrbitControls)보다 먼저 받아서 화면이 끌려가지 않게
    if (e.button !== 0) { if (e.button === 2 && tool) { /* 회전만 */ } return; }
    const t = R.pick(e.clientX, e.clientY) || (tool ? hoverT : null); if (!t) return;
    if (tool) { e.stopImmediatePropagation(); R.ctrl.enabled = false; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
    if (tool && tool.type !== 'fac' && tool.type !== 'event' && tool.type !== 'lineedit') { drag = {a: t, b: t, id: e.pointerId}; previewTool(e); }
    else if (tool && (tool.type === 'fac' || tool.type === 'event' || tool.type === 'lineedit')) { drag = {a: t, b: t, fac: true, id: e.pointerId}; }
    else { drag = null; R._downAt = [e.clientX, e.clientY]; }
  }, true);
  const endDrag = e => { if (!drag) return; const t = e && e.clientX !== undefined ? R.pick(e.clientX, e.clientY) : null; if (t) drag.b = t; applyTool(); drag = null; R.ctrl.enabled = true; R.setPreview([]); if (e) previewTool(e); };
  cv.addEventListener('lostpointercapture', e => { if (drag && drag.id === e.pointerId) endDrag(null); }); // 캡처가 풀려도 끌던 영역은 적용
  cv.addEventListener('pointercancel', () => { if (drag) { drag = null; R.ctrl.enabled = true; R.setPreview([]); } });
  cv.addEventListener('pointerup', e => {
    if (drag) { endDrag(e); return; }
    if (R._downAt && Math.hypot(e.clientX - R._downAt[0], e.clientY - R._downAt[1]) < 5 && e.button === 0) { const t = R.pick(e.clientX, e.clientY); if (t) inspect(t); }
    R._downAt = null;
  });
  cv.addEventListener('contextmenu', e => { e.preventDefault(); });
}
function cellsOf(a, b, type){
  const out = [];
  if (type === 'road') { // L자: 가로 먼저, 세로
    const sx = Math.sign(b.x - a.x) || 1, sy = Math.sign(b.y - a.y) || 1;
    if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) { for (let x = a.x; x !== b.x + sx; x += sx) out.push([x, a.y]); for (let y = a.y + sy; y !== b.y + sy; y += sy) out.push([b.x, y]); }
    else { for (let y = a.y; y !== b.y + sy; y += sy) out.push([a.x, y]); for (let x = a.x + sx; x !== b.x + sx; x += sx) out.push([x, b.y]); }
    return out;
  }
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y]);
  return out.slice(0, 20000);
}
// 여러 칸 시설은 커서가 가운데 오도록 놓을 자리(왼쪽 위 칸)를 계산
function facAt(key, t){ const [w, h] = FAC[key].size; return {x: t.x - Math.floor((w - 1) / 2), y: t.y - Math.floor((h - 1) / 2), w, h}; }
function previewTool(e){
  const tip = $('tip'); if (!tool || !hoverT) { tip.style.display = 'none'; return; }
  let cells = [], text = '';
  if (tool.type === 'renew' && drag) { const raw = cellsOf(drag.a, drag.b, 'rect'), a = G.areaInfo(S, raw); R.setPreview(raw.slice(0, 4000).map(([x, y]) => [x, y, a.oldR >= .3])); tip.textContent = `건물 ${a.n}채 · 노후 ${Math.round(a.oldR * 100)}% · 주민 ${fmtPop(a.pop)}명 · 예상 동의율 ${a.consent}%`; tip.style.display = 'block'; placeTip(tip, e); return; }
  if (tool.type === 'renew') { R.setPreview([[hoverT.x, hoverT.y, true]]); tip.textContent = '드래그로 재개발·도시재생 구역 고르기'; tip.style.display = 'block'; placeTip(tip, e); return; }
  if (tool.type === 'gupaint') { const g = G.guList(S).find(x => x.id === tool.id); if (drag) { const raw = cellsOf(drag.a, drag.b, 'rect'); R.setPreview(raw.slice(0, 6000).map(([x, y]) => [x, y, !tool.erase])); tip.textContent = `${g?.name || ''} ${tool.erase ? '지우기' : '칠하기'} ${raw.length}칸${tool.road && !tool.erase ? ' · 도로에서 멈춤' : ''}`; } else { R.setPreview([[hoverT.x, hoverT.y, !tool.erase]]); const cur = G.guAt(S, hoverT.x, hoverT.y); tip.textContent = `${tool.erase ? '지우개' : '구 붓'}: 드래그로 사각형 · 여기는 ${cur ? cur.name : '시 직할'}`; } tip.style.display = 'block'; placeTip(tip, e); return; }
  if (tool.type === 'lineedit') { const t = hoverT, st = stopAt(lineUI.edit.kind, t); R.setPreview([[t.x, t.y, true]]); tip.textContent = st ? (lineUI.edit.seq.includes(st.id) ? '이미 들어 있음 · 다시 누르면 뺌' : `${lineUI.edit.seq.length + 1}번째 ${lineUI.edit.kind === 'sub' ? '역' : lineUI.edit.kind === 'tour' ? '관광지' : '정류장'}으로 넣기`) : lineUI.edit.kind === 'tour' ? '관광지(랜드마크·시장·공원 등)를 누르세요' : lineUI.edit.kind === 'bus' ? (S.road[G.IDX(t.x, t.y)] ? '여기에 새 정류장(5억) 놓고 넣기' : '정류장은 도로 위에') : '여기에 새 지하철역 공고(역은 완공 뒤 노선 끝에 붙음)'; tip.style.display = 'block'; placeTip(tip, e); return; }
  if (tool.type === 'event') { const t = drag?.b || hoverT, r = evTipText(tool.key, t); R.setEvHint({x: t.x, y: t.y, r: EVENTS[tool.key].r, ok: r.ok}); R.setPreview([[t.x, t.y, r.ok]]); tip.textContent = r.text; tip.style.display = 'block'; placeTip(tip, e); return; }
  if (tool.type === 'fac') {
    const f = FAC[tool.key], t = facAt(tool.key, drag?.b || hoverT); const c = G.facCheck(S, tool.key, t.x, t.y);
    for (let y = t.y; y < t.y + f.size[1]; y++) for (let x = t.x; x < t.x + f.size[0]; x++) cells.push([x, y, c.ok]);
    R.setHover(t, t); // 테두리도 부지 전체로
    text = c.ok ? `${f.name} · 기준 ${fmtMoney(f.cost)}${c.demo ? ` · 보상 ${fmtMoney(c.demo)}` : ''} · 클릭해서 공고` : `✕ ${c.why}`;
  } else if (drag) {
    const raw = cellsOf(drag.a, drag.b, tool.type);
    if (tool.type === 'road') { let cost = 0, n = 0, why = ''; const drop = G.bridgeTrim(S, raw); cells = raw.map(([x, y], k) => { if (drop.has(k)) { why = why || '다리는 강 건너편 땅까지 이어야 함'; return [x, y, false]; } const r = G.roadCost(S, x, y, tool.lvl); if (r.ok) { cost += r.cost; n++; } else why = why || r.why; return [x, y, r.ok]; }); text = n ? `${ROADS[tool.lvl].name} ${n}칸 · ${fmtMoney(cost)}${cost > S.money ? ' (예산 부족)' : ''}` : `✕ ${why}`; }
    if (tool.type === 'zone') { cells = raw.map(([x, y]) => { const i = G.IDX(x, y); const ok = G.inB(S, x, y) && !S.road[i] && (S.t[i] === G.T.PREP || S.t[i] === G.T.VILLAGE) && !(S.occ[i] && S.blds[S.occ[i]].kind !== 'grow'); return [x, y, ok]; }); const n = cells.filter(c => c[2]).length; text = tool.z ? `${ZONES[tool.z].name} ${n}칸` + (n ? '' : ' · 조성된 땅에만 지정 가능') : `구역 해제`; }
    if (tool.type === 'prep') { const q = G.prepQuote(S, raw); cells = raw.map(([x, y]) => { const i = G.IDX(x, y); return [x, y, G.inB(S, x, y) && TERRAIN[S.t[i]].prep && !S.road[i] && !S.occ[i]]; }); text = q.n ? `부지조성 ${q.n}칸 · 기준 ${fmtMoney(q.cost)} · 공사 약 ${q.days >= 30 ? Math.round(q.days / 30) + '개월' : q.days + '일'}(입찰 열흘 별도)${q.env ? ' · 환경영향평가 필요' : ''}${q.village ? ' · 보상·이주' : ''}` : '✕ 조성할 땅이 없음'; }
    if (tool.type === 'demo') { cells = raw.map(([x, y]) => [x, y, !!(S.occ[G.IDX(x, y)] || S.road[G.IDX(x, y)])]); text = `철거 ${cells.filter(c => c[2]).length}칸`; }
  } else { const t = hoverT; cells = [[t.x, t.y, true]]; text = {road: () => `${ROADS[tool.lvl].name}: 드래그해서 긋기`, zone: () => tool.z ? `${ZONES[tool.z].name}: 드래그` : '해제: 드래그', prep: () => '드래그해서 조성할 땅 고르기', demo: () => '드래그해서 철거'}[tool.type](); }
  R.setPreview(cells);
  tip.textContent = text; tip.style.display = 'block'; placeTip(tip, e);
}
async function applyTool(){
  const d = drag; if (!d) return; let r;
  if (tool.type === 'lineedit') { lineEditClick(d.b); return; }
  if (tool.type === 'renew') { renewForm(cellsOf(d.a, d.b, 'rect')); return; }
  if (tool.type === 'gupaint') { const r = G.guPaint(S, tool.id, cellsOf(d.a, d.b, 'rect'), tool.erase, tool.road, d.a); snd.click(); if (r.moved) toast(`다른 구 땅 ${r.moved}칸을 이 구로 옮겼습니다`); $('sub').innerHTML = guPanel(); return; }
  if (tool.type === 'event') { const ck = G.evCheck(S, tool.key, d.b.x, d.b.y); if (!ck.ok) { snd.no(); toast(ck.why); return; } evForm(tool.key, d.b.x, d.b.y); return; }
  if (tool.type === 'fac') { const a = facAt(tool.key, d.b); d.b = {x: a.x, y: a.y}; }
  if (tool.type === 'fac' && !FAC[tool.key].instant) { const ck = G.facCheck(S, tool.key, d.b.x, d.b.y); if (!ck.ok) { snd.no(); toast(ck.why); return; } specForm(tool.key, d.b.x, d.b.y); return; }
  if (tool.type === 'fac') { r = G.announce(S, {kind: 'fac', fac: tool.key, x: d.b.x, y: d.b.y, line: tool.line}); if (r.ok) { snd.ok(); toast(FAC[tool.key].instant ? `${FAC[tool.key].name} 개통` : `${FAC[tool.key].name} 공고. ${r.p?.permitDays ? '인허가 뒤 ' : ''}약 열흘 뒤 제안서가 도착합니다`); } else { snd.no(); toast(r.why); } return; }
  const cells = cellsOf(d.a, d.b, tool.type);
  if (tool.type === 'road') { r = G.buildRoads(S, cells, tool.lvl); if (r.ok && r.dangling) toast(`강 건너편에 닿지 않는 다리 ${r.dangling}칸은 빼고 지었습니다`); }
  if (tool.type === 'zone') { r = G.setZone(S, cells, tool.z); if (r.ok && tool.z) { const D = [[1, 0], [-1, 0], [0, 1], [0, -1]]; let far = 0; for (const [x, y] of cells) { const i = G.IDX(x, y); if (S.zone[i] !== tool.z || S.occ[i]) continue; if (!D.some(([dx, dy]) => S.road[G.IDX(x + dx, y + dy)])) far++; } if (far) setTimeout(() => toast(`${far}칸은 도로에 닿지 않아 건물이 들어서지 않습니다. 안쪽에 길을 내 주세요`, 3500), 50); } }
  if (tool.type === 'prep') { r = G.announce(S, {kind: 'prep', cells}); if (r.ok) toast(`${r.p.name} 공고. ${r.p.env ? '환경영향평가(2개월) 뒤 ' : ''}토목회사 제안서가 약 열흘 뒤 도착합니다`, 3500); }
  if (tool.type === 'demo') { const n = cells.filter(([x, y]) => S.occ[G.IDX(x, y)]).length; if (n >= 3 && !(await confirmBox(`건물 ${n}칸을 철거·수용합니다. 보상금이 들고 지지율이 떨어질 수 있습니다.`, {ok: '철거', danger: true}))) return; r = G.demolish(S, cells); }
  if (r && !r.ok) { snd.no(); toast(r.why); } else snd.ok();
  hud(true);
}

// ================= 살펴보기 =================
function inspect(t){ lastInsp = t;
  const i = G.IDX(t.x, t.y), o = S.occ[i], b = o ? S.blds[o] : null, box = $('info');
  let h = '', dl = [];
  dl.push(['지형', TERRAIN[S.t[i]].name + (S.t[i] === G.T.PREP ? '' : '')], ['지가', Math.round(S.lv[i])], ['동네', G.dongOf(S, t.x, t.y) + '동']);
  const stop = Object.values(S.blds).find(q => q.fac === 'bus' && q.x === t.x && q.y === t.y);
  if (stop) { const net = G.busNet(S), me = net.stops.find(s0 => s0.id === stop.id), ln = net.lines.find(l => l.no === me.line), K = G.BUS_KINDS;
    h = `🚏 ${me.line}호선 버스 정류장`; dl.push(['노선', `${me.line}호선 · 정류장 ${ln.stops.length}곳${ln.xfer.length ? ' · 환승 ' + ln.xfer.map(n => n + '호선').join(',') : ''}`], ['여기 앞', Object.keys(me.serves).map(k => K[k]).join('·') || '—'],
      ['버스로 갈 수 있음', Object.keys(me.reach).filter(k => !me.serves[k]).map(k => K[k] + (me.reach[k] < 1 ? '(환승)' : '')).join('·') || '없음 — 목적지 앞에 같은 호선 정류장을 놓으세요'], ['주변', `걸어서 ${G.BUS_WALK}칸 안 주민이 이용`]); }
  if (S.zone[i]) { dl.push(['구역', ZONES[S.zone[i]].name]); if (!S.occ[i] && !roadAdj(t.x, t.y)) dl.push(['상태', '도로에 닿지 않아 건물이 들어설 수 없음(건축법 접도 조건)']); }
  if (S.road[i]) dl.push(['도로', ROADS[S.road[i]].name + (S.pave[i] ? ` (포장 중 ${S.pave[i]}일)` : '')], ['혼잡도', Math.round(S.cong[i] * 100) + '%']);
  if (!G.inB(S, t.x, t.y)) dl.push(['상태', '아직 편입되지 않은 땅']);
  if (b && b.kind === 'grow') { h = `${ZONES[b.zone].name} · ${{1: ['단독주택', '빌라', '다세대'], 2: ['단층 상가', '근린상가', '주상복합'], 3: ['소규모 공장', '공장', '물류·첨단 공장'], 4: ['중소 오피스', '중소 오피스', '오피스 빌딩']}[b.zone][b.dens - 1]}`;
    dl.push(['층수', b.floors + '층'], ['지은 지', Math.floor(b.age / 365) + '년']);
    if (b.zone === 1) dl.push(['주민', `${Math.round(b.pop || 0)} / ${G.capOf(b).homes}명`]); else dl.push(['일자리', `${Math.round(b.jobsFill || 0)} / ${G.capOf(b).jobs}`]);
    if (b.prog < 1) dl.push(['상태', `짓는 중 ${Math.round(b.prog * 100)}%`]); if (b.aband) dl.push(['상태', '빈 건물']); }
  if (b && b.kind === 'fac') { const f = FAC[b.fac], co = coOf(b.builder); h = f.name;
    if ((b.size && b.size !== 'M') || (b.focus && b.focus !== 'std')) dl.push(['설계', `${SIZES[b.size || 'M'].name} · ${focusOf(b.fac, b.focus).name}${focusOf(b.fac, b.focus).desc && b.focus !== 'std' ? ' — ' + focusOf(b.fac, b.focus).desc : ''}`]);
    if (b.fac === 'ktx' || b.fac === 'mrail') dl.push(['고가 철로', `${['동쪽', '남쪽', '서쪽', '북쪽'][G.ktxDir(S, b)]} 시 경계로 <button class="btn" data-ktxdir="${b.id}">방향 바꾸기</button>`]);
    if (b.fac === 'subway') dl.push(['호선', `${b.line || 1}호선 · 노선 탭에서 순서·운행 대수를 바꿀 수 있음`]);
    if (FARES[b.fac]) { const lv = G.fareLv(S, b.fac), [won] = FARES[b.fac].lv[lv]; dl.push([FARES[b.fac].name, `${won ? won.toLocaleString() + '원' : '무료'} <button class="btn" data-fare="${b.fac}:-1" ${lv <= 0 ? 'disabled' : ''}>내림</button> <button class="btn" data-fare="${b.fac}:1" ${lv >= FARES[b.fac].lv.length - 1 ? 'disabled' : ''}>올림</button><br><small style="color:var(--sub)">${fareTxt(b.fac, lv)}</small>`]); if (b.fac === 'ic') { const ti = G.tollInfo(S); if (ti?.noGate) dl.push(['톨게이트', '국도와 떨어져 있어 요금소가 없음(통행료 수입 없음). 새 IC는 국도 바로 옆에 지어야 합니다']); else if (ti) dl.push(['통행량', `월 ${fmtPop(ti.trips)}회 · 수입 ${fmtMoney(ti.rev)}/월`]); } }
    dl.push(['품질', stars(b.q || 3)], ['시공', co ? co.name : '—'], ['준공', `${G.dateStr(S, b.done)}`]);
    const m = b.mayor === S.mayor.no ? S.mayor : S.mayors.find(x => x.no === b.mayor); dl.push(['표석', `제${b.mayor}대 시장${m ? ' ' + m.name : ''} 재임 중 준공`]);
    if (f.homes) dl.push(['입주', `${Math.round(b.pop || 0).toLocaleString()} / ${f.homes.toLocaleString()}명`]); if (f.jobs) dl.push(['일자리', `${Math.round(b.jobsFill || 0)} / ${f.jobs}`]);
    if (b.broken && S.day < b.broken) dl.push(['상태', '<span class="no">보수 중(폐쇄)</span>']); }
  if (b && b.kind === 'corp') { h = b.name; dl.push(['일자리', b.jobsCap.toLocaleString()], ['입주', G.dateStr(S, b.since)]); const c = S.firms.big.find(x => x.bid === b.id); if (c) dl.push(['협약', c.deal ? '조건 수락' : '역제안'], ['본사', c.hq ? '이전 완료' : '—']); }
  let site = '';
  if (b && b.kind === 'site') { const p = S.projects.find(q => q.id === b.pid); if (p) { h = `${p.name} 공사 현장`; site = siteBox(p); } }
  const pp = S.projects.find(p => p.kind === 'prep' && p.cells.some(([x, y]) => x === t.x && y === t.y) && p.status !== 'done'); if (pp) { h = h || pp.name; site = siteBox(pp); }
  // 동네 통계
  const near = Object.values(S.blds).filter(q => q.kind === 'grow' && Math.abs(q.x - t.x) < 8 && Math.abs(q.y - t.y) < 8);
  const npop = near.reduce((a, q) => a + (q.pop || 0), 0);
  box.innerHTML = `<button class="x" aria-label="닫기" onclick="this.parentNode.style.display='none'">×</button><h3>${h || TERRAIN[S.t[i]].name}</h3><dl>${dl.map(([a, v]) => `<dt>${a}</dt><dd>${v}</dd>`).join('')}</dl>${site}<p style="font-size:12px;color:var(--sub);margin:8px 0 0">이 동네(주변 16칸): 주민 ${npop.toLocaleString()}명 · 건물 ${near.length}채</p>`;
  box.style.display = 'block';
}
function siteBox(p){ return siteBox0(p) + `<button class="btn" style="margin-top:8px" data-cancel="${p.id}">사업 중단</button>`; }
function siteBox0(p){
  const c = coOf(p.co);
  if (!p.prog && p.status !== 'build' && p.status !== 'prep') return `<p style="font-size:12.5px;margin:8px 0 0">${{permit: '인허가 심의 중', tender: '입찰 공고 중', bids: '제안서 도착(결재함)', vote: '시의회 표결 대기'}[p.status] || p.status}</p>`;
  const left = Math.round((1 - p.prog) * p.daysTotal);
  const ph = p.phases ? p.phases[p.phase][0] : '조성';
  const crew = Math.round(15 + p.base * .8 * (1 - Math.abs(.5 - p.prog)));
  return `<div style="margin-top:10px"><div class="prog"><i style="width:${p.prog * 100}%"></i></div><dl style="margin-top:6px"><dt>공정</dt><dd>${ph} · ${Math.round(p.prog * 100)}%</dd><dt>남은 기간</dt><dd>약 ${left >= 60 ? Math.round(left / 30) + '개월' : left + '일'}</dd><dt>시공사</dt><dd>${c?.name || ''}</dd><dt>지급액</dt><dd>${fmtMoney(p.cityCost * p.paid)} / ${fmtMoney(p.cityCost)}</dd><dt>투입 인력</dt><dd>${crew}명</dd>${p.halt > S.day ? `<dt>상태</dt><dd class="no">작업 중지</dd>` : ''}${p.stalled ? `<dt>상태</dt><dd class="no">잔고 부족으로 중단</dd>` : ''}</dl></div>`;
}

// ================= 상단 바·결재함·하단 =================
let lastHud = 0;
let diagDay = -1;
function hud(force){
  const now = performance.now(); if (!force && now - lastHud < 250) return; lastHud = now;
  const m = S.mayor;
  $('mayorImg').src = `img/${S.acting ? S.acting.portrait : m.portrait}.webp`;
  $('cityName').textContent = `${G.cityName(S)} · ${STAGES[S.stage - 1].name}`;
  $('mayorLine').textContent = S.acting ? `시장 권한대행 ${S.acting.name}` : `${m.no}대 시장 ${m.name}`;
  const y0 = G.dateOf(S, 0).y;
  $('dateTxt').textContent = G.dateStr(S);
  if (diagDay !== (S.day >> 3)) { diagDay = S.day >> 3; const n = S.stage >= 2 ? G.diagnose(S).filter(d => d[0] >= 68).length : 0; const btn = document.querySelector('[data-menu="diag"]'); if (btn) { btn.innerHTML = '도시 진단' + (n ? ` <span class="mbadge" title="급한 문제 ${n}개">${n}</span>` : ''); } } // 급한 문제 수 표시
  $('tenure').textContent = S.acting ? `권한대행 ${S.day - (S.mayors.at(-1)?.endDay ?? S.day) + 1}일차` : `취임 ${G.tenureDays(S).toLocaleString()}일차 · 출범 ${G.dateOf(S).y - y0 + 1}년차`;
  const net = S.lastLedger?.net ?? 0;
  $('stats').innerHTML = `<div class="stat"><small>인구</small><b>${fmtPop(S.pop)}</b><em class="${(S.flow?.in || 0) >= (S.flow?.out || 0) ? 'up' : 'down'}">${S.flow ? `전입 ${S.flow.in} · 전출 ${S.flow.out}/월` : ''}</em></div>
    <div class="stat"><small>시 금고</small><b class="${S.money < 0 ? 'down' : ''}">${fmtMoney(S.money)}</b><em class="${net >= 0 ? 'up' : 'down'}">${net >= 0 ? '+' : ''}${fmtMoney(net)}/월</em></div>
    <div class="stat"><small>지지율</small><b>${Math.round(S.approval)}%</b><em style="color:var(--sub)">${S.election.appointed ? '임명직' : `선거 D−${Math.max(0, S.election.next - S.day)}`}</em></div>`;
  const tr = [['integ', '청렴도'], ['trust', '시민 신뢰'], ['biz', '기업 평판'], ['fiscal', '재정']];
  $('traits').innerHTML = tr.map(([k, t]) => { const v = Math.round(S.traits[k]); return `<div class="tr" title="${t} ${v}"><small>${t} ${v}</small><div class="bar"><i style="width:${v}%;background:${v > 60 ? 'var(--good)' : v > 35 ? 'var(--warn)' : 'var(--bad)'}"></i></div></div>`; }).join('');
  // 결재함
  const cards = S.inbox.filter(c => c.type !== 'tutorial' || true);
  $('inCount').textContent = cards.length;
  const sig = cards.map(c => c.id + (c.esc ? 'e' : '')).join(',') + '@' + Math.floor(S.day / 7); // 매일 다시 그리면 누르는 순간 버튼이 바뀌어 클릭이 씹힘 → 주 1회 + 카드가 바뀔 때만
  const cardsEl = $('cards'); if (sig !== hud.sig && !(cardsEl.matches(':hover') && hud.sig && hud.sig.split('@')[0] === sig.split('@')[0])) { hud.sig = sig; $('cards').innerHTML = cards.slice().reverse().map(cardRow).join('') || '<p style="color:var(--sub);font-size:13px;padding:6px">처리할 결재가 없습니다.</p>'; }
  // 뉴스
  const n = S.news.slice(-1)[0]; $('ticker').innerHTML = n ? `<b>${G.dateStr(S, n.day)}</b>${esc(n.text)}` : '';
  // 수요
  $('demand').innerHTML = [1, 2, 3, 4].map(z => { const v = S.demand[z]; const lock = ZONES[z].unlock > S.stage; const h = Math.min(50, Math.abs(v) / 2); return `<div class="dm" title="${esc(G.demandWhy(S, z))}"><div class="col">${lock ? '' : `<i style="${v >= 0 ? `bottom:50%;height:${h}%` : `top:50%;height:${h}%`};background:${'#' + ZONES[z].color.toString(16).padStart(6, '0')}"></i>`}</div><small>${ZONES[z].name[0]}</small></div>`; }).join('');
}
const CARD_META = {
  tutorial: c => ['🧑‍💼', '김 주무관의 안내', TUT[c.step]?.short || ''],
  bids: c => { const p = S.projects.find(q => q.id === c.pid); return ['📑', `${p?.name || '사업'} 제안서 도착`, `${p?.bids?.length || 0}개 회사 입찰 · 비교 후 낙찰`]; },
  vote: c => ['🏛️', '시의회 표결', c.budget ? `${G.dateOf(S).y}년 예산안` : c.bond ? `지방채 ${fmtMoney(c.bond)} 발행` : c.tax ? '세율 변경' : (S.projects.find(q => q.id === c.pid)?.name || '') + ' 낙찰 동의'],
  appoint: c => ['🪪', `${roleName(c.role)} 임명`, '후보 3명이 올라왔습니다'],
  opening: c => ['🎀', `${FAC[c.fac]?.name} 준공`, '준공식 사진'],
  complaint: c => ['📣', `${c.dong} ${c.from === 'dong' ? '동장 건의' : '민원'}`, c.text],
  black: c => ['✉️', '조용한 제안', c.k === 'taxcut' ? '선거를 앞둔 감세 제안' : `${coOf(c.co)?.name}의 비공식 제안`],
  envskip: c => ['🌿', '환경영향평가', `${S.projects.find(q => q.id === c.pid)?.name || ''} 심의 절차`],
  nimby: c => ['🚫', '주민 반대', c.text],
  relic: c => ['🏺', '유물 발견', `${S.projects.find(q => q.id === c.pid)?.name || ''} 터파기 중`],
  corp: c => ['🏭', `${CORPS.find(x => x.id === c.corp)?.name} 유치 제안`, '기한 안에 결정'],
  corpthreat: c => ['⚠️', `${S.firms.big.find(x => x.id === c.corp)?.name || '대기업'} 요구`, '추가 감세 요구'],
  festival: c => ['🎉', `${EVENTS[c.ev || 'market'].name} 제안`, '장소를 골라 행사를 열까요?'],
  evresult: c => { const e = S.events?.find(x => x.id === c.eid); return ['🎪', `${e?.name || '행사'} 결산`, e?.res ? `방문객 ${fmtPop(e.res.vis)}명 · 손익 ${e.res.net >= 0 ? '+' : ''}${fmtMoney(e.res.net)}` : '']; },
  corpbid: c => ['🏭', `${CORPS.find(x => x.id === c.corp)?.name} 지역 유치전`, '조건을 조합해 제안서 제출'],
  corpres: c => ['🏭', '유치전 결과', c.res?.win === 'us' ? '우리 도시 승리' : `${c.res?.win}에 패배`],
  rivcoop: c => ['🤝', `${S.rivals?.find(x => x.id === c.rid)?.name || '이웃'} 협력 제안`, {fest: '공동 축제', bus: '광역버스 공동 운영', bid: '대기업 공동 유치'}[c.k]],
  taxcut: c => ['💰', '세금 인하 요구', `금고가 지출 ${c.months}개월치`],
  stall: c => ['📉', `성장 정체 ${c.years}년째`, c.hoard ? '금고만 불어난다는 비판' : c.top],
  renego: c => ['📝', `${S.rivals?.find(x => x.id === c.rid)?.name || '이웃'} ${G.CONTRACTS[c.kind]?.name} 만기`, '연장·단가 협상·종료'],
  cpress: c => ['⚠️', `${S.rivals?.find(x => x.id === c.rid)?.name || '이웃'} 단가 인상 요구`, `${G.CONTRACTS[c.kind]?.name} 40% 인상`],
  rivpoach: c => ['⚠️', `${c.name} 이전 위기`, `${S.rivals?.find(x => x.id === c.rid)?.name || '이웃'}의 유혹`],
  rivev: c => ['🗺️', `${S.rivals?.find(x => x.id === c.rid)?.name || '이웃'} 소식`, {pollute: '폐수 사고', fest: '가을 축제', crisis: '재정 위기', exodus: '공장 폐쇄', drill: '합동 훈련'}[c.k]],
  natlcall: c => ['🇰🇷', `${G.NATL[(c.nid ?? S.natl?.id)]?.name} 공모`, '유치 신청할까요?'],
  natlres: c => ['🇰🇷', `${G.NATL[(c.nid ?? S.natl?.id)]?.name} 발표`, c.win ? '유치 성공' : '탈락'],
  natllegacy: c => ['🇰🇷', `${G.NATL[(c.nid ?? S.natl?.id)]?.name} 사후 활용`, '남은 시설을 어떻게 쓸까요'],
  ending: () => ['🏁', '여기까지가 끝입니다', '결과 리포트와 주민들의 롤링페이퍼'],
  teamev: c => ['⚾', c.k === 'poach' ? `${c.star} 이적 제안` : `${c.star} 구설수`, c.k === 'poach' ? `${c.rival} 구단` : '방출할까요'],
  teamfound: () => ['⚾', '시민 프로야구단 창단', '돔구장이 생겼습니다'],
  presswarn: c => ['🗞️', `${c.paper} 취재 예고`, '보도 전에 바로잡을까요?'],
  loan: c => ['💼', '급전 제안', `${fmtMoney(c.amt)} 융통`],
  votedeal: () => ['🤝', '시의원 표 거래 제안', '선거를 앞두고'],
  guhead: c => ['🏛️', `${G.guList(S).find(g => g.id === c.gid)?.name || ''}청장 정하기`, '후보 평판·소문 보고 임명하거나 선거'],
  evbid: c => ['🎪', '행사 기획사 제안서', S.events?.find(x => x.id === c.eid)?.name || ''],
  evrain: c => ['☔', '행사 비 예보', `${S.events?.find(x => x.id === c.eid)?.name || ''} 연기할까요?`],
  govask: c => ['🤝', '도지사 협조 요청', `광역 사업 분담금 ${fmtMoney(c.cost)}`],
  scandal: c => ['🗞️', c.stage === 0 ? `${c.label} 의혹 보도` : '검찰 수사', c.cause],
  pledge: () => ['🗳️', '선거 공약 정하기', '공약 3개를 고르세요'],
  review: () => ['🔎', '전임 사업 재검토', '취임 1년 안에만 가능'],
  promote: c => ['🎊', `${STAGES[c.stage - 1].name} 승격`, '새로 열린 것 보기'],
  election: c => ['🗳️', c.win ? '선거 당선' : '선거 낙선', `득표율 ${c.share}%`],
  successor: c => ['👤', '다음 시장', c.reason],
  info: c => ['ℹ️', c.title, c.cause || c.text]
};
function cardRow(c){ const f = CARD_META[c.type] || (() => ['•', c.type, '']); const [ic, t, s] = f(c); const urgent = ['bids', 'vote', 'appoint', 'scandal', 'corp', 'successor', 'election', 'relic', 'black'].includes(c.type);
  return `<button class="card${urgent ? ' urgent' : ''}${c.esc ? ' esc' : ''}" data-card="${c.id}"><span class="ic">${ic}</span><span><b>${esc(t)}</b><small>${esc(s)}</small></span></button>`; }
const roleName = r => r.startsWith('gu:') ? (S.officials.gu[+r.slice(3)]?.name || '') + '청장' : G.ROLE_NAME[r] || '동장';

// ================= 모달 =================
function alignTables(root){ for (const t of (root || document).querySelectorAll('table.t')) { const rows = [...t.rows]; if (!rows.length) continue; const head = rows.find(r => r.querySelector('th')); if (!head) continue; [...head.cells].forEach((th, k) => { const cells = rows.filter(r => r !== head).map(r => r.cells[k]).filter(Boolean); if (cells.length && cells.every(c => c.classList.contains('num') || /^[\s\d.,%+−\-억만조원명칸개곳위점년월일★/()]*$/.test(c.textContent.trim()))) { th.style.textAlign = 'right'; for (const c of cells) c.style.textAlign = 'right'; } }); } }
new MutationObserver(() => alignTables(document.getElementById('mbox'))).observe(document.getElementById('mbox') || document.body, {childList: true, subtree: false});
function modal(html, lock = false){ const b = $('mbox'); b.innerHTML = (lock ? '<button class="x" data-xclose aria-label="닫기(결재함에 남음)" title="닫기 — 결재함에 남아 나중에 다시 열 수 있습니다">×</button>' : '<button class="x" data-close aria-label="닫기">×</button>') + html; b.dataset.lock = lock ? '1' : ''; $('modal').style.display = 'flex'; b.scrollTop = 0; }
function busGo(){ busSel = 0; tool.line = null; busHintV = null; const ad = G.busAdvice(S, tool.need), it = ad.items[0]; if (it) { tool.line = it.line; R.focus(it.stops[0].x, it.stops[0].y, 34); toast(`${it.label}: ${it.dong} → ${it.dest.name} · 주황 표시에 정류장을 놓으세요`); } else toast(ad.tip); }
// 사업 공고서: 규모·설계 특화·요금을 정하고 공고
function specForm(key, x, y){
  const f = FAC[key], foc = FOCUS[f.cat] || [], subs = key === 'subway' ? G.metroNet(S) : [], st = {size: 'M', focus: foc[0]?.[0] || 'std', fare: FARES[key] ? G.fareLv(S, key) : undefined, line: key === 'subway' ? (tool?.line || subs[0]?.no || 1) : undefined};
  const draw = () => { const sz = SIZES[st.size], fo = focusOf(key, st.focus), cost = f.cost * sz.cost * (fo.cost || 1);
    const days = G.durTotal({kind: 'fac', fac: key, w: f.size[0], h: f.size[1], size: st.size});
    const fx = [];
    if (f.eff?.power) fx.push(`전력 ${Math.round(f.eff.power * sz.eff)}MW`); if (f.eff?.water) fx.push(`수도 ${fmtPop(f.eff.water * sz.eff)}명분`); if (f.eff?.sewage) fx.push(`하수 ${fmtPop(f.eff.sewage * sz.eff)}명분`); if (f.eff?.waste) fx.push(`쓰레기 ${fmtPop(f.eff.waste * sz.eff)}명분`);
    if (f.cov) fx.push(`생활권 반경 ${Math.round(f.cov * sz.r)}칸`); if (f.jobs) fx.push(`일자리 ${Math.round(f.jobs * sz.eff).toLocaleString()}`); if (f.homes) fx.push(`입주 ${Math.round(f.homes * sz.eff).toLocaleString()}명`);
    const opt = (grp, k, title, sub, on) => `<button class="choice" data-sp="${grp}:${k}" aria-pressed="${on}" style="${on ? 'border-color:#1b2430;background:#f1f4f7' : ''}"><b>${title}</b><small>${sub}</small></button>`;
    modal(`<h2>사업 공고서 · ${f.name}</h2><p class="lead">${f.desc || ''}</p>
      <h3 style="font-size:15px">규모</h3><div class="choices" style="grid-template-columns:repeat(3,1fr);display:grid;gap:8px">${Object.entries(SIZES).map(([k, v]) => opt('size', k, `${v.name} · ${fmtMoney(f.cost * v.cost)}`, v.desc, st.size === k)).join('')}</div>
      ${foc.length > 1 ? `<h3 style="font-size:15px;margin-top:14px">설계 특화</h3><div class="choices" style="display:grid;grid-template-columns:repeat(${Math.min(3, foc.length)},1fr);gap:8px">${foc.map(([k, n, d, e]) => opt('focus', k, `${n}${e.cost && e.cost !== 1 ? ` · 비용 ${e.cost > 1 ? '+' : ''}${Math.round((e.cost - 1) * 100)}%` : ''}`, d, st.focus === k)).join('')}</div>` : ''}
      ${key === 'subway' ? `<h3 style="font-size:15px;margin-top:14px">호선</h3><div style="display:flex;flex-wrap:wrap;gap:6px">${[...subs.map(l => l.no), Math.max(0, ...subs.map(l => l.no)) + 1].map(no => `<button class="btn" data-sp="line:${no}" aria-pressed="${st.line === no}" style="${st.line === no ? 'border-color:#1b2430;font-weight:800' : ''}"><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${G.lineColor(no)};margin-right:5px"></i>${no}호선${subs.some(l => l.no === no) ? '' : '(새 노선)'}</button>`).join('')}</div><p style="font-size:12px;color:var(--sub)">같은 호선 역끼리 땅속으로 이어집니다. 역 순서·운행 대수는 상단 ‘노선’ 탭에서 바꿀 수 있습니다.</p>` : ''}
      ${FARES[key] ? `<h3 style="font-size:15px;margin-top:14px">${FARES[key].name}</h3><div class="choices" style="display:grid;grid-template-columns:repeat(${FARES[key].lv.length},1fr);gap:8px">${FARES[key].lv.map((l, i) => opt('fare', i, l[0] ? l[0].toLocaleString() + '원' : '무료', fareTxt(key, i), st.fare === i)).join('')}</div><p style="font-size:12px;color:var(--sub)">${FARES[key].note} · 준공 뒤에도 재정·시설 정보에서 바꿀 수 있습니다.</p>` : ''}
      <div style="margin-top:14px;padding:10px 12px;background:#f6f8fa;border-radius:10px;font-size:13.5px">예상 사업비 <b>${fmtMoney(cost)}</b> · 공기 약 <b>${Math.max(1, Math.round(days / 30))}개월</b>${f.permit ? ` · 인허가 ${f.permit}개월` : ''} · 연 유지비 약 ${fmtMoney(cost * .0025 * 12 * (fo.up || 1) * (f.private ? .1 : 1))}<br>${fx.join(' · ')}${fo.a ? ' · 매력 ' + Object.entries(fo.a).map(([k, v]) => ({y: '청년', f: '가족', o: '노년'}[k]) + ' +' + v).join(', ') : ''}${fo.nimby ? ` · 주민 반발 ${Math.round(fo.nimby * 100)}%` : ''}${fo.appr ? ` · 준공 때 지지율 +${fo.appr}` : ''}<br><span style="color:var(--sub);font-size:12px">실제 금액·공기는 입찰 제안서에 따라 달라집니다.</span></div>
      <div class="btns" style="margin-top:12px"><button class="btn primary" data-sgo>공고 내기</button> <button class="btn" data-close>취소</button></div>`);
    $('mbox').onclick = e => { const b = e.target.closest('[data-sp]'); if (b) { const [g, v] = b.dataset.sp.split(':'); st[g] = g === 'fare' || g === 'line' ? +v : v; draw(); return; }
      if (e.target.closest('[data-sgo]')) { const r = G.announce(S, {kind: 'fac', fac: key, x, y, size: st.size, focus: st.focus, fare: st.fare, line: st.line}); closeModal(); if (r.ok) { snd.ok(); toast(`${r.p.name} 공고. ${r.p.permitDays ? '인허가 뒤 ' : ''}약 열흘 뒤 제안서가 도착합니다`); hud(true); } else { snd.no(); toast(r.why); } return; }
      if (e.target.closest('[data-close]')) closeModal(); }; };
  draw();
}
function fareTxt(k, i){ const [, use, rev, ap] = FARES[k].lv[i], t = [];
  if (k === 'ic') { const ti = G.tollInfo(S) || {trips: Math.round((S.pop * .22 + S.jobs * .28) * 30)}; const won = FARES.ic.lv[i][0]; t.push(`월 수입 약 ${fmtMoney(ti.trips * (1 + .1 * (ti.lv ?? 2) - .1 * i) * won / 1e8)}`); t.push(`외부 연결 ${Math.round(use * 100)}%`); }
  else { t.push(`${k === 'bus' ? '이용' : '유입'} ${Math.round(use * 100)}%`); t.push(rev ? `수입 ${Math.round(rev * 100)}%` : '수입 없음'); }
  if (ap) t.push(`민심 월 ${ap > 0 ? '+' : ''}${ap}`); return t.join(' · '); }
function fareRows(only){ const ks = Object.keys(FARES).filter(k => (only ? k === only : true) && (k === 'bus' ? Object.values(S.blds).some(b => b.fac === 'bus') : G.countFac(S, k)));
  return ks.map(k => { const lv = G.fareLv(S, k), [won] = FARES[k].lv[lv]; return `<tr><td>${FARES[k].name}</td><td class="num">${won ? won.toLocaleString() + '원' : '무료'}</td><td style="font-size:12px;color:var(--sub)">${fareTxt(k, lv)}</td><td style="white-space:nowrap"><button class="btn" data-fare="${k}:-1" ${lv <= 0 ? 'disabled' : ''}>내림</button> <button class="btn" data-fare="${k}:1" ${lv >= FARES[k].lv.length - 1 ? 'disabled' : ''}>올림</button></td></tr>`; }).join(''); }
function closeModal(){ $('modal').style.display = 'none'; $('mbox').innerHTML = ''; }
function resolve(cid, ch){
  const out = G.resolveCard(S, cid, ch); closeModal(); hud(true);
  // 결재 카드에서 고른 행동: 바로 그 도구만 들고, 가리는 창(시설 목록·지형 정보)은 닫음
  if (out.ui) { const [k, v] = out.ui.split(':'); if (k === 'build') { openTool('build'); $('sub').style.display = 'none'; tool = {type: 'fac', key: v}; toast(`${FAC[v].name} 자리를 지도에서 고르세요`); if (v === 'bus') busGo(); }
    if (k === 'card') { setTimeout(() => openCard(+v), 50); } if (k === 'menu') { setTimeout(() => menu(v), 50); }
    if (k === 'event') { openTool('event'); tool = {type: 'event', key: v}; R.setEvZone(G.evZone(S, v)); for (const o of $('sub').querySelectorAll('[data-ev]')) o.setAttribute('aria-pressed', o.dataset.ev === v); toast(`${EVENTS[v].name}: 지도에서 열 곳을 고르세요`); }
    if (k === 'bus') { openTool('build'); $('sub').style.display = 'none'; tool = {type: 'fac', key: 'bus', need: v}; busGo(); } if (k === 'tool') { if (v === 'road3') { openTool('road'); pickSub('road', Math.min(3, S.stage >= 4 ? 3 : 2)); } if (v === 'zone0') { openTool('zone'); pickSub('zone', 0); } } }
  if (out.corp === 'ok') snd.fanfare();
  if (!S.pausedFor && speed === 0 && pauseReason) { setSpeed(lastSpeed || 1); pauseReason = null; }
}
const TUT = [
  {short: '임시청사에 오신 것을 환영합니다', text: '시장님, 컨테이너 임시청사에 오신 걸 환영합니다. 저는 안내를 맡은 김 주무관입니다. 지금 우리 시는 마을 하나와 비포장 진입로뿐이에요. 맨땅에는 아무것도 지을 수 없어서, 먼저 땅을 고르는 <b>부지조성</b>부터 해야 합니다.', act: '왼쪽 🚜 부지조성으로 진입로 옆 논밭을 드래그해 보세요.'},
  {short: '제안서 비교하고 조성 기다리기', text: '토목회사들이 제안서를 내면 결재함에 올라옵니다. 싸고 빠른 곳, 비싸지만 꼼꼼한 곳이 있어요. 싸다고 고르면 나중에 뒷탈이 날 수 있습니다. 낙찰하면 굴착기가 땅을 고르기 시작해요.', act: '제안서가 오면 한 곳을 낙찰하고, 땅이 다 닦일 때까지 기다리세요(속도를 올려도 됩니다).'},
  {short: '도로와 구역', text: '땅이 닦이면 도로를 깔고 구역을 지정하세요. 주거 구역에는 집이, 상업 구역에는 가게가 알아서 들어섭니다. 단, 건물은 도로에 맞닿은 칸에만 들어서니 넓은 구역 안쪽에는 길을 내 주세요. 시장님은 집을 짓지 않아요. 계획하고, 계약하고, 결재합니다.', act: '🛣️ 도로로 닦인 땅에 길을 내고, 🏘️ 구역으로 주거를 지정하세요.'},
  {short: '정식 시청 짓기', text: '임시청사로는 사업을 3개밖에 못 돌리고 아무에게도 일을 맡길 수 없어요. <b>정식 시청</b>이 첫 목표입니다. 시청이 서면 부시장을 임명할 수 있어요.', act: '🏛️ 사업 공고 → 행정 → 정식 시청을 닦인 땅(도로에 닿게)에 공고하세요.'},
  {short: '전기와 물', text: '사람이 늘면 전기와 물이 모자랍니다. 지금은 국가 전력망으로 약 2천 명까지 버틸 수 있어요. 그 전에 변전소와 정수장을 준비하세요. 막히면 위쪽 메뉴의 도시 진단이 원인을 알려 줍니다.', act: '이제 시장님 차례입니다. 시청이 지어지면 제 안내는 끝나요.'}
];
function openCard(cid){ // 카드 하나가 그려지다 오류가 나도 게임이 멈춘 채 갇히지 않게
  try { return openCard0(cid); } catch (err) { console.error('openCard', err); const c = S.inbox.find(x => x.id === cid); if (S.pausedFor === cid) S.pausedFor = null;
    modal(`<h2>이 결재 건을 열 수 없습니다</h2><p class="lead">화면을 그리다 문제가 생겼습니다(${esc(c?.type || '')}). 건을 넘기면 게임을 이어 갈 수 있습니다.</p><div class="btns"><button class="btn pri" id="skipBad">이 건 넘기기</button></div>`);
    const k = $('skipBad'); if (k) k.onclick = () => { S.inbox = S.inbox.filter(x => x.id !== cid); closeModal(); }; }
}
function openCard0(cid){
  const c = S.inbox.find(x => x.id === cid); if (!c) return;
  const R2 = (ch) => `data-res="${cid}:${ch}"`;
  const go = html => { modal(html, ['successor', 'election', 'scandal', 'appoint'].includes(c.type) && !!S.pausedFor); $('mbox').onclick = e => { if (e.target.closest('[data-skiptut]')) { S.inbox = S.inbox.filter(x => x.type !== 'tutorial'); S.flags.tutDone = true; closeModal(); hud(true); return; } if (e.target.closest('[data-close]')) return closeModal(); const b = e.target.closest('[data-res]'); if (b && !b.disabled) { const [id, ch] = b.dataset.res.split(':'); resolve(+id, ch.includes(',') ? ch.split(',').map(Number) : +ch); } }; };
  switch (c.type) {
    case 'tutorial': { const t = TUT[c.step]; go(`<div style="display:flex;gap:16px;align-items:flex-start">${pimg('q36', '')}<div><h2>김 주무관</h2><p class="lead">${t.text}</p><p style="font-weight:700">→ ${t.act}</p><p style="font-size:12.5px;color:var(--sub)">이 안내는 해낼 때까지 결재함에 남아 있습니다. (${c.step + 1}/${TUT.length})</p><div class="btns"><button class="btn pri" ${R2(0)}>알겠습니다</button><button class="btn" data-skiptut>안내 그만 보기</button></div></div></div>`); $('mbox').querySelector('img').style.cssText = 'width:120px;border-radius:12px'; break; }
    case 'bids': return bidsModal(c);
    case 'vote': return voteModal(c);
    case 'appoint': return appointModal(c);
    case 'opening': { const f = FAC[c.fac]; go(`<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">${pimg(S.mayor.portrait)}<div style="flex:1;min-width:240px"><h2>${f.name} 준공식</h2><p class="lead">${G.cityName(S)} ${S.mayor.no}대 ${esc(S.mayor.name)} 시장이 테이프를 끊었습니다.<br>${f.desc}</p><p>이 건물에는 ‘제${S.mayor.no}대 시장 재임 중 준공’ 표석이 남습니다.</p><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div></div></div>`); $('mbox').querySelector('img').style.cssText = 'width:180px;border-radius:14px'; snd.fanfare(); break; }
    case 'complaint': go(`<h2>${esc(c.dong)} ${c.from === 'dong' ? '동장 건의' : '민원'}</h2>${c.from === 'dong' ? '<p style="color:var(--sub);margin:0 0 6px">동장이 직접 해결할 수 없어 시장님께 올린 건입니다. 시설을 지어야 풀립니다.</p>' : ''}<p class="lead" style="font-size:17px;color:var(--ink)">${esc(c.text)}</p><p style="color:var(--sub)">무시한 민원은 커져서 집단 민원과 언론 보도로 번집니다.</p><div class="choices">${c.opts.map(([t], k) => `<button class="choice" ${R2(k)}><b>${t}</b></button>`).join('')}</div>`); break;
    case 'black': {
      const co = coOf(c.co);
      const txt = {leak: [`${co.name} 측 인사가 찾아와 다음 개발 예정지를 미리 알려 달라고 합니다. 사례는 넉넉히 하겠다고 합니다.`, `비자금 약 ${fmtMoney(3 + S.stage * 3)}`, '언론 폭로 시 사업 무산, 그 지역 지가 폭등으로 보상비 증가'],
        zoningfavor: [`${co.name}가 자기 땅의 용도를 바꿔 주면 ‘성의’를 보이겠다고 합니다.`, `비자금 약 ${fmtMoney(2 + S.stage * 2)}`, '감사에서 걸리면 지지율 폭락·수사'],
        taxcut: ['선거 캠프에서 재산세를 30% 깎자고 합니다. 당장 지지율이 확 오를 거라고요.', '지지율 +10', '2년 뒤 세수 구멍 → 도로 보수 밀림, 교통사고 증가']}[c.k];
      go(`<h2>조용한 제안</h2><p class="lead">${txt[0]}</p><p style="font-size:13px;color:var(--sub)">들킬 위험: <b>${G.riskLabel(S)}</b>${S.press && S.day < S.press.until ? ` · ${esc(S.press.paper)} 취재 중` : ''}</p><div class="choices"><button class="choice" ${R2(0)}><b>받아들인다</b><small><span class="now">당장: ${txt[1]}</span><br><span class="later">나중에: ${txt[2]}</span></small></button><button class="choice" ${R2(1)}><b>거절한다</b><small>청렴도 +3${c.k !== 'taxcut' ? ', 그 회사와 관계 −' : ''}</small></button></div>`); break; }
    case 'envskip': { const p = S.projects.find(q => q.id === c.pid); go(`<h2>환경영향평가</h2><p class="lead">${esc(p?.name)} 예정지는 심의가 필요합니다. 평가를 거치면 ${Math.round((p?.permitDays || 60) / 30)}개월이 더 걸립니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>평가를 생략하고 바로 입찰</b><small><span class="now">당장: 공기 단축</span><br><span class="later">나중에: 하천 오염, 주거·관광 매력 하락, 정화 비용 청구</span></small></button><button class="choice" ${R2(1)}><b>절차대로 평가</b><small>느리지만 뒷탈 없음</small></button></div>`); break; }
    case 'nimby': go(`<h2>주민 반대</h2><p class="lead">${esc(c.text)}</p><div class="choices"><button class="choice" ${R2(0)}><b>주민 설명회</b><small>공기 2개월 지연, 갈등 해소, 시민 신뢰 +</small></button><button class="choice" ${R2(1)}><b>보상금 지급</b><small>사업비의 10%</small></button><button class="choice" ${R2(2)}><b>강행</b><small><span class="later">시민 신뢰 −, 나중에 그 동네 슬럼화</span></small></button></div>`); break;
    case 'relic': go(`<h2>유물 발견</h2><p class="lead">터파기 중 유물이 나와 공사가 멈췄습니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>발굴 조사</b><small>공사 6개월 중단</small></button><button class="choice" ${R2(1)}><b>박물관 겸용 설계 변경</b><small>비용 +10%, 관광 +, 2개월 중단</small></button><button class="choice" ${R2(2)}><b>덮고 진행</b><small><span class="later">은폐가 드러나면 비리 스캔들</span></small></button></div>`); break;
    case 'corp': { const corp = CORPS.find(x => x.id === c.corp); const needs = G.corpNeeds(S, corp);
      go(`<h2>${corp.name} 유치 제안</h2><p class="lead">${corp.name}가 ${G.cityName(S)}에 공장을 짓고 싶어 합니다. 일자리 ${corp.jobs.toLocaleString()}개, 협력업체 입주가 따라옵니다. 대신 조건이 있습니다.</p>
      <table class="t"><tr><th>요구 조건</th><th>상태</th></tr>${needs.map(([t, ok]) => `<tr><td>${t}</td><td class="${ok ? 'ok' : 'no'}">${ok ? '충족' : '부족'}</td></tr>`).join('')}<tr><td>요구 혜택</td><td><b>${corp.ask}</b></td></tr></table>
      <p style="color:var(--sub);font-size:13px">한 기업에 일자리가 몰리면 ‘공장 이전’ 한 번에 도시가 흔들립니다. 요구는 점점 커질 수 있습니다.</p>
      <div class="choices"><button class="choice" ${R2(0)}><b>수락</b><small>${corp.ask} · 기업 평판 +</small></button><button class="choice" ${R2(1)}><b>역제안</b><small>혜택 없이 유치 시도(성공 50%)</small></button><button class="choice" ${R2(2)}><b>거절</b></button></div>`); break; }
    case 'corpthreat': { const corp = S.firms.big.find(x => x.id === c.corp); go(`<h2>${corp?.name} 추가 요구</h2><p class="lead">${corp?.name}가 추가 감세를 요구하며 공장 이전을 검토한다고 합니다. 이 회사 일자리는 ${corp?.jobs.toLocaleString()}개입니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>들어준다</b><small>3년 감세, 재정 −</small></button><button class="choice" ${R2(1)}><b>거절한다</b><small><span class="later">40% 확률로 실제 이전</span></small></button></div>`); break; }
    case 'festival': { const d = EVENTS[c.ev || 'market']; go(`<h2>${d.icon} ${d.name} 제안</h2><p class="lead">상인회와 주민자치회가 ${d.name}를 열자고 합니다. ${d.desc}</p><p style="color:var(--sub)">어디서 여느냐에 따라 손익이 갈립니다. 장소를 고르면 예상 방문객과 세수가 바로 보입니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>장소 고르러 가기</b><small>행사 도구가 열립니다</small></button><button class="choice" ${R2(1)}><b>올해는 넘긴다</b></button></div>`); break; }
    case 'guhead': return guHeadModal(c);
    case 'ending': return endingModal(c);
    case 'teamev': go(c.k === 'poach' ? `<h2>⚾ ${esc(c.rival)}가 ${esc(c.star)}를 노립니다</h2><p class="lead">${esc(S.team?.name)}의 ${esc(c.pos)} ${esc(c.star)}(전력 ${'★'.repeat(c.power)})에게 ${esc(c.rival)} 구단이 훨씬 많은 연봉을 제시했습니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>붙잡는다 (${fmtMoney(c.keep)})</b><small>성공 70%. 실패하면 돈만 쓰고 떠남</small></button><button class="choice" ${R2(1)}><b>보내 준다</b><small>이적료 ${fmtMoney(c.fee)} 받음, 다음 시즌 전력 −, 지지율 −1</small></button></div>` : `<h2>⚾ ${esc(c.star)} 구설수</h2><p class="lead">${esc(S.team?.name)} 선수 ${esc(c.star)}가 음주 소동으로 기사에 올랐습니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>방출</b><small>전력 −, 시민 신뢰 +</small></button><button class="choice" ${R2(1)}><b>감싼다</b><small>지지율 −1.5</small></button></div>`); break;
    case 'teamfound': go(`<h2>⚾ 시민 프로야구단 창단</h2><p class="lead">돔구장이 생겼으니 시민 구단을 만들 수 있습니다. 매 시즌 성적에 따라 홈경기 관중·시민 자부심·청년 매력이 오르내립니다. 우승하면 카퍼레이드가 열립니다.</p><label style="font-weight:700">구단 이름</label><br><input id="teamName" type="text" maxlength="12" value="${esc(G.cityName(S).replace(/시$/, ''))} 다이노스" style="font:inherit;font-size:16px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;margin:6px 0 12px"><div class="choices"><button class="choice" data-team="0"><b>창단한다</b><small>지원금 연 6억(나중에 바꿀 수 있음)</small></button><button class="choice" ${R2(1)}><b>나중에</b></button></div>`); $('mbox').addEventListener('click', e => { const b = e.target.closest('[data-team]'); if (!b) return; c.name = $('teamName').value.trim(); resolve(c.id, 0); }); break;
    case 'corpbid': return corpBidModal(c);
    case 'corpres': { const corp = CORPS.find(x => x.id === c.corp), r = c.res, nm = {labor: '인력', land: '부지', hw: '고속도로', tax: '세금 혜택'}; const rows = [{name: G.cityName(S), sc: r.us, total: r.usTotal}, ...r.rivals.map(x => ({name: x.name, sc: x.sc, total: x.total}))].sort((a, b) => b.total - a.total);
      go(`<h2>${corp.name} 유치전 결과: ${r.win === 'us' ? '🎉 우리 도시' : esc(r.win)}</h2><table class="t"><tr><th>도시</th>${Object.keys(r.w).map(k => `<th>${nm[k]}</th>`).join('')}<th>합계</th></tr>${rows.map(x => `<tr><td>${esc(x.name)}</td>${Object.keys(r.w).map(k => `<td class="num">${Math.round(Math.min(1.3, x.sc[k]) * 100)}</td>`).join('')}<td class="num"><b>${Math.round(x.total)}</b></td></tr>`).join('')}</table><p style="font-size:13px;color:var(--sub)">${r.partner ? `공동 유치: ${esc(r.partner)} 점수의 30%가 더해졌습니다. ` : ''}${r.win === 'us' ? '혜택을 크게 줄수록 이기기 쉽지만, 감면 기간 동안 산업 세수가 없습니다.' : '진 도시도 연결돼 있으면 그쪽 공장으로 출근하는 주민이 생깁니다. 점수가 낮았던 항목을 보완하세요.'}</p><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div>`); break; }
    case 'rivev': { const r = S.rivals.find(x => x.id === c.rid); const T = {pollute: [`${r?.name} 공단 폐수 사고`, `상류 ${r?.name} 공단에서 폐수가 흘러 우리 하천이 오염됐습니다.`, [['보상 협상', '보상금 받고 관계 유지'], ['소송', '이기면 큰 배상, 관계 −'], ['참는다', '지지율 −3']]], fest: [`${r?.name} 가을 축제`, `${r?.name}에서 큰 축제가 열립니다. 연결돼 있어 방문객 일부가 우리 상권에도 들릅니다.`, [['셔틀버스 지원(2억)', '한 달간 상권 수입 +, 우호도 +'], ['그냥 둔다', '']]], crisis: [`${r?.name} 재정 위기`, `${r?.name}가 빚에 허덕이며 도움을 청합니다.`, [[`저리 대출 ${fmtMoney(c.amt)}`, '2년 뒤 10% 이자, 우호도 크게 +, 흡수 통합 조건'], ['거절', ''], ['정수·소각 시설 일부 인수', '기반시설 용량 +, 우호도 조금 −']]], exodus: [`${r?.name} ${c.corp} 폐쇄`, `${r?.name}의 ${c.corp} 공장이 문을 닫아 주민 약 ${(c.n || 0).toLocaleString()}명이 새 일자리를 찾아 떠나려 합니다.`, [['주택 급공급으로 받아들이기', '주거 수요 크게 +'], ['그대로 둔다', '']]], drill: [`${r?.name} 합동 방재 훈련 제안`, '우호도가 높아 합동 방재 훈련을 하자고 합니다.', [['참여(1억)', '다음 재난 피해 ↓, 우호도 +'], ['다음에', '']]]}[c.k];
      go(`<h2>${T[0]}</h2><p class="lead">${T[1]}</p><div class="choices">${T[2].map(([a, b2], k) => `<button class="choice" ${R2(k)}><b>${a}</b>${b2 ? `<small>${b2}</small>` : ''}</button>`).join('')}</div>`); break; }
    case 'rivcoop': { const r = S.rivals.find(x => x.id === c.rid); const T = {fest: ['광역 공동 축제', `${r?.name}가 두 도시 공동 축제를 열자고 합니다. 방문객이 두 도시 상권을 오갑니다.`, '비용 3억, 석 달간 상권 수입 +, 우호도 +5'], bus: ['광역버스 공동 운영', `${r?.name}가 두 도시를 잇는 광역버스를 함께 운영하자고 합니다.`, '월 0.5억, 연결성 +, 우호도 +6'], bid: ['대기업 공동 유치', `${r?.name}가 다음 대기업 유치전에 함께 나가자고 합니다. "공장은 그쪽, 사원 주택은 우리."`, '다음 유치전에서 상대 점수의 30%를 더해 줌, 이기면 일자리 일부를 나눔']}[c.k];
      go(`<h2>🤝 ${T[0]} 제안</h2><p class="lead">${T[1]}</p><p style="font-size:13px;color:var(--sub)">우호도 ${Math.round(r?.friend || 0)} · 사이가 좋은 이웃은 함께 클수록 둘 다 성장이 빨라집니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>함께한다</b><small>${T[2]}</small></button><button class="choice" ${R2(1)}><b>이번엔 사양</b><small>우호도 −2</small></button></div>`); break; }
    case 'rivpoach': { const r = S.rivals.find(x => x.id === c.rid); go(`<h2>⚠️ ${esc(r?.name)}가 ${esc(c.name)}를 데려가려 합니다</h2><p class="lead">${esc(r?.name)}가 ${esc(c.name)}에 부지 무상 제공과 세금 혜택을 내걸고 공장 이전을 제안했습니다. 잔류 조건을 정해야 합니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>잔류 조건: 3년 감세</b><small>확실히 남음, 그동안 그 기업 세수 −</small></button><button class="choice" ${R2(1)}><b>혜택 없이 버틴다</b><small><span class="later">40% 확률로 이전(일자리 사라짐, 지지율 −3)</span></small></button></div>`); break; }
    case 'natlcall': { const d = G.NATL[(c.nid ?? S.natl?.id)]; go(`<h2>🇰🇷 ${d.name} 공모</h2><p class="lead">정부가 ${d.name} 대상지를 찾습니다. 유치하면: ${d.gift}. 이웃 도시들과 겨룹니다.</p><table class="t">${d.need.map(([t, f]) => `<tr><td>${t}</td><td class="${f(S) ? 'ok' : 'no'}">${f(S) ? '갖춤' : '아직'}</td></tr>`).join('')}</table><p style="font-size:13px;color:var(--sub)">점수 = 조건 갖춘 정도 + 유치 활동 + 도지사 관계 + 시민 지지율${S.natlBonus?.[(c.nid ?? S.natl?.id)] ? ` + 재도전 가산점 ${S.natlBonus[(c.nid ?? S.natl?.id)]}` : ''}. 지금 예상 ${G.natlScore(S, (c.nid ?? S.natl?.id), 1)}점(유치 활동 보통 기준). 이기면 준비 기간 ${d.prep}년 안에 조건을 다 갖춰야 합니다(국비 지원).</p><div class="choices">${[['신청만', 0], ['유치 활동 보통', 10], ['유치 활동 총력', 30]].map(([t, v], k) => `<button class="choice" ${R2(k)}><b>${t}</b><small>${v ? fmtMoney(v * (1 + S.stage * .2)) : '비용 없음'}</small></button>`).join('')}<button class="choice" ${R2(3)}><b>이번엔 신청 안 함</b></button></div>`); break; }
    case 'natlres': { const d = G.NATL[(c.nid ?? S.natl?.id)]; go(`<h2>${d.name} 발표: ${c.win ? '🎉 유치 성공' : '탈락'}</h2><table class="t">${c.board.map((x, k) => `<tr><td>${k + 1}</td><td>${esc(x.name)}</td><td class="num">${x.sc}점</td></tr>`).join('')}</table><p>${c.win ? `${d.prep}년 안에 조건을 모두 갖춰야 합니다. 정부가 준비 사업비를 보냈습니다.` : '다음 공모 때 재도전 가산점이 붙습니다.'}</p><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div>`); break; }
    case 'natllegacy': { const d = G.NATL[(c.nid ?? S.natl?.id)]; go(`<h2>${d.name} 폐막 · 사후 활용</h2><p class="lead">방문객 ${fmtPop(c.vis)}명, 지역 경제 효과 ${fmtMoney(c.money)}. 남은 시설을 어떻게 쓸지 정해야 합니다. 고르지 않으면 유지비만 나가는 ‘흰 코끼리’가 됩니다.</p><div class="choices">${(d.legacy || []).map(([a, b2], k) => `<button class="choice" ${R2(k)}><b>${a}</b><small>${b2}</small></button>`).join('')}</div>`); break; }
    case 'presswarn': go(`<h2>🗞️ ${esc(c.paper)} 취재 예고</h2><p class="lead">${esc(c.paper)}가 시청 계약과 돈 흐름을 취재하고 있다는 소식입니다. 보도가 나가기 전에 스스로 바로잡으면 피해를 줄일 수 있습니다. 버티면 반년 동안 비리가 드러날 확률이 크게 오릅니다.</p><p style="font-size:13px;color:var(--sub)">지금 위험: <b>${G.riskLabel(S)}</b> · 쌓인 비자금 ${fmtMoney(S.slush || 0)}</p><div class="choices"><button class="choice" ${R2(0)}><b>자체 감사·환수</b><small>비자금 반환, 지지율 −2, 청렴도 +6, 숨은 비리 대부분 정리</small></button><button class="choice" ${R2(1)}><b>버틴다</b><small><span class="later">반년 동안 비리 보도 확률 ×2</span></small></button></div>`); break;
    case 'loan': go(`<h2>💼 급전 제안</h2><p class="lead">시 재정이 어렵다는 소문을 들은 브로커가 찾아왔습니다. “${fmtMoney(c.amt)}을 바로 융통해 드리죠. 1년 뒤에 ${fmtMoney(c.amt * 1.5)}만 갚으시면 됩니다. 서류는 저희가 알아서…”</p><p style="font-size:13px;color:var(--sub)">들킬 위험: <b>${G.riskLabel(S)}</b></p><div class="choices"><button class="choice" ${R2(0)}><b>받는다</b><small><span class="now">당장: ${fmtMoney(c.amt)}</span><br><span class="later">나중에: 1.5배 상환, 비리 씨앗, 청렴도 −10</span></small></button><button class="choice" ${R2(1)}><b>돌려보낸다</b><small>청렴도 +3</small></button></div>`); break;
    case 'votedeal': go(`<h2>🤝 시의원들의 제안</h2><p class="lead">지지율이 낮은 걸 본 시의원 몇 명이 찾아왔습니다. 자기 지역구 사업을 챙겨 주면 선거에서 시장을 밀어주겠다고 합니다.</p><p style="font-size:13px;color:var(--sub)">들킬 위험: <b>${G.riskLabel(S)}</b></p><div class="choices"><button class="choice" ${R2(0)}><b>거래한다</b><small><span class="now">당장: 지지율 +4</span><br><span class="later">나중에: 표 거래 의혹, 청렴도 −8</span></small></button><button class="choice" ${R2(1)}><b>거절한다</b><small>청렴도 +2</small></button></div>`); break;
    case 'evresult': { const e = S.events.find(x => x.id === c.eid), d = EVENTS[e?.type]; if (!e || !e.res) { go(`<h2>행사 결산</h2><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div>`); break; } const r = e.res;
      go(`<h2>${d.icon} ${esc(e.name)} 결산서</h2><p class="lead">${e.dong} · ${G.dateStr(S, e.start)}부터 ${d.days}일 · 날씨 ${r.wtxt}${r.streak >= 3 ? ` · 🏆 ${r.streak}년째 이어 온 대표 축제` : ''}</p>
        <table class="t"><tr><td>방문객</td><td class="num"><b>${fmtPop(r.vis)}명</b> (외부 ${fmtPop(r.outside)}명)</td></tr><tr><td>주변 상인 추가 매출</td><td class="num">+${fmtMoney(r.sales)} (상가가 받아낸 몫 ${Math.round(r.capture * 100)}%)</td></tr><tr><td>세수·상권 효과</td><td class="num">+${fmtMoney(r.tax)} 지금, +${fmtMoney(r.after)} 석 달에 걸쳐</td></tr><tr><td>쓴 돈</td><td class="num">${fmtMoney(e.paid)}${e.sponsor ? ` (후원 ${esc(e.sponsor)})` : ''}</td></tr><tr><td><b>손익</b></td><td class="num"><b class="${r.net >= 0 ? 'ok' : 'no'}">${r.net >= 0 ? '+' : ''}${fmtMoney(r.net)}</b> (비용의 ${r.ratio.toFixed(1)}배 회수)</td></tr><tr><td>소음 민원</td><td class="num">${r.noise}건</td></tr>${r.acc ? '<tr><td>안전사고</td><td class="num no"><b>발생 · 지지율 −5, 시민 신뢰 −3</b></td></tr>' : ''}</table>
        <p style="font-size:13px;color:var(--sub)">행사 뒤 석 달 동안 ${e.dong} 일대 지가와 상권이 오릅니다.${r.capture < .6 ? ' 반경 안 가게가 적어 방문객 돈이 밖으로 많이 샜습니다. 상가가 많은 곳에서 열면 더 남습니다.' : ''}</p><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div>`); break; }
    case 'evbid': { const e = S.events.find(x => x.id === c.eid); if (!e?.bids) { go(`<h2>기획사 입찰</h2><div class="btns"><button class="btn pri" ${R2(1)}>확인</button></div>`); break; }
      go(`<h2>${esc(e.name)} 기획사 제안서</h2><p class="lead">큰 행사라 기획사들이 제안서를 냈습니다. 20일 안에 고르지 않으면 부시장이 한빛기획으로 정합니다.</p><div class="choices">${e.bids.map((b, k) => `<button class="choice" ${R2(k)}><b>${esc(b.name)} · ${fmtMoney(b.cost)}</b><small>${esc(b.desc)}</small></button>`).join('')}</div>`); break; }
    case 'evrain': { const e = S.events.find(x => x.id === c.eid); go(`<h2>☔ ${esc(e?.name)} 비 예보</h2><p class="lead">개막일(${G.dateStr(S, e?.start)})에 비 예보가 있습니다. 강행하면 방문객이 크게 줄고 미끄럼 사고 위험이 오릅니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>2주 연기</b><small>추가 비용 ${fmtMoney((e?.cost || 0) * .1)}</small></button><button class="choice" ${R2(1)}><b>강행</b><small>방문객 약 −45%</small></button></div>`); break; }
    case 'taxcut': go(`<h2>"쌓아 둔 돈, 시민에게 돌려 달라"</h2><p class="lead">시 금고가 ${fmtMoney(S.money)}으로 한 달 지출의 ${c.months}배입니다. 시민단체와 의회가 세금 인하나 환원을 요구합니다.</p><div class="choices">${S.tax.prop > .8 ? `<button class="choice" ${R2(0)}><b>재산세 10%p 인하</b><small>지지율 +5 · 신뢰 +2, 매달 세입이 줄어듭니다(재정 메뉴에서 다시 올릴 수 있음)</small></button>` : ''}${S.money >= c.amt ? `<button class="choice" ${R2(1)}><b>시민 환원 사업 (${fmtMoney(c.amt)})</b><small>지지율 +4 · 신뢰 +3</small></button>` : ''}<button class="choice" ${R2(2)}><b>미래를 위해 남겨 둔다</b><small>지지율 −2</small></button></div>`); break;
    case 'stall': go(`<h2>${G.cityName(S)} 성장 정체 ${c.years}년째</h2><p class="lead">${c.hoard ? `인구는 1년 넘게 제자리인데 금고에는 ${fmtMoney(S.money)}이 쌓였습니다. 언론은 "곳간만 채우는 시청"이라 쓰고, 정체가 길어질수록 지지율이 더 깎입니다.` : '인구가 1년 넘게 거의(1.5% 미만) 늘지 않았습니다. 정체가 길어질수록 지지율이 조금씩 깎입니다.'}</p>${c.top ? `<p style="background:#fff3f1;border-radius:10px;padding:10px 12px;color:var(--bad);font-weight:700">가장 큰 막힘: ${esc(c.top)}</p>` : ''}<div class="choices"><button class="choice" ${R2(0)}><b>도시 진단 열기</b><small>막힌 고리를 큰 것부터 봅니다</small></button>${S.money >= c.amt ? `<button class="choice" ${R2(1)}><b>시민 환원 사업 (${fmtMoney(c.amt)})</b><small>${S.stage >= 5 ? '동네 시설 예산 +5%p, ' : '생활 편의 사업, '}지지율 +4 · 신뢰 +3, 정체 비판 완화</small></button>` : ''}<button class="choice" ${R2(2)}><b>그대로 둔다</b><small>압박은 계속됩니다</small></button></div>`); break;
    case 'renego': { const r = S.rivals?.find(x => x.id === c.rid), nm = G.CONTRACTS[c.kind]?.name; go(`<h2>${esc(r?.name || '')} ${nm} 계약 만기</h2><p class="lead">한 달 뒤 계약이 끝납니다. 지금 단가는 월 ${fmtMoney(c.price)}, ${esc(r?.name || '')}가 제시한 새 단가는 월 ${fmtMoney(c.quote)}입니다. (우호도 ${Math.round(r?.friend || 0)})</p><div class="choices"><button class="choice" ${R2(0)}><b>제시한 단가로 연장</b><small>우호도 +2</small></button><button class="choice" ${R2(1)}><b>15% 깎아 달라고 협상</b><small>우호도가 높을수록 잘 받아 줌. 거절당하면 만기에 끝남, 우호도 −4</small></button><button class="choice" ${R2(2)}><b>만기에 끝낸다</b><small>${c.kind === 'power' || c.kind === 'water' || c.kind === 'waste' ? '그만큼 용량이 줄어듭니다. 우리 시설이 충분한지 먼저 확인하세요' : '효과가 사라집니다'}</small></button></div>`); break; }
    case 'cpress': { const r = S.rivals?.find(x => x.id === c.rid), nm = G.CONTRACTS[c.kind]?.name; go(`<h2>${esc(r?.name || '')}의 단가 인상 요구</h2><p class="lead">“${nm} 단가를 월 ${fmtMoney(c.price)}에서 ${fmtMoney(c.up)}로 올리지 않으면 공급을 끊겠습니다.” 기대고 있던 용량이 한 번에 사라질 수 있습니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>요구를 받아들인다</b><small>지지율 −1, 매달 비용 증가</small></button><button class="choice" ${R2(1)}><b>거절한다</b><small>즉시 공급 중단, 우호도 −6. 우리 시설로 자립해야 함</small></button></div>`); break; }
    case 'govask': go(`<h2>도지사 협조 요청</h2><p class="lead">${esc(S.gov.name)} 도지사가 광역 도로 사업 분담금 ${fmtMoney(c.cost)}을 요청합니다. 도와주면 도비 지원이 늘고, 거절하면 관계가 나빠집니다. (현재 관계 ${Math.round(S.gov.rel)})</p><div class="choices"><button class="choice" ${R2(0)}><b>분담한다</b><small>도지사 관계 +12</small></button><button class="choice" ${R2(1)}><b>거절한다</b><small>관계 −8</small></button></div>`); break;
    case 'scandal': if (c.stage === 0) go(`<h2>[단독] ${esc(c.label)} 의혹</h2><p class="lead">${esc(c.cause)}가 보도됐습니다. 대응을 정해야 합니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>정면 돌파</b><small>사실무근이라고 맞선다. 지지율 −, 수사로 번질 수 있음</small></button><button class="choice" ${R2(1)}><b>측근 꼬리 자르기</b><small>부시장·국장 하나를 경질. 시민 신뢰 −10, 절반은 수습</small></button><button class="choice" ${R2(2)}><b>사과와 환수</b><small>비자금 ${fmtMoney(S.slush)} 반환. 지지율 −6, 청렴도 +6, 대부분 수습</small></button></div>`);
      else go(`<h2>검찰 수사</h2><p class="lead">${esc(c.cause)} 혐의로 수사가 시작됐습니다. 혐의가 확정되면 시장은 구속되고 부시장이 권한대행을 맡습니다.</p><div class="choices"><button class="choice" ${R2(0)}><b>수사에 협조</b><small>구속 확률 55%</small></button><button class="choice" ${R2(1)}><b>버틴다</b><small>구속 확률 70%</small></button></div>`); break;
    case 'pledge': return pledgeModal(c);
    case 'review': go(`<h2>전임 사업 재검토</h2><p class="lead">새 시장만 할 수 있는 일입니다(취임 1년 안). 전임이 남긴 계약과 비리를 어떻게 할까요?</p><div class="choices"><button class="choice" ${R2(0)}><b>감사 의뢰</b><small>전임의 숨은 비리를 먼저 터뜨림. 시민 신뢰 +, 기업 평판 −</small></button><button class="choice" ${R2(1)}><b>불리한 계약 해지</b><small>품질 낮은 공사 계약을 위약금(10%) 내고 재입찰. 기업 평판 −</small></button><button class="choice" ${R2(2)}><b>그대로 간다</b></button></div>`); break;
    case 'promote': { const st = STAGES[c.stage - 1]; const opened = Object.values(FAC).filter(f => f.unlock === c.stage).map(f => f.name); const roads = Object.values(ROADS).filter(r => r.unlock === c.stage).map(r => r.name); snd.fanfare();
      go(`<h2>🎊 ${G.cityName(S)} · ${st.name} 승격</h2><p class="lead">맵이 ${st.map}×${st.map}칸으로 넓어졌습니다(인접 지역 편입). 시의회 ${st.seats}석.</p><p><b>새로 열린 것</b><br>${[...roads, ...opened].join(', ') || '—'}${c.stage === 3 ? '<br>국장 4명 임명 가능' : ''}${c.stage === 5 ? '<br>업무 구역, 구청·구청장, 국비 공모' : ''}</p><div class="btns"><button class="btn pri" ${R2(0)}>좋아요</button></div>`); break; }
    case 'election': go(`<h2>${c.win ? '당선' : '낙선'}</h2><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">${pimg(S.mayor.ended ? c.rival.portrait : S.mayor.portrait)}<div style="flex:1;min-width:240px"><p class="lead">득표율 ${c.share}% · 상대 후보 ${esc(c.rival.name)}(“${esc(c.rival.slogan)}”)<br>${S.lastElection ? `지난 공약: 지킨 것 ${S.lastElection.kept}, 못 지킨 것 ${S.lastElection.broken}` : ''}</p><p>${c.win ? '4년 더 시정을 맡습니다.' : `${esc(c.rival.name)} 후보가 다음 시장입니다. 이제 시장님이 그 후임 시장이 되어 이어서 플레이합니다.`}</p><div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div></div></div>`); $('mbox').querySelector('img').style.cssText = 'width:160px;border-radius:14px'; break;
    case 'successor': return successorModal(c);
    default: go(`<h2>${esc(c.title)}</h2><p class="lead">${esc(c.text)}</p>${c.cause ? `<p style="background:#fff3f1;border-radius:10px;padding:10px 12px;color:var(--bad);font-weight:700">${esc(c.cause)}</p>` : ''}<div class="btns"><button class="btn pri" ${R2(0)}>확인</button></div>`);
  }
}
function bidsModal(c){
  const p = S.projects.find(q => q.id === c.pid); if (!p) return;
  const crisis = S.flags.crisis, budgetFail = S.flags.budgetFail === G.dateOf(S).y;
  const cards = p.bids.map((b, k) => { const co = coOf(b.co); const city = b.cost * b.share;
    return `<div class="bid"><div class="co"><div class="logo" style="background:${co.logo}">${co.name[0]}</div><div><b>${co.name}</b><br><small style="color:var(--sub)">${co.type} · 신뢰 ${Math.round(S.co[co.id].trust)}</small></div></div>
    <dl><dt>공사비</dt><dd>${fmtMoney(b.cost)}</dd><dt>시 부담</dt><dd>${Math.round(b.share * 100)}% (${fmtMoney(city)})</dd><dt>공기</dt><dd>${b.days >= 60 ? Math.round(b.days / 30) + '개월' : b.days + '일'}${b.cap ? ` <small style="font-weight:500;color:var(--sub)">· 현장 ${b.busy}/${b.cap}</small>` : ''}</dd><dt>품질</dt><dd>${stars(b.q)}</dd>
    ${b.req ? `<dt>요구</dt><dd class="full">${b.req.t}</dd>` : ''}${b.plus ? `<dt>덤</dt><dd class="full">${b.plus.t}</dd>` : ''}${b.revenue ? `<dt>수익 배분</dt><dd class="full">운영 수익 ${b.revenue.pct}%를 ${b.revenue.years}년간</dd>` : ''}</dl>
    <div class="note">${b.tag ? `<span class="good" style="background:#eef4ff;color:#1f4fa3">${b.tag}</span>` : ''}<span class="${b.q <= 2 ? 'risk' : b.q >= 5 ? 'good' : ''}">${b.risk}</span>${co.local ? '<span class="good">지역 고용</span>' : ''}${S.co[co.id].sites >= co.cap ? `<span class="risk">현장 ${S.co[co.id].sites}곳 진행 중(느려짐)</span>` : ''}</div>
    ${b.black ? `<div class="env">봉투가 하나 같이 왔습니다. “낙찰해 주시면 ${fmtMoney(b.black.amount)}을 따로 챙겨 드리겠습니다.”</div><button class="btn danger" data-award="${k}:bribe">봉투 받고 낙찰</button>` : ''}
    <button class="btn pri" data-award="${k}" ${crisis || budgetFail ? 'disabled' : ''}>낙찰${city >= 100 && S.council.seats ? '(의회 표결)' : ''}</button></div>`; }).join('');
  modal(`<h2>${esc(p.name)} 입찰 비교</h2><p class="lead">기준 사업비 ${fmtMoney(p.base)}. 공사비는 공정률에 맞춰 10%씩 나눠 지급(기성금)되고, 잔고가 바닥나면 공사가 멈춥니다. 현재 금고 ${fmtMoney(S.money)}.${crisis ? '<br><b class="no">재정위기단체라 신규 낙찰이 막혀 있습니다.</b>' : ''}${budgetFail ? '<br><b class="no">올해 예산안이 부결돼 신규 사업이 막혀 있습니다.</b>' : ''}${c.voteFail ? `<br><b class="no">시의회 부결(찬성 ${c.voteFail.yes}, 반대 ${c.voteFail.no}).</b> 같은 조건으로 다시 올리면 또 부결됩니다. 공청회를 열거나 지역구 사업을 약속해 표를 모으거나, 더 싼 제안서를 고르세요.` : ''}</p><div class="bids">${cards}</div>
  <div class="btns"><button class="btn" data-reject>모두 거절하고 재공고</button><button class="btn danger" data-crony>측근 회사에 수의계약</button><button class="btn" data-cancel>사업 취소</button><button class="btn" data-close>나중에</button></div>`);
  $('mbox').onclick = async e => { const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.award) { const [k, br] = b.dataset.award.split(':'); const r = G.award(S, p.id, +k, {bribe: br === 'bribe'}); if (!r.ok) return toast(r.why); S.inbox = S.inbox.filter(x => x.id !== c.id); if (S.pausedFor === c.id) S.pausedFor = null; closeModal(); snd.ok(); toast(r.vote ? '시의회 표결에 부칩니다' : `${coOf(p.bids[+k].co).name} 낙찰`); unpause(); hud(true); if (S.inbox.some(x => x.type === 'tutorial' && x.step === 1)) advanceTut(2); }
    if (b.dataset.reject !== undefined) { G.rejectBids(S, p.id); closeModal(); unpause(); }
    if (b.dataset.crony !== undefined) { if (!(await confirmBox('입찰 없이 측근 회사에 바로 맡깁니다. 다른 회사들이 입찰을 피하고, 이후 단가가 오를 수 있습니다.', {ok: '수의계약', danger: true}))) return; S.inbox = S.inbox.filter(x => x.id !== c.id); if (S.pausedFor === c.id) S.pausedFor = null; G.cronyContract(S, p.id); closeModal(); unpause(); }
    if (b.dataset.cancel !== undefined) { G.cancelProject(S, p.id); closeModal(); unpause(); }
    if (b.dataset.close !== undefined) closeModal(); };
}
function voteModal(c){
  const r = G.voteOdds(S, c), cn = S.council;
  const what = c.budget ? `${G.dateOf(S).y}년 예산안` : c.bond ? `지방채 ${fmtMoney(c.bond)} 발행` : c.tax ? `${{prop: '재산세', inc: '지방소득세', com: '상업 세율', ind: '산업 세율'}[c.tax.k]} ${Math.round(c.tax.v * 100)}%` : `${S.projects.find(q => q.id === c.pid)?.name} 낙찰`;
  const wait = c.waitUntil && S.day < c.waitUntil;
  modal(`<h2>시의회 표결: ${esc(what)}</h2><p class="lead">의석 ${cn.seats} (우호 ${cn.pro} · 중도 ${cn.mid} · 반대 ${cn.anti}). 과반 ${Math.floor(cn.seats / 2) + 1}표가 필요합니다. 예상 찬성 <b>${r.yes}</b>표.</p>
  <div class="choices"><button class="choice" data-res="${c.id}:0" ${wait ? 'disabled' : ''}><b>표결에 부친다</b><small>${wait ? `공청회 중(${c.waitUntil - S.day}일 남음)` : r.pass ? '<span class="now">가결 예상</span>' : '<span class="later">부결 예상</span>'}</small></button>
  ${c.hearing ? '' : `<button class="choice" data-res="${c.id}:1"><b>공청회</b><small>중도 표 일부 확보, 표결 1개월 연기</small></button>`}
  ${c.promise ? '' : `<button class="choice" data-res="${c.id}:2"><b>지역구 사업 약속</b><small>중도 의원 찬성. 1년 안에 그 동네에 공원·도로를 지어야 함</small></button>`}
  ${c.deal ? '' : `<button class="choice" data-res="${c.id}:3"><b>뒷거래</b><small><span class="later">확실한 찬성, 청렴도 −10, 비리 씨앗</span></small></button>`}
  ${c.pid ? `<button class="choice" data-res="${c.id}:4"><b>철회하고 다른 제안서 고르기</b></button>` : ''}</div>`, !!S.pausedFor);
  $('mbox').onclick = e => { const b = e.target.closest('[data-res]'); if (b && !b.disabled) { const [id, ch] = b.dataset.res.split(':'); resolve(+id, +ch); } };
}
function appointModal(c){
  const role = roleName(c.role);
  const box = c.cands.map((p, k) => `<button class="person" data-res="${c.id}:${k}">${pimg(p.portrait)}<b style="font-size:15px">${esc(p.name)}</b><dl><dt>능력</dt><dd>${stars(p.ability)}</dd><dt>청렴도</dt><dd>${stars(p.integ)}</dd><dt>충성도</dt><dd>${stars(p.loyal)}</dd><dt>성향</dt><dd>${p.lean}</dd><dt>연줄</dt><dd>${esc(p.tieLabel)}</dd><dt>연봉</dt><dd>${fmtMoney(p.salary)}/월</dd></dl></button>`).join('');
  modal(`<h2>${role} 임명</h2><p class="lead">유능한 사람은 일을 잘하고, 측근은 말을 잘 듣지만 사고를 칠 수 있습니다. 누구를 앉혔는지는 기록되고 나중에 결과로 돌아옵니다.</p><div class="people">${box}</div>`, !!S.pausedFor);
  $('mbox').onclick = e => { const b = e.target.closest('[data-res]'); if (b) { const [id, ch] = b.dataset.res.split(':'); resolve(+id, +ch); snd.ok(); } };
}
function pledgeModal(c){
  const sel = new Set();
  const draw = () => modal(`<h2>선거 공약 고르기</h2><p class="lead">공약 3개를 고르세요. 대담한 공약일수록 당선에 유리하지만, 지키지 못하면 다음 선거에서 크게 깎입니다.</p><div class="choices">${c.options.map((o, k) => `<button class="choice" data-p="${k}" style="${sel.has(k) ? 'border-color:var(--navy);box-shadow:0 0 0 2px var(--navy) inset' : ''}"><b>${esc(o.text)}</b><small>${o.bold > 1 ? '대담함 — 득표 효과 큼' : '무난함'}</small></button>`).join('')}</div><div class="btns"><button class="btn pri" data-ok ${sel.size === 3 ? '' : 'disabled'}>이 3개로 확정</button></div>`, true);
  draw();
  $('mbox').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) { const k = +b.dataset.p; sel.has(k) ? sel.delete(k) : sel.size < 3 && sel.add(k); draw(); } if (b.dataset.ok !== undefined && sel.size === 3) { S.election.lastOptions = c.options; resolve(c.id, [...sel]); } };
}
function successorModal(c){
  const w = {name: c.winner?.name || '', gender: 'm', portrait: c.winner?.portrait || 'q19', origin: c.winner ? 'civic' : 'vice'};
  const pic = ALL_PORTRAITS.find(p => p[0] === w.portrait); if (pic) w.gender = pic[4];
  const draw = () => modal(`<h2>${S.mayors.length + 1}대 시장 취임 준비</h2><p class="lead">${esc(c.reason)}. 도시와 빚, 진행 중인 공사, 평판, 전임이 심어 둔 결과의 씨앗까지 그대로 물려받습니다.</p>
    <label style="font-weight:700">이름</label><br><input id="sName" type="text" maxlength="6" value="${esc(w.name)}" placeholder="예: 박정호" style="font:inherit;font-size:16px;padding:9px 12px;border:1px solid var(--line);border-radius:10px;margin:6px 0 12px">
    <div style="font-weight:700;margin-bottom:6px">모습</div><div class="pills" style="margin-bottom:8px">${[['f', '여성'], ['m', '남성']].map(([v, t]) => `<button class="pill" data-g="${v}" aria-pressed="${w.gender === v}">${t}</button>`).join('')}</div>
    <div class="tiles">${PORTRAITS[w.gender].map(p => `<button data-p="${p[0]}" aria-pressed="${w.portrait === p[0]}">${pimg(p[0])}${esc(p[1])}</button>`).join('')}</div>
    <div style="font-weight:700;margin:14px 0 6px">출신</div><div class="choices">${ORIGINS.map(o => `<button class="choice" data-o="${o.id}" style="${w.origin === o.id ? 'border-color:var(--navy);box-shadow:0 0 0 2px var(--navy) inset' : ''}"><b>${o.name}</b><small>${o.note}</small></button>`).join('')}</div>
    <div class="btns"><button class="btn pri" data-go>취임</button></div>`, true);
  draw();
  $('mbox').onclick = e => { const b = e.target.closest('button'); if (!b) return; const nm = $('sName'); if (nm) w.name = nm.value.trim();
    if (b.dataset.g) { w.gender = b.dataset.g; w.portrait = PORTRAITS[w.gender][0][0]; } if (b.dataset.p) w.portrait = b.dataset.p; if (b.dataset.o) w.origin = b.dataset.o;
    if (b.dataset.go !== undefined) { G.newMayor(S, {name: w.name || '박정호', gender: w.gender, portrait: w.portrait, origin: w.origin}); closeModal(); snd.fanfare(); unpause(); hud(true); return; }
    draw(); };
}
function advanceTut(step){ const t = S.inbox.find(x => x.type === 'tutorial'); if (t && t.step < step) { S.inbox = S.inbox.filter(x => x !== t); const c = G.card(S, {type: 'tutorial', step}); toast('김 주무관: ' + TUT[step].short); } }

// ================= 메뉴 =================
function menu(k){ G.ensureCo(S);
  if (k === 'promo') { const ck = G.stageChecklist(S); const cur = STAGES[S.stage - 1];
    modal(`<h2>승격 체크리스트</h2><p class="lead">지금 ${G.cityName(S)}는 <b>${cur.name}</b>입니다. ${ck ? `<b>${ck.stage.name}</b>이 되려면 아래를 모두 동시에 만족해야 합니다. (게임 안의 규칙)` : '최고 단계입니다. 세계 도시들과 순위를 다툽니다.'}</p>
    ${ck ? `<table class="t"><tr><th>조건</th><th>현재</th><th></th></tr>${[...ck.items].sort((a, b) => a[2] - b[2]).map(([a, v, ok]) => `<tr><td>${a}</td><td class="num">${v}</td><td class="${ok ? 'ok' : 'no'}">${ok ? '✓' : '✗'}</td></tr>`).join('')}</table>` : `<p>세계도시지수 ${Math.round(S.worldIdx || 0)}점 · ${G.worldRank(S)}위</p>`}
    ${ck && !ck.ok ? `<div class="btns" style="margin-top:8px"><button class="btn" data-godiag>🔍 막힌 조건 원인 보기(도시 진단)</button></div>` : ''}${S.stageWarn > 0 ? `<p class="no">현재 단계 조건 미달 ${S.stageWarn}개월째 (24개월이면 강등)</p>` : ''}
    <h3 style="font-size:15px;margin-top:18px">전체 단계</h3><table class="t"><tr><th>단계</th><th>인구</th><th>일자리</th><th>기업</th><th>예상 시점</th></tr>${STAGES.map(s => `<tr style="${s.n === S.stage ? 'background:#eef4fb;font-weight:700' : ''}"><td>${s.n}. ${s.name}</td><td class="num">${fmtPop(s.pop || 120)}</td><td class="num">${s.jobs ? fmtPop(s.jobs) : '—'}</td><td>${[s.sme && '중소 ' + s.sme, s.mid && '중견 ' + s.mid, s.big && '대기업 ' + s.big, s.hq && '본사 ' + s.hq].filter(Boolean).join(', ') || '—'}</td><td>${s.years}년차</td></tr>`).join('')}</table>`); }
  if (k === 'diag') { const d = G.diagnose(S); const A = S.attractAges || {};
    modal(`<h2>도시 진단: 왜 안 크지?</h2><p class="lead">막힌 고리를 큰 것부터 보여 줍니다.</p>${d.length ? `<div class="choices">${d.map(([s, t, x], i) => `<div class="choice" style="cursor:default"><b>${i === 0 ? '🔴 ' : ''}${t}</b><small>${x}</small></div>`).join('')}</div>` : '<p class="ok">지금은 막힌 곳이 없습니다.</p>'}
    <h3 style="font-size:15px;margin-top:18px">연령층별 매력</h3><table class="t"><tr><th>층</th><th>비율</th><th>매력</th><th>오게 하려면</th></tr>
    <tr><td>청년</td><td class="num">${Math.round(S.ages.y * 100)}%</td><td class="num">${Math.round(A.y || 0)}</td><td>사무·첨단 일자리, 원룸·오피스텔, 상권, 대중교통</td></tr>
    <tr><td>가족</td><td class="num">${Math.round(S.ages.f * 100)}%</td><td class="num">${Math.round(A.f || 0)}</td><td>아파트, 학교(초·중·고), 공원, 치안</td></tr>
    <tr><td>노년</td><td class="num">${Math.round(S.ages.o * 100)}%</td><td class="num">${Math.round(A.o || 0)}</td><td>병원, 전통시장, 조용한 동네</td></tr></table>
    <p style="font-size:13px;color:var(--sub)">도시 매력 ${Math.round(S.attract)} · 이웃 도시 평균 ${Math.round(S.neighbors.reduce((a, n) => a + n.attr, 0) / 3)} · 외부 연결성 ${S.conn.toFixed(2)} · 고용률 ${Math.round((S.emp || 0) * 100)}% · 기반시설 한도(전기·수도·하수·쓰레기 중 최소) ${fmtPop(Math.min(S.capPower, S.capWater, S.capSewage, S.capWaste))}명 · 주택 ${fmtPop(S.homes || 0)}호분</p>
    ${S.rep.length ? `<p>도시 평판: ${S.rep.map(t => `<b>${t}</b>`).join(', ')}</p>` : ''}`); }
  if (k === 'fin') finance();
  if (k === 'sites') { const ps = S.projects.filter(p => !['done', 'cancel'].includes(p.status));
    modal(`<h2>공사 현황</h2><p class="lead">동시 사업 ${ps.length} / ${G.adminCap(S)}</p>${ps.length ? `<table class="t"><tr><th>사업</th><th>상태</th><th>시공사</th><th>공정</th><th>남은 기성금</th><th></th></tr>${ps.map(p => `<tr><td>${esc(p.name)}</td><td>${{permit: '인허가', tender: '입찰 공고', bids: '제안서 도착', vote: '의회 표결', build: p.phases ? p.phases[p.phase][0] : '공사', prep: '조성 중'}[p.status]}${p.halt > S.day ? ' <span class="no">중지</span>' : ''}${p.stalled ? ' <span class="no">돈 없음</span>' : ''}</td><td>${coOf(p.co)?.name || '—'}</td><td style="min-width:120px"><div class="prog"><i style="width:${(p.prog || 0) * 100}%"></i></div></td><td class="num">${p.cityCost ? fmtMoney(p.cityCost * (1 - p.paid)) : '—'}</td><td style="white-space:nowrap"><button class="btn" data-goto="${p.id}">보기</button> <button class="btn" data-cancel="${p.id}">중단</button></td></tr>`).join('')}</table>` : '<p>진행 중인 사업이 없습니다.</p>'}`);
    $('mbox').onclick = e => { if (e.target.closest('[data-cancel]')) return; const b = e.target.closest('[data-goto]'); if (b) { const p = S.projects.find(q => q.id === +b.dataset.goto); const [x, y] = p.kind === 'prep' ? p.cells[0] : [p.x, p.y]; R.focus(x, y, 18); closeModal(); } if (e.target.closest('[data-close]')) closeModal(); }; }
  if (k === 'staff') staffMenu();
  if (k === 'corps') { modal(`<h2>회사·기업</h2><h3 style="font-size:15px">개발회사</h3><table class="t"><tr><th>회사</th><th>유형</th><th>품질</th><th>신뢰</th><th>낙찰/탈락</th><th>현장</th><th></th></tr>${COMPANIES.filter(c => (c.unlock || 1) <= S.stage).map(c => { const st = S.co[c.id], can = st.trust >= 60 && S.day - (st.askDay ?? -999) >= 360; return `<tr><td><span class="sw" style="background:${c.logo}"></span>${c.name}${st.promo ? ' <small class="ok">다음 입찰 15%↓</small>' : ''}</td><td>${c.type}</td><td>${stars(c.q)}</td><td class="num">${Math.round(st.trust)}</td><td class="num">${st.wins}/${st.losses}</td><td class="num">${st.sites}/${c.cap}</td><td>${can ? `<button class="btn" data-ask="${c.id}">요청</button>` : st.trust >= 60 ? '<small style="color:var(--sub)">1년에 한 번</small>' : '<small style="color:var(--sub)">신뢰 60부터</small>'}</td></tr>`; }).join('')}</table><p style="font-size:12px;color:var(--sub);margin:4px 0 0">낙찰을 주고 공사를 잘 마치면 신뢰가 오릅니다. 신뢰가 쌓인 회사에는 무상 공원·부지조성·할인·기부를 요청할 수 있습니다(수락하면 신뢰가 조금 줄어듦).</p>
    <h3 style="font-size:15px;margin-top:16px">기업</h3><p>중소기업 ${S.firms.sme} · 중견기업 ${S.firms.mid} · 대기업 ${S.firms.big.length} · 본사 ${S.firms.hq}</p>${S.firms.big.length ? `<table class="t"><tr><th>대기업</th><th>일자리</th><th>입주</th><th>본사</th><th></th></tr>${S.firms.big.map(c => `<tr><td>${c.name}</td><td class="num">${c.jobs.toLocaleString()}</td><td>${G.dateStr(S, c.since)}</td><td>${c.hq ? '✓' : ''}</td><td>${S.day - c.since >= 730 && S.day - (c.askDay ?? -999) >= 360 ? `<button class="btn" data-cask="${c.bid}">요청</button>` : `<small style="color:var(--sub)">${S.day - c.since < 730 ? '입주 2년 뒤' : '1년에 한 번'}</small>`}</td></tr>`).join('')}</table>` : '<p style="color:var(--sub)">대기업은 중소도시부터, 도시 매력이 높아지면 먼저 유치 제안을 가져옵니다.</p>'}`); }
  if (k === 'journal') { const rows = S.log.slice(-300).reverse(); modal(`<h2>시정 일지</h2><table class="t">${rows.map(l => `<tr><td style="white-space:nowrap;color:var(--sub)">${G.dateStr(S, l.day)}</td><td style="white-space:nowrap">${l.mayor}대</td><td class="${l.kind === 'bad' ? 'no' : l.kind === 'good' ? 'ok' : ''}" style="${l.kind === 'big' ? 'font-weight:800' : ''}">${esc(l.text)}</td></tr>`).join('')}</table>`); }
  if (k === 'hall') hall();
  if (k === 'set') setMenu();
  if (k === 'lines') openLines();
  if (k === 'gu') openGu();
  if (k === 'region') regionMenu();
}
function finance(){ const keep = $('modal').style.display === 'flex' && $('mbox').querySelector('[data-bond]') ? $('mbox').scrollTop : 0; finance0(); if (keep) $('mbox').scrollTop = keep; }
function finance0(){
  const L = S.lastLedger || {in: {}, out: {}, inSum: 0, outSum: 0, net: 0};
  const IN = {prop: '재산세', inc: '지방소득세', com: '상업 세수', ind: '산업 세수', ops: '운영 수익', toll: '고속도로 통행료', event: '행사 세수·상권 효과', grant: '지원금·도비'}, OUT = {upkeep: '시설 유지비', staff: '인건비', roads: '도로 보수', interest: '빚 이자', progress: '공사 기성금', road: '도로 건설', build: '기타 사업비', demolish: '철거 보상', disaster: '재난·사고', event: '행사 비용', welfare: '복지·행정 서비스'};
  // 앞으로 나갈 돈
  const future = S.projects.filter(p => ['build', 'prep'].includes(p.status)).map(p => ({p, left: p.cityCost * (1 - p.paid), months: Math.max(1, (1 - p.prog) * p.daysTotal / 30)}));
  const burn = future.reduce((a, f) => a + f.left / f.months, 0), netOp = L.inSum - (L.outSum - (L.out.progress || 0) - (L.out.road || 0) - (L.out.build || 0));
  let mWarn = ''; if (burn > netOp) { const m = Math.floor(S.money / Math.max(.01, burn - netOp)); if (m < 36) mWarn = `이대로면 약 ${m}개월 뒤 잔고 부족`; }
  const hist = S.ledgerHist || [];
  modal(`<h2>재정</h2><p class="lead">금고 ${fmtMoney(S.money)} · 빚 ${fmtMoney(S.debt)} (금리 ${((S.rate || .04) * 100).toFixed(1)}%) · 재정자립도 ${Math.round((S.fiscalIndep || 0) * 100)}%${S.slush ? ` · 시장 비자금 ${fmtMoney(S.slush)}` : ''}</p>
  ${mWarn ? `<p class="no">${mWarn}</p>` : ''}
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px"><div><h3 style="font-size:15px">지난달 세입</h3><table class="t">${Object.entries(IN).map(([k, t]) => `<tr><td>${t}</td><td class="num">${fmtMoney(L.in[k] || 0)}</td></tr>`).join('')}<tr><th>합계</th><th class="num">${fmtMoney(L.inSum)}</th></tr></table></div>
  <div><h3 style="font-size:15px">지난달 세출</h3><table class="t">${Object.entries(OUT).filter(([k]) => L.out[k]).map(([k, t]) => `<tr><td>${t}</td><td class="num">${fmtMoney(L.out[k])}</td></tr>`).join('')}<tr><th>합계</th><th class="num">${fmtMoney(L.outSum)}</th></tr></table></div></div>
  <h3 style="font-size:15px;margin-top:14px">추이</h3><canvas class="chart" id="finChart" width="900" height="180"></canvas>
  <h3 style="font-size:15px;margin-top:14px">세율 <small style="color:var(--sub);font-weight:500">기준의 50~150%. ±10%를 넘으면 시의회 표결</small></h3>
  <table class="t">${[['prop', '재산세'], ['inc', '지방소득세'], ['com', '상업 세율'], ['ind', '산업 세율']].map(([k, t]) => `<tr><td>${t}</td><td class="num">${Math.round(S.tax[k] * 100)}%</td><td><button class="btn" data-tax="${k}:-0.05">−5%</button> <button class="btn" data-tax="${k}:0.05">+5%</button></td></tr>`).join('')}</table>
  ${S.stage >= 5 ? (() => { const r = S.nbReport, pct = S.nbPct ?? 10; return `<h3 style="font-size:15px;margin-top:14px">동네 시설 예산 <small style="color:var(--sub);font-weight:500">공원·파출소·소방서·보건소·초중학교는 담당 부서가 이 예산으로 부족한 동네부터 짓습니다</small></h3>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${[0, 5, 10, 15, 20, 25].map(v => `<button class="btn" data-nbpct="${v}" ${v === pct ? 'style="border-color:#1b2430;font-weight:800"' : ''}>${v ? '월 세수의 ' + v + '%' : '직접 챙기기'}</button>`).join('')}</div>
    <p style="font-size:12.5px;color:var(--sub);margin:6px 0 0">적립 ${fmtMoney(S.nbFund || 0)} · 동시 ${G.nbCap(S)}건까지${r ? ` · 지난달: ${[...r.started.map(x => x + ' 공고'), ...r.done].join(', ') || '새 착공 없음'}${r.waiting.length ? ' · 대기 ' + r.waiting.join(', ') : ''}` : ''}</p>`; })() : ''}
  ${fareRows() ? `<h3 style="font-size:15px;margin-top:14px">요금·통행료 <small style="color:var(--sub);font-weight:500">올리면 수입↑ 이용·연결↓, 민심 −</small></h3><table class="t">${fareRows()}</table>` : ''}
  <h3 style="font-size:15px;margin-top:14px">돈이 모자랄 때</h3>${bondNote()}<div class="btns" style="margin-top:4px"><button class="btn" data-bond="50" ${G.bondInfo(S).ok ? '' : 'disabled'}>지방채 50억 발행</button><button class="btn" data-bond="200" ${G.bondInfo(S).ok ? '' : 'disabled'}>지방채 200억 발행</button><button class="btn" data-repay="50">빚 50억 상환</button>${S.flags.roadCut ? '<button class="btn" data-roadfix>도로 보수 예산 복구</button>' : '<button class="btn" data-roadcut>도로 보수 예산 삭감(긴축)</button>'}</div>
  ${future.length ? `<h3 style="font-size:15px;margin-top:14px">앞으로 나갈 돈</h3><table class="t"><tr><th>사업</th><th>남은 기성금</th><th>예상 완료</th></tr>${future.map(f => `<tr><td>${esc(f.p.name)}</td><td class="num">${fmtMoney(f.left)}</td><td>${Math.round(f.months)}개월 뒤</td></tr>`).join('')}</table>` : ''}`);
  drawChart($('finChart'), hist, [['money', '#2f6fcf', '금고'], ['in', '#1e8e4e', '수입'], ['out', '#c8382c', '지출'], ['debt', '#888', '빚']]);
  $('mbox').onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tax) { const [k, d] = b.dataset.tax.split(':'); const r = G.setTax(S, k, S.tax[k] + +d); if (r.vote) { closeModal(); toast('시의회 표결에 부칩니다'); openCard(S.inbox.at(-1).id); return; } finance(); }
    if (b.dataset.bond) { const r = G.issueBond(S, +b.dataset.bond); if (!r.ok) toast(r.why); else if (r.vote) { toast('50억 이상은 시의회 표결이 필요합니다. 표결이 가결되면 입금됩니다.', 4000); closeModal(); openCard(S.inbox.at(-1).id); return; } else { const nx = S.projects.filter(p => p.status === 'build' || p.status === 'prep').reduce((a, p) => a + (p.cityCost || 0) * .1, 0); toast(`지방채 입금: 금고 ${fmtMoney(r.m0)} → ${fmtMoney(r.m1)}${r.m0 < 0 ? ' (적자부터 메움)' : ''}${nx ? ` · 진행 중 공사의 다음 기성금 ${fmtMoney(nx)}이 곧 빠져나갑니다` : ''}`, 6000); } hud(true); finance(); }
    if (b.dataset.nbpct !== undefined) { S.nbPct = +b.dataset.nbpct; toast(S.nbPct ? `동네 시설 예산: 월 세수의 ${S.nbPct}%` : '동네 시설을 직접 챙깁니다(민원이 다시 결재함으로 옵니다)'); finance(); return; }
    if (b.dataset.fare) { const [k, d] = b.dataset.fare.split(':'); G.setFare(S, k, G.fareLv(S, k) + +d); toast(`${FARES[k].name}: ${(FARES[k].lv[G.fareLv(S, k)][0] || 0).toLocaleString()}원`); finance(); }
    if (b.dataset.repay) { G.repay(S, +b.dataset.repay); finance(); }
    if (b.dataset.roadcut !== undefined) { S.flags.roadCut = true; finance(); } if (b.dataset.roadfix !== undefined) { S.flags.roadCut = false; finance(); }
    if (b.dataset.close !== undefined) closeModal(); hud(true); };
}
function roadAdj(x, y){ for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= G.N || yy >= G.N) continue; const j = G.IDX(xx, yy); if (S.road[j] && !(S.pave && S.pave[j])) return true; } return false; }
function bondNote(){ const b = G.bondInfo(S); return `<p style="font-size:12.5px;color:var(--sub);margin:2px 0 0">${b.ok ? `지방채 한도: 연 세수의 1.5배 ${fmtMoney(b.limit)} 중 남은 ${fmtMoney(b.left)}. 50억 이상은 시의회 표결이 필요할 수 있습니다.` : `<b class="no">${b.why}</b>`}</p>`; }
function drawChart(cv, hist, series, fmt = fmtMoney){
  if (!cv) return;
  // 실제 표시 크기·화면 배율에 맞춰 다시 그림(글자 번짐·늘어짐 방지)
  const dpr = Math.min(2, window.devicePixelRatio || 1), cw = cv.clientWidth || cv.width, chH = cv.clientHeight || cv.height;
  if (cv.width !== Math.round(cw * dpr)) { cv.style.height = chH + 'px'; cv.width = Math.round(cw * dpr); cv.height = Math.round(chH * dpr); }
  const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); const W = cw, H = chH; x.clearRect(0, 0, W, H);
  x.font = '12px "Noto Sans KR", sans-serif'; x.textBaseline = 'middle';
  if (hist.length < 2) { x.fillStyle = '#888'; x.font = '14px sans-serif'; x.fillText('한 달 이상 지나면 그래프가 보입니다', 20, 30); return; }
  let mn = 0, mx = 1; for (const h of hist) for (const [k] of series) { mn = Math.min(mn, h[k] || 0); mx = Math.max(mx, h[k] || 0); }
  if (mn < 0) mn -= (mx - mn) * .04; mx += (mx - mn) * .06;
  // 범례는 그래프 위 별도 줄
  let lx = 0; series.forEach(([, c, t]) => { x.fillStyle = c; x.fillRect(lx, 4, 10, 10); x.fillStyle = '#333'; x.textAlign = 'left'; x.fillText(t, lx + 14, 9.5); lx += 22 + x.measureText(t).width + 14; });
  const top = 26, bot = H - 20, labs = [mx, 0, mn].filter((v, i, a) => i === 1 ? true : Math.abs(v) > (mx - mn) * .08 || i === 0);
  const L = 10 + Math.max(...[mx, mn].map(v => x.measureText(fmt(v)).width)), R = W - 8;
  const px = i => L + i / (hist.length - 1) * (R - L), py = v => bot - (v - mn) / (mx - mn) * (bot - top);
  x.textAlign = 'right';
  for (const v of new Set(labs)) { const y = py(v); x.strokeStyle = v === 0 ? '#c8ccd2' : '#eceef1'; x.lineWidth = 1; x.beginPath(); x.moveTo(L, y); x.lineTo(R, y); x.stroke(); x.fillStyle = '#777'; x.fillText(v === 0 ? '0' : fmt(v), L - 6, y); }
  // 연도 눈금
  x.textAlign = 'center'; x.fillStyle = '#999'; let ly = -1;
  { const yrs = new Set(hist.map(h => G.dateOf(S, h.day).y)).size, step = Math.max(1, Math.ceil(yrs / Math.max(2, Math.floor((R - L) / 56)))); let lastX = -99; hist.forEach((h, i) => { const y = G.dateOf(S, h.day).y; if (y !== ly && i > 0 && y % step === 0 && px(i) - lastX > 44) { x.fillText(y + '년', px(i), H - 8); lastX = px(i); } ly = y; }); }
  // 시장 교체 세로선
  x.strokeStyle = '#c9a227'; for (const m of S.mayors) { const i = hist.findIndex(h => h.day >= m.endDay); if (i > 0) { x.beginPath(); x.moveTo(px(i), top); x.lineTo(px(i), bot); x.stroke(); } }
  for (const [k, c] of series) { x.strokeStyle = c; x.lineWidth = 2; x.beginPath(); hist.forEach((h, i) => { const X = px(i), Y = py(h[k] || 0); i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.stroke(); }
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}
function staffMenu(){
  const o = S.officials;
  const row = (role, p, auto) => `<tr><td><b>${roleName(role)}</b></td><td>${p ? `<span style="display:inline-flex;gap:8px;align-items:center">${pimg(p.portrait)}${esc(p.name)}</span>` : '<span style="color:var(--sub)">공석</span>'}</td><td>${p ? `능력 ${p.ability} · 청렴 ${p.integ} · ${p.lean} · ${esc(p.tieLabel)}` : ''}</td><td>${auto !== undefined && p ? `<label><input type="checkbox" data-auto="${role}" ${S.auto[role] ? 'checked' : ''}> 맡기기</label>` : ''}</td><td>${p ? `<button class="btn danger" data-fire="${role}">해임</button>` : ''}</td></tr>`;
  const rows = [row('vice', o.vice)];
  if (S.stage >= 3) for (const r of ['plan', 'fin', 'traffic', 'welfare']) rows.push(row(r, o.dir[r], true));
  o.gu.forEach((g, i) => rows.push(row('gu:' + i, g.head)));
  modal(`<h2>인사</h2><p class="lead">임명한 사람이 자기 분야를 자동으로 굴립니다. 맡길지 말지는 분야별로 켜고 끌 수 있습니다. 임기 도중 해임하면 한동안 조직 사기가 떨어집니다.${S.acting ? ' <b>권한대행 중</b>' : ''}</p>
  <table class="t">${rows.join('')}</table>${Object.keys(o.dong).length ? `<h3 style="font-size:15px;margin-top:14px">동장</h3><p>${Object.entries(o.dong).map(([d, p]) => `${d}동 ${esc(p.name)}`).join(' · ')}</p>` : ''}
  ${o.vice ? `<h3 style="font-size:15px;margin-top:14px">자리 비운 동안 부시장 운영 방향</h3><div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">${Object.entries(G.VICE_POL).map(([k, [n, d, l]]) => `<button class="choice" data-vpol="${k}" style="${(S.vicePolicy || 'growth') === k ? 'border-color:#1b2430;background:#f1f4f7' : ''}"><b>${n}</b><small>${d}<br>오래 두면: ${l}</small></button>`).join('')}</div><p style="font-size:12px;color:var(--sub)">방치 중 작은 결정(입찰 낙찰·민원·동네 시설·행사)을 이 방향대로 내립니다. 100억 이상 사업·선거·국가사업·구청장 인사는 시장을 기다립니다. 부시장 혼자 낙찰할 수 있는 사업은 100억 미만, 금고의 30% 미만입니다.</p>` : ''}
  <p style="font-size:13px;color:var(--sub)">도지사: ${esc(S.gov.name)} (관계 ${Math.round(S.gov.rel)}) — 시장이 임명할 수 없고, 관계를 관리합니다.</p>`);
  for (const im of $('mbox').querySelectorAll('td img')) im.style.cssText = 'width:30px;height:30px;border-radius:8px;object-fit:cover;object-position:50% 25%';
  $('mbox').onclick = async e => { const vp = e.target.closest('[data-vpol]'); if (vp) { G.setVicePolicy(S, vp.dataset.vpol); staffMenu(); return; } const b = e.target.closest('[data-fire]'); if (b) { if (await confirmBox('해임하면 조직 사기가 한동안 떨어지고 언론에 오릅니다.')) { G.fire(S, b.dataset.fire); staffMenu(); hud(true); } } const cb = e.target.closest('[data-auto]'); if (cb) S.auto[cb.dataset.auto] = cb.checked; if (e.target.closest('[data-close]')) closeModal(); };
}
function hall(){
  const all = [...S.mayors, {...S.mayor, current: true, popEnd: S.pop, stageEnd: S.stage, debtEnd: S.debt}];
  modal(`<h2>역대 시장 기록관</h2><p class="lead">시청 로비에 걸린 역대 시장의 초상화입니다. 누르면 기록이 열립니다.</p>
  <canvas class="chart" id="hallChart" width="900" height="180"></canvas>
  <div class="hall" style="margin-top:12px">${all.map(m => `<button data-m="${m.no}">${pimg(m.portrait)}<b>${m.no}대 ${esc(m.name)}</b><small>${G.dateOf(S, m.startDay).y}~${m.endDay ? G.dateOf(S, m.endDay).y : '현재'} · ${m.reason || (m.current ? '재임 중' : '')}</small></button>`).join('')}</div><div id="hallDetail"></div>`);
  drawChart($('hallChart'), S.hist.map(h => ({...h, popK: h.pop})), [['popK', '#2f6fcf', '인구']], fmtPop);
  $('mbox').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) { if (e.target.closest('[data-close]')) closeModal(); return; } const m = all.find(x => x.no === +b.dataset.m); const ev = (m.legacy || 0) + (m.current ? 0 : 0);
    const grade = ev > 30 ? '도시를 키운 시장' : ev > 10 ? '무난한 시장' : ev > -10 ? '평범한 시장' : '도시를 망친 시장';
    $('hallDetail').innerHTML = `<h3 style="margin-top:16px">${m.no}대 ${esc(m.name)} 시장</h3><table class="t"><tr><td>재임</td><td>${G.dateStr(S, m.startDay)} ~ ${m.endDay ? G.dateStr(S, m.endDay) : '현재'}${m.elected ? ` (${m.elected}선)` : ''}</td></tr><tr><td>퇴임 사유</td><td>${m.reason || '재임 중'}</td></tr><tr><td>인구·단계</td><td>${fmtPop(m.popStart)} → ${fmtPop(m.popEnd ?? S.pop)}, ${STAGES[m.stageStart - 1].name} → ${STAGES[(m.stageEnd ?? S.stage) - 1].name}</td></tr><tr><td>재정</td><td>빚 ${fmtMoney(m.debtStart)} → ${fmtMoney(m.debtEnd ?? S.debt)}</td></tr><tr><td>대표 업적</td><td>${m.achievements.slice(-8).map(esc).join(', ') || '—'}</td></tr><tr><td>스캔들</td><td class="${m.scandals.length ? 'no' : ''}">${m.scandals.map(esc).join(', ') || '없음'}</td></tr><tr><td>역사적 평가</td><td><b>${grade}</b> (점수 ${ev}) — 퇴임 뒤에도 바뀝니다</td></tr></table>`; };
}
function setMenu(){
  modal(`<h2>설정</h2><div class="choices">
  <label class="choice"><input type="checkbox" id="stPause" ${settings.autoPause ? 'checked' : ''}> 중요한 결정(입찰 도착·기업 제안·수사·선거)이 오면 자동 일시정지</label>
  <label class="choice"><input type="checkbox" id="stSound" ${settings.sound ? 'checked' : ''}> 소리(배경음·효과음)</label>
  <label class="choice"><input type="checkbox" id="stTilt" ${settings.tilt ? 'checked' : ''}> 미니어처 효과(화면 위아래 흐림)</label></div>
  <div class="btns"><button class="btn" id="stSave">지금 저장(슬롯 ${slot})</button><button class="btn" id="stCode">저장 코드 복사</button><button class="btn" id="stTitle">처음 화면으로</button><button class="btn" id="stEnd">은퇴하고 결과 보기</button></div><textarea id="stOut" style="width:100%;height:80px;margin-top:10px;display:none;font-size:11px"></textarea>
  <p style="font-size:12.5px;color:var(--sub);margin-top:14px">조작: 왼쪽 드래그 이동 · 휠 확대 · 오른쪽 드래그 또는 Q/E 회전 · 스페이스 일시정지 · 1/2/3 배속 · Esc 도구 해제<br>게임 1일 = 실제 1분(1배속). 창을 닫으면 1/4 속도로 최대 약 12시간(게임 1년)까지 진행됩니다.</p>`);
  $('stPause').onchange = e => { settings.autoPause = e.target.checked; saveSettings(); };
  $('stSound').onchange = e => { settings.sound = e.target.checked; saveSettings(); snd.enable(settings.sound); };
  $('stTilt').onchange = e => { settings.tilt = e.target.checked; saveSettings(); $('tilt').style.display = settings.tilt ? 'block' : 'none'; };
  $('stSave').onclick = async () => { await SV.saveSlot(slot, S); toast('저장했습니다'); };
  $('stEnd').onclick = () => endingModal({id: -1});
  $('stCode').onclick = async () => { const c = await SV.exportCode(S); const t = $('stOut'); t.style.display = 'block'; t.value = c; t.select(); try { await navigator.clipboard.writeText(c); toast('저장 코드를 복사했습니다'); } catch (e) { toast('아래 코드를 복사하세요'); } };
  $('stTitle').onclick = async () => { await SV.saveSlot(slot, S); closeModal(); for (const id of ['top', 'tools', 'inbox', 'bottom']) $(id).hidden = true; $('sub').style.display = 'none'; $('info').style.display = 'none'; S = null; startScreen(); };
}

// ================= 미니맵 =================
function minimap(){
  const cv = $('miniC'), x = cv.getContext('2d'), n = 128, img = x.createImageData(n, n), s = G.N / n;
  const col = {0: [169, 207, 122], 1: [127, 176, 94], 2: [77, 127, 69], 3: [95, 159, 208], 4: [167, 211, 160], 5: [183, 178, 143], 6: [205, 191, 156], 7: [74, 140, 198]};
  for (let y = 0; y < n; y++) for (let xx = 0; xx < n; xx++) { const i = G.IDX(Math.floor(xx * s), Math.floor(y * s)); let c = col[S.t[i]];
    if (S.road[i]) c = [90, 94, 100]; else if (S.occ[i]) { const b = S.blds[S.occ[i]]; c = b.kind === 'grow' ? {1: [118, 190, 110], 2: [96, 150, 220], 3: [222, 176, 70], 4: [170, 130, 220]}[b.zone] : b.kind === 'corp' ? [200, 60, 60] : [240, 240, 240]; }
    const tx = Math.floor(xx * s), ty = Math.floor(y * s); const inb = G.inB(S, tx, ty); const k = (y * n + xx) * 4; img.data[k] = inb ? c[0] : c[0] * .6; img.data[k + 1] = inb ? c[1] : c[1] * .6; img.data[k + 2] = inb ? c[2] : c[2] * .6; img.data[k + 3] = 255; }
  x.putImageData(img, 0, 0);
  const b = S.bounds; x.strokeStyle = '#fff'; x.lineWidth = 1; x.strokeRect(b.x0 / s, b.y0 / s, (b.x1 - b.x0 + 1) / s, (b.y1 - b.y0 + 1) / s);
  const t = R.ctrl.target; x.fillStyle = '#ff3b30'; x.fillRect((t.x + G.N / 2) / s - 2, (t.z + G.N / 2) / s - 2, 4, 4);
}

// ================= 루프 =================
let pauseReason = null, lastSpeed = 1, saveT = 0, miniT = 0;
function unpause(){ if (!S.pausedFor && pauseReason) { setSpeed(lastSpeed || 1); pauseReason = null; } }
function loop(now){
  requestAnimationFrame(loop);
  const rdt = Math.min(.5, (now - last) / 1000), dt = Math.min(.1, rdt); last = now;
  if (!S) { R.frame(dt, .45); return; }
  if (speed > 0) {
    visAcc = (visAcc + dt / 48) % 1;
    dayAcc += rdt * DAY_RATE[speed]; // 느린 화면에서도 게임 시간은 실제 시간대로 // 하루: 1× 12초 · 2× 6초 · 4× 3초
    if (S.pausedFor && !S.inbox.some(x => x.id === S.pausedFor)) S.pausedFor = null; // 사라진 카드에 걸린 멈춤 해제
    while (dayAcc >= 1) { dayAcc -= 1;
      const before = S.inbox.length; G.step(S, 1);
      if (S.pausedFor && settings.autoPause) { lastSpeed = speed; pauseReason = S.pausedFor; setSpeed(0); const c = S.inbox.find(x => x.id === S.pausedFor); snd.alert(); if (c) openCard(c.id); dayAcc = 0; break; }
      S.pausedFor = settings.autoPause ? S.pausedFor : null;
      if (S.inbox.length > before) snd.ping();
      tutorialCheck();
    }
  }
  busHintSync();
  R.frame(dt, dayFrac());
  tutorialCheck();
  hud();
  if ((saveT += dt) > 30) { saveT = 0; SV.saveSlot(slot, S); }
  if ((miniT += dt) > 2) { miniT = 0; minimap(); }
  snd.tick(dt, R.U.uNight.value, speed);
}
let busHintV = null, busSel = 0, busAd = null;
function busHintSync(){ // 버스 정류장 도구를 들고 있으면: 노선 고르기 + 필요별 추천(장보기·통학·병원·문화)
  const on = tool && tool.type === 'fac' && tool.key === 'bus'; let el = $('busHint');
  if (!on) { if (busHintV !== null) { busHintV = null; busAd = null; R.setBusHint(null); if (el) el.style.display = 'none'; } return; }
  const sig = S.ver + ':' + busSel + ':' + tool.line + ':' + (tool.need || ''); if (busHintV === sig) return; busHintV = sig;
  const ad = busAd = G.busAdvice(S, tool.need); if (busSel >= ad.items.length) busSel = 0;
  if (tool.line == null) tool.line = ad.items[busSel]?.line ?? (ad.lines[0]?.no || ad.next);
  R.setBusHint(ad, busSel);
  if (busHintV === null || !el || el.style.display === 'none') { $('sub').style.display = 'none'; $('info').style.display = 'none'; } // 버스 안내창이 뜨면 시설 목록·정보 창은 닫기
  if (!el) { el = document.createElement('div'); el.id = 'busHint'; document.body.appendChild(el);
    el.onclick = e => { if (e.target.closest('[data-bclose]')) { openTool(null); return; } const l = e.target.closest('[data-bl]'), it = e.target.closest('[data-bi]'), x = e.target.closest('[data-bx]');
      if (l) tool.line = +l.dataset.bl; if (x) { tool.need = null; busSel = 0; }
      if (it) { busSel = +it.dataset.bi; const i0 = busAd.items[busSel]; tool.line = i0.line; const g = i0.stops[0]; R.focus(g.x, g.y, 34); }
      busHintV = null; }; }
  const lineBtn = (no, txt, col) => `<button data-bl="${no}" aria-pressed="${tool.line === no}"><i style="background:${col}"></i>${txt}</button>`;
  el.innerHTML = `<button data-bclose title="닫기(Esc)" style="position:sticky;top:0;float:right;border:0;background:#eef1f4;border-radius:8px;width:28px;height:28px;font-size:16px;cursor:pointer;margin:-2px -6px 0 8px">✕</button><b>🚏 버스 정류장 놓기</b> <span style="color:var(--sub);font-size:12.5px">도로 위 한 칸 · 5억 · 같은 호선끼리 이어져 버스가 다님 · 다른 호선 정류장과 3칸 안이면 환승</span>
    <div class="bl">${ad.lines.map(l => lineBtn(l.no, `${l.no}호선 · ${l.n}곳${l.kinds.length ? ' · ' + l.kinds.join('·') : ''}${l.xfer.length ? ' · 환승 ' + l.xfer.join(',') : ''}`, l.color)).join('')}${lineBtn(ad.next, `+ 새 노선(${ad.next}호선)`, G.lineColor(ad.next))}</div>
    <div style="font-size:12.5px">지금 놓는 정류장: <b style="color:${G.lineColor(tool.line)}">${tool.line}호선</b></div>
    ${ad.items.length ? `<div class="bi">${ad.items.map((it, n) => `<button data-bi="${n}" aria-pressed="${n === busSel}">${'①②③④'[n]} <b>${it.label}</b> · ${it.dong} → ${it.dest.name} · <b>${it.isNew ? it.line + '호선 신설' : it.line + '호선 연장'}</b> (정류장 ${it.stops.length}곳, 불편 가구 ~${it.gain})</button>`).join('')}</div>`
      : `<div style="color:#c25400;font-weight:700;margin-top:4px">${ad.tip}</div>`}
    ${tool.need ? `<div style="font-size:12px;margin-top:4px">민원 기준(${G.BUS_KINDS[tool.need]})으로 추천 중 · <a href="#" data-bx>전체 필요 보기</a></div>` : ''}
    <div class="lg"><span><i style="background:#ff7a00"></i>추천 자리</span><span><i style="background:#e74c3c"></i>불편한 동네</span><span><i style="background:#27ae60"></i>목적지</span><span>색 원: 호선별 정류장·걸어서 닿는 범위(${G.BUS_WALK}칸)</span></div>`;
  el.style.display = 'block';
}
function dayFrac(){ // 게임 하루 안의 시각: 화면이 너무 번쩍이지 않게 낮을 길게
  const f = visAcc; // 화면 시각은 배속과 무관하게 48초 주기(빠른 배속에서 깜빡임 방지). 하루의 75%는 낮(해 뜸→해 짐), 25%는 밤
  const t = f < .75 ? .27 + f / .75 * .46 : .73 + (f - .75) / .25 * .54;
  return t % 1;
}
function tutorialCheck(){
  const t = S.inbox.find(x => x.type === 'tutorial'); if (!t) { if (!S.flags.tutDone && G.countFac(S, 'cityhall')) S.flags.tutDone = true; return; }
  if (t.step === 0 && S.projects.some(p => p.kind === 'prep')) advanceTut(1);
  else if (t.step === 1 && S.projects.some(p => p.kind === 'prep' && p.status === 'done')) advanceTut(2);
  else if (t.step === 2 && Object.values(S.blds).some(b => b.kind === 'grow' && b.id > 20 && b.zone === 1)) advanceTut(3);
  else if (t.step === 3 && S.projects.some(p => p.fac === 'cityhall')) advanceTut(4);
  else if (t.step === 4 && G.countFac(S, 'cityhall')) { S.inbox = S.inbox.filter(x => x !== t); S.flags.tutDone = true; }
}
// 디버그·테스트용
window.__game = {get S(){ return S; }, G, get R(){ return R; }, openCard, menu, setSpeed, begin};
startScreen();
