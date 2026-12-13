package edu.matchroom.repository;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

@Mapper
public interface DatasetMapper {
    String meta(@Param("dataset") String dataset);
    List<String> read(@Param("dataset") String dataset, @Param("section") String section,
                      @Param("key") String key);
    List<String> ratings(@Param("season") String season, @Param("league") String league,
                         @Param("limit") int limit);
}
