// /api/* 진입점 (재경 그룹웨어 router 방식)
import { createRouter } from './router.js';
import { json, fail, HttpError } from './http.js';
import { all, first, run, uuid, nowIso } from './db.js';
import {
  hashPassword, verifyPassword, createSession, destroySession, bearer,
  currentUser, requireUser, requireMember, requireAdmin, isMember, isAdmin,
} from './auth.js';

import { addExtraRoutes, listEvents } from './extra.js';
const r = createRouter();
addExtraRoutes(r); // 먼저 등록된 경로가 우선
const clean = (s, n = 200) => String(s ?? '').trim().slice(0, n);

// ---------- HTML 정제 (게시글 본문) ----------
export function sanitizeHtml(html) {
  let s = String(html || '');
  s = s.replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  s = s.replace(/<\s*(script|style|iframe|object|embed|form|input|button|textarea|select|link|meta)[^>]*\/?>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  s = s.replace(/(href|src)\s*=\s*("|')\s*javascript:[^"']*\2/gi, '$1="#"');
  return s;
}
const excerptOf = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
const firstImg = (html) => (String(html || '').match(/<img[^>]+src="([^"]+)"/i) || [])[1] || null;

const publicUser = (u) => u && ({ id: u.id, account: u.account, name: u.name, role: u.role, status: u.status, position: u.position, must_change_pw: !!u.must_change_pw });

async function audit(env, actor, action, target, meta = {}) {
  await run(env, 'INSERT INTO audit_logs (id,actor_id,action,target,meta) VALUES (?,?,?,?,?)', uuid(), actor, action, target, JSON.stringify(meta));
}

// ---------- 인증 ----------
r.add('POST', '/api/auth/login', async (ctx) => {
  const b = await ctx.body();
  const account = clean(b.account, 80);
  const u = await first(ctx.env, 'SELECT * FROM users WHERE account=? OR (email IS NOT NULL AND email=?) ORDER BY status=\'active\' DESC LIMIT 1', account, account);
  if (!u || !(await verifyPassword(ctx.env, String(b.password || ''), u.password_hash))) fail(401, '아이디 또는 비밀번호가 맞지 않습니다.', 'bad_login');
  if (u.status === 'suspended') fail(403, '이용이 중지된 계정입니다. 사무국에 문의해 주세요.', 'suspended');
  const s = await createSession(ctx.env, u.id, ctx.request.headers.get('User-Agent') || '');
  return { ...s, user: publicUser(u) };
});
r.add('POST', '/api/auth/logout', async (ctx) => { await destroySession(ctx.env, bearer(ctx.request)); return { ok: true }; });
r.add('GET', '/api/auth/me', async (ctx) => ({ user: publicUser(await currentUser(ctx)) }));
r.add('POST', '/api/auth/signup', async (ctx) => {
  const b = await ctx.body();
  const account = clean(b.account, 40), name = clean(b.name, 30), phone = clean(b.phone, 30);
  if (!/^[A-Za-z0-9_.@-]{3,40}$/.test(account)) fail(400, '아이디는 영문·숫자 3자 이상으로 입력해 주세요.', 'bad_account');
  if (!name) fail(400, '이름을 입력해 주세요.', 'bad_name');
  if (String(b.password || '').length < 6) fail(400, '비밀번호는 6자 이상이어야 합니다.', 'weak_pw');
  if (await first(ctx.env, 'SELECT id FROM users WHERE account=?', account)) fail(409, '이미 쓰는 아이디입니다.', 'dup');
  const id = uuid();
  await run(ctx.env, 'INSERT INTO users (id,account,email,name,phone,password_hash,status,role) VALUES (?,?,?,?,?,?,?,?)',
    id, account, clean(b.email, 120) || null, name, phone || null, await hashPassword(ctx.env, String(b.password)), 'pending', 'member');
  return { ok: true, message: '가입 신청이 접수되었습니다. 관리자 승인 후 회원 메뉴를 이용할 수 있습니다.' };
});
r.add('POST', '/api/auth/password', async (ctx) => {
  const me = await requireUser(ctx);
  const b = await ctx.body();
  const u = await first(ctx.env, 'SELECT password_hash FROM users WHERE id=?', me.id);
  if (!(await verifyPassword(ctx.env, String(b.current || ''), u.password_hash))) fail(400, '현재 비밀번호가 맞지 않습니다.', 'bad_pw');
  if (String(b.next || '').length < 6) fail(400, '새 비밀번호는 6자 이상이어야 합니다.', 'weak_pw');
  await run(ctx.env, 'UPDATE users SET password_hash=?, must_change_pw=0 WHERE id=?', await hashPassword(ctx.env, String(b.next)), me.id);
  return { ok: true };
});
r.add('POST', '/api/auth/profile', async (ctx) => {
  const me = await requireUser(ctx);
  const b = await ctx.body();
  await run(ctx.env, 'UPDATE users SET name=?, phone=?, email=?, address=?, event_alarm=? WHERE id=?',
    clean(b.name, 30) || me.name, clean(b.phone, 30) || null, clean(b.email, 120) || null, clean(b.address, 200) || null, b.event_alarm ? 1 : 0, me.id);
  return { ok: true };
});
r.add('GET', '/api/auth/profile', async (ctx) => {
  const me = await requireUser(ctx);
  return first(ctx.env, 'SELECT account,name,phone,email,address,position,event_alarm,created_at FROM users WHERE id=?', me.id);
});

// ---------- 게시판 ----------
// 회원별 권한(board_perms)이 있으면 그것이 우선, 없으면 게시판 기본 설정
async function permsOf(env, u) {
  if (!u) return {};
  const rows = await all(env, 'SELECT board, level FROM board_perms WHERE user_id=?', u.id);
  return Object.fromEntries(rows.map((x) => [x.board, x.level]));
}
export function access(b, u, perms = {}) {
  if (isAdmin(u)) return { read: true, write: true };
  const lv = perms[b.slug];
  const mem = isMember(u);
  if (lv === 'none') return { read: false, write: false };
  if (lv === 'read') return { read: true, write: false };
  if (lv === 'write') return { read: true, write: mem };
  return { read: b.read_level === 'public' || mem, write: mem && b.write_level === 'member' };
}
async function boardFor(ctx, slug, mode = 'read') {
  const b = await first(ctx.env, 'SELECT * FROM boards WHERE slug=?', slug);
  if (!b) fail(404, '없는 게시판입니다.', 'no_board');
  const u = await currentUser(ctx);
  const ac = access(b, u, await permsOf(ctx.env, u));
  if (mode === 'read' && !ac.read) fail(u ? 403 : 401, u ? '이 게시판을 볼 권한이 없습니다. 사무국에 문의해 주세요.' : '회원 전용 게시판입니다. 로그인해 주세요.', 'member_only');
  if (mode === 'write' && !ac.write) fail(u ? 403 : 401, u ? '이 게시판에 글을 쓸 권한이 없습니다.' : '로그인 후 글을 쓸 수 있습니다.', 'no_write');
  return { b: { ...b, can_write: ac.write }, u };
}
r.add('GET', '/api/boards', async (ctx) => {
  const u = await currentUser(ctx);
  const perms = await permsOf(ctx.env, u);
  const rows = await all(ctx.env, `SELECT b.*, (SELECT COUNT(*) FROM posts p WHERE p.board=b.slug) AS count FROM boards b ORDER BY sort_order`);
  return rows.map((b) => { const ac = access(b, u, perms); return { ...b, locked: !ac.read, can_write: ac.write }; });
});
r.add('GET', '/api/admin/users/:id/perms', async (ctx) => {
  await requireAdmin(ctx);
  return all(ctx.env, 'SELECT board, level FROM board_perms WHERE user_id=?', ctx.params.id);
});
r.add('PUT', '/api/admin/users/:id/perms', async (ctx) => {
  await requireAdmin(ctx);
  const b = await ctx.body();
  await run(ctx.env, 'DELETE FROM board_perms WHERE user_id=?', ctx.params.id);
  for (const [board, level] of Object.entries(b.perms || {})) {
    if (['none', 'read', 'write'].includes(level)) await run(ctx.env, 'INSERT INTO board_perms (user_id,board,level) VALUES (?,?,?)', ctx.params.id, clean(board, 20), level);
  }
  return { ok: true };
});r.add('GET', '/api/boards/:slug/posts', async (ctx) => {
  const { b } = await boardFor(ctx, ctx.params.slug);
  const page = Math.max(1, Number(ctx.query.page) || 1);
  const size = Math.min(48, Number(ctx.query.size) || (b.kind === 'list' ? 15 : 12));
  const q = clean(ctx.query.q, 50);
  const where = q ? 'AND (title LIKE ? OR excerpt LIKE ?)' : '';
  const args = q ? [b.slug, `%${q}%`, `%${q}%`] : [b.slug];
  const total = (await first(ctx.env, `SELECT COUNT(*) n FROM posts WHERE board=? ${where}`, ...args)).n;
  const items = await all(ctx.env, `SELECT id,title,excerpt,cover,author_name,pinned,views,created_at,source_name,source_url,
     (SELECT COUNT(*) FROM comments c WHERE c.post_id=posts.id) AS comments,
     (SELECT COUNT(*) FROM post_files f WHERE f.post_id=posts.id AND f.kind='image') AS images
     FROM posts WHERE board=? ${where} ORDER BY pinned DESC, created_at DESC LIMIT ? OFFSET ?`, ...args, size, (page - 1) * size);
  return { board: b, total, page, size, items };
});
r.add('GET', '/api/posts/:id', async (ctx) => {
  const p = await first(ctx.env, 'SELECT * FROM posts WHERE id=?', ctx.params.id);
  if (!p) fail(404, '글을 찾을 수 없습니다.', 'no_post');
  const { b, u } = await boardFor(ctx, p.board);
  ctx.execCtx?.waitUntil?.(run(ctx.env, 'UPDATE posts SET views=views+1 WHERE id=?', p.id));
  const files = await all(ctx.env, 'SELECT id,kind,key,name,size,mime,width,height FROM post_files WHERE post_id=? ORDER BY sort_order', p.id);
  const comments = await all(ctx.env, 'SELECT id,author_id,author_name,body,created_at FROM comments WHERE post_id=? ORDER BY created_at', p.id);
  const near = await all(ctx.env, `SELECT id,title,'prev' AS dir FROM (SELECT id,title FROM posts WHERE board=? AND created_at<? ORDER BY created_at DESC LIMIT 1)
     UNION ALL SELECT id,title,'next' FROM (SELECT id,title FROM posts WHERE board=? AND created_at>? ORDER BY created_at ASC LIMIT 1)`, p.board, p.created_at, p.board, p.created_at);
  return { post: p, board: b, files, comments, near, can_edit: !!u && (isAdmin(u) || u.id === p.author_id) };
});
r.add('POST', '/api/boards/:slug/posts', async (ctx) => {
  const { b, u } = await boardFor(ctx, ctx.params.slug, 'write');
  const body = await ctx.body();
  const title = clean(body.title, 200);
  if (!title) fail(400, '제목을 입력해 주세요.', 'no_title');
  const html = sanitizeHtml(body.body).slice(0, 200000);
  const id = uuid();
  const files = Array.isArray(body.files) ? body.files : [];
  const cover = files.find((f) => f.kind === 'image')?.url || firstImg(html);
  await run(ctx.env, `INSERT INTO posts (id,board,title,body,excerpt,cover,author_id,author_name,pinned,source_url,source_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id, b.slug, title, html, excerptOf(html), cover, u.id, u.name || u.account, isAdmin(u) && body.pinned ? 1 : 0, clean(body.source_url, 500) || null, clean(body.source_name, 60) || null);
  let i = 0;
  for (const f of files) await run(ctx.env, 'UPDATE post_files SET post_id=?, sort_order=? WHERE id=? AND post_id IS NULL', id, i++, f.id);
  return { id };
});
r.add('PUT', '/api/posts/:id', async (ctx) => {
  const u = await requireMember(ctx);
  const p = await first(ctx.env, 'SELECT * FROM posts WHERE id=?', ctx.params.id);
  if (!p) fail(404, '글을 찾을 수 없습니다.', 'no_post');
  if (!(isAdmin(u) || u.id === p.author_id)) fail(403, '본인 글만 고칠 수 있습니다.', 'forbidden');
  const body = await ctx.body();
  const html = sanitizeHtml(body.body).slice(0, 200000);
  const files = Array.isArray(body.files) ? body.files : [];
  let i = 0;
  for (const f of files) await run(ctx.env, 'UPDATE post_files SET post_id=?, sort_order=? WHERE id=? AND (post_id IS NULL OR post_id=?)', p.id, i++, f.id, p.id);
  const firstFile = await first(ctx.env, "SELECT key FROM post_files WHERE post_id=? AND kind='image' ORDER BY sort_order LIMIT 1", p.id);
  await run(ctx.env, 'UPDATE posts SET title=?, body=?, excerpt=?, cover=?, pinned=?, source_url=?, source_name=?, updated_at=? WHERE id=?',
    clean(body.title, 200) || p.title, html, excerptOf(html), firstFile ? `/files/${firstFile.key}` : firstImg(html),
    isAdmin(u) ? (body.pinned ? 1 : 0) : p.pinned, clean(body.source_url, 500) || null, clean(body.source_name, 60) || null, nowIso(), p.id);
  return { id: p.id };
});
r.add('DELETE', '/api/posts/:id', async (ctx) => {
  const u = await requireMember(ctx);
  const p = await first(ctx.env, 'SELECT * FROM posts WHERE id=?', ctx.params.id);
  if (!p) fail(404, '글을 찾을 수 없습니다.', 'no_post');
  if (!(isAdmin(u) || u.id === p.author_id)) fail(403, '본인 글만 지울 수 있습니다.', 'forbidden');
  await run(ctx.env, 'DELETE FROM comments WHERE post_id=?', p.id);
  await run(ctx.env, 'DELETE FROM post_files WHERE post_id=?', p.id);
  await run(ctx.env, 'DELETE FROM posts WHERE id=?', p.id);
  await audit(ctx.env, u.id, 'post.delete', p.id, { title: p.title, board: p.board });
  return { ok: true };
});
r.add('POST', '/api/posts/:id/comments', async (ctx) => {
  const u = await requireMember(ctx);
  const p = await first(ctx.env, 'SELECT id,board FROM posts WHERE id=?', ctx.params.id);
  if (!p) fail(404, '글을 찾을 수 없습니다.', 'no_post');
  const body = clean((await ctx.body()).body, 2000);
  if (!body) fail(400, '내용을 입력해 주세요.', 'empty');
  await run(ctx.env, 'INSERT INTO comments (id,post_id,author_id,author_name,body) VALUES (?,?,?,?,?)', uuid(), p.id, u.id, u.name || u.account, body);
  return { ok: true };
});
r.add('DELETE', '/api/comments/:id', async (ctx) => {
  const u = await requireMember(ctx);
  const c = await first(ctx.env, 'SELECT * FROM comments WHERE id=?', ctx.params.id);
  if (!c) fail(404, '댓글이 없습니다.', 'no_comment');
  if (!(isAdmin(u) || u.id === c.author_id)) fail(403, '본인 댓글만 지울 수 있습니다.', 'forbidden');
  await run(ctx.env, 'DELETE FROM comments WHERE id=?', c.id);
  return { ok: true };
});

// ---------- 파일 업로드 (R2) ----------
r.add('POST', '/api/upload', async (ctx) => {
  const u = await requireMember(ctx);
  const form = await ctx.request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') fail(400, '파일이 없습니다.', 'no_file');
  if (file.size > 30 * 1024 * 1024) fail(413, '파일은 30MB 이하만 올릴 수 있습니다.', 'too_big');
  const isImg = /^image\//.test(file.type);
  const ext = (file.name.match(/\.[A-Za-z0-9]{1,6}$/) || [''])[0].toLowerCase();
  const d = new Date();
  const key = `${isImg ? 'img' : 'doc'}/${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${uuid()}${ext}`;
  await ctx.env.FILES.put(key, file.stream(), { httpMetadata: { contentType: file.type || 'application/octet-stream' } });
  const id = uuid();
  await run(ctx.env, 'INSERT INTO post_files (id,kind,key,name,size,mime,width,height) VALUES (?,?,?,?,?,?,?,?)',
    id, isImg ? 'image' : 'file', key, clean(file.name, 200), file.size, file.type, Number(form.get('width')) || null, Number(form.get('height')) || null);
  return { id, kind: isImg ? 'image' : 'file', key, url: `/files/${key}`, name: file.name, size: file.size };
});

// ---------- 일정 ----------
r.add('GET', '/api/events', async (ctx) => {
  const from = clean(ctx.query.from, 10) || '1900-01-01', to = clean(ctx.query.to, 10) || '2999-12-31';
  return all(ctx.env, 'SELECT * FROM events WHERE start_date<=? AND COALESCE(end_date,start_date)>=? ORDER BY start_date, time', to, from);
});
r.add('POST', '/api/events', async (ctx) => {
  const u = await requireAdmin(ctx);
  const b = await ctx.body();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.start_date || '') || !clean(b.title)) fail(400, '날짜와 제목을 입력해 주세요.', 'bad_event');
  const id = b.id || uuid();
  await run(ctx.env, `INSERT INTO events (id,title,start_date,end_date,time,place,memo,created_by) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET title=excluded.title,start_date=excluded.start_date,end_date=excluded.end_date,time=excluded.time,place=excluded.place,memo=excluded.memo`,
    id, clean(b.title), b.start_date, /^\d{4}-\d{2}-\d{2}$/.test(b.end_date || '') ? b.end_date : null, clean(b.time, 20) || null, clean(b.place, 100) || null, clean(b.memo, 1000) || null, u.id);
  return { id };
});
r.add('DELETE', '/api/events/:id', async (ctx) => { await requireAdmin(ctx); await run(ctx.env, 'DELETE FROM events WHERE id=?', ctx.params.id); return { ok: true }; });

// ---------- 회원 명부 (회원 전용) ----------
r.add('GET', '/api/members', async (ctx) => {
  await requireMember(ctx);
  return all(ctx.env, "SELECT name,position,phone FROM users WHERE status='active' AND name IS NOT NULL AND name<>'' AND account NOT IN ('__admin','admin') ORDER BY CASE WHEN position IS NULL OR position='' THEN 1 ELSE 0 END, name");
});

// ---------- 관리자 ----------
r.add('GET', '/api/admin/users', async (ctx) => {
  await requireAdmin(ctx);
  return all(ctx.env, 'SELECT id,account,email,name,phone,position,role,status,must_change_pw,legacy_uid,note,provider,avatar,created_at,last_sign_in_at FROM users WHERE account<>\'__admin\' ORDER BY CASE status WHEN \'pending\' THEN 0 WHEN \'active\' THEN 1 ELSE 2 END, created_at DESC');
});
r.add('PUT', '/api/admin/users/:id', async (ctx) => {
  const me = await requireAdmin(ctx);
  const b = await ctx.body();
  const u = await first(ctx.env, 'SELECT * FROM users WHERE id=?', ctx.params.id);
  if (!u) fail(404, '회원이 없습니다.', 'no_user');
  const role = ['admin', 'member'].includes(b.role) ? b.role : u.role;
  const status = ['pending', 'active', 'suspended'].includes(b.status) ? b.status : u.status;
  if (u.id === me.id && (role !== 'admin' || status !== 'active')) fail(400, '본인 관리자 권한은 내릴 수 없습니다.', 'self');
  await run(ctx.env, 'UPDATE users SET name=?, phone=?, email=?, position=?, role=?, status=?, note=? WHERE id=?',
    b.name !== undefined ? clean(b.name, 30) : u.name, b.phone !== undefined ? clean(b.phone, 30) : u.phone,
    b.email !== undefined ? clean(b.email, 120) : u.email, b.position !== undefined ? clean(b.position, 30) : u.position,
    role, status, b.note !== undefined ? clean(b.note, 300) : u.note, u.id);
  if (b.account && b.account !== u.account) {
    const acc = clean(b.account, 40);
    if (!/^[A-Za-z0-9_.@-]{3,40}$/.test(acc)) fail(400, '아이디는 영문·숫자 3자 이상으로 입력해 주세요.', 'bad_account');
    if (await first(ctx.env, 'SELECT id FROM users WHERE account=? AND id<>?', acc, u.id)) fail(409, '이미 쓰는 아이디입니다.', 'dup');
    await run(ctx.env, 'UPDATE users SET account=? WHERE id=?', acc, u.id);
  }
  if (b.password) {
    if (String(b.password).length < 4) fail(400, '비밀번호는 4자 이상으로 정해 주세요.', 'weak_pw');
    await run(ctx.env, 'UPDATE users SET password_hash=?, must_change_pw=0 WHERE id=?', await hashPassword(ctx.env, String(b.password)), u.id);
  }
  if (b.reset_password) {
    await run(ctx.env, 'UPDATE users SET password_hash=?, must_change_pw=1 WHERE id=?', await hashPassword(ctx.env, u.account), u.id);
  }
  if (status === 'suspended') await run(ctx.env, 'DELETE FROM sessions WHERE user_id=?', u.id);
  await audit(ctx.env, me.id, 'user.update', u.id, { role, status, reset: !!b.reset_password });
  return { ok: true };
});
r.add('PUT', '/api/admin/boards/:slug', async (ctx) => {
  await requireAdmin(ctx);
  const b = await ctx.body();
  await run(ctx.env, 'UPDATE boards SET name=COALESCE(?,name), description=COALESCE(?,description), read_level=COALESCE(?,read_level), write_level=COALESCE(?,write_level), kind=COALESCE(?,kind), sort_order=COALESCE(?,sort_order) WHERE slug=?',
    b.name || null, b.description ?? null, ['public', 'member'].includes(b.read_level) ? b.read_level : null, ['member', 'admin'].includes(b.write_level) ? b.write_level : null, ['list', 'gallery', 'news'].includes(b.kind) ? b.kind : null, Number.isFinite(Number(b.sort_order)) && b.sort_order !== '' && b.sort_order !== undefined ? Number(b.sort_order) : null, ctx.params.slug);
  return { ok: true };
});

// ---------- 데이터 이관용 (IMPORT_KEY 비밀값이 있을 때만 동작) ----------
r.add('PUT', '/api/_import/file', async (ctx) => {
  const k = ctx.env.IMPORT_KEY;
  if (!k || ctx.request.headers.get('X-Import-Key') !== k) fail(404, '없는 경로입니다.', 'not_found');
  const key = clean(ctx.query.key, 300);
  if (!key || key.includes('..')) fail(400, 'bad key', 'bad');
  await ctx.env.FILES.put(key, ctx.request.body, { httpMetadata: { contentType: ctx.request.headers.get('Content-Type') || 'application/octet-stream' } });
  return { key };
});

// ---------- 홈 요약 ----------
r.add('GET', '/api/home', async (ctx) => {
  const today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const [latest, notice, gallery, press, events, stats] = await Promise.all([
    all(ctx.env, `SELECT p.id,p.title,p.excerpt,p.cover,p.created_at,p.board,p.pinned,p.source_name,b.name AS board_name FROM posts p JOIN boards b ON b.slug=p.board
       WHERE b.read_level='public' ORDER BY p.created_at DESC LIMIT 16`),
    all(ctx.env, "SELECT id,title,created_at,pinned FROM posts WHERE board='notice' ORDER BY pinned DESC, created_at DESC LIMIT 8"),
    all(ctx.env, "SELECT id,title,cover,created_at,board FROM posts WHERE board IN ('gallery','event') AND cover IS NOT NULL ORDER BY created_at DESC LIMIT 12"),
    all(ctx.env, "SELECT id,title,excerpt,cover,source_name,source_url,created_at FROM posts WHERE board='press' ORDER BY created_at DESC LIMIT 6"),
    listEvents(ctx.env, today, new Date(Date.now() + 9 * 36e5 + 400 * 864e5).toISOString().slice(0, 10)).then((x) => x.slice(0, 6)),
    first(ctx.env, "SELECT (SELECT COUNT(*) FROM users WHERE status='active' AND name IS NOT NULL AND name<>'' AND account<>'__admin') AS members, (SELECT COUNT(*) FROM posts WHERE board IN ('gallery','event')) AS activities, (SELECT COUNT(*) FROM post_files WHERE kind='image') AS photos"),
  ]);
  return { latest, notice, gallery, press, events, stats };
});

export async function handleApi(request, env, execCtx) {
  const url = new URL(request.url);
  const found = r.match(request.method, url.pathname);
  if (!found) return json({ error: { message: '없는 경로입니다.', code: 'not_found' } }, 404);
  let parsed;
  const ctx = {
    request, env, execCtx, url, params: found.params, query: Object.fromEntries(url.searchParams),
    async body() { if (parsed === undefined) { try { parsed = await request.json(); } catch { parsed = {}; } } return parsed ?? {}; },
  };
  try {
    const res = await found.handler(ctx);
    return res instanceof Response ? res : json({ data: res ?? null });
  } catch (e) {
    if (e instanceof HttpError) return json({ error: { message: e.message, code: e.code } }, e.status);
    console.error('api error', e?.stack || e);
    return json({ error: { message: '서버 오류가 발생했습니다.', code: 'internal' } }, 500);
  }
}
