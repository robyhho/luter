-- Quick review: practice without a conversation. Saved once, by a browser-made id, like sessions.
CREATE TABLE quick_reviews (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL
);
CREATE INDEX quick_reviews_user ON quick_reviews(user_id, ended_at);

-- One row per card answered: a Mandarin word in one direction, or a tracked English item.
CREATE TABLE quick_review_results (
  review_id TEXT NOT NULL REFERENCES quick_reviews(id),
  position INTEGER NOT NULL,
  word_id INTEGER REFERENCES words(id),
  english_item_id INTEGER REFERENCES english_items(id),
  direction TEXT NOT NULL CHECK (direction IN ('hear_meaning', 'meaning_say', 'said_better', 'text_meaning')),
  outcome TEXT NOT NULL CHECK (outcome IN ('got', 'not_yet')),
  due INTEGER NOT NULL,        -- 1 if the item was due when shown: the recall rate on due cards tunes the gaps
  shown_at TEXT NOT NULL,
  answered_at TEXT NOT NULL,
  PRIMARY KEY (review_id, position),
  CHECK ((word_id IS NULL) <> (english_item_id IS NULL))
);

-- English items have no strength, so each gets a gap that grows with every "Got it". Null until first reviewed.
ALTER TABLE english_items ADD COLUMN review_interval_days REAL;
ALTER TABLE english_items ADD COLUMN review_due_at TEXT;
