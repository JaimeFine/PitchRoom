package edu.matchroom.controller;

import edu.matchroom.web.ApiException;
import edu.matchroom.service.DatasetService;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class DatasetController {
    private final DatasetService data;

    DatasetController(DatasetService data) {
        this.data = data;
    }

    @GetMapping("/matches")
    Object marketMatches() {
        return list("market", "matches");
    }

    @GetMapping("/matches/{id}/review")
    Object marketReview(@PathVariable String id) {
        return data.result("market", Map.of(
            "match", data.one("market", "matches", id),
            "snapshots", data.rows("market", "snapshots", id),
            "scoreObservations", data.rows("market", "scoreObservations", null),
            "hourlyDispersion", data.rows("market", "hourlyDispersion", null),
            "diagnostics", data.one("market", "diagnostics", "")));
    }

    @GetMapping("/analytics/seasons")
    Object seasons() {
        return list("ratings", "seasons");
    }

    @GetMapping("/analytics/team-rating")
    Object ratings(@RequestParam String season, @RequestParam(required = false) String leagueId,
                   @RequestParam(defaultValue = "10") int limit) {
        return data.ratings(season, leagueId, limit);
    }

    @GetMapping("/analytics/calibration")
    Object calibration(@RequestParam(required = false) String leagueId) {
        if (leagueId != null && !leagueId.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "UNSUPPORTED_FILTER",
                "Calibration is available only for the full dataset.");
        }
        return data.result("calibration", Map.of(
            "leagueFilterAvailable", data.one("calibration", "leagueFilterAvailable", ""),
            "bins", data.rows("calibration", "bins", null)));
    }

    @GetMapping("/analytics/leagues")
    Object leagues() {
        return list("leagues", "rows");
    }

    @GetMapping("/team-stats")
    Object fixtures() {
        return list("team-stats", "matches");
    }

    @GetMapping("/team-stats/{id}")
    Object teamStats(@PathVariable String id) {
        return data.result("team-stats", Map.of(
            "match", data.one("team-stats", "matches", id),
            "teams", data.rows("team-stats", "rows", id).stream()
                .sorted((left, right) -> Boolean.compare(right.path("isHome").asBoolean(),
                                                          left.path("isHome").asBoolean()))
                .toList()));
    }

    @GetMapping("/events")
    Object eventMatches() {
        return list("events", "matches");
    }

    @GetMapping("/events/{id}")
    Object events(@PathVariable String id) {
        return data.result("events", Map.of(
            "match", data.one("events", "matches", id),
            "shots", data.rows("events", "shots", id),
            "xgSeries", data.one("events", "timelines", id).path("series")));
    }

    @GetMapping("/laliga/matches")
    Object laligaMatches() {
        return list("laliga", "matches");
    }

    @GetMapping("/laliga/season")
    Object laligaSeason() {
        return data.result("laliga", Map.of("players", data.rows("laliga", "players", null),
            "teams", data.rows("laliga", "teams", null)));
    }

    @GetMapping("/laliga/unbound-example")
    Object unboundExample() {
        return data.result("laliga", data.one("laliga", "unboundExample", ""));
    }

    @GetMapping("/quality")
    Object quality() {
        return data.result("quality", Map.of(
            "cards", data.rows("quality", "cards", null),
            "funnelAvailable", data.one("quality", "funnelAvailable", ""),
            "funnel", data.rows("quality", "funnel", null)));
    }

    private Object list(String dataset, String section) {
        return data.result(dataset, data.rows(dataset, section, null));
    }
}
