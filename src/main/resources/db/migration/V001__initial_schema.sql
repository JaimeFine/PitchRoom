CREATE TABLE IF NOT EXISTS dataset (
    dataset_key text PRIMARY KEY,
    meta jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS dataset_record (
    dataset_key text NOT NULL REFERENCES dataset(dataset_key) ON DELETE CASCADE,
    section text NOT NULL,
    record_key text NOT NULL,
    sort_order integer NOT NULL,
    payload jsonb NOT NULL,
    PRIMARY KEY (dataset_key, section, record_key, sort_order)
);

CREATE TABLE IF NOT EXISTS review_match (
    match_id bigint PRIMARY KEY,
    source text NOT NULL,
    label text NOT NULL,
    home_team text NOT NULL,
    away_team text NOT NULL,
    home_score integer NOT NULL CHECK (home_score >= 0),
    away_score integer NOT NULL CHECK (away_score >= 0),
    match_date date NOT NULL,
    detail_available boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS match_event (
    match_id bigint NOT NULL REFERENCES review_match(match_id) ON DELETE CASCADE,
    event_index integer NOT NULL,
    period integer NOT NULL,
    minute integer NOT NULL,
    second_of_minute integer NOT NULL,
    event_type text NOT NULL,
    team text NOT NULL,
    player text,
    replacement text,
    card text,
    outcome text,
    x numeric,
    y numeric,
    xg numeric,
    PRIMARY KEY (match_id, event_index)
);

CREATE TABLE IF NOT EXISTS prediction_fixture (
    fixture_id text PRIMARY KEY,
    home_team text NOT NULL,
    away_team text NOT NULL,
    kickoff timestamptz NOT NULL,
    home_score integer CHECK (home_score >= 0),
    away_score integer CHECK (away_score >= 0),
    review_match_id bigint REFERENCES review_match(match_id),
    demo boolean NOT NULL DEFAULT false,
    CHECK (home_team <> away_team),
    CHECK ((home_score IS NULL) = (away_score IS NULL))
);

CREATE TABLE IF NOT EXISTS prediction (
    fixture_id text NOT NULL REFERENCES prediction_fixture(fixture_id),
    participant_id text NOT NULL,
    pick text NOT NULL CHECK (pick IN ('HOME', 'DRAW', 'AWAY')),
    updated_at timestamptz NOT NULL,
    PRIMARY KEY (fixture_id, participant_id)
);

-- Separate from the legacy prediction endpoints: a quoted virtual bet is a receipt.
CREATE TABLE IF NOT EXISTS replay_forecast (
    fixture_id text PRIMARY KEY REFERENCES prediction_fixture(fixture_id),
    model_version text NOT NULL,
    source text NOT NULL,
    source_match_id text NOT NULL,
    original_date date NOT NULL,
    cutoff_date date NOT NULL CHECK (cutoff_date < original_date),
    method_summary text NOT NULL,
    p_home numeric NOT NULL CHECK (p_home > 0 AND p_home < 1),
    p_draw numeric NOT NULL CHECK (p_draw > 0 AND p_draw < 1),
    p_away numeric NOT NULL CHECK (p_away > 0 AND p_away < 1),
    synthetic boolean NOT NULL,
    artifact_hash text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK (abs(p_home + p_draw + p_away - 1) <= 0.000001)
);

CREATE TABLE IF NOT EXISTS replay_bet (
    fixture_id text NOT NULL REFERENCES replay_forecast(fixture_id),
    participant_id text NOT NULL,
    pick text NOT NULL CHECK (pick IN ('HOME', 'DRAW', 'AWAY')),
    stake integer NOT NULL CHECK (stake = 10),
    odds numeric NOT NULL CHECK (odds >= 1 AND odds = round(odds, 2)),
    model_version text NOT NULL,
    placed_at timestamptz NOT NULL,
    PRIMARY KEY (fixture_id, participant_id)
);

-- Matchday runs are private to one browser session and one archived fixture.
-- Scores live in the server-side catalog, not this participant table.
CREATE TABLE IF NOT EXISTS matchday_replay (
    player text NOT NULL,
    catalog text NOT NULL,
    match_id text NOT NULL,
    phase text NOT NULL DEFAULT 'OPEN' CHECK (phase IN ('OPEN', 'LOCKED', 'FINISHED')),
    pick text CHECK (pick IN ('HOME', 'DRAW', 'AWAY')),
    odds numeric CHECK (odds >= 1 AND odds = round(odds, 2)),
    saved_at timestamptz,
    CHECK ((pick IS NULL) = (odds IS NULL) AND (pick IS NULL) = (saved_at IS NULL)),
    PRIMARY KEY (player, catalog, match_id)
);

-- Prevent starter picks from appearing again if a player resets a fixture.
CREATE TABLE IF NOT EXISTS matchday_starter_claim (
    player text NOT NULL,
    catalog text NOT NULL,
    PRIMARY KEY (player, catalog)
);

-- Virtual points only. Opening points and replay gains are accounted for separately.
CREATE TABLE IF NOT EXISTS matchday_wallet_transfer (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    player text NOT NULL,
    catalog text NOT NULL,
    points_delta integer NOT NULL CHECK (points_delta BETWEEN -100000 AND 100000 AND points_delta <> 0),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS matchday_wallet_transfer_account_idx ON matchday_wallet_transfer (player, catalog);
