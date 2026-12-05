-- Binary Learners: anonymous learning data.
-- No names, emails or passwords are stored. A session is a random UUID held
-- in a signed HttpOnly cookie; every row belongs to exactly one session.

CREATE TABLE IF NOT EXISTS learner_sessions (
  id            UUID PRIMARY KEY,
  difficulty    TEXT NOT NULL DEFAULT 'easy' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per completed lesson stage. Re-completing a stage is a no-op.
CREATE TABLE IF NOT EXISTS lesson_progress (
  session_id    UUID NOT NULL REFERENCES learner_sessions (id) ON DELETE CASCADE,
  difficulty    TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  stage_id      TEXT NOT NULL CHECK (char_length(stage_id) BETWEEN 1 AND 40),
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, difficulty, stage_id)
);

-- Every practice answer, checked on the server.
CREATE TABLE IF NOT EXISTS practice_attempts (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id    UUID NOT NULL REFERENCES learner_sessions (id) ON DELETE CASCADE,
  difficulty    TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  question_id   TEXT NOT NULL CHECK (char_length(question_id) BETWEEN 1 AND 20),
  topic         TEXT NOT NULL CHECK (char_length(topic) <= 40),
  misconception TEXT CHECK (misconception IS NULL OR char_length(misconception) <= 40),
  correct       BOOLEAN NOT NULL,
  time_ms       INTEGER NOT NULL CHECK (time_ms BETWEEN 0 AND 3600000),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS practice_attempts_session_idx ON practice_attempts (session_id, created_at);

-- Finished Tutor Challenge runs. run_id is unique so a replayed request is not counted twice.
CREATE TABLE IF NOT EXISTS tutor_runs (
  run_id        UUID PRIMARY KEY,
  session_id    UUID NOT NULL REFERENCES learner_sessions (id) ON DELETE CASCADE,
  problem_id    TEXT NOT NULL CHECK (char_length(problem_id) BETWEEN 1 AND 40),
  label         TEXT NOT NULL CHECK (label IN ('Demonstrated Understanding', 'Developing', 'Getting Started')),
  outcome       TEXT NOT NULL CHECK (char_length(outcome) <= 40),
  hints_used    SMALLINT NOT NULL CHECK (hints_used BETWEEN 0 AND 2),
  turns_used    SMALLINT NOT NULL CHECK (turns_used BETWEEN 0 AND 3),
  misconception TEXT CHECK (misconception IS NULL OR char_length(misconception) <= 40),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS tutor_runs_session_idx ON tutor_runs (session_id, created_at);

-- Questions learners pasted into Custom Question, after validation.
CREATE TABLE IF NOT EXISTS custom_questions (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id    UUID NOT NULL REFERENCES learner_sessions (id) ON DELETE CASCADE,
  question      TEXT NOT NULL CHECK (char_length(question) BETWEEN 1 AND 8000),
  reference     TEXT CHECK (reference IS NULL OR char_length(reference) <= 3000),
  instructions  TEXT CHECK (instructions IS NULL OR char_length(instructions) <= 500),
  array_values  INTEGER[] NOT NULL CHECK (cardinality(array_values) BETWEEN 1 AND 30),
  target        INTEGER NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS custom_questions_session_idx ON custom_questions (session_id, created_at);
