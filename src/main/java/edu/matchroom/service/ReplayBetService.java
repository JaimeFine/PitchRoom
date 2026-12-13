package edu.matchroom.service;

import edu.matchroom.model.ReplayBetViews.*;
import edu.matchroom.web.ApiException;
import edu.matchroom.model.ReplayArtifact;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ReplayBetService {
    static final int STAKE = 10;
    private static final String BASE = """
        SELECT f.fixture_id, f.home_team, f.away_team, f.kickoff, f.home_score, f.away_score,
               clock_timestamp() AS server_time, m.model_version, m.source_match_id,
               m.original_date, m.cutoff_date, m.method_summary, m.synthetic, m.p_home, m.p_draw, m.p_away,
               b.pick, b.odds, b.stake, b.placed_at, b.model_version AS slip_version
        FROM replay_forecast m JOIN prediction_fixture f USING (fixture_id)
        LEFT JOIN replay_bet b ON b.fixture_id = f.fixture_id AND b.participant_id = ?
        """;
    private final JdbcTemplate db;

    ReplayBetService(JdbcTemplate db) { this.db = db; }


    @Transactional(readOnly = true)
    public View latest(String participant) {
        return db.query(BASE + " ORDER BY m.created_at DESC, f.fixture_id DESC LIMIT 1", this::view, participant)
            .stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND,
                "BET_REPLAY_UNAVAILABLE", "No forecast has been loaded for this replay."));
    }

    @Transactional(readOnly = true)
    public View get(String id, String participant) { return find(id, participant); }

    private View find(String id, String participant) {
        return db.query(BASE + " WHERE f.fixture_id = ?", this::view, participant, id).stream().findFirst()
            .orElseThrow(() -> ApiException.missing("Replay fixture not found."));
    }

    @Transactional
    public View put(String id, String participant, String pick) {
        if (pick == null || !List.of("HOME", "DRAW", "AWAY").contains(pick))
            throw ApiException.invalid("pick must be HOME, DRAW or AWAY.");
        // Serialize against operator lock/settle and concurrent edits. Recheck the clock in the INSERT.
        if (db.queryForList("""
            SELECT f.fixture_id FROM prediction_fixture f JOIN replay_forecast m USING (fixture_id)
            WHERE f.fixture_id = ? FOR UPDATE OF f
            """, String.class, id).isEmpty()) throw ApiException.missing("Replay fixture not found.");
        var view = find(id, participant);
        String odds = view.quotes().stream().filter(q -> q.pick().equals(pick)).findFirst().orElseThrow().decimalOdds();
        int changed = db.update("""
            INSERT INTO replay_bet(fixture_id, participant_id, pick, stake, odds, model_version, placed_at)
            SELECT fixture_id, ?, ?, ?, ?, ?, clock_timestamp() FROM prediction_fixture
            WHERE fixture_id = ? AND kickoff > clock_timestamp() AND home_score IS NULL
            ON CONFLICT (fixture_id, participant_id) DO UPDATE SET
                pick = EXCLUDED.pick, stake = EXCLUDED.stake, odds = EXCLUDED.odds,
                model_version = EXCLUDED.model_version, placed_at = EXCLUDED.placed_at
            """, participant, pick, STAKE, new BigDecimal(odds), view.modelVersion(), id);
        if (changed == 0) throw new ApiException(HttpStatus.FORBIDDEN, "BET_LOCKED", "Kickoff has passed.");
        return find(id, participant);
    }

    private View view(ResultSet r, int row) throws SQLException {
        var kickoff = r.getObject("kickoff", OffsetDateTime.class).toInstant();
        var now = r.getObject("server_time", OffsetDateTime.class).toInstant();
        Integer home = (Integer) r.getObject("home_score"), away = (Integer) r.getObject("away_score");
        String outcome = home == null ? null : home > away ? "HOME" : home < away ? "AWAY" : "DRAW";
        String pick = r.getString("pick");
        Slip slip = null;
        if (pick != null) {
            var odds = r.getBigDecimal("odds");
            int stake = r.getInt("stake");
            Boolean won = outcome == null ? null : outcome.equals(pick);
            BigInteger gross = won == null ? null : won ? odds.multiply(BigDecimal.valueOf(stake)).toBigInteger() : BigInteger.ZERO;
            slip = new Slip(pick, stake, odds.toPlainString(), r.getString("slip_version"),
                r.getObject("placed_at", OffsetDateTime.class).toInstant().toString(), won, gross,
                gross == null ? null : gross.subtract(BigInteger.valueOf(stake)));
        }
        return new View(r.getString("fixture_id"), r.getString("home_team"), r.getString("away_team"),
            kickoff.toString(), now.toString(), r.getString("original_date"), r.getString("cutoff_date"),
            r.getString("source_match_id"), outcome != null ? "FINISHED" : kickoff.isAfter(now) ? "OPEN" : "LOCKED",
            r.getString("model_version"), r.getString("method_summary"), r.getBoolean("synthetic"), STAKE,
            List.of(quote(r, "HOME", "p_home"), quote(r, "DRAW", "p_draw"), quote(r, "AWAY", "p_away")),
            home, away, outcome, slip);
    }

    private Quote quote(ResultSet r, String pick, String column) throws SQLException {
        var probability = r.getBigDecimal(column);
        return new Quote(pick, probability, ReplayArtifact.odds(probability).toPlainString());
    }
}
