// 역대 회장단·임원(연도별)과 연도별 앨범(회장 이·취임식) 이관
// 옛 사이트 '무드리소개 > 역대임원진 / 20년사' 스캔 이미지를 연도 단위로 잘라 정리 → public/media/history/*.jpg + public/data/history.json
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FF = 'C:/Users/sgk76/AppData/Local/Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe/ffmpeg-9.0.2-full_build/bin/ffmpeg.exe';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const ORIG = path.join(ROOT, 'data/images/orig');
const OUT = path.join(ROOT, 'public/media/history');
fs.mkdirSync(OUT, { recursive: true });
const all = fs.readdirSync(ORIG);
const src = (id) => path.join(ORIG, all.find((f) => f.includes(id)));

function dims(file) {
  const s = execFileSync(FF, ['-hide_banner', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] }).toString();
  return s;
}
function gray(file) {
  let info = '';
  try { execFileSync(FF, ['-hide_banner', '-i', file]); } catch (e) { info = e.stderr.toString(); }
  const m = info.match(/, (\d{2,5})x(\d{2,5})/); const w = +m[1], h = +m[2];
  const buf = execFileSync(FF, ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 28 });
  return { w, h, buf };
}
// 행별 잉크량(어두운 픽셀 수)
function rowInk({ w, h, buf }, x0 = 0, x1 = w) { const r = new Array(h).fill(0); for (let y = 0; y < h; y++) { let c = 0; for (let x = x0; x < x1; x++) if (buf[y * w + x] < 200) c++; r[y] = c; } return r; }
function colInk({ w, h, buf }, y0, y1) { const r = new Array(w).fill(0); for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) if (buf[y * w + x] < 200) r[x]++; return r; }
// 빈 구간(잉크 ≤ tol) 목록
function gaps(ink, tol) { const g = []; let s = -1; ink.forEach((v, i) => { if (v <= tol) { if (s < 0) s = i; } else if (s >= 0) { g.push([s, i]); s = -1; } }); if (s >= 0) g.push([s, ink.length]); return g; }
// 내용 범위(여백 제거)
function bounds(ink, tol) { let a = 0, b = ink.length; while (a < b && ink[a] <= tol) a++; while (b > a && ink[b - 1] <= tol) b--; return [a, b]; }

// 이미지를 n개 세로 구간으로 나눔: 가장 긴 빈 구간 n-1개를 경계로
function splitV(file, n, { skipTop = 0, cuts: fixed } = {}) {
  const g = gray(file); const ink = rowInk(g); const tol = Math.max(2, g.w * 0.004);
  const [top, bot] = bounds(ink.map((v, i) => (i < skipTop ? 0 : v)), tol);
  let cuts = gaps(ink.slice(top, bot), tol).map(([a, b]) => [a + top, b + top]).filter(([a, b]) => b - a > 8);
  cuts.sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
  // 너무 위/아래에 붙은 빈칸은 제외(각 구간 최소 15%)
  const minH = (bot - top) * 0.15; const chosen = [];
  for (const c of cuts) { const mid = (c[0] + c[1]) / 2; if (mid - top < minH || bot - mid < minH) continue; if (chosen.some((o) => Math.abs((o[0] + o[1]) / 2 - mid) < minH)) continue; chosen.push(c); if (chosen.length === n - 1) break; }
  if (fixed) { chosen.length = 0; chosen.push(...fixed); }
  chosen.sort((p, q) => p[0] - q[0]);
  const segs = []; let y = top; for (const c of chosen) { segs.push([y, c[0]]); y = c[1]; } segs.push([y, bot]);
  return segs.map(([a, b]) => { const ci = colInk(g, a, b); const [l, r] = bounds(ci, 1); return { x: l, y: a, w: r - l, h: b - a }; });
}
function crop(file, box, out, maxW = 1200, pad = 24) {
  const vf = `crop=${box.w}:${box.h}:${box.x}:${box.y},pad=iw+${pad * 2}:ih+${pad * 2}:${pad}:${pad}:white,scale='min(${maxW},iw)':-2:flags=lanczos`;
  execFileSync(FF, ['-v', 'error', '-y', '-i', file, '-vf', vf, '-q:v', '3', path.join(OUT, out)]);
  return '/media/history/' + out;
}
function trim(file, out, maxW = 1400) { const g = gray(file); const [t, b] = bounds(rowInk(g), 2); const [l, r] = bounds(colInk(g, t, b), 1); return crop(file, { x: l, y: t, w: r - l, h: b - t }, out, maxW, 16); }
function photo(file, out, maxW = 1600) { execFileSync(FF, ['-v', 'error', '-y', '-i', file, '-vf', `scale='min(${maxW},iw)':-2:flags=lanczos`, '-q:v', '3', path.join(OUT, out)]); return '/media/history/' + out; }

