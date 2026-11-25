package lk.gov.ciaboc.rvm.mongo;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.converter.Converter;
import org.springframework.data.convert.ReadingConverter;
import org.springframework.data.convert.WritingConverter;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.data.mongodb.MongoTransactionManager;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;

/**
 * DEMO (branch demo/mongodb-atlas): MongoDB Atlas wiring.
 * Atlas clusters are replica sets, so multi-document transactions work and every existing
 * {@code @Transactional} keeps its meaning (all writes of a request commit or roll back together).
 */
@Configuration
public class MongoConfig {

    @Bean
    MongoTransactionManager transactionManager(MongoDatabaseFactory factory) {
        return new MongoTransactionManager(factory);
    }

    /**
     * Dates without a time (visit date, date of birth) are stored as midnight UTC, independent of the
     * server's time zone, so the importer and the application always agree on the stored value.
     */
    @Bean
    MongoCustomConversions mongoCustomConversions() {
        return new MongoCustomConversions(List.of(new LocalDateWriter(), new LocalDateReader()));
    }

    @WritingConverter
    static class LocalDateWriter implements Converter<LocalDate, Date> {
        @Override
        public Date convert(LocalDate d) {
            return Date.from(d.atStartOfDay(ZoneOffset.UTC).toInstant());
        }
    }

    @ReadingConverter
    static class LocalDateReader implements Converter<Date, LocalDate> {
        @Override
        public LocalDate convert(Date d) {
            return d.toInstant().atZone(ZoneOffset.UTC).toLocalDate();
        }
    }
}
