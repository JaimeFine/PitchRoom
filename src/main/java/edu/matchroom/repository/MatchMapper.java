package edu.matchroom.repository;

import java.util.List;
import java.util.Map;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface MatchMapper {
    Map<String, Object> reviewMatch(long id);
    List<Map<String, Object>> keyEvents(long id);
    List<Map<String, Object>> shots(long id);
    Map<String, Object> substitutionWindow(@Param("id") long id, @Param("index") int index);
    List<Map<String, Object>> fixtures();
    String lockFixture(String id);
    Map<String, Object> prediction(@Param("id") String id, @Param("participant") String participant);
    int savePrediction(@Param("id") String id, @Param("participant") String participant,
                       @Param("pick") String pick);
}
