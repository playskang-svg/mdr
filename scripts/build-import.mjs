// 큐브(mdr.quv.kr)에서 수집한 자료 → 이미지 내려받기·최적화 + D1 시드 SQL 생성
// 사용: node scripts/build-import.mjs   (결과: data/images/{orig,web}, data/seed.sql, data/upload-list.json)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const IMP = path.join(ROOT, 'import');
const OUT = path.join(ROOT, 'data');
const ORIG = path.join(OUT, 'images', 'orig');
const WEB = path.join(OUT, 'images', 'web');
fs.mkdirSync(ORIG, { recursive: true }); fs.mkdirSync(WEB, { recursive: true });
const FFMPEG = process.env.FFMPEG || 'C:/Users/sgk76/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const read = (f) => JSON.parse(fs.readFileSync(path.join(IMP, f), 'utf8'));

const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const uuid = () => crypto.randomUUID();
const isoFromTs = (ts) => new Date(ts * 1000).toISOString();

// ---------- 이미지 ----------
const imgMap = new Map(); // cdn url → {name, web, orig}
function nameFor(url) {
  const dec = decodeURIComponent(url.split('?')[0]);
  const base = dec.split('/').pop().replace(/[^A-Za-z0-9_.-]/g, '_');
  const hash = crypto.createHash('md5').update(dec).digest('hex').slice(0, 6);
  return `${hash}_${base}`;
}
function register(url) {
  url = url.trim().replace(/^http:/, 'https:');
  if (!/cdn\.quv\.kr/.test(url)) return null;
  if (!imgMap.has(url)) { const n = nameFor(url); imgMap.set(url, { name: n, orig: `legacy/orig/${n}`, web: `legacy/web/${n.replace(/\.\w+$/, '')}.jpg` }); }
  return imgMap.get(url);
}
async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return true;
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); return true; }
    catch (e) { if (i === 2) { console.warn('download fail', url, e.message); return false; } await new Promise((s) => setTimeout(s, 800)); }
  }
}
function optimize(src, dest, max = 1600) {
  if (fs.existsSync(dest)) return true;
  try {
    execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', src, '-vf', `scale='min(${max},iw)':-2:flags=lanczos`, '-q:v', '4', '-frames:v', '1', dest]);
    return true;
  } catch (e) { console.warn('ffmpeg fail', src); return false; }
}
const sizeOf = (f) => { try { const o = execFileSync(FFMPEG.replace('ffmpeg.exe', 'ffprobe.exe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim(); const [w, h] = o.split(',').map(Number); return { w, h }; } catch { return {}; } };

// ---------- 본문 정리 ----------
function cleanHtml(html) {
  let s = String(html || '');
  s = s.replace(/src="\s+/g, 'src="');
  s = s.replace(/<img[^>]*src="(https?:\/\/cdn\.quv\.kr[^"]+)"[^>]*>/gi, (m, u) => { const r = register(u); return r ? `<img src="/files/${r.web}" alt="">` : ''; });
  s = s.replace(/\sstyle="[^"]*"/gi, '').replace(/\sid="[^"]*"/gi, '').replace(/\sclass="[^"]*"/gi, '');
  s = s.replace(/<p>(&nbsp;|\s|<br\s*\/?>)*<\/p>/gi, '');
  s = s.replace(/<span>([\s\S]*?)<\/span>/gi, '$1');
  s = s.replace(/<(script|iframe|style)[\s\S]*?<\/\1>/gi, '');
  return s.trim();
}
const excerpt = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

// ---------- 회원 ----------
function pbkdf2Hash(pw, iter = 30000) {
  const salt = crypto.randomBytes(16);
  const h = crypto.pbkdf2Sync(pw, salt, iter, 32, 'sha256');
  return `pbkdf2$${iter}$${salt.toString('base64')}$${h.toString('base64')}`;
}

const sql = [];
const members = read('members.json');
const usedAcc = new Set();
const ownerPw = process.env.OWNER_PW || '';
for (const m of members.sort((a, b) => (a.m_state === '1' ? -1 : 1) - (b.m_state === '1' ? -1 : 1))) {
  const isOwner = m.uid === 1;
  let account = isOwner ? 'kwangjumdr' : String(m.m_account).trim();
  if (usedAcc.has(account)) account = `${account}_${m.uid}`;
  usedAcc.add(account);
  const stopped = /중지/.test(m.m_name || '');
  const name = isOwner ? '사무국' : stopped ? null : (m.m_name || null);
  const status = isOwner ? 'active' : m.m_state === '1' ? 'active' : 'suspended';
  const role = isOwner || /\|4826\|/.test(m.m_group_ids || '') ? 'admin' : 'member';
  const pw = isOwner && ownerPw ? ownerPw : account;
  const created = m.reg_date ? `${m.reg_date}T00:00:00.000Z` : '2024-05-21T00:00:00.000Z';
  sql.push(`INSERT INTO users (id,account,email,name,phone,password_hash,must_change_pw,role,status,event_alarm,legacy_uid,note,created_at,position) VALUES (${q(uuid())},${q(account)},${q(isOwner ? 'kwangjumdr@gmail.com' : m.m_email)},${q(name)},${q(m.m_cphone || m.m_phone || null)},${q(pbkdf2Hash(pw))},${isOwner && ownerPw ? 0 : 1},${q(role)},${q(status)},${m.m_event_alarm === '0' ? 0 : 1},${m.uid},${q(stopped ? m.m_name : null)},${q(created)},${q(isOwner ? '사무국' : null)});`);
}

// ---------- 게시글 ----------
const BID = { tAJVRd: 'notice', tPJIc0: 'gallery', tJlb2k: 'free', tLbkX3: 'archive', tkLXv6: 'board', tRNjyZ: 'event', tHTzed: 'monthly' };
const list = read('articles_list.json');
const full = new Map(read('articles_full.json').filter((a) => a.html).map((a) => [a.aid, a]));
const postFiles = [];
let missing = 0;
for (const a of list) {
  const f = full.get(a.aid);
  if (!f) missing++;
  const id = uuid();
  const body = f ? cleanHtml(f.html) : '<p>(기존 홈페이지에서 본문을 옮기는 중입니다.)</p>';
  const imgs = [...body.matchAll(/src="\/files\/(legacy\/web\/[^"]+)"/g)].map((m) => m[1]);
  const writer = a.writer || null;
  sql.push(`INSERT INTO posts (id,board,title,body,excerpt,cover,author_name,views,legacy_aid,created_at) VALUES (${q(id)},${q(BID[a.bid])},${q(a.title)},${q(body)},${q(excerpt(body))},${q(imgs[0] ? '/files/' + imgs[0] : null)},${q(writer)},${a.views || 0},${q(a.aid)},${q(isoFromTs(a.ts))});`);
  imgs.forEach((k, i) => postFiles.push({ post: id, key: k, i }));
  // 첨부파일 링크
  for (const at of f?.att || []) {
    const href = (at.match(/href="([^"]+)"/) || [])[1];
    if (href) console.log('attachment', a.title, href);
  }
  for (const cm of f?.cm || []) {
    const txt = cm.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (txt) sql.push(`INSERT INTO comments (id,post_id,author_name,body,created_at) VALUES (${q(uuid())},${q(id)},${q('회원')},${q(txt.slice(0, 2000))},${q(isoFromTs(a.ts))});`);
  }
}

// ---------- 언론보도 ----------
const newsPath = path.join(OUT, 'news.json');
const news = fs.existsSync(newsPath) ? JSON.parse(fs.readFileSync(newsPath, 'utf8')) : [];
const extraUploads = [];
for (const n of news) {
  const id = uuid();
  let cover = null;
  if (n.local) {
    const src = path.join(ROOT, 'public', n.local.replace(/^\//, ''));
    const dst = path.join(WEB, `press_${n.id}.jpg`);
    if (fs.existsSync(src) && optimize(src, dst, 1200)) { cover = `/files/press/${n.id}.jpg`; extraUploads.push({ file: dst, key: `press/${n.id}.jpg` }); }
  }
  const body = `<p>${n.summary || ''}</p>${n.body_excerpt ? `<blockquote>“${n.body_excerpt}”</blockquote>` : ''}${(n.people || []).length ? `<p><b>함께한 분</b> · ${n.people.join(', ')}</p>` : ''}${cover ? `<p><img src="${cover}" alt=""></p><p style="font-size:13px;color:#6b7280">사진 출처: ${n.press}</p>` : ''}${n.note ? `<p style="font-size:13px;color:#6b7280">${n.note}</p>` : ''}`;
  sql.push(`INSERT INTO posts (id,board,title,body,excerpt,cover,author_name,source_url,source_name,created_at) VALUES (${q(id)},'press',${q(n.title)},${q(body)},${q(excerpt(n.summary))},${q(cover)},${q(n.press)},${q(n.url || null)},${q(n.press)},${q(n.date + 'T09:00:00.000Z')});`);
}

// ---------- 무드리 소개 자료(원래 회원 로그인 페이지) → 회원전용 '클럽자료' 게시판 ----------
sql.push(`INSERT OR IGNORE INTO boards (slug,name,description,kind,read_level,write_level,sort_order) VALUES ('club','클럽자료','역대임원진·수상경력·20년사·클럽헌장 등 클럽 기록','list','member','admin',90);`);
const panes = fs.existsSync(path.join(IMP, 'about_panes.json')) ? read('about_panes.json') : {};
let order = 0;
for (const [label, items] of Object.entries(panes)) {
  const id = uuid();
  let html = '';
  for (const it of items) {
    if (it.t === 'img') { const r = register(it.v); if (r) { html += `<p><img src="/files/${r.web}" alt=""></p>`; postFiles.push({ post: id, key: r.web, i: order++ }); } }
    else if (!/^(to|of|Page|구분|수상명)$/.test(it.v)) html += /^제\s*\d+\s*(장|조)/.test(it.v) ? `<h3>${it.v}</h3>` : `<p>${it.v}</p>`;
  }
  if (!html) continue;
  const title = label === '무드리라이온스' ? '클럽명칭의 어원 · 헌장 승인서 · 축사 및 기념사' : label;
  const firstImg = (html.match(/src="([^"]+)"/) || [])[1] || null;
  sql.push(`INSERT INTO posts (id,board,title,body,excerpt,cover,author_name,created_at) VALUES (${q(id)},'club',${q(title)},${q(html)},${q(excerpt(html))},${q(firstImg)},'사무국','2024-05-21T00:00:0${order % 10}.000Z');`);
}

// ---------- 이미지 처리 ----------
const urls = [...imgMap.keys()];
console.log('images', urls.length, 'posts', list.length, 'missing bodies', missing);
let done = 0;
const uploads = [];
const queue = [...urls];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const u = queue.shift();
    const r = imgMap.get(u);
    const o = path.join(ORIG, r.name);
    const w = path.join(WEB, path.basename(r.web));
    if (await download(u, o)) {
      uploads.push({ file: o, key: r.orig });
      if (optimize(o, w)) uploads.push({ file: w, key: r.web });
    }
    if (++done % 20 === 0) console.log('img', done, '/', urls.length);
  }
}));
for (const pf of postFiles) {
  const w = path.join(WEB, path.basename(pf.key));
  const { w: W, h: H } = fs.existsSync(w) ? sizeOf(w) : {};
  const size = fs.existsSync(w) ? fs.statSync(w).size : null;
  sql.push(`INSERT INTO post_files (id,post_id,kind,key,name,size,mime,width,height,sort_order) VALUES (${q(uuid())},${q(pf.post)},'image',${q(pf.key)},${q(path.basename(pf.key))},${size ?? 'NULL'},'image/jpeg',${W || 'NULL'},${H || 'NULL'},${pf.i});`);
}
uploads.push(...extraUploads);
fs.writeFileSync(path.join(OUT, 'seed.sql'), sql.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'upload-list.json'), JSON.stringify(uploads, null, 1));
fs.writeFileSync(path.join(OUT, 'image-map.json'), JSON.stringify(Object.fromEntries(imgMap), null, 1));
console.log('seed lines', sql.length, 'uploads', uploads.length);
