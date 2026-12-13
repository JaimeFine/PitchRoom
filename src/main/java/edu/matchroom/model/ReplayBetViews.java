package edu.matchroom.model;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.util.List;

public final class ReplayBetViews {
    private ReplayBetViews() {}

    public record Quote(String pick, BigDecimal probability, String decimalOdds) {}
    public record Slip(String pick, int stake, String decimalOdds, String modelVersion, String placedAt,
                Boolean won, BigInteger grossPoints, BigInteger netPoints) {}
    public record View(String id, String homeTeam, String awayTeam, String kickoff, String serverTime,
                String originalMatchDate, String featureCutoffDate, String sourceMatchId, String status,
                String modelVersion, String methodSummary, boolean synthetic, int stake,
                List<Quote> quotes, Integer homeScore, Integer awayScore, String outcome, Slip slip) {}
}
