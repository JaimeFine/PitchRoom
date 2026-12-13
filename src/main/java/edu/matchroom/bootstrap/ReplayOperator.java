package edu.matchroom.bootstrap;

import edu.matchroom.model.ReplayArtifact;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.UUID;

/** Local operator CLI only. It is never exposed as an HTTP endpoint. */
public class ReplayOperator {
    public static void main(String[] args) throws Exception {
        if (args.length < 2) throw new IllegalArgumentException("Usage: seed <artifact> [minutes] [--synthetic] | close <id> | settle <id> <artifact>");
        try (var db = DriverManager.getConnection(
                env("MATCHROOM_DB_URL", "jdbc:postgresql://127.0.0.1:55432/matchroom"),
                env("MATCHROOM_DB_USER", "postgres"), env("MATCHROOM_DB_PASSWORD", ""))) {
            db.setAutoCommit(false);
            switch (args[0]) {
                case "seed" -> {
                    if (args.length > 4 || (args.length == 4 && !args[3].equals("--synthetic")))
                        throw new IllegalArgumentException("seed <artifact> [minutes] [--synthetic]");
                    int minutes = args.length > 2 ? Integer.parseInt(args[2]) : 30;
                    if (minutes < 1 || minutes > 1440) throw new IllegalArgumentException("minutes must be 1–1440");
                    seed(db, load(args[1]), minutes, args.length == 4);
                }
                case "close" -> {
                    if (args.length != 2) throw new IllegalArgumentException("close <id>");
                    one(db, """
                        UPDATE prediction_fixture SET kickoff = clock_timestamp()
                        WHERE fixture_id = ? AND kickoff > clock_timestamp() AND home_score IS NULL
                          AND EXISTS (SELECT 1 FROM replay_forecast m WHERE m.fixture_id = prediction_fixture.fixture_id)
                        """, args[1]);
                    db.commit();
                    System.out.println("Replay advanced to kickoff: " + args[1]);
                }
                case "settle" -> {
                    if (args.length != 3) throw new IllegalArgumentException("settle <id> <artifact>");
                    var artifact = load(args[2]);
                    one(db, """
                        UPDATE prediction_fixture SET home_score = ?, away_score = ?
                        WHERE fixture_id = ? AND kickoff <= clock_timestamp() AND home_score IS NULL
                          AND EXISTS (SELECT 1 FROM replay_forecast m WHERE m.fixture_id = prediction_fixture.fixture_id
                            AND m.artifact_hash = ?)
                        """, artifact.homeScore(), artifact.awayScore(), args[1], artifact.fingerprint());
                    db.commit();
                    System.out.println("Replay settled: " + args[1]);
                }
                default -> throw new IllegalArgumentException("Unknown command: " + args[0]);
            }
        }
    }

    private static void seed(Connection db, ReplayArtifact a, int minutes, boolean synthetic) throws SQLException {
        if (a.source().equals("synthetic-test") != synthetic)
            throw new IllegalArgumentException("Only synthetic-test artifacts may be seeded with --synthetic, and must use it");
        var id = "replay-" + UUID.randomUUID();
        one(db, """
            INSERT INTO prediction_fixture(fixture_id, home_team, away_team, kickoff, demo)
            VALUES (?, ?, ?, clock_timestamp() + ? * interval '1 minute', true)
            """, id, a.homeTeam(), a.awayTeam(), minutes);
        one(db, """
            INSERT INTO replay_forecast(fixture_id, model_version, source, source_match_id, original_date,
                cutoff_date, method_summary, p_home, p_draw, p_away, synthetic, artifact_hash)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, id, a.modelVersion(), a.source(), a.sourceMatchId(), a.originalDate(), a.cutoffDate(), a.methodSummary(),
            a.home(), a.draw(), a.away(), synthetic, a.fingerprint());
        db.commit();
        System.out.println(id);
    }

    private static void one(Connection db, String sql, Object... values) throws SQLException {
        try (var statement = db.prepareStatement(sql)) {
            for (int i = 0; i < values.length; i++) statement.setObject(i + 1, values[i]);
            if (statement.executeUpdate() != 1)
                throw new IllegalStateException("No replay changed: check fixture ID, kickoff, existing settlement, and artifact.");
        }
    }

    private static ReplayArtifact load(String path) throws Exception {
        return ReplayArtifact.load(Path.of(path), new ObjectMapper());
    }
    private static String env(String name, String fallback) { return System.getenv().getOrDefault(name, fallback); }
}
