INSERT INTO prediction_fixture(fixture_id, home_team, away_team, kickoff, demo)
VALUES ('demo-open', 'Demo Home', 'Demo Away', clock_timestamp() + interval '1 hour', true)
ON CONFLICT (fixture_id) DO NOTHING;

INSERT INTO prediction_fixture(fixture_id, home_team, away_team, kickoff, demo)
VALUES ('demo-locked', 'Demo Home', 'Demo Away', clock_timestamp() - interval '1 hour', true)
ON CONFLICT (fixture_id) DO NOTHING;
