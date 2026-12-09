// 광주 무드리 라이온스클럽 SPA (바닐라 JS)
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = (s) => (s ? String(s).slice(0, 10).replace(/-/g, '.') : '');
const thumb = (u) => u || '/media/placeholder.jpg';

// ---------- 상태 / API ----------
const store = {
  get token() { return localStorage.getItem('mdr.token') || ''; },
  set token(v) { v ? localStorage.setItem('mdr.token', v) : localStorage.removeItem('mdr.token'); },
  user: null,
};
async function api(path, opt = {}) {
  const headers = { ...(opt.headers || {}) };
  if (store.token) headers.Authorization = 'Bearer ' + store.token;
  let body = opt.body;
  if (body && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  const res = await fetch(path, { method: opt.method || 'GET', headers, body });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(j?.error?.message || '요청에 실패했습니다.'); e.status = res.status; e.code = j?.error?.code; throw e; }
  return j.data;
}
const isMember = () => store.user && store.user.status === 'active';
const isAdmin = () => isMember() && store.user.role === 'admin';
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2600); }

async function loadMe() {
  if (!store.token) { store.user = null; return; }
  try { store.user = (await api('/api/auth/me')).user; if (!store.user) store.token = ''; } catch { store.user = null; }
}
function renderUser() {
  const el = $('#hdUser');
  const gu = $('#gnbUser'); if (gu) gu.innerHTML = store.user ? `<a href="/mypage" data-link>내 정보 (${esc(store.user.name || store.user.account)})</a>${isAdmin() ? '<a href="/admin" data-link>관리자 페이지</a>' : ''}` : '<a href="/signup" data-link>회원가입 신청</a>';
  if (store.user) {
    el.innerHTML = `${isAdmin() ? '<a class="btn btn-ghost btn-sm hide-m" href="/admin" data-link>관리</a>' : ''}
      <a class="btn btn-ghost btn-sm hide-s" href="/mypage" data-link>${esc(store.user.name || store.user.account)}님</a>
      <button class="btn btn-gold btn-sm" id="logoutBtn">로그아웃</button>`;
    $('#logoutBtn').onclick = async () => { try { await api('/api/auth/logout', { method: 'POST' }); } catch {} store.token = ''; store.user = null; renderUser(); go('/'); toast('로그아웃했습니다.'); };
  } else {
    el.innerHTML = `<a class="btn btn-ghost btn-sm hide-m" href="/signup" data-link>회원가입</a><a class="btn btn-gold btn-sm" href="/login" data-link>로그인</a>`;
  }
}

// ---------- 라우터 ----------
const routes = [];
const route = (re, fn) => routes.push([re, fn]);
function go(path, replace) { replace ? history.replaceState(null, '', path) : history.pushState(null, '', path); render(); }
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.ctrlKey || e.metaKey || a.target === '_blank') return;
  e.preventDefault(); go(a.getAttribute('href'));
});
window.addEventListener('popstate', render);

async function render() {
  const { pathname } = location;
  $('#gnb').classList.remove('open');
  const hd = $('#hd');
  hd.classList.toggle('sub', pathname !== '/');
  $$('.gnb a').forEach((a) => {
    const h = a.getAttribute('href');
    a.classList.toggle('on', h !== '/' && (pathname === h || (h === '/board/notice' && /^\/board\/(notice|free|monthly|board|archive|event)/.test(pathname)) || (h === '/board/gallery' && pathname.startsWith('/board/gallery'))));
  });
  for (const [re, fn] of routes) {
    const m = pathname.match(re);
    if (m) {
      app.innerHTML = '<div class="loading">불러오는 중…</div>';
      window.scrollTo(0, 0);
      try { await fn(...m.slice(1)); } catch (e) { if (e.status === 401 && !store.user) return go('/login?next=' + encodeURIComponent(location.pathname + location.search), true); app.innerHTML = errorView(e); }
      { const h1 = document.querySelector('#app h1'); const t = h1 && pathname !== '/' ? h1.textContent.replace(/\s+/g, ' ').trim() : ''; document.title = t ? t + ' | 광주 무드리 라이온스클럽' : '광주 무드리 라이온스클럽 | We Serve'; }
      observeReveal();
      return;
    }
  }
  app.innerHTML = subhero('404', '페이지를 찾을 수 없습니다') + '<section class="page wrap"><div class="locked"><b>주소를 다시 확인해 주세요.</b><a class="btn btn-blue" href="/" data-link>홈으로</a></div></section>';
}
function errorView(e) {
  if (e.status === 401 || e.status === 403) {
    return subhero('MEMBERS ONLY', '회원 전용 공간입니다') + `<section class="page wrap"><div class="locked"><b>${esc(e.message)}</b><p style="color:var(--mute);margin-bottom:22px">회원 로그인 후 이용해 주세요. 신규 가입은 관리자 승인 후 열립니다.</p>
      ${store.user ? '' : `<a class="btn btn-blue" href="/login?next=${encodeURIComponent(location.pathname)}" data-link>로그인</a> <a class="btn btn-ghost" href="/signup" data-link>회원가입</a>`}</div></section>`;
  }
  return subhero('ERROR', '잠시 문제가 생겼습니다') + `<section class="page wrap"><div class="locked"><b>${esc(e.message)}</b></div></section>`;
}
function subhero(eyebrow, title, desc = '') {
  return `<section class="subhero"><div class="wrap"><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1>${desc ? `<p>${esc(desc)}</p>` : ''}</div></section>`;
}
function observeReveal() {
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: 0.12 });
  $$('.reveal').forEach((el) => io.observe(el));
}
window.addEventListener('scroll', () => $('#hd').classList.toggle('solid', scrollY > 40), { passive: true });
$('#burger').onclick = () => $('#gnb').classList.toggle('open');

