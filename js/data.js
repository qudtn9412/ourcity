// 게임 데이터: 기획서 수치 그대로. 금액 단위는 억 원.
export const STAGES = [
  {n:1, name:'개척지', pop:0, jobs:0, sme:0, mid:0, big:0, hq:0, need:[], other:null, map:24, seats:0, years:1},
  {n:2, name:'마을', pop:1000, jobs:200, sme:0, mid:0, big:0, hq:0, need:['cityhall'], other:null, map:32, seats:7, years:2},
  {n:3, name:'소도시', pop:5000, jobs:1500, sme:10, mid:0, big:0, hq:0, need:['welfare','elem'], other:'surplus3', map:48, seats:7, years:3},
  {n:4, name:'중소도시', pop:20000, jobs:7000, sme:0, mid:3, big:0, hq:0, need:['terminal','hospital'], other:'approval40', map:80, seats:15, years:8},
  {n:5, name:'중견도시', pop:100000, jobs:40000, sme:0, mid:0, big:1, hq:0, need:['univ','high','high','high'], other:'fiscal40', map:112, seats:15, years:15},
  {n:6, name:'대도시', pop:300000, jobs:110000, sme:0, mid:0, big:3, hq:0, need:['subway','gu','gu'], other:'housing95', map:144, seats:25, years:25},
  {n:7, name:'광역시', pop:700000, jobs:240000, sme:0, mid:0, big:6, hq:2, need:['ktx','airport|port'], other:'fiscal55hold', map:192, seats:40, years:40},
  {n:8, name:'특별시', pop:1200000, jobs:450000, sme:0, mid:0, big:10, hq:4, need:['intlairport','tower'], other:'world50', map:256, seats:40, years:60}
];
export const SUFFIX = ['시','시','시','시','시','시','광역시','특별시'];
export const OTHER_LABEL = {surplus3:'3개월 연속 흑자', approval40:'지지율 40% 이상', fiscal40:'재정자립도 40% 이상', housing95:'주택보급률 95% 이상', fiscal55hold:'재정자립도 55% · 인구 2년 유지', world50:'세계도시지수 50위 안'};

// 도로: 칸당 비용, 용량, 허용 밀도
export const ROADS = {
  1:{name:'비포장도로', cost:0.05, cap:200, dens:1, unlock:1, days:0, color:0xb9a27a, w:.55},
  2:{name:'2차로', cost:0.2, cap:800, dens:2, unlock:1, days:2, color:0x5d6168, w:.7},
  3:{name:'4차로', cost:1, cap:2000, dens:3, unlock:4, days:2, color:0x4f535a, w:.86},
  4:{name:'6차로 간선', cost:3, cap:4000, dens:3, unlock:6, days:2, color:0x45484e, w:.96}
};
export const ZONES = {
  1:{name:'주거', color:0x7fc77a, unlock:1},
  2:{name:'상업', color:0x6fa8e8, unlock:1},
  3:{name:'산업', color:0xe0b24a, unlock:2},
  4:{name:'업무', color:0xb48be0, unlock:5}
};
// 구역 밀도별: 칸당 인구/일자리, 층수 범위
export const DENSITY = {
  1:{1:{pop:10, floors:[1,2], label:'단독주택'}, 2:{pop:60, floors:[3,5], label:'빌라'}, 3:{pop:180, floors:[6,12], label:'다세대·오피스텔'}},
  2:{1:{jobs:6, floors:[1,1], label:'단층 상가'}, 2:{jobs:20, floors:[3,5], label:'근린상가'}, 3:{jobs:60, floors:[8,20], label:'주상복합'}},
  3:{1:{jobs:12, floors:[1,1], label:'소규모 공장'}, 2:{jobs:40, floors:[1,2], label:'공장'}, 3:{jobs:60, floors:[2,3], label:'물류·첨단 공장'}},
  4:{1:{jobs:30, floors:[3,5], label:'중소 오피스'}, 2:{jobs:120, floors:[6,12], label:'중소 오피스'}, 3:{jobs:300, floors:[15,40], label:'오피스 빌딩'}}
};
// 부지조성: 지형별
export const TERRAIN = {
  0:{name:'논밭', prep:true, cost:0.1, days:14, note:'농민 보상'},
  1:{name:'구릉', prep:true, cost:0.4, days:45, note:'절토·성토'},
  2:{name:'산지', prep:true, cost:1.5, days:135, note:'벌목·발파·옹벽', env:true},
  3:{name:'하천', prep:false},
  4:{name:'하천변', prep:true, cost:1, days:90, note:'제방·성토', env:true},
  5:{name:'기존 마을', prep:true, cost:2, days:180, note:'보상·이주·철거'},
  6:{name:'조성된 땅', prep:false},
  7:{name:'바다', prep:false}
};

