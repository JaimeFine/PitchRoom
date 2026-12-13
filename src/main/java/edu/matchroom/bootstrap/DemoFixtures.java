package edu.matchroom.bootstrap;

import javax.sql.DataSource;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.stereotype.Component;

@Component
@Profile("!import")
@ConditionalOnProperty(name = "matchroom.demo", havingValue = "true")
class DemoFixtures implements ApplicationRunner {
    private final DataSource dataSource;

    DemoFixtures(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @Override
    public void run(ApplicationArguments args) {
        new ResourceDatabasePopulator(new ClassPathResource("db/demo/demo-fixture.sql")).execute(dataSource);
    }
}
