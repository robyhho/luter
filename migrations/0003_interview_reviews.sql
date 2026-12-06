-- The written review after an interview, saved when it's made. It can be made before the session's own save
-- reaches the server, so session_id has no foreign key; phase 4 joins on it.
CREATE TABLE interview_reviews (
  session_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,         -- e.g. 'Data analyst, mid-level'
  model TEXT NOT NULL,
  review TEXT NOT NULL,        -- JSON: questions, strengths, workOn
  created_at TEXT NOT NULL,
  PRIMARY KEY (session_id, user_id)
);