// 시설 카탈로그. size=[w,h], floors=골조 층수, eff=효과
// cov: 서비스 범위(칸), kind: 범위 맵 종류
export const FAC = {
  cityhall:{cat:'행정', name:'정식 시청', unlock:1, cost:30, size:[3,3], floors:7, permit:0, eff:{admin:5}, jobs:200, upkeep:.12, desc:'마을 단계 조건, 부시장 임명, 동시 사업 3→6개'},
  welfare:{cat:'행정', name:'행정복지센터', unlock:2, cost:10, size:[2,2], floors:3, cov:10, kind:'admin', jobs:30, desc:'동장 배치, 그 동네 민원 자동 처리'},
  gu:{cat:'행정', name:'구청', unlock:5, cost:80, size:[3,3], floors:8, cov:30, kind:'admin', jobs:400, eff:{admin:3}, desc:'구청장 임명, 구 단위 자동 관리'},
  province:{cat:'행정', name:'도청(유치)', unlock:6, cost:60, size:[4,4], floors:12, jobs:3000, desc:'일자리 3,000, 도지사 관계 +', permit:2},
  bus:{cat:'교통', name:'버스 정류장', unlock:3, cost:5, size:[1,1], floors:0, cov:14, kind:'transit', desc:'같은 호선끼리 노선. 마트·학교·병원·도서관 앞까지 이어 주면 주변 주민이 버스로 감, 혼잡 −', instant:true},
  terminal:{cat:'교통', name:'버스터미널', unlock:2, cost:30, size:[3,2], floors:2, jobs:60, eff:{conn:.15}, desc:'외부 유입 +'},
  ic:{cat:'교통', name:'고속도로 IC', unlock:4, cost:200, size:[4,4], floors:0, eff:{conn:.25}, desc:'국도 바로 옆에 지으면 국도 위에 톨게이트가 섬. 물류·기업 유치, 외부 유입 +, 통행료 수입', gov:true, permit:2},
  bridge:{cat:'교통', name:'다리(1칸)', unlock:4, cost:15, size:[1,1], floors:0, desc:'강 위에 도로를 놓음', river:true},
  subway:{cat:'교통', name:'지하철역', unlock:5, cost:800, size:[2,2], floors:1, cov:12, kind:'transit', jobs:80, eff:{conn:.2}, desc:'역세권 지가·유동인구 대폭 +', permit:2},
  mrail:{cat:'교통', name:'광역철도역', unlock:5, cost:400, size:[4,2], floors:2, jobs:150, eff:{conn:.2}, permit:2, desc:'가장 가까운 시 경계 쪽 이웃 도시와 철도로 연결: 통근 용량 대폭 +, 이웃 도시 사람·일자리 오감'},
  ktx:{cat:'교통', name:'KTX역', unlock:6, cost:3000, size:[6,3], floors:3, jobs:500, eff:{conn:.5}, gov:true, permit:3, desc:'외부 유입 대폭 +'},
  port:{cat:'교통', name:'항만', unlock:6, cost:4000, size:[12,6], floors:1, jobs:6000, eff:{conn:.4}, coast:true, permit:3, desc:'광역시 조건(공항 대신), 물류·산업 +'},
  airport:{cat:'교통', name:'공항', unlock:6, cost:5000, size:[12,6], floors:2, jobs:5000, eff:{conn:.8}, permit:3, noise:6, desc:'외부 유입·관광 최대, 소음'},
  intlairport:{cat:'교통', name:'국제공항 확장', unlock:7, cost:5000, size:[8,4], floors:2, jobs:4000, eff:{conn:.6}, need:'airport', permit:3, desc:'특별시 조건, 해외 관광객'},
  midmart:{cat:'상업', name:'중형마트', unlock:3, cost:40, size:[2,2], floors:2, cov:12, kind:'shop', jobs:80, desc:'생활권 매력 +, 유동인구 +'},
  market:{cat:'상업', name:'전통시장', unlock:3, cost:20, size:[3,2], floors:1, cov:10, kind:'shop', jobs:120, eff:{old:.1}, desc:'유동인구 +, 노년층 만족 +'},
  bigmart:{cat:'상업', name:'대형마트', unlock:4, cost:300, size:[3,3], floors:3, cov:22, kind:'shop', jobs:300, private:true, permit:1, desc:'넓은 생활권, 주변 소상공인 −'},
  dept:{cat:'상업', name:'백화점', unlock:5, cost:1500, size:[4,3], floors:9, cov:40, kind:'shop', jobs:1200, private:true, permit:1, visit:3000, desc:'광역 유동인구 +'},
  mall:{cat:'상업', name:'복합쇼핑몰', unlock:6, cost:3000, size:[6,4], floors:6, cov:60, kind:'shop', jobs:2500, private:true, permit:2, visit:9000, desc:'외부 방문객 대폭 +'},
  apt:{cat:'주거', name:'아파트 단지 택지개발', unlock:4, cost:500, size:[4,4], floors:20, homes:3500, jobs:20, permit:1, desc:'인구 한 번에 2,000~5,000명'},
  youth:{cat:'주거', name:'청년주택', unlock:3, cost:60, size:[2,2], floors:12, homes:400, young:true, desc:'청년 유입 +'},
  newtown:{cat:'주거', name:'신도시 택지개발', unlock:7, cost:20000, size:[12,12], floors:25, homes:60000, jobs:3000, permit:3, desc:'인구 5만+, 기반시설 일괄'},
  elem:{cat:'교육', name:'초등학교', unlock:2, cost:30, size:[2,2], floors:4, cov:12, kind:'school', jobs:60, desc:'가족층 매력 +'},
  middle:{cat:'교육', name:'중학교', unlock:3, cost:40, size:[2,2], floors:4, cov:16, kind:'school', jobs:70, desc:'가족층 매력 +'},
  high:{cat:'교육', name:'고등학교', unlock:4, cost:50, size:[2,2], floors:5, cov:20, kind:'school', jobs:80, desc:'가족층 매력 +'},
  univ:{cat:'교육', name:'대학교', unlock:4, cost:800, size:[6,6], floors:8, cov:60, kind:'univ', jobs:1500, young:true, permit:2, desc:'청년 유입 +, 업무 수요 +'},
  police1:{cat:'안전', name:'파출소', unlock:2, cost:5, size:[1,1], floors:2, cov:10, kind:'police', jobs:15, desc:'치안 범위'},
  police2:{cat:'안전', name:'경찰서', unlock:4, cost:30, size:[2,2], floors:5, cov:24, kind:'police', jobs:150, desc:'넓은 치안 범위'},
  fire1:{cat:'안전', name:'119안전센터', unlock:2, cost:8, size:[1,1], floors:2, cov:10, kind:'fire', jobs:20, desc:'화재 예방 범위'},
  fire2:{cat:'안전', name:'소방서', unlock:4, cost:35, size:[2,2], floors:4, cov:24, kind:'fire', jobs:120, desc:'넓은 화재 예방'},
  clinic:{cat:'의료', name:'보건소', unlock:2, cost:5, size:[1,1], floors:2, cov:12, kind:'health', jobs:20, desc:'노년층 만족'},
  hospital:{cat:'의료', name:'종합병원', unlock:3, cost:200, size:[3,3], floors:9, cov:30, kind:'health', jobs:800, permit:1, desc:'노년층 만족, 인구 상한 +'},
  unihosp:{cat:'의료', name:'대학병원', unlock:6, cost:1200, size:[4,4], floors:16, cov:70, kind:'health', jobs:3000, permit:2, desc:'광역 의료'},
  park1:{cat:'여가', name:'소공원', unlock:2, cost:1, size:[1,1], floors:0, cov:5, kind:'park', desc:'주변 지가 +'},
  park2:{cat:'여가', name:'근린공원', unlock:3, cost:10, size:[3,3], floors:0, cov:10, kind:'park', desc:'주변 지가 +'},
  park3:{cat:'여가', name:'호수공원', unlock:5, cost:300, size:[8,8], floors:0, cov:24, kind:'park', permit:1, desc:'주변 지가 대폭 +'},
  library:{cat:'여가', name:'도서관', unlock:3, cost:20, size:[2,2], floors:3, cov:14, kind:'culture', jobs:30, desc:'가족·노년 만족'},
  sports:{cat:'여가', name:'체육센터', unlock:4, cost:40, size:[2,2], floors:2, cov:16, kind:'culture', jobs:40, desc:'가족·노년 만족'},
  power:{cat:'기반', name:'변전소', unlock:1, cost:15, size:[2,2], floors:1, eff:{power:30}, jobs:20, desc:'전력 용량 +30MW(약 주민 1.5만)'},
  water:{cat:'기반', name:'정수장', unlock:1, cost:20, size:[2,2], floors:1, eff:{water:20000}, jobs:20, desc:'수도 용량 +2만 명'},
  sewage:{cat:'기반', name:'하수처리장', unlock:3, cost:30, size:[3,3], floors:1, eff:{sewage:40000}, nimby:4, jobs:40, desc:'필수, 주변 지가 −'},
  incin:{cat:'기반', name:'소각장', unlock:4, cost:80, size:[3,3], floors:2, eff:{waste:80000}, nimby:6, jobs:60, desc:'필수, 주변 지가 −'},
  agri:{cat:'산업', name:'농공단지', unlock:2, cost:20, size:[4,4], floors:1, jobs:400, firms:4, pol:2, desc:'일자리, 작은 공해'},
  indus:{cat:'산업', name:'일반산단', unlock:4, cost:300, size:[8,8], floors:2, jobs:4000, firms:12, pol:5, permit:2, desc:'일자리 대량, 공해'},
  logis:{cat:'산업', name:'물류센터', unlock:4, cost:200, size:[6,4], floors:2, jobs:1500, firms:3, pol:2, permit:1, desc:'일자리, 트럭 교통'},
  hitech:{cat:'산업', name:'첨단산단', unlock:6, cost:1000, size:[8,8], floors:4, jobs:9000, firms:20, pol:1, permit:2, desc:'일자리 대량, 공해 적음'},
  dome:{cat:'랜드마크', name:'돔구장', unlock:6, cost:4000, size:[8,8], floors:5, jobs:600, visit:15000, permit:2, desc:'경기 날 유동인구 폭발'},
  convention:{cat:'랜드마크', name:'컨벤션센터', unlock:6, cost:2500, size:[6,6], floors:5, jobs:900, visit:6000, permit:2, desc:'업무 수요·행사'},
  fountain:{cat:'랜드마크', name:'강변 분수대·야경', unlock:5, cost:120, size:[3,3], floors:0, jobs:20, visit:3000, waterside:true, desc:'강·바다 옆에만. 밤 관광객, 강변 행사 보너스'},
  cable:{cat:'랜드마크', name:'전망대·케이블카', unlock:5, cost:600, size:[3,3], floors:4, jobs:120, visit:5000, mountain:true, nimby:1, desc:'산 가까이에만. 관광 +, 환경 논란(주변 반발 조금)'},
  arts:{cat:'랜드마크', name:'예술의전당', unlock:6, cost:1500, size:[5,4], floors:3, jobs:300, visit:4000, cov:16, kind:'culture', permit:1, desc:'문화 매력, 비엔날레·공연 행사장'},
  theme:{cat:'랜드마크', name:'테마파크', unlock:6, cost:3000, size:[10,8], floors:2, jobs:2500, visit:12000, permit:2, noise:2, desc:'가족 관광객 대량, 주말 혼잡'},
  museum:{cat:'랜드마크', name:'국립박물관 분관', unlock:7, cost:2000, size:[6,4], floors:2, jobs:200, visit:6000, gov:true, permit:2, desc:'유치형, 관광객이 꾸준함'},
  tower:{cat:'랜드마크', name:'123층 하늘타워', unlock:7, cost:6000, size:[4,4], floors:123, jobs:12000, visit:20000, permit:3, super:true, desc:'특별시 조건, 도시 전체 매력 +'}
};
export const FAC_CATS = ['행정','교통','상업','주거','교육','안전','의료','여가','기반','산업','랜드마크'];