// ---------- 홈 ----------
route(/^\/$/, async () => {
  const h = await api('/api/home');
  const s = h.stats || {};
  app.innerHTML = `
  <section class="hero">
    ${heroPano()}
    <div class="hero-in">
      <span class="eyebrow">Lions Clubs International · We Serve</span>
      <h1>이웃의 하루를<br><em>따뜻하게</em> 바꾸는 사람들</h1>
      <p>광주 무드리 라이온스클럽은 연탄과 쌀 나눔, 김장 나눔, 형제클럽 합동봉사로 광주의 이웃 곁을 지켜 왔습니다.</p>
      <div class="cta">
        <a class="btn btn-gold" href="/board/gallery" data-link>봉사 현장 보기 →</a>
        <a class="btn btn-line" href="/about" data-link>클럽 소개</a>
      </div>
    </div>
    <div class="scroll-cue">SCROLL</div>
  </section>
  ${(h.latest || []).length ? `<div class="ticker"><div class="wrap ticker-in"><b>NEWS</b><div class="ticker-track"><div class="ticker-move">${[...h.latest.slice(0, 8), ...h.latest.slice(0, 8)].map((p) => `<a href="/post/${p.id}" data-link><em>${esc(p.board_name)}</em>${esc(p.title)}</a>`).join('')}</div></div></div></div>` : ''}
  <section class="sec hub"><div class="wrap">
    <div class="sec-hd reveal"><div><span class="eyebrow dark">Mudeuri News</span><h2>무드리 소식</h2><p>공지·봉사·행사·언론보도를 한곳에서 확인하세요.</p></div>
      <div class="hub-tabs" id="hubTabs">${[['all', '전체'], ['notice', '공지사항'], ['gallery', '봉사갤러리'], ['press', '언론보도'], ['event', '행사']].map(([k, v], i) => `<button data-k="${k}" class="${i ? '' : 'on'}">${v}</button>`).join('')}</div></div>
    <div class="hub-grid" id="hubGrid"></div>
  </div></section>
  <section class="stats"><div class="wrap">
    <div class="stat"><b data-count="${s.members || 0}">0</b><span>함께하는 회원</span></div>
    <div class="stat"><b data-count="${s.activities || 0}">0</b><span>봉사·행사 기록</span></div>
    <div class="stat"><b data-count="${s.photos || 0}">0</b><span>현장 사진</span></div>
    <div class="stat"><b data-count="355" data-suffix="-B1" data-plain="1">0</b><span>국제라이온스 지구</span></div>
  </div></section>

  <section class="sec"><div class="wrap split">
    <div class="pic reveal"><img src="${esc(h.gallery?.[0]?.cover || '/media/placeholder.jpg')}" alt="무드리 봉사 현장" loading="lazy"><span class="tag">We Serve</span></div>
    <div class="reveal">
      <span class="eyebrow dark">About Mudeuri</span>
      <h2>나누는 손길이 모여<br>광주를 데웁니다</h2>
      <p>무드리 라이온스클럽은 국제라이온스협회 355-B1지구(광주·전남) 소속 봉사단체입니다. 회원 한 사람 한 사람의 정성이 모여 지역의 어르신, 아이, 어려운 이웃에게 닿습니다.</p>
      <p>형제클럽과 함께하는 합동봉사, 명절 나눔 한마당, 사랑의 김장과 연탄 나눔까지 계절마다 이웃을 찾아갑니다.</p>
      <div class="values"><div><b>봉사</b><span>We Serve 정신</span></div><div><b>우정</b><span>회원 간 단합</span></div><div><b>나눔</b><span>지역과 함께</span></div></div>
      <a class="more" href="/about" data-link>무드리 소개 자세히 →</a>
    </div>
  </div></section>

  <section class="sec alt"><div class="wrap">
    <div class="sec-hd reveal"><div><span class="eyebrow dark">Service Gallery</span><h2>봉사의 순간들</h2><p>현장에서 회원들이 직접 남긴 기록입니다.</p></div><a class="more" href="/board/gallery" data-link>전체 보기 →</a></div>
    <div class="masonry">${(h.gallery || []).map((g) => `
      <a class="mcard reveal" href="/post/${g.id}" data-link><img src="${esc(g.cover)}" alt="${esc(g.title)}" loading="lazy"><div class="cap"><b>${esc(g.title)}</b><span>${fmtDate(g.created_at)}</span></div></a>`).join('') || '<div class="empty">등록된 사진이 없습니다.</div>'}
    </div>
  </div></section>

  ${(h.press || []).length ? `<section class="sec"><div class="wrap">
    <div class="sec-hd reveal"><div><span class="eyebrow dark">In the News</span><h2>언론에 비친 무드리</h2></div><a class="more" href="/board/press" data-link>언론보도 전체 →</a></div>
    <div class="grid">${h.press.map((p) => `
      <a class="card reveal" href="/post/${p.id}" data-link><div class="th" style="background-image:url('${esc(thumb(p.cover))}')"></div>
      <div class="bd"><span class="press-name">${esc(p.source_name || '언론보도')}</span><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p><div class="meta">${fmtDate(p.created_at)}</div></div></a>`).join('')}</div>
  </div></section>` : ''}

  <section class="sec alt"><div class="wrap two">
    <div class="panel reveal"><h3>공지사항 <a href="/board/notice" data-link>더보기 →</a></h3>
      <ul class="lst">${(h.notice || []).map((n) => `<li><a href="/post/${n.id}" data-link><span class="t">${n.pinned ? '<span class="pin">공지</span>' : ''}${esc(n.title)}</span><span class="d">${fmtDate(n.created_at)}</span></a></li>`).join('') || '<li class="empty">공지가 없습니다.</li>'}</ul></div>
    <div class="panel reveal"><h3>다가오는 일정 <a href="/schedule" data-link>달력 →</a></h3>
      ${(h.events || []).map(evRow).join('') || '<div class="empty">예정된 일정이 없습니다.</div>'}</div>
  </div></section>

  <section class="sec"><div class="wrap">
    <div class="band reveal"><div><h2>봉사에 함께하고 싶으신가요?</h2><p>무드리 라이온스클럽은 이웃을 위해 마음을 나눌 새 회원을 기다립니다.</p></div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;position:relative;z-index:2"><a class="btn btn-gold" href="/signup" data-link>회원가입 신청</a><a class="btn btn-line" style="color:#fff" href="/about#contact" data-link>오시는 길</a></div></div>
  </div></section>`;
  const drawHub = (k) => {
    const items = (h.latest || []).filter((p) => k === 'all' || p.board === k);
    const [f, ...rest] = items;
    $('#hubGrid').innerHTML = f ? `
      <a class="hub-feat" href="/post/${f.id}" data-link><div class="th" style="background-image:url('${esc(thumb(f.cover))}')"></div>
        <div class="bd"><span class="press-name">${esc(f.board_name)}${f.source_name ? ' · ' + esc(f.source_name) : ''}</span><h3>${esc(f.title)}</h3><p>${esc(f.excerpt)}</p><span class="d">${fmtDate(f.created_at)}</span></div></a>
      <ul class="hub-list">${rest.slice(0, 7).map((p) => `<li><a href="/post/${p.id}" data-link>${p.cover ? `<span class="mini" style="background-image:url('${esc(p.cover)}')"></span>` : '<span class="mini none">🦁</span>'}
        <span class="tx"><em>${esc(p.board_name)}</em><b>${esc(p.title)}</b><small>${fmtDate(p.created_at)}</small></span></a></li>`).join('')}
        <li class="hub-more"><a href="/board/${k === 'all' ? 'notice' : k}" data-link>${k === 'all' ? '커뮤니티' : ''} 전체 보기 →</a></li></ul>` : '<div class="empty">등록된 소식이 없습니다.</div>';
  };
  drawHub('all');
  $$('#hubTabs button').forEach((b) => (b.onclick = () => { $$('#hubTabs button').forEach((x) => x.classList.toggle('on', x === b)); drawHub(b.dataset.k); }));
  countUp();
});
// 히어로: 실제 봉사 현장 사진을 3줄 파노라마로 천천히 흘린다(영상 대신).
function heroPano() {
  // media/pano: 봉사갤러리에서 골라 640x480 으로 줄인 현장 사진 27장(개인정보·문서 사진 제외)
  const pics = Array.from({ length: 27 }, (_, i) => '/media/pano/p' + String(i + 1).padStart(2, '0') + '.jpg');
  const rows = [[], [], []];
  pics.forEach((u, i) => rows[i % 3].push(u));
  return `<div class="pano" aria-hidden="true">${rows.map((r, i) => {
    const imgs = r.map((u) => `<img src="${esc(u)}" alt="" decoding="async">`).join('');
    return `<div class="pano-row r${i}"><div class="pano-track" style="animation-duration:${70 + i * 12}s">${imgs}${imgs}</div></div>`;
  }).join('')}</div>`;
}
function evRow(e) {
  const d = new Date(e.start_date + 'T00:00:00');
  return `<div class="ev"><div class="dt"><small>${d.getMonth() + 1}월</small><b>${d.getDate()}</b></div><div class="tx"><b>${esc(e.title)}</b><span>${[e.time, e.place].filter(Boolean).map(esc).join(' · ') || ' '}</span></div></div>`;
}
// 숫자 올라가기: 화면에 보일 때 시작한다(예전에는 로딩 즉시 끝나 보이지 않았다).
function countUp() {
  const run = (el) => {
    const to = +el.dataset.count; const suf = el.dataset.suffix || ''; const plain = el.dataset.plain; let t0;
    const fmt = (n) => (plain ? String(n) : n.toLocaleString()) + suf;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = fmt(to); return; }
    el.classList.add('counting');
    const step = (t) => { t0 ??= t; const k = Math.min(1, (t - t0) / 1800); el.textContent = fmt(Math.round(to * (1 - Math.pow(1 - k, 4)))); if (k < 1) requestAnimationFrame(step); else { el.classList.remove('counting'); el.classList.add('done'); } };
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { io.unobserve(x.target); run(x.target); } }), { threshold: 0.4 });
  $$('[data-count]').forEach((el) => { el.textContent = '0' + (el.dataset.suffix || ''); io.observe(el); });
}

// ---------- 국제라이온스 ----------
route(/^\/lions$/, async () => {
  app.innerHTML = subhero('Lions Clubs International', '국제라이온스협회', '세계 최대의 봉사단체, 라이온스. "We Serve(우리는 봉사한다)"를 모토로 전 세계 회원들이 지역사회를 섬깁니다.') + `
  <section class="sec"><div class="wrap lion-hero">
    <div class="reveal"><span class="eyebrow dark">Who We Are</span>
      <p class="quote" style="margin:20px 0 26px">"남을 위해 무언가를 하기 전까지는<br>멀리 나아갈 수 없다."</p>
      <p style="color:var(--ink2);font-size:17px">라이온스클럽 창시자 멜빈 존스(Melvin Jones)의 말입니다. 1917년 미국 시카고에서 출발한 라이온스는 지역사회 봉사, 시력 보호, 기아 해소, 환경, 소아암, 당뇨 등 인류의 필요에 응답하며 세계 곳곳으로 퍼져 나갔습니다.</p></div>
    <div class="facts reveal">
      <div class="fact"><b>1917</b>미국 시카고 창립</div>
      <div class="fact"><b>200+</b>국가·지역에서 활동</div>
      <div class="fact"><b>약 140만</b>전 세계 회원</div>
      <div class="fact"><b>We Serve</b>라이온스의 모토</div>
    </div>
  </div></section>
  <section class="sec alt"><div class="wrap two">
    <div class="reveal"><span class="eyebrow dark">History</span><h2 style="font-size:clamp(28px,3.4vw,42px);letter-spacing:-.04em;margin:12px 0 28px">라이온스가 걸어온 길</h2>
      <div class="timeline">
        <div class="tl-p"><img src="/media/lions/melvin-jones.jpg" alt="멜빈 존스" loading="lazy"><div><b>1917</b><p>멜빈 존스가 시카고에서 라이온스클럽 협회를 창립</p><small>창시자 멜빈 존스 (Melvin Jones, 1879-1961)</small></div></div>
        <div class="tl-p"><img src="/media/lions/helen-keller.jpg" alt="헬렌 켈러" loading="lazy"><div><b>1925</b><p>헬렌 켈러가 국제대회에서 라이온스에게 '어둠과 싸우는 기사'가 되어 달라고 호소, 시력 보호 봉사가 대표 사업으로 자리잡음</p><small>헬렌 켈러 (Helen Keller, 1880-1968)</small></div></div>
        <div class="tl-p"><img src="/media/lions/un-charter-1945.jpg" alt="1945년 유엔 헌장 서명" loading="lazy"><div><b>1945</b><p>유엔 헌장 제정 과정에 비정부기구 자문으로 참여</p><small>샌프란시스코 유엔 헌장 서명 장면</small></div></div>
        <div><b>1968</b><p>국제라이온스재단(LCIF) 설립, 재난 구호와 인도주의 사업 지원</p></div>
        <div><b>오늘</b><p>전 세계 회원이 지역 곳곳에서 We Serve 정신을 실천</p></div>
      </div></div>
    <div class="reveal"><span class="eyebrow dark">Purposes</span><h2 style="font-size:clamp(28px,3.4vw,42px);letter-spacing:-.04em;margin:12px 0 28px">라이온스의 목적</h2>
      <div class="panel"><ul class="lst">
        ${['세계 각국 국민 사이의 이해 정신을 조성하고 촉진한다', '선량한 정부와 선량한 시민의 원칙을 증진한다', '지역사회의 시민적·문화적·사회적·도덕적 복지에 적극 관심을 갖는다', '우정과 친선, 상호 이해로 클럽 간 유대를 다진다', '정치와 종교 문제를 제외한 공공의 관심사를 자유롭게 토론한다', '봉사 정신을 지닌 사람들이 보수를 바라지 않고 지역사회에 봉사하도록 격려한다']
          .map((t, i) => `<li><a><span class="t" style="white-space:normal"><b style="color:var(--gold-d);margin-right:8px">0${i + 1}</b>${t}</span></a></li>`).join('')}
      </ul></div>
      <p style="margin-top:20px"><a class="more" href="https://www.lionsclubs.org/ko" target="_blank" rel="noopener">국제라이온스협회 공식 사이트 ↗</a></p></div>
  </div></section>
  <section class="sec"><div class="wrap"><div class="band reveal"><div><h2>국제라이온스협회 355-B1지구</h2><p>광주광역시와 전남 일부 지역 클럽이 함께하는 지구입니다. 무드리 라이온스클럽은 이 지구의 일원입니다.</p></div><a class="btn btn-gold" href="/about" data-link style="position:relative;z-index:2">무드리 소개 →</a></div></div></section>`;
});

