// 관리자 게이트(비밀번호만으로 관리자 입장), 회원 추가·삭제, 게시판 추가·삭제,
// 구글·카카오 가입/로그인(승인제), 구글 캘린더 연동(무드리 구글 계정)
import { fail, json } from './http.js';
import { all, first, run, uuid, nowIso } from './db.js';
import { hashPassword, verifyPassword, createSession, requireAdmin, currentUser } from './auth.js';

const SITE = 'https://kmudeuri.jeakyung.com';
const clean = (s, n = 200) => String(s ?? '').trim().slice(0, n);
const getSetting = async (env, k) => (await first(env, 'SELECT v FROM settings WHERE k=?', k))?.v ?? null;
const setSetting = (env, k, v) => run(env, `INSERT INTO settings (k,v,updated_at) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at`, k, v, nowIso());
const redirect = (url) => new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'no-store' } });
const publicUser = (u) => u && ({ id: u.id, account: u.account, name: u.name, role: u.role, status: u.status, position: u.position, must_change_pw: !!u.must_change_pw, provider: u.provider || null });

// ---------- 구글 캘린더 ----------
let gTok = { v: '', until: 0 };
async function gcalToken(env) {
  const refresh = await getSetting(env, 'gcal_refresh');
  if (!refresh) return null;
  if (gTok.v && Date.now() < gTok.until) return gTok.v;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  if (!res.ok) { console.error('gcal token', res.status, await res.text()); return null; }
  const d = await res.json();
  gTok = { v: d.access_token, until: Date.now() + (d.expires_in - 120) * 1000 };
  return gTok.v;
}
const calId = async (env) => (await getSetting(env, 'gcal_id')) || 'primary';
async function gcal(env, path, init = {}) {
  const t = await gcalToken(env);
  if (!t) return null;
  const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(await calId(env))}/events${path}`, {
    ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error('gcal_' + res.status + ' ' + (await res.text()).slice(0, 200));
  return res.status === 204 ? {} : res.json().catch(() => ({}));
}
const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const kst = (iso) => new Date(Date.parse(iso) + 9 * 36e5).toISOString();
function fromGoogle(it) {
  const allDay = !!it.start?.date;
  const s = allDay ? it.start.date : kst(it.start.dateTime).slice(0, 10);
  const e = allDay ? addDays(it.end.date, -1) : kst(it.end.dateTime).slice(0, 10);
  return {
    id: 'g_' + it.id, title: it.summary || '(제목 없음)', start_date: s, end_date: e !== s ? e : null,
    time: allDay ? null : kst(it.start.dateTime).slice(11, 16), place: it.location || null, memo: it.description || null, source: 'google',
  };
}
function toGoogle(b) {
  const s = b.start_date, e = /^\d{4}-\d{2}-\d{2}$/.test(b.end_date || '') ? b.end_date : s;
  const tm = /^\d{1,2}:\d{2}/.test(b.time || '') ? b.time.match(/^(\d{1,2}):(\d{2})/) : null;
  const base = { summary: clean(b.title), location: clean(b.place, 100) || undefined, description: clean(b.memo, 1000) || undefined };
  if (!tm) return { ...base, start: { date: s }, end: { date: addDays(e, 1) } };
  const hh = tm[1].padStart(2, '0'), mm = tm[2];
  const endH = String(Math.min(23, Number(hh) + 2)).padStart(2, '0');
  return { ...base, start: { dateTime: `${s}T${hh}:${mm}:00+09:00`, timeZone: 'Asia/Seoul' }, end: { dateTime: `${e}T${e === s ? endH : hh}:${mm}:00+09:00`, timeZone: 'Asia/Seoul' } };
}
export async function listEvents(env, from, to) {
  const local = await all(env, 'SELECT *, \'site\' AS source FROM events WHERE gcal_id IS NULL AND start_date<=? AND COALESCE(end_date,start_date)>=? ORDER BY start_date, time', to, from);
  let g = [];
  try {
    const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '500', timeMin: `${from}T00:00:00+09:00`, timeMax: `${to}T23:59:59+09:00` });
    const d = await gcal(env, '?' + q);
    g = (d?.items || []).filter((i) => i.status !== 'cancelled').map(fromGoogle);
  } catch (e) { console.error('gcal list', e.message); }
  return [...g, ...local].sort((a, b) => (a.start_date + (a.time || '')).localeCompare(b.start_date + (b.time || '')));
}

export function addExtraRoutes(r) {
  // ----- 관리자 게이트 -----
  r.add('POST', '/api/admin/gate', async (ctx) => {
    const b = await ctx.body();
    const pw = String(b.password || '');
    const stored = await getSetting(ctx.env, 'admin_gate_hash');
    const ok = stored ? await verifyPassword(ctx.env, pw, stored) : pw === (ctx.env.ADMIN_GATE_PW || 'admin1111');
    if (!ok) fail(401, '관리자 비밀번호가 맞지 않습니다.', 'bad_gate');
    let u = await first(ctx.env, "SELECT * FROM users WHERE account='__admin'");
    if (!u) {
      await run(ctx.env, "INSERT INTO users (id,account,name,role,status,position) VALUES (?, '__admin', '관리자', 'admin', 'active', '관리자')", uuid());
      u = await first(ctx.env, "SELECT * FROM users WHERE account='__admin'");
    }
    const s = await createSession(ctx.env, u.id, ctx.request.headers.get('User-Agent') || '');
    return { ...s, user: publicUser(u) };
  });
  r.add('POST', '/api/admin/gate-password', async (ctx) => {
    await requireAdmin(ctx);
    const b = await ctx.body();
    if (String(b.password || '').length < 4) fail(400, '4자 이상으로 정해 주세요.', 'weak');
    await setSetting(ctx.env, 'admin_gate_hash', await hashPassword(ctx.env, String(b.password)));
    return { ok: true };
  });

  // ----- 회원 추가·삭제 -----
  r.add('POST', '/api/admin/users', async (ctx) => {
    await requireAdmin(ctx);
    const b = await ctx.body();
    const account = clean(b.account, 40);
    if (!/^[A-Za-z0-9_.@-]{3,40}$/.test(account)) fail(400, '아이디는 영문·숫자 3자 이상으로 입력해 주세요.', 'bad_account');
    if (await first(ctx.env, 'SELECT id FROM users WHERE account=?', account)) fail(409, '이미 쓰는 아이디입니다.', 'dup');
    const pw = String(b.password || '') || account;
    const id = uuid();
    await run(ctx.env, 'INSERT INTO users (id,account,email,name,phone,position,password_hash,must_change_pw,role,status) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, account, clean(b.email, 120) || null, clean(b.name, 30) || null, clean(b.phone, 30) || null, clean(b.position, 30) || null,
      await hashPassword(ctx.env, pw), b.password ? 0 : 1, b.role === 'admin' ? 'admin' : 'member', ['pending', 'active', 'suspended'].includes(b.status) ? b.status : 'active');
    return { id };
  });
  r.add('DELETE', '/api/admin/users/:id', async (ctx) => {
    const me = await requireAdmin(ctx);
    const u = await first(ctx.env, 'SELECT id,account FROM users WHERE id=?', ctx.params.id);
    if (!u) fail(404, '회원이 없습니다.', 'no_user');
    if (u.id === me.id || u.account === '__admin') fail(400, '지금 사용 중인 관리자 계정은 지울 수 없습니다.', 'self');
    await run(ctx.env, 'DELETE FROM sessions WHERE user_id=?', u.id);
    await run(ctx.env, 'UPDATE posts SET author_id=NULL WHERE author_id=?', u.id);
    await run(ctx.env, 'UPDATE comments SET author_id=NULL WHERE author_id=?', u.id);
    await run(ctx.env, 'DELETE FROM users WHERE id=?', u.id);
    return { ok: true };
  });

  // ----- 게시판 추가·삭제, 글 목록 관리 -----
  r.add('POST', '/api/admin/boards', async (ctx) => {
    await requireAdmin(ctx);
    const b = await ctx.body();
    const slug = clean(b.slug, 20).toLowerCase();
    if (!/^[a-z]{2,20}$/.test(slug)) fail(400, '게시판 주소는 영문 소문자 2~20자로 입력해 주세요.', 'bad_slug');
    if (!clean(b.name, 30)) fail(400, '게시판 이름을 입력해 주세요.', 'bad_name');
    if (await first(ctx.env, 'SELECT slug FROM boards WHERE slug=?', slug)) fail(409, '이미 있는 게시판 주소입니다.', 'dup');
    await run(ctx.env, 'INSERT INTO boards (slug,name,description,kind,read_level,write_level,sort_order) VALUES (?,?,?,?,?,?,?)',
      slug, clean(b.name, 30), clean(b.description, 100) || null, ['list', 'gallery', 'news'].includes(b.kind) ? b.kind : 'list',
      b.read_level === 'member' ? 'member' : 'public', b.write_level === 'admin' ? 'admin' : 'member', Number(b.sort_order) || 100);
    return { ok: true };
  });
  r.add('DELETE', '/api/admin/boards/:slug', async (ctx) => {
    await requireAdmin(ctx);
    const n = (await first(ctx.env, 'SELECT COUNT(*) AS n FROM posts WHERE board=?', ctx.params.slug)).n;
    if (n > 0) fail(400, `글이 ${n}개 남아 있습니다. 글을 먼저 옮기거나 지워 주세요.`, 'not_empty');
    await run(ctx.env, 'DELETE FROM boards WHERE slug=?', ctx.params.slug);
    return { ok: true };
  });
  r.add('GET', '/api/admin/posts', async (ctx) => {
    await requireAdmin(ctx);
    const board = clean(ctx.query.board, 20), q = clean(ctx.query.q, 50);
    const where = [], args = [];
    if (board) { where.push('p.board=?'); args.push(board); }
    if (q) { where.push('p.title LIKE ?'); args.push('%' + q + '%'); }
    return all(ctx.env, `SELECT p.id,p.board,b.name AS board_name,p.title,p.author_name,p.views,p.pinned,p.created_at FROM posts p JOIN boards b ON b.slug=p.board
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.created_at DESC LIMIT 300`, ...args);
  });
  r.add('PUT', '/api/admin/posts/:id', async (ctx) => {
    await requireAdmin(ctx);
    const b = await ctx.body();
    if (b.board && !(await first(ctx.env, 'SELECT slug FROM boards WHERE slug=?', b.board))) fail(400, '없는 게시판입니다.', 'bad_board');
    await run(ctx.env, 'UPDATE posts SET board=COALESCE(?,board), pinned=COALESCE(?,pinned) WHERE id=?', b.board || null, b.pinned === undefined ? null : (b.pinned ? 1 : 0), ctx.params.id);
    return { ok: true };
  });

  // ----- 소셜 로그인 -----
  const providers = {
    google: (env, state) => 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID, redirect_uri: SITE + '/api/auth/oauth/google/callback', response_type: 'code',
      scope: 'openid email profile', state, prompt: 'select_account' }),
    kakao: (env, state) => 'https://kauth.kakao.com/oauth/authorize?' + new URLSearchParams({
      client_id: env.KAKAO_CLIENT_ID, redirect_uri: SITE + '/api/auth/oauth/kakao/callback', response_type: 'code', state }),
  };
  r.add('GET', '/api/auth/oauth/:provider', async (ctx) => {
    const p = ctx.params.provider;
    if (!providers[p]) fail(404, '지원하지 않는 로그인입니다.', 'bad_provider');
    const state = uuid();
    await run(ctx.env, "DELETE FROM oauth_states WHERE created_at < datetime('now','-1 hour')");
    await run(ctx.env, 'INSERT INTO oauth_states (state,purpose,next) VALUES (?,?,?)', state, 'login', clean(ctx.query.next, 200) || '/');
    return redirect(providers[p](ctx.env, state));
  });
  r.add('GET', '/api/auth/oauth/:provider/callback', async (ctx) => {
    const p = ctx.params.provider;
    const back = (msg) => redirect(`${SITE}/login?err=${encodeURIComponent(msg)}`);
    const st = await first(ctx.env, 'SELECT * FROM oauth_states WHERE state=?', clean(ctx.query.state, 80));
    if (!st || !ctx.query.code) return back('로그인 요청이 만료되었습니다. 다시 시도해 주세요.');
    await run(ctx.env, 'DELETE FROM oauth_states WHERE state=?', st.state);
    try {
      let prof;
      if (p === 'google') {
        const t = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code: ctx.query.code, client_id: ctx.env.GOOGLE_CLIENT_ID, client_secret: ctx.env.GOOGLE_CLIENT_SECRET, redirect_uri: SITE + '/api/auth/oauth/google/callback', grant_type: 'authorization_code' }) })).json();
        if (!t.access_token) throw new Error('google token ' + JSON.stringify(t).slice(0, 200));
        if (st.purpose === 'calendar') {
          if (!t.refresh_token) return redirect(SITE + '/admin?gcal=norefresh');
          const me = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + t.access_token } })).json();
          await setSetting(ctx.env, 'gcal_refresh', t.refresh_token);
          await setSetting(ctx.env, 'gcal_email', me.email || '');
          gTok = { v: '', until: 0 };
          // 사이트에만 있던 일정을 구글로 올림
          const local = await all(ctx.env, 'SELECT * FROM events WHERE gcal_id IS NULL');
          for (const e of local) { try { const g = await gcal(ctx.env, '', { method: 'POST', body: JSON.stringify(toGoogle(e)) }); if (g?.id) await run(ctx.env, 'UPDATE events SET gcal_id=? WHERE id=?', g.id, e.id); } catch (er) { console.error(er.message); } }
          return redirect(SITE + '/admin?gcal=ok');
        }
        const me = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + t.access_token } })).json();
        prof = { id: me.sub, name: me.name, email: me.email, avatar: me.picture };
      } else if (p === 'kakao') {
        const body = { grant_type: 'authorization_code', client_id: ctx.env.KAKAO_CLIENT_ID, redirect_uri: SITE + '/api/auth/oauth/kakao/callback', code: ctx.query.code };
        if (ctx.env.KAKAO_CLIENT_SECRET) body.client_secret = ctx.env.KAKAO_CLIENT_SECRET;
        const t = await (await fetch('https://kauth.kakao.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams(body) })).json();
        if (!t.access_token) throw new Error('kakao token ' + JSON.stringify(t).slice(0, 200));
        const me = await (await fetch('https://kapi.kakao.com/v2/user/me', { headers: { Authorization: 'Bearer ' + t.access_token } })).json();
        const ka = me.kakao_account || {};
        prof = { id: String(me.id), name: ka.profile?.nickname || me.properties?.nickname, email: ka.email || null, avatar: ka.profile?.profile_image_url || null };
      } else return back('지원하지 않는 로그인입니다.');
      if (!prof?.id) return back('계정 정보를 받지 못했습니다.');
      let u = await first(ctx.env, 'SELECT * FROM users WHERE provider=? AND provider_id=?', p, prof.id);
      if (!u) {
        const id = uuid();
        await run(ctx.env, 'INSERT INTO users (id,account,email,name,provider,provider_id,avatar,status,role) VALUES (?,?,?,?,?,?,?,?,?)',
          id, `${p}_${prof.id}`.slice(0, 60), prof.email || null, clean(prof.name, 30) || null, p, prof.id, prof.avatar || null, 'pending', 'member');
        u = await first(ctx.env, 'SELECT * FROM users WHERE id=?', id);
      } else if (u.status === 'suspended') return back('이용이 중지된 계정입니다. 사무국에 문의해 주세요.');
      const s = await createSession(ctx.env, u.id, ctx.request.headers.get('User-Agent') || '');
      return redirect(`${SITE}/oauth#token=${encodeURIComponent(s.token)}&next=${encodeURIComponent(st.next || '/')}`);
    } catch (e) {
      console.error('oauth', p, e.message);
      return back('로그인 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.');
    }
  });

  // ----- 구글 캘린더 연결 -----
  r.add('GET', '/api/admin/gcal', async (ctx) => {
    await requireAdmin(ctx);
    return { connected: !!(await getSetting(ctx.env, 'gcal_refresh')), email: await getSetting(ctx.env, 'gcal_email'), calendar: await calId(ctx.env) };
  });
  r.add('POST', '/api/admin/gcal/start', async (ctx) => {
    await requireAdmin(ctx);
    const state = uuid();
    await run(ctx.env, 'INSERT INTO oauth_states (state,purpose,next) VALUES (?,?,?)', state, 'calendar', '/admin');
    return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: ctx.env.GOOGLE_CLIENT_ID, redirect_uri: SITE + '/api/auth/oauth/google/callback', response_type: 'code',
      scope: 'openid email https://www.googleapis.com/auth/calendar.events', access_type: 'offline', prompt: 'consent',
      login_hint: 'kwangjumdr@gmail.com', state }) };
  });
  r.add('POST', '/api/admin/gcal/disconnect', async (ctx) => {
    await requireAdmin(ctx);
    await run(ctx.env, "DELETE FROM settings WHERE k IN ('gcal_refresh','gcal_email')");
    gTok = { v: '', until: 0 };
    return { ok: true };
  });

  // ----- 일정 (구글 캘린더 연동 시 구글이 원본) -----
  r.add('GET', '/api/events', async (ctx) => {
    const from = clean(ctx.query.from, 10) || '2000-01-01', to = clean(ctx.query.to, 10) || '2999-12-31';
    return listEvents(ctx.env, from, to);
  });
  r.add('POST', '/api/events', async (ctx) => {
    const u = await requireAdmin(ctx);
    const b = await ctx.body();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.start_date || '') || !clean(b.title)) fail(400, '날짜와 제목을 입력해 주세요.', 'bad_event');
    const connected = !!(await gcalToken(ctx.env));
    if (connected) {
      if (String(b.id || '').startsWith('g_')) { await gcal(ctx.env, '/' + encodeURIComponent(b.id.slice(2)), { method: 'PATCH', body: JSON.stringify(toGoogle(b)) }); return { id: b.id }; }
      const g = await gcal(ctx.env, '', { method: 'POST', body: JSON.stringify(toGoogle(b)) });
      if (b.id) await run(ctx.env, 'DELETE FROM events WHERE id=?', b.id);
      return { id: 'g_' + g.id };
    }
    const id = b.id && !String(b.id).startsWith('g_') ? b.id : uuid();
    await run(ctx.env, `INSERT INTO events (id,title,start_date,end_date,time,place,memo,created_by) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,start_date=excluded.start_date,end_date=excluded.end_date,time=excluded.time,place=excluded.place,memo=excluded.memo`,
      id, clean(b.title), b.start_date, /^\d{4}-\d{2}-\d{2}$/.test(b.end_date || '') ? b.end_date : null, clean(b.time, 20) || null, clean(b.place, 100) || null, clean(b.memo, 1000) || null, u.id);
    return { id };
  });
  r.add('DELETE', '/api/events/:id', async (ctx) => {
    await requireAdmin(ctx);
    const id = ctx.params.id;
    if (id.startsWith('g_')) await gcal(ctx.env, '/' + encodeURIComponent(id.slice(2)), { method: 'DELETE' });
    else await run(ctx.env, 'DELETE FROM events WHERE id=?', id);
    return { ok: true };
  });
}