// 개발회사. 성향: price(기준 대비), speed(공기 배수), q(품질 별), cap(동시 현장), fin(재무 0~1)
export const COMPANIES = [
  {id:'daeji', name:'대지토건', type:'지역 토목업체', civil:true, flat:true, price:.85, speed:.8, q:3, cap:3, fin:.7, cats:['부지','도로'], logo:'#8a6d3b'},
  {id:'hangyeol', name:'한결엔지니어링', type:'대형 토목사', civil:true, price:1.25, speed:.9, q:5, cap:4, fin:.9, cats:['부지','교통'], logo:'#2f5f9e'},
  {id:'hanbit', name:'한빛건설', type:'대형 건설사', price:1.2, speed:.8, q:5, cap:3, fin:.95, big:true, cats:['행정','교통','주거','랜드마크','교육','의료','상업','산업','여가','기반','안전'], logo:'#1d4f91'},
  {id:'woori', name:'우리종합건설', type:'지역 중소기업', price:.9, speed:1.35, q:3, cap:2, fin:.55, local:true, small:true, cats:['행정','교육','안전','의료','여가','기반','상업','주거'], logo:'#2f7d4f'},
  {id:'lowest', name:'최저가토건', type:'저가 수주업체', price:.7, speed:1.1, q:1, cap:4, fin:.35, shady:true, cats:['*','부지'], civil:true, logo:'#c9a227'},
  {id:'green', name:'그린디벨롭', type:'민자 디벨로퍼', price:1.1, speed:1, q:4, cap:2, fin:.8, ppp:true, cats:['교통','주거','랜드마크','상업'], unlock:4, logo:'#3c9a6a'},
  {id:'daehan', name:'대한유통', type:'유통 대기업', price:1, speed:.9, q:4, cap:3, fin:.9, retail:true, cats:['상업'], unlock:4, logo:'#d8402f'},
  {id:'mirae', name:'미래테크', type:'기업', price:1, speed:.9, q:4, cap:2, fin:.9, corp:true, cats:['산업'], unlock:4, logo:'#5b3fa8'},
  {id:'sejin', name:'세진건설', type:'중견 건설사', price:1, speed:1, q:4, cap:3, fin:.75, cats:['*'], unlock:3, logo:'#6b6f78'},
  {id:'dongbang', name:'동방이앤씨', type:'중견 건설사', price:.95, speed:1.05, q:3, cap:3, fin:.6, cats:['*'], unlock:5, logo:'#9a4a2f'},
  {id:'taeyang', name:'태양종합개발', type:'민자 디벨로퍼', price:1.05, speed:1, q:3, cap:2, fin:.65, ppp:true, cats:['주거','상업','랜드마크'], unlock:6, logo:'#e08a1c'},
  {id:'dongjin', name:'동진건설', type:'중견 건설사', price:.88, speed:1.05, q:3, cap:3, fin:.65, cats:['*'], unlock:4, logo:'#7a5c9e'},
  {id:'saehan', name:'새한종합건설', type:'중견 건설사', price:.93, speed:.92, q:4, cap:3, fin:.7, cats:['*'], unlock:4, logo:'#2e8b8b'},
  {id:'hanmaeum', name:'한마음건설', type:'지역 중소기업', price:.86, speed:1.15, q:3, cap:2, fin:.55, local:true, small:true, cats:['행정','교육','안전','의료','여가','기반','상업','주거'], unlock:3, logo:'#b5651d'},
  {id:'cheongun', name:'청운건설', type:'중견 건설사', price:.97, speed:.85, q:4, cap:3, fin:.8, cats:['*'], unlock:5, logo:'#3d6fb6'},
  {id:'daeseong', name:'대성토목', type:'중견 토목사', civil:true, price:.9, speed:.9, q:3, cap:3, fin:.65, cats:['부지','교통','기반'], unlock:4, logo:'#6d8b3d'},
  {id:'saeum', name:'새움토목', type:'지역 토목업체', civil:true, flat:true, price:.9, speed:.85, q:4, cap:2, fin:.7, cats:['부지','도로'], unlock:3, logo:'#4a7f8a'}
];

