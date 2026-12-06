-- Fluency mode: one card per learner turn that had something worth correcting.
CREATE TABLE feedback_cards (
  session_id TEXT NOT NULL REFERENCES sessions(id),
  turn INTEGER NOT NULL,       -- position of the learner turn in turns
  said TEXT NOT NULL,
  better TEXT NOT NULL,
  reason TEXT NOT NULL,        -- in Mandarin
  idiom TEXT,
  idiom_meaning TEXT,
  verdict TEXT CHECK (verdict IN ('agree', 'disagree')),  -- null when the learner didn't say
  PRIMARY KEY (session_id, turn)
);
