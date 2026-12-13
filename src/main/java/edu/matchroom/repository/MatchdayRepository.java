package edu.matchroom.repository;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
public class MatchdayRepository {
    private final JdbcTemplate jdbc;

    MatchdayRepository(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record ReplayRow(String id, String phase, String pick, BigDecimal odds, OffsetDateTime savedAt) {}

    public Optional<ReplayRow> find(String owner, String catalog, String id) {
        return jdbc.query("""
            SELECT match_id, phase, pick, odds, saved_at FROM matchday_replay
            WHERE player = ? AND catalog = ? AND match_id = ?
            """, this::row, owner, catalog, id).stream().findFirst();
    }

    public List<ReplayRow> picks(String owner, String catalog) {
        return jdbc.query("""
            SELECT match_id, phase, pick, odds, saved_at FROM matchday_replay
            WHERE player = ? AND catalog = ? AND pick IS NOT NULL
            ORDER BY CASE WHEN phase = 'FINISHED' THEN 0 ELSE 1 END, saved_at DESC, match_id
            """, this::row, owner, catalog);
    }

    private ReplayRow row(ResultSet row, int index) throws SQLException {
        return new ReplayRow(row.getString("match_id"), row.getString("phase"), row.getString("pick"),
            row.getBigDecimal("odds"), row.getObject("saved_at", OffsetDateTime.class));
    }

    public void lockWallet(String owner, String catalog) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> {}, catalog + ":" + owner);
    }

    public void transfer(String owner, String catalog, int delta) {
        jdbc.update("INSERT INTO matchday_wallet_transfer(player, catalog, points_delta) VALUES (?, ?, ?)", owner, catalog, delta);
    }

    public long transfers(String owner, String catalog) {
        return jdbc.queryForObject("""
            SELECT COALESCE(SUM(points_delta), 0) FROM matchday_wallet_transfer WHERE player = ? AND catalog = ?
            """, Long.class, owner, catalog);
    }

    public int saveOpenPick(String owner, String catalog, String id, String pick, BigDecimal odds) {
        return jdbc.update("""
            INSERT INTO matchday_replay(player, catalog, match_id, pick, odds, saved_at)
            VALUES (?, ?, ?, ?, ?, clock_timestamp())
            ON CONFLICT (player, catalog, match_id) DO UPDATE
            SET pick = EXCLUDED.pick, odds = EXCLUDED.odds, saved_at = EXCLUDED.saved_at
            WHERE matchday_replay.phase = 'OPEN'
            """, owner, catalog, id, pick, odds);
    }

    public void kickoff(String owner, String catalog, String id) {
        jdbc.update("""
            INSERT INTO matchday_replay(player, catalog, match_id, phase) VALUES (?, ?, ?, 'LOCKED')
            ON CONFLICT (player, catalog, match_id) DO UPDATE SET phase = 'LOCKED'
            WHERE matchday_replay.phase = 'OPEN'
            """, owner, catalog, id);
    }

    public int settle(String owner, String catalog, String id) {
        return jdbc.update("""
            UPDATE matchday_replay SET phase = 'FINISHED'
            WHERE player = ? AND catalog = ? AND match_id = ? AND phase = 'LOCKED'
            """, owner, catalog, id);
    }

    public void reset(String owner, String catalog, String id) {
        jdbc.update("DELETE FROM matchday_replay WHERE player = ? AND catalog = ? AND match_id = ?", owner, catalog, id);
    }

    public boolean claimStarterPicks(String owner, String catalog) {
        return jdbc.update("""
            INSERT INTO matchday_starter_claim(player, catalog) VALUES (?, ?)
            ON CONFLICT (player, catalog) DO NOTHING
            """, owner, catalog) != 0;
    }

    public void insertStarter(String owner, String catalog, String id, String phase, String pick, BigDecimal odds, OffsetDateTime saved) {
        jdbc.update("""
            INSERT INTO matchday_replay(player, catalog, match_id, phase, pick, odds, saved_at)
            VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (player, catalog, match_id) DO NOTHING
            """, owner, catalog, id, phase, pick, odds, saved);
    }
}