// 유치 대상 대기업
export const CORPS = [
  {id:'miraesemi', name:'미래반도체', jobs:9000, need:{land:40, power:50, ic:true, young:8000}, ask:'법인세 감면 5년', size:[8,5]},
  {id:'hanaauto', name:'하나자동차', jobs:7000, need:{land:36, power:30, ic:true, young:5000}, ask:'부지 무상 제공', size:[8,5]},
  {id:'daehanbio', name:'대한바이오', jobs:3500, need:{land:16, power:20, univ:true, young:4000}, ask:'재산세 5년 50% 감면', size:[4,4]},
  {id:'skyline', name:'스카이라인 물류', jobs:4000, need:{land:30, ic:true, young:2000}, ask:'진입 도로 4차로 확장', size:[6,5]},
  {id:'nuri', name:'누리소프트', jobs:3000, need:{land:6, young:10000, subway:true}, ask:'업무지구 용적률 상향', size:[3,3]},
  {id:'seoha', name:'서하중공업', jobs:10000, need:{land:50, power:60, port:true, young:6000}, ask:'법인세 감면 10년', size:[10,5]},
  {id:'gaon', name:'가온에너지', jobs:3000, need:{land:24, power:0, young:3000}, ask:'부지 무상 제공', size:[6,4]},
  {id:'dasol', name:'다솔식품', jobs:3000, need:{land:20, young:2000}, ask:'진입로 포장', size:[5,4]},
  {id:'hyeonmu', name:'현무조선', jobs:8000, need:{land:40, port:true, young:5000}, ask:'항만 사용료 면제', size:[10,4]},
  {id:'biit', name:'빛IT', jobs:5000, need:{land:8, young:15000, subway:true, univ:true}, ask:'본사 건물 용지 저가 매각', size:[3,3]},
  {id:'samdo', name:'삼도화학', jobs:4500, need:{land:30, power:40, ic:true, young:3000}, ask:'환경영향평가 간소화', size:[6,5]},
  {id:'onsae', name:'온새항공', jobs:6000, need:{land:20, airport:true, young:8000}, ask:'공항 부지 장기 임대', size:[6,4]}
];

