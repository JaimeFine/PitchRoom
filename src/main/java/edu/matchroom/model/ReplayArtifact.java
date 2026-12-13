package edu.matchroom.model;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.HexFormat;

public record ReplayArtifact(String modelVersion, String source, String sourceMatchId, String homeTeam, String awayTeam,
                      LocalDate originalDate, LocalDate cutoffDate, String methodSummary, BigDecimal home,
                      BigDecimal draw, BigDecimal away, int homeScore, int awayScore, String fingerprint) {
    public static ReplayArtifact load(Path path, ObjectMapper mapper) throws IOException {
        byte[] bytes = Files.readAllBytes(path);
        var root = mapper.reader().with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS,
            DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY, DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .readTree(bytes);
        if (integer(root, "schemaVersion") != 1) throw invalid("schemaVersion must be 1");
        var dates = LocalDate.parse(text(root, "originalMatchDate"));
        var cutoff = LocalDate.parse(text(root, "featureCutoffDate"));
        if (!cutoff.isBefore(dates)) throw invalid("feature cutoff must precede the match date");
        var p = root.path("probabilities");
        if (!p.isObject() || p.size() != 3) throw invalid("expected exactly HOME, DRAW and AWAY");
        var home = probability(p, "HOME");
        var draw = probability(p, "DRAW");
        var away = probability(p, "AWAY");
        if (home.add(draw).add(away).subtract(BigDecimal.ONE).abs().compareTo(new BigDecimal("0.000001")) > 0)
            throw invalid("probabilities must sum to one");
        var homeTeam = text(root, "homeTeam");
        var awayTeam = text(root, "awayTeam");
        if (homeTeam.equals(awayTeam)) throw invalid("teams must be distinct");
        var result = root.path("result");
        return new ReplayArtifact(text(root, "modelVersion"), text(root, "source"), text(root, "sourceMatchId"),
            homeTeam, awayTeam, dates, cutoff, text(root, "methodSummary"), home, draw, away,
            integer(result, "homeScore"), integer(result, "awayScore"), hash(bytes));
    }

    public static BigDecimal odds(BigDecimal probability) {
        return BigDecimal.ONE.divide(probability, 2, RoundingMode.HALF_UP);
    }

    private static int integer(JsonNode node, String key) {
        var value = node.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < 0) throw invalid(key);
        return value.intValue();
    }

    private static String text(JsonNode node, String key) {
        var value = node.path(key);
        if (!value.isTextual() || value.textValue().isBlank()) throw invalid(key);
        return value.textValue().strip();
    }

    private static BigDecimal probability(JsonNode node, String key) {
        var value = node.path(key);
        if (!value.isNumber()) throw invalid(key);
        var p = value.decimalValue();
        if (p.signum() <= 0 || p.compareTo(BigDecimal.ONE) >= 0) throw invalid(key);
        return p;
    }

    private static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }

    private static IllegalArgumentException invalid(String reason) {
        return new IllegalArgumentException("Invalid replay artifact: " + reason);
    }
}
