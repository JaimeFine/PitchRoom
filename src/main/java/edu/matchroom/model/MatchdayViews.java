package edu.matchroom.model;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public final class MatchdayViews {
    private MatchdayViews() {}

    public record LedgerFixture(String id, LocalDate date, String homeTeam, String awayTeam, String homeAlias, String awayAlias) {}
    public record Slip(String pick, BigDecimal odds, int stake, String savedAt, Boolean won, Integer gross, Integer net) {}
    public record Result(int home, int away, String outcome) {}
    public record Replay(String id, String phase, Slip slip, Result result) {}
    public record Wallet(int opening, long available, int reserved, int realized, int stake) {}
    public record Account(List<Replay> picks, Wallet wallet, List<LedgerFixture> history) {}
}