// 초상화 37종 (사용자 확정)
export const PORTRAITS = {
  f:[['q00','단발 스트레이트','네이비 정장','진주 귀걸이 · 배지'],['q15','단발 스트레이트','베이지 재킷 · 스트라이프','드롭 귀걸이'],['q01','긴머리 웨이브','베이지 정장','드롭 귀걸이'],['q08','긴머리 웨이브','베이지 정장','드롭 귀걸이 · 안경'],['q09','긴머리 웨이브','화이트 재킷','진주 귀걸이'],['q02','묶음머리','하늘색 셔츠','진주 귀걸이'],['q13','묶음머리','블랙 정장','안경'],['q03','C컬 단발','블랙 정장','드롭 귀걸이'],['q05','C컬 단발','카디건 · 스트라이프','진주 귀걸이 · 안경'],['q10','단발 웨이브','블랙 니트','드롭 귀걸이'],['q14','단발 웨이브','그린 니트 · 셔츠','드롭 귀걸이'],['q06','긴 생머리','라벤더 니트','드롭 귀걸이 · 브로치'],['q11','긴 생머리','핑크 재킷','드롭 귀걸이'],['q04','앞머리 웨이브','리본 블라우스','링 귀걸이'],['q07','숏컷','블랙 정장 · 셔츠','골드 귀걸이'],['q12','올림머리','화이트 셔츠','링 귀걸이']],
  m:[['q16','가르마 스타일','네이비 정장 · 스트라이프 타이','배지'],['q21','가르마 스타일','네이비 정장 · 스트라이프 타이','안경'],['q32','가르마 스타일','네이비 정장 · 스트라이프 타이','배지 · 명찰'],['q17','가르마 스타일','그레이 정장 · 레드 타이','안경'],['q19','가르마 스타일','차콜 정장 · 블루 타이','안경 · 배지'],['q20','가르마 스타일','차콜 정장 · 퍼플 타이','없음'],['q28','가르마 스타일','블랙 정장 · 퍼플 타이','배지'],['q25','가르마 스타일','블랙 정장 · 블랙 타이','없음'],['q24','가르마 스타일','네이비 니트 · 셔츠','안경'],['q23','가르마 스타일','화이트 셔츠','없음'],['q27','가르마 스타일','하늘색 셔츠','없음'],['q29','가르마 스타일','차콜 재킷 · 터틀넥','없음'],['q31','가르마 스타일','브라운 재킷 · 셔츠','안경 · 배지'],['q34','가르마 스타일','민방위복','안경'],['q36','가르마 스타일','네이비 점퍼','사원증'],['q22','짧은 댄디컷','블루 셔츠','없음'],['q30','짧은 댄디컷','하늘색 후드','없음'],['q33','짧은 댄디컷','시청 점퍼','없음'],['q18','소프트 댄디컷','블랙 정장 · 네이비 타이','없음'],['q26','소프트 댄디컷','브라운 재킷 · 브라운 타이','안경'],['q38','소프트 댄디컷','베이지 코트 · 머플러','없음']]
};
export const ALL_PORTRAITS = [...PORTRAITS.f.map(p => [...p, 'f']), ...PORTRAITS.m.map(p => [...p, 'm'])];

