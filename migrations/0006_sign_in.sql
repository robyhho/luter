-- Email-code sign-in. Codes and session tokens are stored only as SHA-256 hashes.

-- One live code per email; asking again replaces it.
CREATE TABLE sign_in_codes (
  email TEXT PRIMARY KEY COLLATE NOCASE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  sent_at TEXT NOT NULL,
  -- Codes sent since window_start, so one address can't be sent more than a few an hour.
  window_start TEXT NOT NULL,
  window_count INTEGER NOT NULL
);

CREATE TABLE sign_in_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX sign_in_sessions_user ON sign_in_sessions(user_id);
