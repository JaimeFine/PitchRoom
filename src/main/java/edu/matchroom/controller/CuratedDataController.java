package edu.matchroom.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Path;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Fixed projections of the team's provided samples, only enabled by the local launcher. */
@RestController
@ConditionalOnProperty(name = {"matchroom.matchday-catalog", "matchroom.curated-samples"})
class CuratedDataController {
    private final JsonNode data;
    private final JsonNode marketData;
    CuratedDataController(ObjectMapper mapper, @Value("${matchroom.curated-samples}") String path) throws IOException {
        Path root = Path.of(path);
        var events = mapper.readTree(root.resolve("events.json").toFile());
        var stats = mapper.readTree(root.resolve("team-stats.json").toFile());
        var league = mapper.readTree(root.resolve("laliga.json").toFile());
        var object = mapper.createObjectNode();
        var shotView = object.putObject("events");
        shotView.set("matches", fields(mapper, events.required("matches"), "id", "label"));
        shotView.set("shots", fields(mapper, events.required("shots"), "matchId", "team", "eventOrder", "minute", "period", "x", "y", "xg", "outcome", "isGoal"));
        var teamView = object.putObject("stats");
        teamView.set("matches", fields(mapper, stats.required("matches"), "id", "label", "leagueName"));
        teamView.set("rows", fields(mapper, stats.required("rows"), "fixtureId", "teamName", "isHome", "goals", "metrics"));
        var seasonView = object.putObject("league");
        seasonView.put("matchCount", league.required("matches").size());
        seasonView.set("teams", fields(mapper, league.required("teams"), "team", "goals", "xg", "shots", "passPercent", "pressures", "ballRecoveries"));
        data = object;
        var market = mapper.readTree(root.resolve("market.json").toFile());
        var sample = mapper.createObjectNode();
        sample.set("matches", fields(mapper, market.required("matches"), "id", "label"));
        sample.set("snapshots", fields(mapper, market.required("snapshots"), "matchId", "eventOrder", "bookmakerCode",
            "bookmakerName", "homeOdds", "awayOdds", "handicapGrade", "leadMinutes", "phase"));
        // This one-match odds sample has observations, not an authoritative final-score field.
        var observations = market.required("scoreObservations");
        if (!observations.isEmpty()) {
            var scores = observations.get(observations.size() - 1).required("scores");
            if (scores.size() == 1) {
                var observed = sample.putObject("lastObservedScore");
                observed.set("home", scores.get(0).required("home"));
                observed.set("away", scores.get(0).required("away"));
            }
        }
        var coverage = mapper.readTree(root.resolve("leagues.json").toFile());
        sample.set("coverage", fields(mapper, coverage.required("rows"), "leagueName", "games", "meanHandicap", "handicapDeviation", "averageSnapshots"));
        marketData = sample;
    }

    @GetMapping("/api/matchday/curated")
    ResponseEntity<JsonNode> curated() { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(data); }

    @GetMapping("/api/matchday/market-sample")
    ResponseEntity<JsonNode> market() { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(marketData); }

    private static JsonNode fields(ObjectMapper mapper, JsonNode source, String... names) {
        var target = mapper.createArrayNode();
        for (var row : source) {
            var record = target.addObject();
            for (var name : names) record.set(name, row.required(name));
        }
        return target;
    }
}