// ---------- 무드리 소개 ----------
const ABOUT = {
  facts: [
    ['소속', '국제라이온스협회 355-B1지구'],
    ['헌장 제정', '2002년 10월 4일 회칙 시행'],
    ['사무소', '광주광역시'],
    ['회기', '매년 7월 1일 ~ 다음해 6월 30일'],
  ],
  presidents: [
    ['25대', '2026-2027', '양병진'],
    ['24대', '2025-2026', '염달성'],
    ['', '2024-2025', '조기섭'],
    ['21대', '2022-2023', '박병주'],
  ],
  works: [
    ['🥬', '사랑의 김장 나눔', '형제클럽과 함께 김장김치를 담가 복지관·아동센터에 전달합니다.'],
    ['🍚', '쌀·생필품 기탁', '취약계층을 위해 쌀과 생필품을 기탁해 왔습니다.'],
    ['🔥', '연탄 나눔', '겨울을 앞두고 이웃의 집에 사랑의 연탄을 나릅니다.'],
    ['🌕', '명절 나눔 한마당', '추석·설에 어르신들과 음식을 나누고 정을 나눕니다.'],
    ['🤝', '형제클럽 합동봉사', '355-B1지구 형제클럽과 함께 더 큰 봉사를 만듭니다.'],
    ['🏅', '지역 후원', '장애인 체육, 장학금, 출산 축하금 등 지역을 응원합니다.'],
  ],
  life: [
    ['월례회·이사회', '매월 정기 모임으로 봉사 계획을 세우고 결과를 나눕니다.'],
    ['봄 야유회 · 가을 운동회', '회원 가족이 함께하는 친목 행사로 우의를 다집니다.'],
    ['분과 활동', '상조·회원관리, 골프, 산악 분과가 회원 교류를 이끕니다.'],
  ],
};
route(/^\/about$/, async () => {
  const h = await api('/api/home').catch(() => ({ gallery: [], press: [] }));
  const H = await loadHistory().catch(() => ({ officers: [] }));
  const pics = (h.gallery || []).map((g) => g.cover).filter(Boolean);
  const pic = (i) => esc(pics[i % Math.max(1, pics.length)] || '/media/hero-poster.jpg');
  app.innerHTML = `
  <section class="about-hero" style="background-image:url('${pic(0)}')"><div class="wrap">
    <span class="eyebrow">About Mudeuri Lions</span>
    <h1>광주 무드리<br>라이온스클럽</h1>
    <p>"우리는 봉사한다." 국제라이온스협회 355-B1지구의 한 가족으로, 광주의 이웃을 찾아 손을 내밀어 온 봉사 클럽입니다.</p>
    <div class="about-nav"><a href="#greet">인사말</a><a href="#overview">클럽 개요</a><a href="#service">봉사 활동</a><a href="#presidents">역대 회장</a><a href="/about/history#albums" data-link>연도별 앨범</a><a href="#contact">오시는 길</a></div>
  </div></section>

  <section class="sec" id="greet"><div class="wrap split">
    <div class="pic reveal"><img src="${pic(1)}" alt="무드리 봉사 현장" loading="lazy"><span class="tag">2026-2027 · 25대</span></div>
    <div class="reveal"><span class="eyebrow dark">Greeting</span><h2>이웃과 함께 걷는<br>무드리가 되겠습니다</h2>
      <p>광주 무드리 라이온스클럽 홈페이지를 찾아 주셔서 고맙습니다.</p>
      <p>우리 클럽은 라이온스의 설립 정신을 지키며, 회원 사이의 우정과 상부상조를 바탕으로 지역 사회의 발전과 어려운 이웃을 위한 봉사를 이어 왔습니다.</p>
      <p>형제클럽과 함께하는 합동봉사, 김장과 연탄 나눔, 명절 나눔 한마당까지 계절마다 이웃의 문을 두드립니다. 앞으로도 회원 모두가 한마음으로 따뜻한 봉사를 이어 가겠습니다.</p>
      <p class="sign">광주 무드리 라이온스클럽 회장 <b>양병진</b></p>
    </div>
  </div></section>

  <section class="sec alt" id="overview"><div class="wrap">
    <div class="sec-hd reveal"><div><span class="eyebrow dark">Overview</span><h2>클럽 개요</h2><p>클럽 헌장 제1조~제4조와 회칙을 바탕으로 정리했습니다.</p></div></div>
    <div class="fact-grid">${ABOUT.facts.map(([k, v]) => `<div class="fact2 reveal"><small>${k}</small><b>${v}</b></div>`).join('')}</div>
    <div class="purpose reveal"><span>클럽의 목적 · 헌장 제2조</span>
      <p>국제라이온스협회 설립 취지와 목적을 준수하고 그 인준 아래 <b>"우리는 봉사한다"</b>는 봉사정신을 수행하며, 회원 상호간의 친목과 우의를 도모하여 상부상조하고 <b>지역 사회 발전과 불우한 이웃을 찾아 봉사</b>함을 목적으로 합니다.</p></div>
  </div></section>

  <section class="sec" id="service"><div class="wrap">
    <div class="sec-hd reveal"><div><span class="eyebrow dark">Our Service</span><h2>무드리가 하는 일</h2></div><a class="more" href="/board/gallery" data-link>봉사갤러리 →</a></div>
    <div class="work-grid">${ABOUT.works.map(([i, t, d]) => `<div class="work reveal"><span class="ic">${i}</span><b>${t}</b><p>${d}</p></div>`).join('')}</div>
    <div class="photo-strip reveal">${pics.slice(2, 8).map((p) => `<span style="background-image:url('${esc(p)}')"></span>`).join('')}</div>
  </div></section>

  <section class="sec alt"><div class="wrap two">
    <div class="reveal" id="presidents"><span class="eyebrow dark">Presidents</span><h2 class="h2s">역대 회장</h2>
      <div class="pres">${(H.officers || []).slice().reverse().slice(0, 8).map((o) => `<a href="/about/history#officers" data-link><span>${o.gen}대</span><b>${esc(o.president || '')}</b><small>${o.term}</small></a>`).join('')}</div>
      <div class="pres-more"><a class="btn btn-blue" href="/about/history#officers" data-link>역대 회장단·임원 전체</a><a class="btn btn-line" href="/about/history#albums" data-link>연도별 앨범</a></div></div>
    <div class="reveal"><span class="eyebrow dark">Club Life</span><h2 class="h2s">함께하는 클럽 생활</h2>
      ${ABOUT.life.map(([t, d]) => `<div class="life"><b>${t}</b><p>${d}</p></div>`).join('')}
      <a class="btn btn-blue" href="/signup" data-link style="margin-top:18px">회원가입 신청</a></div>
  </div></section>

  ${(h.press || []).length ? `<section class="sec"><div class="wrap"><div class="sec-hd reveal"><div><span class="eyebrow dark">In the News</span><h2>언론에 소개된 무드리</h2></div><a class="more" href="/board/press" data-link>전체 →</a></div>
    <div class="grid">${h.press.slice(0, 3).map((p) => `<a class="card reveal" href="/post/${p.id}" data-link><div class="th" style="background-image:url('${esc(thumb(p.cover))}')"></div><div class="bd"><span class="press-name">${esc(p.source_name || '')}</span><h3>${esc(p.title)}</h3><div class="meta">${fmtDate(p.created_at)}</div></div></a>`).join('')}</div></div></section>` : ''}

  <section class="sec alt" id="contact"><div class="wrap"><div class="sec-hd reveal"><div><span class="eyebrow dark">Contact</span><h2>오시는 길</h2><p><b>(우 61931) 광주광역시 서구 금화로 488 (농성2동 628-6)</b><br>정확한 모임 장소는 공지사항과 연중일정에서 안내합니다.</p></div></div>
    <iframe class="map reveal" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=%EA%B4%91%EC%A3%BC%EA%B4%91%EC%97%AD%EC%8B%9C%20%EC%84%9C%EA%B5%AC%20%EA%B8%88%ED%99%94%EB%A1%9C%20488&z=16&output=embed"></iframe></div></section>`;
  $$('.about-nav a[href^="#"]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth' }); }));
});

