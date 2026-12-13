package edu.matchroom.service;

import edu.matchroom.web.ApiException;
import edu.matchroom.repository.DatasetMapper;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class DatasetService {
    private final DatasetMapper mapper;
    private final ObjectMapper json;

    DatasetService(DatasetMapper mapper, ObjectMapper json) {
        this.mapper = mapper;
        this.json = json;
    }

    public record Result<T>(JsonNode meta, T data) {}

    public <T> Result<T> result(String dataset, T data) {
        String metadata = mapper.meta(dataset);
        if (metadata == null) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "DATA_NOT_IMPORTED",
                "Import the PitchRoom delivery data first.");
        }
        return new Result<>(parse(metadata), data);
    }

    public List<JsonNode> rows(String dataset, String section, String key) {
        return mapper.read(dataset, section, key).stream().map(this::parse).toList();
    }

    public JsonNode one(String dataset, String section, String key) {
        return rows(dataset, section, key).stream().findFirst().orElseThrow(() -> {
            result(dataset, null);
            return ApiException.missing("Requested data is not available.");
        });
    }

    public Result<List<JsonNode>> ratings(String season, String league, int limit) {
        if (limit < 1 || limit > 100) {
            throw ApiException.invalid("limit must be between 1 and 100.");
        }
        one("ratings", "seasons", season);
        return result("ratings", mapper.ratings(season, league, limit).stream().map(this::parse).toList());
    }

    private JsonNode parse(String value) {
        try {
            return json.readTree(value);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Invalid JSON stored in the database", error);
        }
    }
}
