-- Fluency mode: English the learner looked up or was corrected on, worked back into later sessions.
CREATE TABLE english_items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('word', 'phrase', 'idiom')),
  text TEXT NOT NULL,          -- words: the lemma; phrases: the better version; idioms: the idiom
  said TEXT,                   -- phrases: what the learner said
  meaning TEXT,                -- in Mandarin: the dictionary gloss, the card's reason or the idiom's meaning
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  times INTEGER NOT NULL DEFAULT 1,  -- sessions it was looked up or corrected in
  resurfaced_at TEXT,          -- last session whose prompt carried it; null if never, or if it came up again since
  resurfaced_count INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, kind, text)
);
CREATE INDEX english_items_resurface ON english_items(user_id, resurfaced_at);
