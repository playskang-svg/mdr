// 재경 그룹웨어 인증 방식(PBKDF2 + 세션 토큰 해시) 그대로. 역할은 admin / member 두 단계.
import { first, run, nowIso } from './db.js';
import { fail } from './http.js';

const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const DEFAULT_ITER = 30000;

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(env, password) {
  const iter = Number(env.PBKDF2_ITER) || DEFAULT_ITER;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${iter}$${b64(salt)}$${b64(await pbkdf2(password, salt, iter))}`;
}
export async function verifyPassword(env, password, stored) {
  const [scheme, iterStr, saltB64, hashB64] = String(stored || '').split('$');
  if (scheme !== 'pbkdf2') return false;
  const got = b64(await pbkdf2(password, unb64(saltB64), Number(iterStr)));
  if (got.length !== hashB64.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ hashB64.charCodeAt(i);
  return diff === 0;
}
export const sha256Hex = async (text) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

const SESSION_DAYS = 30;
export async function createSession(env, userId, ua = '') {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await run(env, 'INSERT INTO sessions (token_hash,user_id,expires_at,user_agent) VALUES (?,?,?,?)',
    await sha256Hex(token), userId, expires, ua.slice(0, 200));
  await run(env, 'UPDATE users SET last_sign_in_at=? WHERE id=?', nowIso(), userId);
  return { token, expires_at: expires };
}
export async function destroySession(env, token) {
  if (token) await run(env, 'DELETE FROM sessions WHERE token_hash=?', await sha256Hex(token));
}
export const bearer = (req) => {
  const h = req.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
};
export async function currentUser(ctx) {
  if (ctx._user !== undefined) return ctx._user;
  ctx._user = null;
  const token = bearer(ctx.request);
  if (!token) return null;
  ctx._user = await first(ctx.env,
    `SELECT u.id,u.account,u.name,u.email,u.phone,u.position,u.role,u.status,u.must_change_pw
       FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=? AND s.expires_at>?`, await sha256Hex(token), nowIso()) || null;
  return ctx._user;
}
export async function requireUser(ctx) {
  const u = await currentUser(ctx);
  if (!u) fail(401, '로그인이 필요합니다.', 'not_authenticated');
  return u;
}
// 승인된(정상) 회원만
export async function requireMember(ctx) {
  const u = await requireUser(ctx);
  if (u.status !== 'active') fail(403, '관리자 승인 후 이용할 수 있습니다.', 'not_approved');
  return u;
}
export async function requireAdmin(ctx) {
  const u = await requireMember(ctx);
  if (u.role !== 'admin') fail(403, '관리자만 사용할 수 있습니다.', 'forbidden');
  return u;
}
export const isMember = (u) => !!u && u.status === 'active';
export const isAdmin = (u) => isMember(u) && u.role === 'admin';
