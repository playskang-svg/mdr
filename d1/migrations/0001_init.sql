-- 광주 무드리 라이온스클럽 (kmudeuri.jeakyung.com) 초기 스키마
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  account TEXT NOT NULL UNIQUE,          -- 로그인 아이디
  email TEXT,
  name TEXT,
  phone TEXT,
  position TEXT,                          -- 클럽 직책(회장, 총무 등)
  birth TEXT,
  address TEXT,
  password_hash TEXT,
  must_change_pw INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'member',    -- admin | member
  status TEXT NOT NULL DEFAULT 'pending', -- pending | active | suspended
  event_alarm INTEGER NOT NULL DEFAULT 1,
  legacy_uid INTEGER,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_sign_in_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS boards (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  kind TEXT NOT NULL DEFAULT 'list',      -- list | gallery | news
  read_level TEXT NOT NULL DEFAULT 'public',  -- public | member
  write_level TEXT NOT NULL DEFAULT 'member', -- member | admin
  sort_order INTEGER NOT NULL DEFAULT 100,
  legacy_bid TEXT
);

CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  board TEXT NOT NULL REFERENCES boards(slug),
  title TEXT NOT NULL,
  body TEXT,                -- HTML(정제됨)
  excerpt TEXT,
  cover TEXT,               -- 대표 이미지 경로(/files/...)
  author_id TEXT,
  author_name TEXT,
  pinned INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  source_url TEXT,          -- 언론보도 원문
  source_name TEXT,
  legacy_aid TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_posts_board ON posts(board, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS post_files (
  id TEXT PRIMARY KEY,
  post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'image',     -- image | file
  key TEXT NOT NULL,                      -- R2 key
  name TEXT,
  size INTEGER,
  mime TEXT,
  width INTEGER,
  height INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_post_files_post ON post_files(post_id, sort_order);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id TEXT,
  author_name TEXT,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start_date TEXT NOT NULL,   -- YYYY-MM-DD
  end_date TEXT,
  time TEXT,
  place TEXT,
  memo TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_events_date ON events(start_date);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT,
  target TEXT,
  meta TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO boards (slug,name,description,kind,read_level,write_level,sort_order,legacy_bid) VALUES
 ('notice','공지사항','클럽 공지와 안내','list','public','admin',10,'tAJVRd'),
 ('gallery','봉사갤러리','함께한 봉사 현장의 기록','gallery','public','member',20,'tPJIc0'),
 ('press','언론보도','신문·방송에 소개된 무드리','news','public','admin',30,NULL),
 ('event','무드리행사','야유회·운동회·송년회 등 클럽 행사','gallery','public','member',40,'tRNjyZ'),
 ('monthly','월례회','월례회 결과와 자료','list','member','member',50,'tHTzed'),
 ('board','이사회','이사회 회의 결과','list','member','member',60,'tkLXv6'),
 ('free','일반게시판','회원 자유게시판','list','member','member',70,'tJlb2k'),
 ('archive','자료실','양식·보고서·자료','list','member','member',80,'tLbkX3');
