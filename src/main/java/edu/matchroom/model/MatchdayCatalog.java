package edu.matchroom.model;

import edu.matchroom.web.ApiException;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "matchroom.matchday-catalog")
public final class MatchdayCatalog {
    public record Fixture(String id, LocalDate date, LocalDate cutoff, String homeTeam, String awayTeam, String homeAlias, String awayAlias,
                   List<BigDecimal> probabilities, List<BigDecimal> odds, List<Double> logits, Map<String, Double> features) {}
    public record Archived(Fixture fixture, int homeScore, int awayScore, JsonNode analysis) {
        public String outcome() { return homeScore > awayScore ? "HOME" : homeScore < awayScore ? "AWAY" : "DRAW"; }
    }
    private final Map<String, Archived> archive;
    private final List<Fixture> fixtures;

    private final JsonNode model;

    private final JsonNode simulation;

    private final LocalDate simulationDay;

    private final String version;

    private final String identity;


    MatchdayCatalog(ObjectMapper mapper, @Value("${matchroom.matchday-catalog}") String path) throws IOException {
        var source = Path.of(path);
        var root = mapper.readTree(source.toFile());
        int schema = root.path("schemaVersion").asInt();
        if (schema != 2 && schema != 3) throw new IllegalArgumentException("Unsupported Matchday catalog");
        model = schema == 2 ? root.required("model") : null;
        simulation = schema == 3 ? root.required("simulation") : null;
        simulationDay = simulation == null ? null : LocalDate.parse(simulation.required("asOf").asText());
        version = schema == 2 ? model.required("version").asText() : root.required("version").asText();
        var historyEnd = simulation == null ? null : LocalDate.parse(simulation.required("history").required("max").asText());
        if (historyEnd != null && historyEnd.isAfter(simulationDay)) throw new IllegalArgumentException("Invalid simulation history boundary");
        var seasonYear = simulation == null ? null : simulation.get("seasonStartYear");
        LocalDate seasonStart = null, nextSeason = null;
        if (seasonYear != null) {
            if (!seasonYear.isIntegralNumber() || seasonYear.asInt() < 1900 || seasonYear.asInt() > 9998)
                throw new IllegalArgumentException("Invalid simulation season");
            seasonStart = LocalDate.of(seasonYear.asInt(), 7, 1);
            nextSeason = seasonStart.plusYears(1);
            if (simulationDay.isBefore(seasonStart) || !simulationDay.isBefore(nextSeason) || !historyEnd.isBefore(simulationDay))
                throw new IllegalArgumentException("Invalid in-season simulation boundary");
        }
        identity = root.required("predictionsSha256").asText();
        var entries = new LinkedHashMap<String, Archived>();
        for (var node : root.required("matches")) {
            String id = node.required("id").asText();
            var date = LocalDate.parse(node.required("date").asText());
            var cutoff = LocalDate.parse(node.required("cutoff").asText());
            var probabilities = new ArrayList<BigDecimal>();
            for (var p : node.required("probabilities")) probabilities.add(p.decimalValue());
            var logits = new ArrayList<Double>();
            for (var score : node.required("logits")) logits.add(score.doubleValue());
            var features = new LinkedHashMap<String, Double>();
            node.required("features").fields().forEachRemaining(field -> features.put(field.getKey(), field.getValue().doubleValue()));
            var fixture = new Fixture(id, date, cutoff, node.required("homeTeam").asText(), node.required("awayTeam").asText(),
                node.required("homeAlias").asText(), node.required("awayAlias").asText(), List.copyOf(probabilities), probabilities.stream().map(ReplayArtifact::odds).toList(), List.copyOf(logits), Collections.unmodifiableMap(features));
            int home = node.required("homeScore").asInt(-1), away = node.required("awayScore").asInt(-1);
            var analysis = node.required("analysis");
            validateAnalysis(analysis, date, historyEnd);
            if (historyEnd != null && (!date.isAfter(simulationDay) || !cutoff.equals(historyEnd)))
                throw new IllegalArgumentException("Fixture outside simulation snapshot: " + id);
            if (seasonStart != null && (date.isBefore(seasonStart) || !date.isBefore(nextSeason)))
                throw new IllegalArgumentException("Fixture outside simulation season: " + id);
            if (!id.matches("[0-9]+") || !cutoff.isBefore(date) || home < 0 || away < 0 || features.size() != 9
                || logits.size() != 3 || probabilities.size() != 3 || probabilities.stream().anyMatch(p -> p.signum() <= 0 || p.compareTo(BigDecimal.ONE) >= 0)
                || probabilities.stream().reduce(BigDecimal.ZERO, BigDecimal::add).subtract(BigDecimal.ONE).abs().doubleValue() > 1e-6
                || entries.putIfAbsent(id, new Archived(fixture, home, away, analysis)) != null)
                throw new IllegalArgumentException("Invalid Matchday fixture " + id);
        }
        if (version.isBlank() || !identity.matches("[0-9a-f]{64}") || entries.isEmpty()
            || entries.size() != (simulation == null ? model.path("splits").path("test").path("n").asInt()
                : simulation.required("future").required("n").asInt()))
            throw new IllegalArgumentException("Incomplete Matchday catalog");
        archive = Collections.unmodifiableMap(entries);
        fixtures = entries.values().stream().map(Archived::fixture).toList();
    }

    private static void validateAnalysis(JsonNode a, LocalDate day, LocalDate historyEnd) {
        var grid = a.required("grid");
        var remaining = a.required("remaining").doubleValue();
        double mass = remaining;
        if (grid.size() != 6 || remaining < -1e-10 || remaining >= 1.0) throw new IllegalArgumentException("Invalid score grid");
        for (var row : grid) {
            if (row.size() != 6) throw new IllegalArgumentException("Invalid score grid row");
            for (var cell : row) {
                if (!cell.isNumber() || cell.doubleValue() < 0) throw new IllegalArgumentException("Invalid score probability");
                mass += cell.doubleValue();
            }
        }
        if (Math.abs(mass - 1.0) > 1e-8) throw new IllegalArgumentException("Invalid score probability mass");
        for (var past : List.of(a.required("home").required("recent"), a.required("away").required("recent"), a.required("headToHead"))) {
            for (var fixture : past) {
                var played = LocalDate.parse(fixture.required("date").asText());
                if (!played.isBefore(day) || historyEnd != null && played.isAfter(historyEnd))
                    throw new IllegalArgumentException("Non-historical analysis record");
            }
        }
    }

    public Archived get(String id) {
        var match = archive.get(id);
        if (match == null) throw ApiException.missing("当前可竞猜比赛中没有这场比赛。");
        return match;
    }
    public List<Fixture> fixtures() { return fixtures; }
    public JsonNode model() { return model; }
    public JsonNode simulation() { return simulation; }
    public LocalDate simulationDay() { return simulationDay; }
    public String version() { return version; }
    public String identity() { return identity; }
}
