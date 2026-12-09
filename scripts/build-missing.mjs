// 2차 이관: 1차 때 못 가져온 글 본문(64건) + 첨부파일 → data/update-missing.sql, data/upload-missing.json
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const IMP = path.join(ROOT, 'import'), OUT = path.join(ROOT, 'data');
const ORIG = path.join(OUT, 'images', 'orig'), WEB = path.join(OUT, 'images', 'web'), FILES = path.join(OUT, 'files');
fs.mkdirSync(FILES, { recursive: true });
const FFMPEG = 'C:/Users/sgk76/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const uuid = () => crypto.randomUUID();

const imgMap = new Map();
const nameFor = (url) => { const dec = decodeURIComponent(url.split('?')[0]); return `${crypto.createHash('md5').update(dec).digest('hex').slice(0, 6)}_${dec.split('/').pop().replace(/[^A-Za-z0-9_.-]/g, '_')}`; };
function register(url) {
  url = url.trim().replace(/^http:/, 'https:');
  if (!/cdn\.quv\.kr/.test(url)) return null;
  if (!imgMap.has(url)) { const n = nameFor(url); imgMap.set(url, { name: n, orig: `legacy/orig/${n}`, web: `legacy/web/${n.replace(/\.\w+$/, '')}.jpg` }); }
  return imgMap.get(url);
}
function cleanHtml(html) {
  let s = String(html || '');
  s = s.replace(/src="\s+/g, 'src="');
  s = s.replace(/<img[^>]*src="(https?:\/\/cdn\.quv\.kr[^"]+)"[^>]*>/gi, (m, u) => { const r = register(u); return r ? `<img src="/files/${r.web}" alt="">` : ''; });
  s = s.replace(/\sstyle="[^"]*"/gi, '').replace(/\sid="[^"]*"/gi, '').replace(/\sclass="[^"]*"/gi, '');
  s = s.replace(/<p>(&nbsp;|\s|<br\s*\/?>)*<\/p>/gi, '').replace(/<span>([\s\S]*?)<\/span>/gi, '$1');
  s = s.replace(/<(script|iframe|style)[\s\S]*?<\/\1>/gi, '');
  return s.trim();
}
const excerpt = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) return true;
  for (let i = 0; i < 3; i++) { try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer())); return true; } catch (e) { if (i === 2) { console.warn('fail', url, e.message); return false; } } }
}
const optimize = (src, dest) => { if (fs.existsSync(dest)) return true; try { execFileSync(FFMPEG, ['-v', 'error', '-y', '-i', src, '-vf', "scale='min(1600,iw)':-2:flags=lanczos", '-q:v', '4', '-frames:v', '1', dest]); return true; } catch { return false; } };

const miss = JSON.parse(fs.readFileSync(path.join(IMP, 'articles_missing.json'), 'utf8'));
const sql = [], uploads = [], postImgs = [];
for (const g of miss) {
  const a = g.art; if (!a?.content) continue;
  const body = cleanHtml(a.content);
  const imgs = [...body.matchAll(/src="\/files\/(legacy\/web\/[^"]+)"/g)].map((m) => m[1]);
  sql.push(`UPDATE posts SET body=${q(body)}, excerpt=${q(excerpt(body))}, cover=${q(imgs[0] ? '/files/' + imgs[0] : null)}, author_name=COALESCE(${q(a.writer || null)}, author_name) WHERE legacy_aid=${q(g.aid)};`);
  postImgs.push({ aid: g.aid, imgs });
  for (const c of Array.isArray(g.cm) ? g.cm : []) {
    const txt = String(c.content || c.comment || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (txt) sql.push(`INSERT INTO comments (id,post_id,author_name,body,created_at) SELECT ${q(uuid())}, id, ${q(c.writer || '회원')}, ${q(txt.slice(0, 2000))}, created_at FROM posts WHERE legacy_aid=${q(g.aid)};`);
  }
  let i = 100;
  for (const f of Array.isArray(g.fl) ? g.fl : []) {
    const ext = (f.file_name.match(/\.\w+$/) || [''])[0].toLowerCase();
    const key = `legacy/file/${f.file_id}${ext}`;
    const dest = path.join(FILES, f.file_id + ext);
    if (await download(f.file_path, dest)) {
      uploads.push({ file: dest, key, type: 'application/octet-stream' });
      sql.push(`INSERT INTO post_files (id,post_id,kind,key,name,size,mime,sort_order) SELECT ${q(uuid())}, id, 'file', ${q(key)}, ${q(f.file_name)}, ${Number(f.file_size) || 'NULL'}, 'application/octet-stream', ${i++} FROM posts WHERE legacy_aid=${q(g.aid)};`);
    }
  }
}
const urls = [...imgMap.keys()];
console.log('posts', postImgs.length, 'images', urls.length, 'files', uploads.length);
const queue = [...urls];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const u = queue.shift(); const r = imgMap.get(u);
    const o = path.join(ORIG, r.name), w = path.join(WEB, path.basename(r.web));
    if (await download(u, o)) { uploads.push({ file: o, key: r.orig, type: 'image/jpeg' }); if (optimize(o, w)) uploads.push({ file: w, key: r.web, type: 'image/jpeg' }); }
  }
}));
for (const p of postImgs) p.imgs.forEach((k, i) => {
  const w = path.join(WEB, path.basename(k));
  if (fs.existsSync(w)) sql.push(`INSERT INTO post_files (id,post_id,kind,key,name,size,mime,sort_order) SELECT ${q(uuid())}, id, 'image', ${q(k)}, ${q(path.basename(k))}, ${fs.statSync(w).size}, 'image/jpeg', ${i} FROM posts WHERE legacy_aid=${q(p.aid)};`);
});
fs.writeFileSync(path.join(OUT, 'update-missing.sql'), sql.join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'upload-missing.json'), JSON.stringify(uploads, null, 1));
console.log('sql', sql.length, 'uploads', uploads.length);
