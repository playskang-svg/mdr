-- 관리자 게이트 비밀번호, 소셜 로그인(구글·카카오), 구글 캘린더 연동
ALTER TABLE users ADD COLUMN provider TEXT;        -- google | kakao | NULL(아이디/비번)
ALTER TABLE users ADD COLUMN provider_id TEXT;
ALTER TABLE users ADD COLUMN avatar TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_provider ON users(provider, provider_id);

CREATE TABLE IF NOT EXISTS settings (
  k TEXT PRIMARY KEY,
  v TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,     -- login | calendar
  next TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

ALTER TABLE events ADD COLUMN gcal_id TEXT;

-- 회원별 게시판 권한 (없으면 게시판 기본 설정을 따름). level: none | read | write
CREATE TABLE IF NOT EXISTS board_perms (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  board TEXT NOT NULL,
  level TEXT NOT NULL,
  PRIMARY KEY (user_id, board)
);
