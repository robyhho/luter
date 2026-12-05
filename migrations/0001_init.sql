CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  -- The three profile columns stay null until onboarding.
  target_language TEXT CHECK (target_language IN ('zh', 'en')),
  support_language TEXT CHECK (support_language IN ('zh', 'en')),
  mode TEXT CHECK (mode IN ('topic', 'fluency')),
  onboarded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE topics (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  position INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE topic_neighbours (
  topic_id TEXT NOT NULL REFERENCES topics(id),
  neighbour_id TEXT NOT NULL REFERENCES topics(id),
  PRIMARY KEY (topic_id, neighbour_id)
);

CREATE TABLE words (
  id INTEGER PRIMARY KEY,
  text TEXT NOT NULL UNIQUE,   -- simplified Chinese
  pinyin TEXT NOT NULL,        -- tone marks, e.g. 'mǐ fàn'
  gloss TEXT NOT NULL,         -- short English meaning
  hsk INTEGER                  -- null outside HSK 1-3 or when added from a lookup
);

CREATE TABLE topic_words (
  topic_id TEXT NOT NULL REFERENCES topics(id),
  word_id INTEGER NOT NULL REFERENCES words(id),
  core INTEGER NOT NULL,       -- 1 core, 0 stretch
  PRIMARY KEY (topic_id, word_id)
);
CREATE INDEX topic_words_word ON topic_words(word_id);

CREATE TABLE user_topics (
  user_id INTEGER NOT NULL REFERENCES users(id),
  topic_id TEXT NOT NULL REFERENCES topics(id),
  known_since TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, topic_id)
);

-- No row means unseen.
CREATE TABLE user_words (
  user_id INTEGER NOT NULL REFERENCES users(id),
  word_id INTEGER NOT NULL REFERENCES words(id),
  state TEXT NOT NULL CHECK (state IN ('introduced', 'learning', 'known')),
  strength REAL NOT NULL,      -- 0 to 1 as of last_seen_at; decays when read
  last_seen_at TEXT NOT NULL,
  seen_count INTEGER NOT NULL DEFAULT 0,
  used_count INTEGER NOT NULL DEFAULT 0,
  lookup_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, word_id)
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,         -- uuid from the browser, so a retried save is a no-op
  user_id INTEGER NOT NULL REFERENCES users(id),
  mode TEXT NOT NULL,
  topic_id TEXT REFERENCES topics(id),
  target_word_ids TEXT NOT NULL DEFAULT '[]',  -- JSON array of word ids the plan asked the tutor to introduce
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id, ended_at);

CREATE TABLE turns (
  session_id TEXT NOT NULL REFERENCES sessions(id),
  position INTEGER NOT NULL,
  who TEXT NOT NULL CHECK (who IN ('learner', 'tutor')),
  text TEXT NOT NULL,
  translation TEXT,
  known_share REAL,            -- tutor turns: share of Chinese words inside the learner's vocabulary
  PRIMARY KEY (session_id, position)
);

CREATE TABLE lookups (
  session_id TEXT NOT NULL REFERENCES sessions(id),
  word_id INTEGER NOT NULL REFERENCES words(id),
  kind TEXT NOT NULL CHECK (kind IN ('tap', 'explain')),
  at TEXT NOT NULL
);
CREATE INDEX lookups_session ON lookups(session_id);
-- The plan's last-lookup-per-word subquery.
CREATE INDEX lookups_word ON lookups(word_id, at);