// ---------- 역대 회장단 · 연도별 앨범 ----------
let historyCache;
async function loadHistory() { if (!historyCache) historyCache = await fetch('/data/history.json').then((r) => r.json()); return historyCache; }
route(/^\/about\/history$/, async () => {
  const H = await loadHistory();
  const tab = location.hash === '#albums' ? 'albums' : 'officers';
  const offs = H.officers;
  const albums = [...H.albums].sort((a, b) => b.year.localeCompare(a.year));
  app.innerHTML = subhero('History', '역대 회장단 · 연도별 앨범', '2002년 창립부터 지금까지, 무드리 라이온스클럽을 이끈 회장단과 이·취임식 기록입니다.') + `
  <section class="page wrap hist">
    <div class="hist-tabs"><a href="#officers" class="${tab === 'officers' ? 'on' : ''}">역대 회장단·임원</a><a href="#albums" class="${tab === 'albums' ? 'on' : ''}">연도별 앨범</a></div>
    <div id="hOfficers" ${tab === 'officers' ? '' : 'hidden'}>
      <div class="gen-chips">${[...offs].reverse().map((o) => `<a href="#gen-${o.gen}">${o.gen}대</a>`).join('')}</div>
      <ol class="gens">${[...offs].reverse().map((o) => `
        <li class="gen reveal" id="gen-${o.gen}">
          <div class="gen-hd"><span class="gen-no">제${o.gen}대</span><b>${esc(o.president || '')}${o.president ? ' 회장' : ''}</b><small>${esc(o.term)} 회기</small></div>
          ${o.img ? `<button class="gen-img" data-src="${esc(o.img)}"><img loading="lazy" src="${esc(o.img)}" alt="${o.gen}대 회장단·임원 (${esc(o.term)})"></button>` : `<div class="gen-none">${esc(o.note || '자료 준비 중')}</div>`}
        </li>`).join('')}</ol>
      <p class="hint2">옛 홈페이지 '역대임원진'에 올라 있던 자료를 회기별로 나눠 옮겼습니다. 3·4·13·14·19·22대 자료는 옛 홈페이지에도 없어 추가되는 대로 올리겠습니다.</p>
    </div>
    <div id="hAlbums" ${tab === 'albums' ? '' : 'hidden'}>
      <div class="gen-chips">${albums.map((a) => `<a href="#y-${a.year}">${a.year}</a>`).join('')}</div>
      ${albums.map((a) => `<div class="album reveal" id="y-${a.year}"><div class="album-hd"><b>${a.year}</b><span>${esc(a.title)}</span><small>${a.photos.length}장</small></div>
        <div class="album-grid ${a.photos.length === 1 ? 'one' : ''}">${a.photos.map((p, i) => `<button class="ph" data-al="${a.year}" data-i="${i}"><img loading="lazy" src="${esc(p)}" alt="${esc(a.title)} ${i + 1}"></button>`).join('')}</div></div>`).join('')}
    </div>
  </section>`;
  const show = (t) => { $('#hOfficers').hidden = t !== 'officers'; $('#hAlbums').hidden = t !== 'albums'; $$('.hist-tabs a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + t)); history_replace(t); };
  const history_replace = (t) => window.history.replaceState(null, '', '/about/history#' + t);
  $$('.hist-tabs a').forEach((a) => (a.onclick = (e) => { e.preventDefault(); show(a.getAttribute('href').slice(1)); observeReveal(); }));
  $$('.gen-chips a').forEach((a) => (a.onclick = (e) => { e.preventDefault(); document.querySelector(a.getAttribute('href'))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  const offImgs = offs.filter((o) => o.img).map((o) => o.img);
  $$('.gen-img').forEach((b) => (b.onclick = () => openLb(offImgs, offImgs.indexOf(b.dataset.src))));
  $$('.album .ph').forEach((b) => (b.onclick = () => openLb(albums.find((a) => a.year === b.dataset.al).photos, +b.dataset.i)));
});
// ---------- 게시판 ----------
let boardsCache = null;
async function boards() { if (!boardsCache) boardsCache = await api('/api/boards'); return boardsCache; }
const COMMUNITY = ['notice', 'event', 'monthly', 'board', 'free', 'archive'];
// 게시판 상단 이동 막대: 뒤로가기 · (글 보기면) 목록 · 회원전용 홈(회원 게시판) 또는 홈
const MEMBER_BOARDS = ['club', 'monthly', 'board', 'free', 'archive'];
function boardNav(meta, slug, inPost) {
  const member = MEMBER_BOARDS.includes(slug) || (meta && meta.read_level === 'member');
  const home = member ? `<a class="bn-btn bn-home" href="/members" data-link>🏠 회원전용 홈</a>` : `<a class="bn-btn bn-home" href="/" data-link>🏠 홈</a>`;
  return `<nav class="bnav"><button type="button" class="bn-btn" data-back>← 뒤로가기</button>${inPost ? `<a class="bn-btn" href="/board/${slug}" data-link>☰ 목록</a>` : ''}<span class="bn-sp"></span>${home}</nav>`;
}
let inAppNav = 0; const _push = history.pushState.bind(history); history.pushState = (...a) => { inAppNav++; return _push(...a); };
window.addEventListener('popstate', () => { inAppNav = Math.max(0, inAppNav - 1); });
document.addEventListener('click', (e) => { const b = e.target.closest('[data-back]'); if (!b) return; e.preventDefault(); if (inAppNav > 0) history.back(); else go(b.closest('.bnav')?.querySelector('.bn-home')?.getAttribute('href') || '/'); });
function boardTabs(list, slug) {
  const group = COMMUNITY.includes(slug) ? COMMUNITY : [slug];
  if (group.length < 2) return '';
  return `<div class="tabs">${group.map((s) => list.find((b) => b.slug === s)).filter(Boolean)
    .map((b) => `<a href="/board/${b.slug}" data-link class="${b.slug === slug ? 'on' : ''}">${esc(b.name)}${b.read_level === 'member' ? '<span class="lock">🔒</span>' : ''}</a>`).join('')}</div>`;
}
route(/^\/board\/([a-z]+)$/, async (slug) => {
  const list = await boards();
  const meta = list.find((b) => b.slug === slug);
  if (!meta) throw Object.assign(new Error('없는 게시판입니다.'), { status: 404 });
  const qs = new URLSearchParams(location.search);
  const page = +qs.get('page') || 1, q = qs.get('q') || '';
  const head = subhero(slug === 'gallery' ? 'Service Gallery' : slug === 'press' ? 'Press' : 'Community', meta.name, meta.description);
  let data;
  try { data = await api(`/api/boards/${slug}/posts?page=${page}&q=${encodeURIComponent(q)}`); }
  catch (e) { if (e.status === 403) { app.innerHTML = head + `<section class="page wrap">${boardNav(meta, slug)}${boardTabs(list, slug)}` + errorView(e).split('<section class="page wrap">')[1]; return; } throw e; }
  const b = data.board;
  const canWrite = !!b.can_write;
  const pages = Math.max(1, Math.ceil(data.total / data.size));
  const body = b.kind === 'list' ? `
    <table class="tbl"><thead><tr><th class="n">번호</th><th>제목</th><th class="d">작성일</th><th class="v">조회</th></tr></thead><tbody>
    ${data.items.map((p, i) => `<tr><td class="n">${p.pinned ? '<span class="pin">공지</span>' : data.total - (page - 1) * data.size - i}</td>
      <td class="t"><a href="/post/${p.id}" data-link>${esc(p.title)}</a>${p.images ? ' <span title="사진">📷</span>' : ''}${p.comments ? `<span class="cm">[${p.comments}]</span>` : ''}</td>
      <td class="d">${fmtDate(p.created_at)}</td><td class="v">${p.views}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">글이 없습니다.</td></tr>'}
    </tbody></table>` : b.kind === 'gallery' ? `
    <div class="grid">${data.items.map((p) => `<a class="card" href="/post/${p.id}" data-link><div class="th" style="background-image:url('${esc(thumb(p.cover))}')">${p.images > 1 ? `<span class="cnt">📷 ${p.images}</span>` : ''}</div>
      <div class="bd"><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p><div class="meta"><span>${fmtDate(p.created_at)}</span>${p.author_name ? `<span>${esc(p.author_name)}</span>` : ''}</div></div></a>`).join('') || '<div class="empty">등록된 글이 없습니다.</div>'}</div>` : `
    <div class="grid">${data.items.map((p) => `<a class="card" href="/post/${p.id}" data-link><div class="th" style="background-image:url('${esc(thumb(p.cover))}')"></div>
      <div class="bd"><span class="press-name">${esc(p.source_name || '언론보도')}</span><h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p><div class="meta">${fmtDate(p.created_at)}</div></div></a>`).join('') || '<div class="empty">등록된 기사가 없습니다.</div>'}</div>`;
  app.innerHTML = head + `<section class="page wrap">${boardNav(meta, slug)}${boardTabs(list, slug)}
    <div class="toolbar"><span class="total">전체 <b>${data.total}</b>건</span>
      <div class="search"><form id="sf" class="search"><input name="q" value="${esc(q)}" placeholder="제목·내용 검색"><button class="btn btn-ghost btn-sm" style="height:46px">검색</button></form>
      ${canWrite ? `<a class="btn btn-blue btn-sm" style="height:46px" href="/write/${slug}" data-link>✏️ 글쓰기</a>` : !store.user ? `<a class="btn btn-ghost btn-sm" style="height:46px" href="/login?next=/board/${slug}" data-link>로그인 후 글쓰기</a>` : ''}</div></div>
    ${body}
    <div class="pager">${Array.from({ length: pages }, (_, i) => `<a href="/board/${slug}?page=${i + 1}${q ? '&q=' + encodeURIComponent(q) : ''}" data-link class="${i + 1 === page ? 'on' : ''}">${i + 1}</a>`).join('')}</div>
  </section>`;
  $('#sf').onsubmit = (e) => { e.preventDefault(); go(`/board/${slug}?q=${encodeURIComponent(e.target.q.value.trim())}`); };
});

route(/^\/post\/([\w-]+)$/, async (id) => {
  const d = await api('/api/posts/' + id);
  const { post: p, board: b, files } = d;
  const imgs = files.filter((f) => f.kind === 'image');
  const docs = files.filter((f) => f.kind !== 'image');
  const bodyHasImgs = /<img/i.test(p.body || '');
  const list = await boards();
  app.innerHTML = subhero(b.name, b.name, b.description) + `<section class="page wrap">${boardNav(list.find((x) => x.slug === b.slug), b.slug, true)}${boardTabs(list, b.slug)}
  <article class="art">
    <header class="art-hd"><span class="bn">${esc(b.name)}</span><h1>${esc(p.title)}</h1>
      <div class="meta"><span>${fmtDate(p.created_at)}</span>${p.author_name ? `<span>${esc(p.author_name)}</span>` : ''}<span>조회 ${p.views + 1}</span></div></header>
    ${p.source_url ? `<div class="source-box" style="margin-top:24px"><div><b>${esc(p.source_name || '원문 기사')}</b><div style="color:var(--mute);font-size:14px">기사 원문은 언론사 사이트에서 확인하실 수 있습니다.</div></div><a class="btn btn-blue btn-sm" href="${esc(p.source_url)}" target="_blank" rel="noopener">원문 기사 보기 ↗</a></div>` : ''}
    <div class="art-body">${p.body || ''}</div>
    ${imgs.length && !bodyHasImgs ? `<div class="photos">${imgs.map((f) => `<a href="/files/${f.key}" class="lbi"><img src="/files/${f.key}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}
    ${docs.length ? `<div class="files"><b>첨부파일</b>${docs.map((f) => `<a href="/files/${f.key}" download="${esc(f.name)}">📎 ${esc(f.name)}</a>`).join('')}</div>` : ''}
    <div class="art-actions"><a class="btn btn-ghost btn-sm" href="/board/${b.slug}" data-link>목록</a>
      ${d.can_edit ? `<div style="display:flex;gap:8px"><a class="btn btn-ghost btn-sm" href="/edit/${p.id}" data-link>수정</a><button class="btn btn-danger btn-sm" id="delPost">삭제</button></div>` : ''}</div>
    <div class="near">${d.near.map((n) => `<a href="/post/${n.id}" data-link><small>${n.dir === 'prev' ? '이전글' : '다음글'}</small><span>${esc(n.title)}</span></a>`).join('')}</div>
    <section class="cmts"><h3>댓글 ${d.comments.length}</h3>
      ${d.comments.map((c) => `<div class="cmt"><b>${esc(c.author_name)}</b><time>${fmtDate(c.created_at)}</time>
        ${store.user && (isAdmin() || store.user.id === c.author_id) ? `<button class="btn btn-ghost btn-sm" style="height:26px;float:right" data-delc="${c.id}">삭제</button>` : ''}<p>${esc(c.body)}</p></div>`).join('')}
      ${isMember() ? `<form class="cmt-form" id="cf"><textarea name="body" placeholder="댓글을 남겨 주세요" required></textarea><button class="btn btn-blue">등록</button></form>` : `<p class="empty" style="padding:20px">댓글은 <a href="/login" data-link style="color:var(--blue);font-weight:700">회원 로그인</a> 후 쓸 수 있습니다.</p>`}
    </section>
  </article></section>`;
  $$('.art-body img').forEach((im) => { im.removeAttribute('width'); im.removeAttribute('height'); im.loading = 'lazy'; });
  bindLightbox([...$$('.art-body img'), ...$$('.photos img')]);
  const del = $('#delPost');
  if (del) del.onclick = async () => { if (!confirm('이 글을 삭제할까요?')) return; await api('/api/posts/' + p.id, { method: 'DELETE' }); toast('삭제했습니다.'); go('/board/' + b.slug); };
  const cf = $('#cf');
  if (cf) cf.onsubmit = async (e) => { e.preventDefault(); try { await api(`/api/posts/${p.id}/comments`, { method: 'POST', body: { body: cf.body.value } }); render(); } catch (er) { toast(er.message); } };
  $$('[data-delc]').forEach((bt) => (bt.onclick = async () => { if (confirm('댓글을 삭제할까요?')) { await api('/api/comments/' + bt.dataset.delc, { method: 'DELETE' }); render(); } }));
});

function bindLightbox(imgs) {
  imgs.forEach((im, i) => {
    const target = im.closest('a.lbi') || im;
    target.addEventListener('click', (e) => { e.preventDefault(); openLb(imgs.map((x) => x.currentSrc || x.src), i); });
  });
}
function openLb(srcs, i) {
  const lb = document.createElement('div'); lb.className = 'lb';
  const show = () => { lb.innerHTML = `<img src="${esc(srcs[i])}"><button class="x">✕</button>${srcs.length > 1 ? '<button class="p">‹</button><button class="n">›</button>' : ''}<span class="ct">${i + 1} / ${srcs.length}</span>`; };
  show(); document.body.appendChild(lb);
  const close = () => { lb.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowLeft') { i = (i - 1 + srcs.length) % srcs.length; show(); } if (e.key === 'ArrowRight') { i = (i + 1) % srcs.length; show(); } };
  document.addEventListener('keydown', key);
  lb.addEventListener('click', (e) => {
    if (e.target.classList.contains('p')) { i = (i - 1 + srcs.length) % srcs.length; show(); }
    else if (e.target.classList.contains('n')) { i = (i + 1) % srcs.length; show(); }
    else if (e.target.tagName !== 'IMG') close();
  });
}

// ---------- 글쓰기 / 수정 ----------
async function resizeImage(file, max = 2000) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return { blob: file };
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return { blob: file };
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  if (k === 1 && file.size < 1.5e6) return { blob: file, w, h };
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.86));
  return { blob: new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }), w, h };
}
async function editor({ slug, post }) {
  if (!store.user) return go('/login?next=' + encodeURIComponent(location.pathname), true);
  const list = await boards();
  const b = list.find((x) => x.slug === (slug || post.board));
  let files = post ? (await api('/api/posts/' + post.id)).files.map((f) => ({ ...f, url: '/files/' + f.key })) : [];
  app.innerHTML = subhero(b.name, post ? '글 수정' : '새 글 쓰기') + `<section class="page wrap"><div style="height:40px"></div>
  <form class="form wide" id="wf">
    <div class="fld"><label>제목</label><input name="title" required maxlength="200" value="${esc(post?.title || '')}"></div>
    ${b.kind === 'news' ? `<div class="row"><div class="fld"><label>언론사</label><input name="source_name" value="${esc(post?.source_name || '')}"></div><div class="fld"><label>원문 주소</label><input name="source_url" value="${esc(post?.source_url || '')}" placeholder="https://"></div></div>` : ''}
    ${isAdmin() ? `<label style="display:flex;gap:8px;align-items:center;margin-bottom:14px"><input type="checkbox" name="pinned" ${post?.pinned ? 'checked' : ''}> 상단 공지로 고정</label>` : ''}
    <div class="editor-bar">
      <button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button>
      <button type="button" data-cmd="formatBlock" data-val="h3">소제목</button><button type="button" data-cmd="insertUnorderedList">• 목록</button>
      <button type="button" data-cmd="justifyCenter">가운데</button><button type="button" data-cmd="createLink">링크</button>
      <button type="button" id="addImg">📷 사진 넣기</button><button type="button" id="addFile">📎 파일 첨부</button>
    </div>
    <div class="editor" id="ed" contenteditable="true">${post?.body || ''}</div>
    <input type="file" id="imgIn" accept="image/*" multiple hidden><input type="file" id="fileIn" multiple hidden>
    <div class="uploads" id="ups"></div>
    <p class="hint" style="color:var(--mute);font-size:13px;margin-top:8px">사진은 자동으로 크기를 맞춰 올립니다(최대 2000px). 파일은 30MB까지.</p>
    <div class="err" id="werr"></div>
    <div style="display:flex;gap:10px;justify-content:flex-end"><a class="btn btn-ghost" href="${post ? '/post/' + post.id : '/board/' + b.slug}" data-link>취소</a><button class="btn btn-blue" id="saveBtn">저장</button></div>
  </form></section>`;
  const ed = $('#ed');
  $$('.editor-bar [data-cmd]').forEach((bt) => (bt.onclick = () => {
    const v = bt.dataset.cmd === 'createLink' ? prompt('링크 주소(https://)') : bt.dataset.val;
    if (bt.dataset.cmd === 'createLink' && !v) return;
    document.execCommand(bt.dataset.cmd, false, v); ed.focus();
  }));
  const drawUps = () => {
    $('#ups').innerHTML = files.map((f, i) => `<div class="u">${f.kind === 'image' ? `<img src="${esc(f.url)}">` : esc(f.name)}<button type="button" data-rm="${i}">✕</button></div>`).join('');
    $$('[data-rm]').forEach((x) => (x.onclick = () => { files.splice(+x.dataset.rm, 1); drawUps(); }));
  };
  drawUps();
  const upload = async (fileList, asImage) => {
    for (const f of fileList) {
      $('#werr').textContent = `올리는 중… ${f.name}`;
      const { blob, w, h } = asImage ? await resizeImage(f) : { blob: f };
      const fd = new FormData(); fd.append('file', blob, blob.name || f.name); if (w) { fd.append('width', w); fd.append('height', h); }
      try {
        const r = await api('/api/upload', { method: 'POST', body: fd });
        files.push(r);
        if (r.kind === 'image') { ed.focus(); document.execCommand('insertHTML', false, `<p><img src="${r.url}" alt=""></p>`); }
      } catch (e) { toast(e.message); }
    }
    $('#werr').textContent = ''; drawUps();
  };
  $('#addImg').onclick = () => $('#imgIn').click();
  $('#addFile').onclick = () => $('#fileIn').click();
  $('#imgIn').onchange = (e) => upload([...e.target.files], true);
  $('#fileIn').onchange = (e) => upload([...e.target.files], false);
  ed.addEventListener('paste', (e) => { const imgs = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/')); if (imgs.length) { e.preventDefault(); upload(imgs, true); } });
  $('#wf').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const payload = { title: f.title.value, body: ed.innerHTML, files: files.map((x) => ({ id: x.id, kind: x.kind, url: x.url })), pinned: f.pinned?.checked, source_name: f.source_name?.value, source_url: f.source_url?.value };
    $('#saveBtn').disabled = true;
    try {
      const r = post ? await api('/api/posts/' + post.id, { method: 'PUT', body: payload }) : await api(`/api/boards/${b.slug}/posts`, { method: 'POST', body: payload });
      boardsCache = null; toast('저장했습니다.'); go('/post/' + r.id, true);
    } catch (er) { $('#werr').textContent = er.message; $('#saveBtn').disabled = false; }
  };
}
route(/^\/write\/([a-z]+)$/, (slug) => editor({ slug }));
route(/^\/edit\/([\w-]+)$/, async (id) => editor({ post: (await api('/api/posts/' + id)).post }));

// ---------- 일정 ----------
route(/^\/schedule$/, async () => {
  const qs = new URLSearchParams(location.search);
  const now = new Date(Date.now() + 9 * 36e5);
  const ym = qs.get('m') || now.toISOString().slice(0, 7);
  const [Y, M] = ym.split('-').map(Number);
  const first = new Date(Y, M - 1, 1), start = new Date(Y, M - 1, 1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const evs = await api(`/api/events?from=${iso(cells[0])}&to=${iso(cells[41])}`);
  const today = now.toISOString().slice(0, 10);
  const mv = (k) => { const d = new Date(Y, M - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  app.innerHTML = subhero('Annual Schedule', '연중 행사 일정', '월례회·이사회·봉사·행사 일정을 한눈에 확인하세요.') + `<section class="page wrap"><div style="height:40px"></div>
  <div class="cal-hd"><a class="btn btn-ghost btn-sm" href="/schedule?m=${mv(-1)}" data-link>‹ 이전달</a><h2>${Y}년 ${M}월</h2><a class="btn btn-ghost btn-sm" href="/schedule?m=${mv(1)}" data-link>다음달 ›</a></div>
  ${isAdmin() ? '<p style="text-align:right;margin-bottom:12px"><button class="btn btn-blue btn-sm" id="addEv">+ 일정 추가</button></p>' : ''}
  <div class="cal">${['일', '월', '화', '수', '목', '금', '토'].map((w, i) => `<div class="w">${w}</div>`).join('')}
  ${cells.map((d, i) => { const k = iso(d); const es = evs.filter((e) => e.start_date <= k && (e.end_date || e.start_date) >= k);
    return `<div class="c ${d.getMonth() !== M - 1 ? 'o' : ''} ${k === today ? 't' : ''}"><span class="dn ${i % 7 === 0 ? 'sun' : i % 7 === 6 ? 'sat' : ''}">${d.getDate()}</span>${es.map((e) => `<span class="e" data-ev="${e.id}" title="${esc(e.title)}">${esc(e.title)}</span>`).join('')}</div>`; }).join('')}</div>
  <div class="panel" style="margin-top:28px"><h3>${M}월 일정</h3>${evs.filter((e) => e.start_date.slice(0, 7) === ym).map(evRow).join('') || '<div class="empty">등록된 일정이 없습니다.</div>'}</div>
  </section>`;
  const edit = (ev = {}) => {
    if (!isAdmin()) { if (ev.id) toast([ev.title, ev.start_date, ev.time, ev.place, ev.memo].filter(Boolean).join(' · ')); return; }
    const dlg = document.createElement('div'); dlg.className = 'lb';
    dlg.innerHTML = `<form class="form" style="width:min(520px,94vw)"><h2>${ev.id ? '일정 수정' : '일정 추가'}</h2><div class="sub"></div>
      <div class="fld"><label>제목</label><input name="title" required value="${esc(ev.title || '')}"></div>
      <div class="row"><div class="fld"><label>시작일</label><input type="date" name="start_date" required value="${esc(ev.start_date || '')}"></div><div class="fld"><label>종료일</label><input type="date" name="end_date" value="${esc(ev.end_date || '')}"></div></div>
      <div class="row"><div class="fld"><label>시간</label><input name="time" value="${esc(ev.time || '')}" placeholder="18:30"></div><div class="fld"><label>장소</label><input name="place" value="${esc(ev.place || '')}"></div></div>
      <div class="fld"><label>메모</label><textarea name="memo">${esc(ev.memo || '')}</textarea></div>
      <div style="display:flex;gap:8px;justify-content:space-between">${ev.id ? '<button type="button" class="btn btn-danger btn-sm" id="evDel">삭제</button>' : '<span></span>'}<div style="display:flex;gap:8px"><button type="button" class="btn btn-ghost btn-sm" id="evX">닫기</button><button class="btn btn-blue btn-sm">저장</button></div></div></form>`;
    document.body.appendChild(dlg);
    const f = $('form', dlg);
    $('#evX', dlg).onclick = () => dlg.remove();
    if ($('#evDel', dlg)) $('#evDel', dlg).onclick = async () => { if (confirm('삭제할까요?')) { await api('/api/events/' + ev.id, { method: 'DELETE' }); dlg.remove(); render(); } };
    f.onsubmit = async (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(f)); body.id = ev.id; try { await api('/api/events', { method: 'POST', body }); dlg.remove(); render(); } catch (er) { toast(er.message); } };
  };
  if ($('#addEv')) $('#addEv').onclick = () => edit();
  $$('[data-ev]').forEach((x) => (x.onclick = () => edit(evs.find((e) => e.id === x.dataset.ev))));
});

// ---------- 회원 ----------
const SOCIAL_ICON = {
  kakao: '<svg width="20" height="20" viewBox="0 0 24 24"><path fill="#191919" d="M12 3C6.48 3 2 6.5 2 10.8c0 2.78 1.86 5.22 4.66 6.6l-1.18 4.3c-.1.38.33.68.66.46l5.1-3.38c.25.02.5.03.76.03 5.52 0 10-3.5 10-7.81S17.52 3 12 3z"/></svg>',
  google: '<svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>',
};
const socialButtons = (next, verb = '로그인') => `<div class="social">
  <div class="or"><span>또는 간편 ${verb}</span></div>
  <a class="sbtn kakao" href="/api/auth/oauth/kakao?next=${encodeURIComponent(next)}">${SOCIAL_ICON.kakao}카카오로 ${verb}</a>
  <a class="sbtn google" href="/api/auth/oauth/google?next=${encodeURIComponent(next)}">${SOCIAL_ICON.google}구글로 ${verb}</a>
  <p class="hint" style="text-align:center">카카오·구글로 처음 들어오시면 <b>가입 신청</b>으로 접수되고, 사무국 승인 후 회원 메뉴가 열립니다.</p></div>`;

route(/^\/login$/, async () => {
  const qs = new URLSearchParams(location.search);
  const next = qs.get('next') || '/';
  app.innerHTML = subhero('Member Login', '회원 로그인') + `<section class="page wrap"><div style="height:50px"></div>
  <form class="form" id="lf"><h2>반갑습니다 🦁</h2><p class="sub">무드리 회원 아이디로 로그인하거나, 카카오·구글로 들어오세요.</p>
    <div class="fld"><label>아이디</label><input name="account" autocomplete="username" required></div>
    <div class="fld"><label>비밀번호</label><input name="password" type="password" autocomplete="current-password" required>
      <div class="hint">기존 홈페이지에서 옮겨온 회원의 첫 비밀번호는 <b>아이디와 같습니다</b>. 로그인 후 바로 바꿔 주세요.</div></div>
    <div class="err" id="lerr">${esc(qs.get('err') || '')}</div>
    <button class="btn btn-blue" style="width:100%">로그인</button>
    ${socialButtons(next)}
    <p style="text-align:center;margin-top:18px;color:var(--mute)">아직 회원이 아니신가요? <a href="/signup" data-link style="color:var(--blue);font-weight:700">회원가입</a></p>
  </form></section>`;
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: { account: e.target.account.value.trim(), password: e.target.password.value } });
      store.token = r.token; store.user = r.user; boardsCache = null; renderUser();
      if (r.user.must_change_pw) { toast('처음 로그인하셨습니다. 비밀번호를 바꿔 주세요.'); go('/mypage?pw=1', true); }
      else { toast(`${r.user.name || r.user.account}님 환영합니다.`); go(next, true); }
    } catch (er) { $('#lerr').textContent = er.message; }
  };
});
// 카카오·구글 로그인 후 돌아오는 곳
route(/^\/oauth$/, async () => {
  const h = new URLSearchParams(location.hash.slice(1));
  const token = h.get('token');
  const next = h.get('next') || '/';
  history.replaceState(null, '', '/oauth');
  if (!token) return go('/login', true);
  store.token = token; boardsCache = null;
  await loadMe(); renderUser();
  if (store.user?.status === 'pending') {
    app.innerHTML = subhero('Welcome', '가입 신청이 접수되었습니다') + `<section class="page wrap"><div class="locked">
      <b>${esc(store.user.name || '')}님, 반갑습니다.</b><p>사무국에서 승인하면 회원 전용 게시판과 회원 명부를 이용할 수 있습니다.<br>승인 전에도 공개 게시판과 소식은 자유롭게 보실 수 있습니다.</p>
      <a class="btn btn-blue" href="/" data-link>홈으로</a></div></section>`;
    return;
  }
  toast(`${store.user?.name || ''}님 환영합니다.`);
  go(next.startsWith('/') ? next : '/', true);
});
route(/^\/signup$/, async () => {
  app.innerHTML = subhero('Join Us', '회원가입') + `<section class="page wrap"><div style="height:50px"></div>
  <form class="form" id="sgf"><h2>함께 봉사해요</h2><p class="sub">가입 신청 후 관리자가 승인하면 회원 메뉴가 열립니다.</p>
    <div class="social top">
      <a class="sbtn kakao" href="/api/auth/oauth/kakao?next=/">${SOCIAL_ICON.kakao}카카오로 3초 가입 신청</a>
      <a class="sbtn google" href="/api/auth/oauth/google?next=/">${SOCIAL_ICON.google}구글로 가입 신청</a>
      <div class="or"><span>또는 아이디 만들기</span></div></div>
    <div class="fld"><label>아이디</label><input name="account" required minlength="3" maxlength="40" placeholder="영문·숫자 3자 이상"></div>
    <div class="row"><div class="fld"><label>비밀번호</label><input name="password" type="password" required minlength="6"></div><div class="fld"><label>비밀번호 확인</label><input name="password2" type="password" required minlength="6"></div></div>
    <div class="row"><div class="fld"><label>이름</label><input name="name" required></div><div class="fld"><label>연락처</label><input name="phone" placeholder="010-0000-0000"></div></div>
    <div class="fld"><label>이메일 (선택)</label><input name="email" type="email"></div>
    <label style="display:flex;gap:8px;align-items:flex-start;font-size:14px;color:var(--ink2);margin:6px 0 10px"><input type="checkbox" required style="margin-top:5px"> 회원 관리를 위해 이름·연락처·이메일을 수집하는 데 동의합니다. (탈퇴 시 삭제)</label>
    <div class="err" id="serr"></div>
    <button class="btn btn-blue" style="width:100%">가입 신청</button>
  </form></section>`;
  $('#sgf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    if (f.password.value !== f.password2.value) { $('#serr').textContent = '비밀번호 확인이 다릅니다.'; return; }
    try { const r = await api('/api/auth/signup', { method: 'POST', body: Object.fromEntries(new FormData(f)) }); toast(r.message); go('/login', true); }
    catch (er) { $('#serr').textContent = er.message; }
  };
});
route(/^\/mypage$/, async () => {
  if (!store.user) return go('/login?next=/mypage', true);
  const p = await api('/api/auth/profile');
  const forcePw = new URLSearchParams(location.search).get('pw') || store.user.must_change_pw;
  app.innerHTML = subhero('My Page', '정보수정') + `<section class="page wrap"><div style="height:50px"></div>
  <div class="two">
    <form class="form" id="pwf" style="${forcePw ? 'outline:3px solid var(--gold)' : ''}"><h2>비밀번호 변경</h2><p class="sub">${forcePw ? '처음 로그인하셨습니다. 안전을 위해 비밀번호를 바꿔 주세요.' : '6자 이상으로 정해 주세요.'}</p>
      <div class="fld"><label>현재 비밀번호</label><input name="current" type="password" required></div>
      <div class="fld"><label>새 비밀번호</label><input name="next" type="password" required minlength="6"></div>
      <div class="fld"><label>새 비밀번호 확인</label><input name="next2" type="password" required minlength="6"></div>
      <div class="err" id="perr"></div><button class="btn btn-blue" style="width:100%">변경</button></form>
    <form class="form" id="pf"><h2>내 정보</h2><p class="sub">아이디 <b>${esc(p.account)}</b> · ${esc(p.position || '회원')}</p>
      <div class="fld"><label>이름</label><input name="name" value="${esc(p.name || '')}" required></div>
      <div class="fld"><label>연락처</label><input name="phone" value="${esc(p.phone || '')}"></div>
      <div class="fld"><label>이메일</label><input name="email" value="${esc(/abcd@gmail\.com$|@g\.com$/.test(p.email || '') ? '' : p.email || '')}"></div>
      <div class="fld"><label>주소</label><input name="address" value="${esc(p.address || '')}"></div>
      <label style="display:flex;gap:8px;margin-bottom:14px"><input type="checkbox" name="event_alarm" ${p.event_alarm ? 'checked' : ''}> 행사 알림 받기</label>
      <button class="btn btn-gold" style="width:100%">저장</button></form>
  </div></section>`;
  $('#pwf').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target;
    if (f.next.value !== f.next2.value) { $('#perr').textContent = '새 비밀번호 확인이 다릅니다.'; return; }
    try { await api('/api/auth/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } }); store.user.must_change_pw = false; toast('비밀번호를 바꿨습니다.'); f.reset(); }
    catch (er) { $('#perr').textContent = er.message; }
  };
  $('#pf').onsubmit = async (e) => { e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); b.event_alarm = !!e.target.event_alarm.checked; await api('/api/auth/profile', { method: 'POST', body: b }); await loadMe(); renderUser(); toast('저장했습니다.'); };
});
route(/^\/members$/, async () => {
  if (!store.user) return go('/login?next=/members', true);
  const list = await api('/api/members');
  const b = await boards();
  app.innerHTML = subhero('Members Only', '회원전용', '무드리 가족 명부와 회원 전용 게시판입니다.') + `<section class="page wrap"><div class="tabs">
    ${['club', 'monthly', 'board', 'free', 'archive'].map((s) => b.find((x) => x.slug === s)).filter(Boolean).map((x) => `<a href="/board/${x.slug}" data-link>${esc(x.name)} 🔒</a>`).join('')}</div>
    <div class="toolbar"><span class="total">회원 <b>${list.length}</b>명</span></div>
    <div class="mgrid">${list.map((m) => `<div class="mcard2"><div class="avatar">${esc((m.name || '?').slice(0, 1))}</div><div><b>${esc(m.name)}</b><span>${esc(m.position || '회원')}</span>${m.phone ? `<br><a href="tel:${esc(m.phone)}" style="font-size:13.5px;color:var(--blue)">${esc(m.phone)}</a>` : ''}</div></div>`).join('')}</div>
  </section>`;
});

// ---------- 관리자 ----------
// 관리자 비밀번호만 알면 누구나 입장(게이트). 입장하면 '관리자' 세션이 생긴다.
function adminGate() {
  app.innerHTML = subhero('Admin', '관리자 페이지') + `<section class="page wrap"><div style="height:50px"></div>
  <form class="form" id="gf" style="max-width:440px"><h2>관리자 입장 🔐</h2><p class="sub">관리자 비밀번호를 입력해 주세요.</p>
    <div class="fld"><label>관리자 비밀번호</label><input name="password" type="password" autocomplete="off" required autofocus></div>
    <div class="err" id="gerr"></div><button class="btn btn-blue" style="width:100%">들어가기</button></form></section>`;
  $('#gf').onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await api('/api/admin/gate', { method: 'POST', body: { password: e.target.password.value } }); store.token = r.token; store.user = r.user; boardsCache = null; renderUser(); go('/admin', true); }
    catch (er) { $('#gerr').textContent = er.message; }
  };
}
const ST = { pending: '승인대기', active: '정상', suspended: '중지' };
const PROV = { google: '구글', kakao: '카카오' };
route(/^\/admin$/, async () => {
  if (!isAdmin()) return adminGate();
  const qs = new URLSearchParams(location.search);
  const tab = qs.get('tab') || 'users';
  if (qs.get('gcal') === 'ok') toast('구글 캘린더를 연결했습니다.');
  if (qs.get('gcal') === 'norefresh') toast('연결 권한을 받지 못했습니다. 다시 눌러 주세요.');
  const TABS = [['users', '회원 관리'], ['boards', '게시판 관리'], ['posts', '글 관리'], ['calendar', '일정·구글캘린더'], ['settings', '설정']];
  app.innerHTML = subhero('Admin', '관리자', '회원·게시판·글·일정을 한곳에서 관리합니다.') + `<section class="page wrap"><div style="height:30px"></div>
    <div class="tabs adm-tabs">${TABS.map(([k, v]) => `<a href="/admin?tab=${k}" data-link class="${k === tab ? 'on' : ''}">${v}</a>`).join('')}</div>
    <div id="adm"></div></section>`;
  const el = $('#adm');
  const bl = await api('/api/boards');

  if (tab === 'users') {
    const users = await api('/api/admin/users');
    const pend = users.filter((u) => u.status === 'pending');
    el.innerHTML = `
    ${pend.length ? `<div class="panel pend"><h3>승인 대기 ${pend.length}명</h3>${pend.map((u) => `<div class="pend-row" data-u="${u.id}">
      ${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : '<span class="av">🦁</span>'}<div><b>${esc(u.name || u.account)}</b><small>${u.provider ? PROV[u.provider] + ' 가입' : '아이디 가입 · ' + esc(u.account)} · ${esc(u.email || u.phone || '')} · ${fmtDate(u.created_at)}</small></div>
      <button class="btn btn-blue btn-sm" data-approve>승인</button><button class="btn btn-ghost btn-sm" data-reject>거절(삭제)</button></div>`).join('')}</div>` : ''}
    <div class="toolbar"><h2 style="font-size:24px">회원 <small style="color:var(--mute);font-size:15px">총 ${users.length}명</small></h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="uq" placeholder="이름·아이디 검색" class="adm-search"><button class="btn btn-gold btn-sm" id="addU" style="height:44px">+ 회원 추가</button></div></div>
    <div class="scroll-x"><table class="admin-tbl"><thead><tr><th>아이디</th><th>이름</th><th>직책</th><th>연락처</th><th>이메일</th><th>상태</th><th>권한</th><th>새 비밀번호</th><th>최근 로그인</th><th></th></tr></thead><tbody>
    ${users.map((u) => `<tr data-u="${u.id}" data-s="${esc((u.account + ' ' + (u.name || '') + ' ' + (u.phone || '')).toLowerCase())}">
      <td><input name="account" value="${esc(u.account)}" style="min-width:110px">${u.provider ? `<br><small class="pv ${u.provider}">${PROV[u.provider]}</small>` : ''}${u.must_change_pw ? '<br><small style="color:var(--mute)">첫 비번 미변경</small>' : ''}</td>
      <td><input name="name" value="${esc(u.name || '')}"></td><td><input name="position" value="${esc(u.position || '')}" placeholder="회장/총무…"></td>
      <td><input name="phone" value="${esc(u.phone || '')}"></td><td><input name="email" value="${esc(u.email || '')}"></td>
      <td><select name="status">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${u.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><select name="role"><option value="member" ${u.role === 'member' ? 'selected' : ''}>회원</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>관리자</option></select></td>
      <td><input name="password" type="text" placeholder="바꿀 때만" autocomplete="off" style="width:110px"></td>
      <td>${fmtDate(u.last_sign_in_at) || '-'}</td>
      <td style="white-space:nowrap"><button class="btn btn-blue btn-sm" data-save>저장</button> <button class="btn btn-ghost btn-sm" data-perm>게시판 권한</button> <button class="btn btn-danger btn-sm" data-del>삭제</button></td></tr>`).join('')}
    </tbody></table></div>`;
    $('#uq').oninput = (e) => $$('tr[data-u]').forEach((tr) => (tr.style.display = tr.dataset.s.includes(e.target.value.toLowerCase()) ? '' : 'none'));
    const collect = (tr) => Object.fromEntries($$('input,select', tr).map((x) => [x.name, x.value]));
    $$('[data-save]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); try { await api('/api/admin/users/' + tr.dataset.u, { method: 'PUT', body: collect(tr) }); toast('저장했습니다.'); $('input[name=password]', tr).value = ''; } catch (e) { toast(e.message); } }));
    $$('[data-del]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); if (!confirm(`${$('input[name=name]', tr).value || $('input[name=account]', tr).value} 회원을 삭제할까요? 되돌릴 수 없습니다.`)) return; try { await api('/api/admin/users/' + tr.dataset.u, { method: 'DELETE' }); tr.remove(); toast('삭제했습니다.'); } catch (e) { toast(e.message); } }));
    $$('[data-approve]').forEach((bt) => (bt.onclick = async () => { const id = bt.closest('[data-u]').dataset.u; await api('/api/admin/users/' + id, { method: 'PUT', body: { status: 'active' } }); toast('승인했습니다. 이제 회원 메뉴를 쓸 수 있습니다.'); render(); }));
    $$('[data-reject]').forEach((bt) => (bt.onclick = async () => { if (!confirm('가입 신청을 거절하고 삭제할까요?')) return; await api('/api/admin/users/' + bt.closest('[data-u]').dataset.u, { method: 'DELETE' }); render(); }));
    $$('[data-perm]').forEach((bt) => (bt.onclick = () => permDialog(bt.closest('tr').dataset.u, $('input[name=name]', bt.closest('tr')).value, bl)));
    $('#addU').onclick = () => {
      const dlg = document.createElement('div'); dlg.className = 'lb';
      dlg.innerHTML = `<form class="form" style="width:min(520px,94vw)"><h2>회원 추가</h2><p class="sub">가입 신청 없이 바로 로그인할 수 있는 계정을 만듭니다.</p>
        <div class="row"><div class="fld"><label>아이디</label><input name="account" required minlength="3"></div><div class="fld"><label>비밀번호</label><input name="password" placeholder="비우면 아이디와 같게"></div></div>
        <div class="row"><div class="fld"><label>이름</label><input name="name" required></div><div class="fld"><label>직책</label><input name="position"></div></div>
        <div class="row"><div class="fld"><label>연락처</label><input name="phone"></div><div class="fld"><label>이메일</label><input name="email" type="email"></div></div>
        <div class="row"><div class="fld"><label>권한</label><select name="role"><option value="member">회원</option><option value="admin">관리자</option></select></div><div class="fld"><label>상태</label><select name="status"><option value="active">정상</option><option value="pending">승인대기</option></select></div></div>
        <div class="err"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-x>닫기</button><button class="btn btn-blue btn-sm">추가</button></div></form>`;
      document.body.appendChild(dlg);
      $('[data-x]', dlg).onclick = () => dlg.remove();
      $('form', dlg).onsubmit = async (e) => { e.preventDefault(); try { await api('/api/admin/users', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); dlg.remove(); toast('회원을 추가했습니다.'); render(); } catch (er) { $('.err', dlg).textContent = er.message; } };
    };
  }

  if (tab === 'boards') {
    el.innerHTML = `<div class="toolbar"><h2 style="font-size:24px">게시판 <small style="color:var(--mute);font-size:15px">${bl.length}개</small></h2><button class="btn btn-gold btn-sm" id="addB" style="height:44px">+ 게시판 추가</button></div>
    <p class="hint2" style="margin-bottom:14px">기본 공개 범위입니다. 특정 회원만 다르게 하려면 회원 관리 → <b>게시판 권한</b>에서 정합니다.</p>
    <div class="scroll-x"><table class="admin-tbl"><thead><tr><th>주소</th><th>이름</th><th>설명</th><th>형태</th><th>읽기</th><th>쓰기</th><th>순서</th><th>글</th><th></th></tr></thead><tbody>
    ${bl.map((b) => `<tr data-b="${b.slug}"><td><a href="/board/${b.slug}" data-link style="color:var(--blue);font-weight:700">/${b.slug}</a></td>
      <td><input name="name" value="${esc(b.name)}"></td><td><input name="description" value="${esc(b.description || '')}" style="min-width:200px"></td>
      <td><select name="kind">${[['list', '목록'], ['gallery', '사진'], ['news', '기사']].map(([k, v]) => `<option value="${k}" ${b.kind === k ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td><select name="read_level"><option value="public" ${b.read_level === 'public' ? 'selected' : ''}>누구나</option><option value="member" ${b.read_level === 'member' ? 'selected' : ''}>회원만</option></select></td>
      <td><select name="write_level"><option value="member" ${b.write_level === 'member' ? 'selected' : ''}>회원</option><option value="admin" ${b.write_level === 'admin' ? 'selected' : ''}>관리자만</option></select></td>
      <td><input name="sort_order" type="number" value="${b.sort_order}" style="width:70px"></td><td>${b.count}</td>
      <td style="white-space:nowrap"><button class="btn btn-blue btn-sm" data-bsave>저장</button> <button class="btn btn-danger btn-sm" data-bdel>삭제</button></td></tr>`).join('')}</tbody></table></div>`;
    const collect = (tr) => Object.fromEntries($$('input,select', tr).map((x) => [x.name, x.value]));
    $$('[data-bsave]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); try { await api('/api/admin/boards/' + tr.dataset.b, { method: 'PUT', body: collect(tr) }); boardsCache = null; toast('저장했습니다.'); } catch (e) { toast(e.message); } }));
    $$('[data-bdel]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); if (!confirm('게시판을 삭제할까요? (글이 없는 게시판만 지울 수 있습니다)')) return; try { await api('/api/admin/boards/' + tr.dataset.b, { method: 'DELETE' }); boardsCache = null; tr.remove(); toast('삭제했습니다.'); } catch (e) { toast(e.message); } }));
    $('#addB').onclick = () => {
      const dlg = document.createElement('div'); dlg.className = 'lb';
      dlg.innerHTML = `<form class="form" style="width:min(520px,94vw)"><h2>게시판 추가</h2><div class="sub"></div>
        <div class="row"><div class="fld"><label>주소(영문)</label><input name="slug" required pattern="[a-z]{2,20}" placeholder="예: youth"></div><div class="fld"><label>이름</label><input name="name" required></div></div>
        <div class="fld"><label>설명</label><input name="description"></div>
        <div class="row"><div class="fld"><label>형태</label><select name="kind"><option value="list">목록</option><option value="gallery">사진</option><option value="news">기사</option></select></div><div class="fld"><label>순서</label><input name="sort_order" type="number" value="100"></div></div>
        <div class="row"><div class="fld"><label>읽기</label><select name="read_level"><option value="public">누구나</option><option value="member">회원만</option></select></div><div class="fld"><label>쓰기</label><select name="write_level"><option value="member">회원</option><option value="admin">관리자만</option></select></div></div>
        <div class="err"></div><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-x>닫기</button><button class="btn btn-blue btn-sm">추가</button></div></form>`;
      document.body.appendChild(dlg);
      $('[data-x]', dlg).onclick = () => dlg.remove();
      $('form', dlg).onsubmit = async (e) => { e.preventDefault(); try { await api('/api/admin/boards', { method: 'POST', body: Object.fromEntries(new FormData(e.target)) }); dlg.remove(); boardsCache = null; toast('게시판을 만들었습니다.'); render(); } catch (er) { $('.err', dlg).textContent = er.message; } };
    };
  }

  if (tab === 'posts') {
    const board = qs.get('board') || '', q = qs.get('q') || '';
    const posts = await api(`/api/admin/posts?board=${encodeURIComponent(board)}&q=${encodeURIComponent(q)}`);
    el.innerHTML = `<form class="toolbar" id="pf"><h2 style="font-size:24px">글 <small style="color:var(--mute);font-size:15px">${posts.length}개</small></h2>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><select name="board" class="adm-search"><option value="">전체 게시판</option>${bl.map((b) => `<option value="${b.slug}" ${board === b.slug ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
      <input name="q" value="${esc(q)}" placeholder="제목 검색" class="adm-search"><button class="btn btn-blue btn-sm" style="height:44px">찾기</button>
      <a class="btn btn-gold btn-sm" style="height:44px" href="/write/${board || 'notice'}" data-link>+ 글쓰기</a></div></form>
    <div class="scroll-x"><table class="admin-tbl"><thead><tr><th>게시판</th><th>제목</th><th>작성자</th><th>조회</th><th>날짜</th><th>상단고정</th><th></th></tr></thead><tbody>
    ${posts.map((p) => `<tr data-p="${p.id}"><td><select name="board">${bl.map((b) => `<option value="${b.slug}" ${p.board === b.slug ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></td>
      <td><a href="/post/${p.id}" data-link style="font-weight:600">${esc(p.title)}</a></td><td>${esc(p.author_name || '')}</td><td>${p.views}</td><td>${fmtDate(p.created_at)}</td>
      <td><input type="checkbox" name="pinned" ${p.pinned ? 'checked' : ''}></td>
      <td style="white-space:nowrap"><button class="btn btn-blue btn-sm" data-psave>저장</button> <a class="btn btn-ghost btn-sm" href="/edit/${p.id}" data-link>수정</a> <button class="btn btn-danger btn-sm" data-pdel>삭제</button></td></tr>`).join('')}</tbody></table></div>`;
    $('#pf').onsubmit = (e) => { e.preventDefault(); const f = e.target; go(`/admin?tab=posts&board=${f.board.value}&q=${encodeURIComponent(f.q.value)}`); };
    $$('[data-psave]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); await api('/api/admin/posts/' + tr.dataset.p, { method: 'PUT', body: { board: $('select', tr).value, pinned: $('input[name=pinned]', tr).checked } }); toast('저장했습니다.'); }));
    $$('[data-pdel]').forEach((bt) => (bt.onclick = async () => { const tr = bt.closest('tr'); if (!confirm('글을 삭제할까요?')) return; await api('/api/posts/' + tr.dataset.p, { method: 'DELETE' }); tr.remove(); toast('삭제했습니다.'); }));
  }

  if (tab === 'calendar') {
    const g = await api('/api/admin/gcal');
    el.innerHTML = `<div class="two">
      <div class="panel"><h3>구글 캘린더 연동</h3>
        <p style="margin:10px 0 18px;color:var(--ink2)">${g.connected ? `✅ <b>${esc(g.email || '')}</b> 캘린더와 연결되어 있습니다.<br>사이트에서 올린 일정은 구글 캘린더에, 구글 캘린더(휴대폰)에 넣은 일정은 사이트 연중일정에 바로 보입니다.` : '아직 연결되지 않았습니다. 무드리 구글 계정(kwangjumdr@gmail.com)으로 연결하면 휴대폰 구글 캘린더와 연중일정이 하나로 움직입니다.'}</p>
        <button class="btn btn-blue" id="gcon">${g.connected ? '다시 연결' : '구글 캘린더 연결하기'}</button> ${g.connected ? '<button class="btn btn-ghost" id="gdis">연결 끊기</button>' : ''}</div>
      <div class="panel"><h3>일정 관리</h3><p style="margin:10px 0 18px;color:var(--ink2)">연중일정 화면에서 날짜를 눌러 일정을 추가·수정·삭제할 수 있습니다.</p><a class="btn btn-gold" href="/schedule" data-link>연중일정 열기</a></div></div>`;
    $('#gcon').onclick = async () => { const r = await api('/api/admin/gcal/start', { method: 'POST' }); location.href = r.url; };
    if ($('#gdis')) $('#gdis').onclick = async () => { if (!confirm('구글 캘린더 연결을 끊을까요?')) return; await api('/api/admin/gcal/disconnect', { method: 'POST' }); render(); };
  }

  if (tab === 'settings') {
    el.innerHTML = `<div class="two"><form class="form" id="gpf" style="margin:0"><h2>관리자 비밀번호 변경</h2><p class="sub">/admin 입장 비밀번호입니다. 바꾸면 기존 비밀번호로는 들어올 수 없습니다.</p>
      <div class="fld"><label>새 관리자 비밀번호</label><input name="password" required minlength="4" autocomplete="off"></div><button class="btn btn-blue" style="width:100%">변경</button></form>
      <div class="panel"><h3>관리자 나가기</h3><p style="margin:10px 0 18px;color:var(--ink2)">공용 PC라면 작업 후 꼭 나가기를 눌러 주세요.</p><button class="btn btn-ghost" id="aout">관리자 나가기</button></div></div>`;
    $('#gpf').onsubmit = async (e) => { e.preventDefault(); try { await api('/api/admin/gate-password', { method: 'POST', body: { password: e.target.password.value } }); toast('관리자 비밀번호를 바꿨습니다.'); e.target.reset(); } catch (er) { toast(er.message); } };
    $('#aout').onclick = async () => { try { await api('/api/auth/logout', { method: 'POST' }); } catch {} store.token = ''; store.user = null; renderUser(); go('/'); };
  }
});
async function permDialog(uid, name, bl) {
  const cur = Object.fromEntries((await api(`/api/admin/users/${uid}/perms`)).map((x) => [x.board, x.level]));
  const dlg = document.createElement('div'); dlg.className = 'lb';
  const opt = (slug, v, label) => `<option value="${v}" ${(cur[slug] || '') === v ? 'selected' : ''}>${label}</option>`;
  dlg.innerHTML = `<form class="form" style="width:min(560px,94vw);max-height:90vh;overflow:auto"><h2>게시판 권한 · ${esc(name || '')}</h2>
    <p class="sub">'기본값'은 게시판 설정을 따릅니다. 이 회원만 다르게 하려면 바꿔 주세요.</p>
    ${bl.map((b) => `<div class="perm-row"><div><b>${esc(b.name)}</b><small>기본: 읽기 ${b.read_level === 'public' ? '누구나' : '회원'} · 쓰기 ${b.write_level === 'admin' ? '관리자' : '회원'}</small></div>
      <select name="${b.slug}">${opt(b.slug, '', '기본값')}${opt(b.slug, 'write', '읽기+쓰기')}${opt(b.slug, 'read', '읽기만')}${opt(b.slug, 'none', '차단')}</select></div>`).join('')}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px"><button type="button" class="btn btn-ghost btn-sm" data-x>닫기</button><button class="btn btn-blue btn-sm">저장</button></div></form>`;
  document.body.appendChild(dlg);
  $('[data-x]', dlg).onclick = () => dlg.remove();
  $('form', dlg).onsubmit = async (e) => { e.preventDefault(); const perms = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v)); await api(`/api/admin/users/${uid}/perms`, { method: 'PUT', body: { perms } }); dlg.remove(); toast('게시판 권한을 저장했습니다.'); };
}

// ---------- 시작 ----------
(async () => { await loadMe(); renderUser(); render(); })();