export const SURNAMES = '김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경'.split('');
export const GIVEN = ['민준','서연','도윤','하은','지호','서윤','예준','지우','시우','수아','주원','하윤','정호','은지','성민','미영','현우','지은','상훈','소희','재원','유진','동현','혜진','태윤','나연','준혁','다은','영수','경희','승우','보람','건우','채원','우진','민서','광수','순자','태식','정란','지훈','수빈','형준','가은','병철','미숙','진우','연서','석진','은비'];
export const DONG_NAMES = ['강변','새들','중앙','햇살','솔밭','들꽃','한내','버들','느티','물빛','가람','청석','은행','미래','하늘','달빛','숲속','별빛','노을','바람','푸른','꽃뫼','샘골','배울','장터','신촌','구룡','매화','반석','도담'];
export const NEIGHBORS = [
  {name:'한양대도시', size:'대도시', attr:62, pop:2400000, dir:'북'},
  {name:'미리내시', size:'중소도시', attr:48, pop:180000, dir:'동'},
  {name:'솔뫼시', size:'중소도시', attr:44, pop:120000, dir:'남'}
];
export const ORIGINS = [
  {id:'vice', name:'부시장 출신', d:{integ:0, trust:0, biz:0, fiscal:0}, note:'조직을 잘 앎(인사 만족 +), 전임과 엮임'},
  {id:'biz', name:'기업인 출신', d:{integ:-8, trust:-3, biz:12, fiscal:4}, note:'기업 평판 +, 청렴도 −'},
  {id:'civic', name:'시민운동가 출신', d:{integ:8, trust:12, biz:-10, fiscal:-2}, note:'시민 신뢰 +, 기업 평판 −'},
  {id:'official', name:'공무원 출신', d:{integ:4, trust:0, biz:0, fiscal:8}, note:'재정 건전성 +'}
];
export const PLEDGES = [
  {id:'pop', text:p => `인구 ${fmtPop(p)} 달성`, kind:'pop'},
  {id:'subway', text:() => '지하철 1호선 착공', kind:'fac', fac:'subway', minStage:5},
  {id:'taxfreeze', text:() => '재산세 동결', kind:'tax'},
  {id:'school', text:() => '학교 2곳 신설', kind:'facn', fac:'elem', n:2},
  {id:'park', text:() => '공원 3곳 조성', kind:'parks', n:3},
  {id:'jobs', text:p => `일자리 ${fmtPop(p)}개`, kind:'jobs'},
  {id:'corp', text:() => '대기업 1곳 유치', kind:'corp', minStage:4},
  {id:'debt', text:() => '임기 중 빚 줄이기', kind:'debt', minStage:4},
  {id:'hospital', text:() => '종합병원 건립', kind:'fac', fac:'hospital', minStage:3},
  {id:'traffic', text:() => '출퇴근 정체 해소', kind:'traffic', minStage:3}
];
export function fmtPop(n){ if(n>=10000){ const m=n/10000; return (m>=10?Math.round(m):Math.round(m*10)/10)+'만'; } return Math.round(n).toLocaleString('ko-KR'); }
export function fmtMoney(e){ // e: 억 원
  const s = e < 0 ? '−' : ''; e = Math.abs(e);
  if (e >= 10000) return s + (Math.round(e/1000)/10) + '조';
  if (e >= 100) return s + Math.round(e).toLocaleString('ko-KR') + '억';
  if (e >= 1) return s + (Math.round(e*10)/10) + '억';
  return s + Math.round(e*10000).toLocaleString('ko-KR') + '만';
}

