package edu.matchroom.bootstrap;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@Profile("import")
class DataImport implements ApplicationRunner {
    private static final List<String> DATASETS = List.of(
        "market", "ratings", "calibration", "team-stats", "events", "leagues", "laliga", "quality");
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final ObjectMapper json;
    private final String dataDir;
    private final String eventsDir;
    private final boolean fullSeason;

    DataImport(JdbcTemplate jdbc, TransactionTemplate transaction, ObjectMapper json,
               @Value("${matchroom.data-dir}") String dataDir,
               @Value("${matchroom.events-dir}") String eventsDir,
               @Value("${matchroom.laliga-events}") boolean fullSeason) {
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.json = json;
        this.dataDir = dataDir;
        this.eventsDir = eventsDir;
        this.fullSeason = fullSeason;
    }

    @Override
    public void run(ApplicationArguments args) throws IOException {
        boolean chartsOnly = args.containsOption("matchroom.charts-only");
        if (dataDir.isBlank() || (!chartsOnly && eventsDir.isBlank())) {
            throw new IllegalArgumentException("Set MATCHROOM_DATA_DIR and, for the full import, MATCHROOM_EVENTS_DIR.");
        }
        Path source = Path.of(dataDir);
        var datasets = new java.util.LinkedHashMap<String, JsonNode>();
        for (String dataset : DATASETS) {
            datasets.put(dataset, json.readTree(source.resolve(dataset + ".json").toFile()));
        }
        transaction.executeWithoutResult(status -> datasets.forEach(this::importDataset));
        if (chartsOnly) return;
        Path events = Path.of(eventsDir);
        Map<Long, JsonNode> worldCup = matchMetadata(events.resolve("matches_43_106.json"));
        Map<Long, JsonNode> laliga = matchMetadata(events.resolve("matches_11_27.json"));
        for (JsonNode match : datasets.get("events").required("matches")) {
            long id = match.required("id").asLong();
            importMatch(match, worldCup.get(id), events.resolve("events_" + id + ".json"));
        }
        for (JsonNode match : datasets.get("laliga").required("matches")) {
            long id = match.required("id").asLong();
            if (fullSeason) {
                importMatch(match, laliga.get(id), events.resolve("events_ll").resolve(id + ".json"));
            } else {
                saveMatch(match, laliga.get(id));
            }
        }
    }

    private void importDataset(String dataset, JsonNode root) {
        jdbc.update("""
            INSERT INTO dataset(dataset_key, meta) VALUES (?, CAST(? AS jsonb))
            ON CONFLICT (dataset_key) DO UPDATE SET meta = EXCLUDED.meta
            """, dataset, root.required("meta").toString());
        jdbc.update("DELETE FROM dataset_record WHERE dataset_key = ?", dataset);
        List<Object[]> records = new ArrayList<>();
        root.properties().forEach(field -> {
            String section = field.getKey();
            JsonNode value = field.getValue();
            if (section.equals("meta")) {
                return;
            }
            if (value.isArray()) {
                for (int i = 0; i < value.size(); i++) {
                    JsonNode row = value.get(i);
                    records.add(new Object[]{dataset, section, recordKey(dataset, section, row), i, row.toString()});
                }
            } else {
                records.add(new Object[]{dataset, section, "", 0, value.toString()});
            }
        });
        jdbc.batchUpdate("""
            INSERT INTO dataset_record(dataset_key, section, record_key, sort_order, payload)
            VALUES (?, ?, ?, ?, CAST(? AS jsonb))
            """, records);
    }

    private String recordKey(String dataset, String section, JsonNode row) {
        return switch (section) {
            case "matches" -> row.required("id").asText();
            case "shots", "snapshots", "timelines" -> row.required("matchId").asText();
            case "seasons" -> row.asText();
            case "rows" -> switch (dataset) {
                case "ratings" -> row.required("season").asText();
                case "team-stats" -> row.required("fixtureId").asText();
                default -> "";
            };
            default -> "";
        };
    }

    private Map<Long, JsonNode> matchMetadata(Path file) throws IOException {
        Map<Long, JsonNode> matches = new HashMap<>();
        for (JsonNode row : json.readTree(file.toFile())) {
            matches.put(row.required("match_id").asLong(), row);
        }
        return matches;
    }

    private void saveMatch(JsonNode match, JsonNode metadata) {
        if (metadata == null) {
            throw new IllegalArgumentException("StatsBomb match metadata missing: " + match.path("id"));
        }
        jdbc.update("""
            INSERT INTO review_match(match_id, source, label, home_team, away_team,
                home_score, away_score, match_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (match_id) DO UPDATE SET source = EXCLUDED.source, label = EXCLUDED.label,
                home_team = EXCLUDED.home_team, away_team = EXCLUDED.away_team,
                home_score = EXCLUDED.home_score, away_score = EXCLUDED.away_score,
                match_date = EXCLUDED.match_date
            """, match.required("id").asLong(), match.required("source").asText(), match.required("label").asText(),
            metadata.required("home_team").required("home_team_name").asText(),
            metadata.required("away_team").required("away_team_name").asText(),
            metadata.required("home_score").asInt(), metadata.required("away_score").asInt(),
            LocalDate.parse(metadata.required("match_date").asText()));
    }

    private void importMatch(JsonNode match, JsonNode metadata, Path file) throws IOException {
        if (!Files.isRegularFile(file)) {
            throw new IOException("Missing StatsBomb file: " + file);
        }
        long id = match.required("id").asLong();
        JsonNode input = json.readTree(file.toFile());
        if (!input.isArray() || input.isEmpty()) {
            throw new IOException("Expected StatsBomb event array: " + file);
        }
        List<Object[]> rows = new ArrayList<>();
        for (JsonNode event : input) {
            String type = event.required("type").required("name").asText();
            int period = event.required("period").asInt();
            String outcome = text(event.path("shot").path("outcome"), "name");
            String card = text(event.path("foul_committed").path("card"), "name");
            if (card == null) {
                card = text(event.path("bad_behaviour").path("card"), "name");
            }
            boolean relevant = switch (type) {
                case "Shot", "Substitution", "Own Goal Against", "Half End" -> true;
                default -> card != null;
            };
            if (period == 5 || !relevant) {
                continue;
            }
            JsonNode location = event.path("location");
            rows.add(new Object[]{id, event.required("index").asInt(), period,
                event.required("minute").asInt(), event.required("second").asInt(), type,
                event.required("team").required("name").asText(), text(event.path("player"), "name"),
                text(event.path("substitution").path("replacement"), "name"),
                card, outcome, number(location.path(0)), number(location.path(1)),
                number(event.path("shot").path("statsbomb_xg"))});
        }
        transaction.executeWithoutResult(status -> {
            saveMatch(match, metadata);
            jdbc.update("DELETE FROM match_event WHERE match_id = ?", id);
            jdbc.batchUpdate("""
                INSERT INTO match_event(match_id, event_index, period, minute, second_of_minute,
                    event_type, team, player, replacement, card, outcome, x, y, xg)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, rows);
            jdbc.update("UPDATE review_match SET detail_available = true WHERE match_id = ?", id);
        });
    }

    private static String text(JsonNode node, String field) {
        return node.path(field).isTextual() ? node.path(field).textValue() : null;
    }

    private static Number number(JsonNode node) {
        return node.isNumber() ? node.numberValue() : null;
    }
}
