package lk.gov.ciaboc.rvm.mongo;

import com.mongodb.client.model.FindOneAndUpdateOptions;
import com.mongodb.client.model.ReturnDocument;
import com.mongodb.client.model.Updates;
import org.bson.Document;
import org.springframework.core.Ordered;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.data.mongodb.core.mapping.event.BeforeConvertCallback;
import org.springframework.stereotype.Component;

import static com.mongodb.client.model.Filters.eq;

/**
 * Gives new documents the next number from the "counters" collection, so ids stay numeric
 * (the frontend, links and imported PostgreSQL rows keep working unchanged).
 * The counter is updated outside the request transaction, like a PostgreSQL sequence,
 * so concurrent requests never conflict on it.
 */
@Component
public class SequenceIdCallback implements BeforeConvertCallback<Object>, Ordered {
    public static final String COUNTERS = "counters";

    private final MongoDatabaseFactory factory;

    public SequenceIdCallback(MongoDatabaseFactory factory) {
        this.factory = factory;
    }

    @Override
    public Object onBeforeConvert(Object entity, String collection) {
        if (entity instanceof Sequenced s && s.getId() == null) {
            s.setId(next(collection));
        }
        return entity;
    }

    long next(String collection) {
        // getMongoDatabase() is not bound to the transaction session.
        Document d = factory.getMongoDatabase().getCollection(COUNTERS).findOneAndUpdate(
                eq("_id", collection), Updates.inc("seq", 1L),
                new FindOneAndUpdateOptions().upsert(true).returnDocument(ReturnDocument.AFTER));
        return ((Number) d.get("seq")).longValue();
    }

    @Override
    public int getOrder() {
        return Ordered.HIGHEST_PRECEDENCE;
    }
}