// ---------- 사업 공고서: 규모·특화 ----------
// 규모: 비용·효과(용량·일자리·생활권 반경)·공기
export const SIZES = {
  S: {name: '축소', cost: .75, eff: .8, r: .9, days: .85, desc: '싸고 빠름, 효과 80%'},
  M: {name: '표준', cost: 1, eff: 1, r: 1, days: 1, desc: '기준 설계'},
  L: {name: '확장', cost: 1.4, eff: 1.3, r: 1.15, days: 1.2, desc: '용량·일자리 130%, 생활권 넓게'},
};
// 특화: 분야별 설계 중점. cost 배수, up 유지비 배수, a 연령층 매력(+), appr 준공 시 지지율, nimby 님비 배수, traffic 혼잡 감소
export const FOCUS = {
  '교육': [['std', '일반형', '기준 설계', {}], ['inno', '혁신학교', '토론·코딩 수업. 가족 매력 +3', {cost: 1.15, a: {f: 3}}], ['care', '방과후 돌봄', '맞벌이 가정 돌봄 교실. 가족 +2, 지지율 +1', {cost: 1.1, up: 1.2, a: {f: 2}, appr: 1}]],
  '의료': [['std', '일반형', '기준 설계', {}], ['er', '24시간 응급실', '밤에도 진료. 노년 +3, 가족 +1, 유지비 +30%', {cost: 1.2, up: 1.3, a: {o: 3, f: 1}}], ['elder', '노인 요양 연계', '방문 간호·요양 연계. 노년 +3', {cost: 1.1, a: {o: 3}}]],
  '교통': [['std', '일반형', '기준 설계', {}], ['xfer', '환승센터 결합', '버스·택시 환승 동선. 청년 +2, 혼잡 −', {cost: 1.15, a: {y: 2}, traffic: .05}], ['park', '환승 주차장', '차 두고 갈아타기. 혼잡 −, 가족 +1', {cost: 1.1, a: {f: 1}, traffic: .04}]],
  '상업': [['std', '일반형', '기준 설계', {}], ['parking', '주차장 확충', '주차 대란 없음. 혼잡 −', {cost: 1.1, traffic: .03}], ['local', '로컬푸드 매장', '지역 농산물. 노년 +2, 지지율 +1', {cost: 1.05, a: {o: 2}, appr: 1}]],
  '안전': [['std', '일반형', '기준 설계', {}], ['cctv', '스마트 관제', 'CCTV 관제센터 결합. 가족 +2', {cost: 1.15, up: 1.15, a: {f: 2}}]],
  '여가': [['std', '일반형', '기준 설계', {}], ['night', '야간 개방', '밤 10시까지. 청년 +2, 유지비 +20%', {up: 1.2, a: {y: 2}}], ['comm', '주민 공동체 공간', '동아리방·마을 카페. 지지율 +2, 노년 +1', {cost: 1.1, a: {o: 1}, appr: 2}]],
  '기반': [['std', '일반형', '기준 설계', {}], ['green', '친환경 설비', '악취·소음 저감. 님비 −50%', {cost: 1.25, nimby: .5}], ['under', '지하화', '공원 아래로. 님비 거의 없음', {cost: 1.6, nimby: .15, appr: 1}]],
  '행정': [['std', '일반형', '기준 설계', {}], ['onestop', '민원 원스톱', '한 창구에서 처리. 지지율 +2', {cost: 1.1, appr: 2}]],
  '주거': [['std', '일반형', '기준 설계', {}], ['young', '청년 특화', '공유 주방·코워킹. 청년 +2', {cost: 1.1, a: {y: 2}}], ['family', '신혼·다자녀', '넓은 평형. 가족 +2', {cost: 1.1, a: {f: 2}}]],
  '산업': [['std', '일반형', '기준 설계', {}], ['clean', '친환경 공정', '공해 저감. 님비 −40%', {cost: 1.2, nimby: .6}]],
};
export const focusOf = (fac, key) => { const L = FOCUS[FAC[fac]?.cat] || []; const f = L.find(x => x[0] === key) || L[0]; return f ? {key: f[0], name: f[1], desc: f[2], ...f[3]} : {key: 'std', name: '일반형'}; };
// 요금: 단계별 [요금(원), 이용/연결 배수, 수입 배수, 월 지지율]
export const FARES = {
  ic: {name: '고속도로 통행료', unit: '원(1회)', lv: [[0, 1.2, 0, .12], [600, 1.08, 1, 0], [1200, 1, 1, 0], [2400, .82, 1, -.12]], note: '비쌀수록 수입↑, 외부 연결·물류 기업 매력↓'},
  bus: {name: '시내버스 요금', unit: '원', lv: [[0, 1.15, 0, .1], [1000, 1.06, .7, 0], [1500, 1, 1, 0], [2200, .85, 1.25, -.08]], note: '싸면 더 많이 타고(생활권 효과↑), 비싸면 적자↓'},
  terminal: {name: '시외버스 요금', unit: '원', lv: [[3000, 1.1, .6, .05], [6000, 1, 1, 0], [9000, .88, 1.3, -.05]], note: '외부 유입과 운영 수입의 균형'},
  subway: {name: '지하철 요금', unit: '원', lv: [[0, 1.15, 0, .15], [1250, 1, 1, 0], [1800, .9, 1.3, -.08]], note: '역세권 유동인구와 운영 수입의 균형'},
  ktx: {name: 'KTX 운임(시 분담)', unit: '원', lv: [[30000, 1.08, .7, .05], [45000, 1, 1, 0], [60000, .9, 1.2, -.05]], note: '외부 유입과 운영 수입의 균형'},
};
export const FARE_DEFAULT = {ic: 2, bus: 2, terminal: 1, subway: 1, ktx: 1};

