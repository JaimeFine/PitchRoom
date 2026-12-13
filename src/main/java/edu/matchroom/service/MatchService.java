package edu.matchroom.service;

import edu.matchroom.web.ApiException;
import edu.matchroom.repository.MatchMapper;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MatchService {
    private static final Set<String> PICKS = Set.of("HOME", "DRAW", "AWAY");
    private final MatchMapper mapper;

    MatchService(MatchMapper mapper) {
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> review(long id) {
        var match = mapper.reviewMatch(id);
        if (match == null) {
            throw ApiException.missing("Match not found in the event dataset.");
        }
        return Map.of("match", match, "timeline", mapper.keyEvents(id), "shots", mapper.shots(id));
    }

    public Map<String, Object> substitution(long id, int eventIndex) {
        var window = mapper.substitutionWindow(id, eventIndex);
        if (window == null) {
            throw ApiException.missing("Substitution not found for this match.");
        }
        return window;
    }

    public List<Map<String, Object>> fixtures() {
        return mapper.fixtures();
    }

    public Map<String, Object> prediction(String fixtureId, String participant) {
        var data = mapper.prediction(fixtureId, participant);
        if (data == null) {
            throw ApiException.missing("Prediction fixture not found.");
        }
        Object pick = data.get("pick");
        Object outcome = data.get("outcome");
        var result = new LinkedHashMap<>(data);
        result.put("hit", pick == null || outcome == null ? null : pick.equals(outcome));
        return result;
    }

    @Transactional
    public Map<String, Object> submit(String fixtureId, String participant, String pick) {
        if (pick == null || !PICKS.contains(pick)) {
            throw ApiException.invalid("pick must be HOME, DRAW or AWAY.");
        }
        if (mapper.lockFixture(fixtureId) == null) {
            throw ApiException.missing("Prediction fixture not found.");
        }
        if (mapper.savePrediction(fixtureId, participant, pick) == 0) {
            throw new ApiException(HttpStatus.FORBIDDEN, "PREDICTION_LOCKED", "This fixture is closed.");
        }
        return prediction(fixtureId, participant);
    }
}