if (process.env.DBG) { for (const id of process.env.DBG.split(',')) { const g = gray(src(id)); const ink = rowInk(g); const tol = Math.max(2, g.w * 0.004); console.log(id, g.h, JSON.stringify(gaps(ink, tol).filter(([a, b]) => b - a > 8))); } process.exit(0); }
// ---------- 역대 회장단·임원 ----------
const OFF = [
  ['664e1aa64524b', [[1, '2002-2003'], [2, '2003-2004']], { skipTop: 100 }],
  ['664e1ad49388b', [[5, '2006-2007'], [6, '2007-2008']]],
  ['664e1f2cbe080', [[7, '2008-2009'], [8, '2009-2010']]],
  ['664e1b040534a', [[9, '2010-2011'], [10, '2011-2012']]],
  ['664e1f58ae1c4', [[11, '2012-2013'], [12, '2013-2014']], { cuts: [[503, 558]] }],
  ['664e1f91bf066', [[15, '2016-2017'], [16, '2017-2018']]],
  ['664e1bf41791b', [[17, '2018-2019'], [18, '2019-2020']], { cuts: [[503, 557]] }],
  ['666b98a7ae3c8', [[20, '2021-2022']]],
  ['6a33da30b32ae', [[23, '2024-2025'], [24, '2025-2026'], [25, '2026-2027']]],
];
const officers = [];
for (const [id, years, opt] of OFF) {
  const f = src(id);
  const segs = years.length === 1 ? [null] : splitV(f, years.length, opt || {});
  years.forEach(([gen, term], i) => {
    const img = segs[i] ? crop(f, segs[i], `officers-${String(gen).padStart(2, '0')}.jpg`) : trim(f, `officers-${String(gen).padStart(2, '0')}.jpg`);
    officers.push({ gen, term, img, seg: segs[i] });
  });
}
// 회장 이름(이미지 판독 + 확인된 자료)
const PRES = { 1: '조명래', 2: '이종철', 5: '김범호', 6: '변의섭', 7: '박송배', 8: '김귀식', 9: '김국현', 10: '박상국', 11: '이기득', 12: '고단석', 15: '윤영찬', 16: '김경주', 17: '김병조', 18: '김성수', 20: '소영식', 23: '조기섭', 24: '염달성', 25: '양병진' };
// 옛 사이트에 임원 카드가 없는 21대는 언론 보도(전남일보 2022-05-15)로 확인된 회장만 텍스트로 넣음
officers.push({ gen: 21, term: '2022-2023', president: '박병주', img: null, note: '임원 명단 자료 없음' });
officers.sort((a, b) => a.gen - b.gen);
officers.forEach((o) => { if (PRES[o.gen]) o.president = PRES[o.gen]; });

// ---------- 연도별 앨범(회장 이·취임식) ----------
const albums = [];
const addAlbum = (year, title, imgs) => albums.push({ year, title, photos: imgs });
const scan = [
  ['2003', ['664e2ab1a9061', '664e2c333e90e']], ['2004', ['664e2ad17089b']], ['2008', ['664e2c52d9bbd']], ['2009', ['664e2aedb9ce8']],
  ['2010', ['664e2c7530dca']], ['2013', ['664e2b0bec4f0']], ['2014', ['664e2cdb6b3d3']], ['2015', ['664e2b28939fd']],
  ['2016', ['664e2cf628093']], ['2018', ['664e2b4c6e63c']],
];
for (const [y, ids] of scan) addAlbum(y, `${y}년 무드리 라이온스클럽 회장 이·취임식`, ids.map((id, i) => trim(src(id), `album-${y}-${i + 1}.jpg`)));
{ // 2019·2020이 한 장에 있음 → 둘로 나눔
  const f = src('664e2d24225fe'); const s = splitV(f, 2);
  addAlbum('2019', '2019년 무드리 라이온스클럽 회장 이·취임식', [crop(f, s[0], 'album-2019-1.jpg', 1400, 16)]);
  addAlbum('2020', '2020년 무드리 라이온스클럽 회장 이·취임식', [crop(f, s[1], 'album-2020-1.jpg', 1400, 16)]);
}
addAlbum('2024', '2024-2025 무드리 라이온스클럽 회장 이·취임식', [trim(src('666baea43c727'), 'album-2024-0.jpg', 1600)].concat(['666bab2402811', '666bab509dd6b', '666bab68959df', '666bab7c48502', '666bab90b9bb4', '666baba88c077'].map((id, i) => photo(src(id), `album-2024-${i + 1}.jpg`))));
addAlbum('2025', '2025-2026 (24대) 회장 이·취임식', ['685ba935da6c0', '685b9aed596eb', '685b9af3022a9', '685b9afa05fc0', '685b9acd8a8c0', '685b9ad3b4cfd', '685b9adb24dd1', '685baa8a1c60b', '685baaa8e8e56', '685baae28b034', '685babb90ac50', '685babc5c7f4c'].map((id, i) => photo(src(id), `album-2025-${i + 1}.jpg`)));
addAlbum('2026', '2026-2027 (25대) 집행부', ['6a33dae207508', '6a33daee5cf39'].map((id, i) => photo(src(id), `album-2026-${i + 1}.jpg`)));

fs.mkdirSync(path.join(ROOT, 'public/data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'public/data/history.json'), JSON.stringify({ officers: officers.map(({ seg, ...o }) => o), albums }, null, 1));
console.log('officers', officers.length, officers.map((o) => `${o.gen}:${o.seg ? o.seg.h : 'full'}`).join(' '));
console.log('albums', albums.length, albums.reduce((s, a) => s + a.photos.length, 0), 'photos');