// ---------- 행사(축제·대회) ----------
// stage: 열리는 단계, cost: 기준 비용(억), prep: 준비 개월, days: 개최 일수, r: 효과 반경(칸), vis: 기준 방문객, out: 외부인 비율, spend: 1인 소비(만 원)
// near: 옆에 있으면 잘되는 시설, water/parks/roads/com: 장소 조건, months: 열 수 있는 달, noise·risk: 소음·사고 위험, ages: 반기는 세대(매력 여운)
export const EVENTS = {
  market:   {name: '전통시장 장터 축제', icon: '🏮', stage: 3, size: 'S', cost: 1.2, prep: 1, days: 3, r: 6, vis: 9000, out: .2, spend: 2.5, near: ['market'], nearW: 1.5, noise: .3, risk: .15, ages: {o: 2, f: 1}, desc: '전통시장 옆에서 열면 시장 상인 매출이 크게 뜁니다. 어르신이 좋아합니다.'},
  flower:   {name: '봄꽃 축제', icon: '🌸', stage: 3, size: 'S', cost: 1.8, prep: 1, days: 7, r: 7, vis: 12000, out: .35, spend: 2.5, months: [3, 4, 5], water: true, parks: true, noise: .2, risk: .15, ages: {f: 2, y: 1}, desc: '강변·공원에서 봄(3~5월)에만. 가족 나들이객과 사진 명소 효과.'},
  night:    {name: '먹거리 야시장', icon: '🍢', stage: 4, size: 'M', cost: 8, prep: 2, days: 10, r: 7, vis: 30000, out: .3, spend: 3, com: true, noise: 1.1, risk: .25, ages: {y: 2}, desc: '상가가 빽빽할수록 대박. 주거지 한가운데면 소음 민원이 쏟아집니다.'},
  local:    {name: '지역 특산물 축제', icon: '🧺', stage: 4, size: 'M', cost: 10, prep: 2, days: 5, r: 8, vis: 32000, out: .6, spend: 4, near: ['agri', 'market'], need: 'agri', noise: .4, risk: .25, ages: {o: 1, f: 1}, desc: '농공단지가 있어야 열 수 있습니다. 외부 관광객이 많고 농가·산업 소득이 오릅니다.'},
  marathon: {ret: 1.8, name: '마라톤 대회', icon: '🏃', stage: 4, size: 'M', cost: 4, prep: 2, days: 1, r: 12, vis: 18000, out: .5, spend: 2, roads: true, close: true, noise: .2, risk: .12, ages: {y: 2, f: 1}, desc: '도로가 넓게 깔린 곳이 코스가 됩니다. 하루 도로 통제로 혼잡. 도시 이미지·청년 매력.'},
  fire:     {ret: 2.6, name: '불꽃축제', icon: '🎆', stage: 5, size: 'L', cost: 32, prep: 3, days: 1, r: 12, vis: 200000, out: .6, spend: 3, months: [9, 10, 11], water: true, noise: .8, risk: 1, ages: {y: 2, f: 2}, desc: '강변·해변, 가을(9~11월). 하루 방문객 최대. 인파 사고 위험이 커서 안전 예산이 중요합니다.'},
  esports:  {ret: 2.2, name: 'e스포츠 대회', icon: '🎮', stage: 5, size: 'M', cost: 16, prep: 3, days: 3, r: 8, vis: 40000, out: .6, spend: 4, near: ['convention', 'sports', 'univ'], noise: .3, risk: .25, ages: {y: 4}, corp: true, desc: '컨벤션·체육센터·대학 근처. 청년 매력이 크게 오르고 기업 유치 확률이 오릅니다.'},
  music:    {ret: 1.5, name: '음악 페스티벌', icon: '🎸', stage: 5, size: 'L', cost: 40, prep: 3, days: 3, r: 10, vis: 90000, out: .7, spend: 5, near: ['park3', 'dome'], parks: true, noise: 1.7, risk: .6, ages: {y: 4}, desc: '큰 공원·돔구장. 외부 청년이 몰려옵니다. 소음 민원이 큽니다.'},
  jobfair:  {ret: 5, name: '기업·채용 박람회', icon: '💼', stage: 5, size: 'M', cost: 11, prep: 2, days: 3, r: 7, vis: 15000, out: .3, spend: 2, near: ['convention', 'univ', 'indus', 'hitech'], noise: .1, risk: .05, ages: {y: 2, f: 1}, corp: true, biz: 4, desc: '방문객은 적지만 기업 평판·일자리 매칭이 오르고 대기업 유치 제안이 잦아집니다.'},
  sportsday:{ret: 1.6, name: '시민 체육대회', icon: '🏅', stage: 6, size: 'M', cost: 10, prep: 2, days: 2, r: 9, vis: 30000, out: .05, spend: 2, near: ['sports', 'dome'], noise: .4, risk: .15, ages: {f: 2, o: 1}, trust: 3, desc: '체육센터 근처. 주민 결속(시민 신뢰 +). 구가 생기면 구대항전으로 열립니다.'},
  biennale: {ret: 2.6, name: '아트 비엔날레', icon: '🖼️', stage: 6, size: 'L', cost: 55, prep: 4, days: 30, r: 8, vis: 120000, out: .6, spend: 4, near: ['library', 'convention'], noise: .1, risk: .05, ages: {y: 3, f: 2}, long: true, desc: '비싸지만 문화 매력과 관광 효과가 1년 동안 남습니다.'},
  film:     {ret: 1.8, name: '국제영화제', icon: '🎬', stage: 7, size: 'L', cost: 65, prep: 4, days: 7, r: 10, vis: 150000, out: .8, spend: 6, near: ['convention'], com: true, noise: .3, risk: .2, ages: {y: 3}, long: true, desc: '컨벤션·상업 중심가. 해외 방문객과 도시 브랜드. 상가가 적으면 돈이 밖으로 샙니다.'}
};
export const EV_TIERS = {S: {name: '소박하게', cost: .6, vis: .6, desc: '비용·방문객 줄임'}, M: {name: '보통', cost: 1, vis: 1, desc: '기준'}, L: {name: '성대하게', cost: 1.6, vis: 1.5, desc: '비용 1.6배, 방문객 1.5배'}};
export const EV_PLANNERS = [
  {id: 'star', name: '스타이벤트', cost: 1.15, vis: 1.15, risk: .8, desc: '대형 공연 경험이 많음. 비싸지만 방문객 +15%, 사고 위험 −20%'},
  {id: 'hanbit', name: '한빛기획', cost: .92, vis: 1, risk: 1, desc: '무난한 가성비'},
  {id: 'coop', name: '우리동네축제협동조합', cost: .8, vis: .85, risk: 1.3, local: true, desc: '싸고 지역 상인과 협업(상권 매출 +15%). 큰 인파 경험은 적음'}
];
