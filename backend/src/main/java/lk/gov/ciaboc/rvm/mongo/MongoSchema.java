package lk.gov.ciaboc.rvm.mongo;

import com.mongodb.client.MongoDatabase;
import com.mongodb.client.model.Collation;
import com.mongodb.client.model.CollationStrength;
import com.mongodb.client.model.IndexOptions;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.data.mongodb.MongoDatabaseFactory;
import org.springframework.stereotype.Component;

import java.util.List;

import static com.mongodb.client.model.Indexes.ascending;
import static com.mongodb.client.model.Indexes.compoundIndex;
import static com.mongodb.client.model.Indexes.descending;

/**
 * DEMO (branch demo/mongodb-atlas): the MongoDB counterpart of the Flyway migrations in /database.
 * Creates the indexes that carry the PostgreSQL unique rules (same names, so the friendly error
 * messages in GlobalExceptionHandler still apply) and the default system settings (V3).
 * Safe to run on every start.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class MongoSchema implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(MongoSchema.class);
    private static final Collation CASE_INSENSITIVE =
            Collation.builder().locale("en").collationStrength(CollationStrength.SECONDARY).build();

    private final MongoDatabaseFactory factory;

    public MongoSchema(MongoDatabaseFactory factory) {
        this.factory = factory;
    }

    @Override
    public void run(ApplicationArguments args) {
        MongoDatabase db = factory.getMongoDatabase();

        unique(db, "staff_user", "ux_staff_email", ascending("email"), null, CASE_INSENSITIVE);
        unique(db, "role_mapping", "ux_role_mapping", compoundIndex(ascending("ssoGroup"), ascending("role")), null, null);
        unique(db, "visitor_category", "ux_category_code", ascending("code"), null, null);
        unique(db, "acknowledgement_text", "ux_ack_version", ascending("version"), null, null);
        unique(db, "acknowledgement_text", "ux_ack_single_active", ascending("active"), new Document("active", true), null);

        unique(db, "visitor", "ux_visitor_identity", compoundIndex(ascending("idType"), ascending("idNumber")), null, CASE_INSENSITIVE);
        index(db, "visitor", "ix_visitor_name", ascending("fullName"));
        index(db, "visitor", "ix_visitor_mobile", ascending("mobile"));

        index(db, "appointment", "ix_appointment_host", compoundIndex(ascending("hostId"), ascending("startsAt")));

        unique(db, "visit", "ux_visit_token", compoundIndex(ascending("visitDate"), ascending("tokenNo")),
                new Document("tokenNo", new Document("$exists", true)), null);
        index(db, "visit", "ix_visit_date_status", compoundIndex(ascending("visitDate"), ascending("status")));
        index(db, "visit", "ix_visit_host", compoundIndex(ascending("hostId"), ascending("visitDate")));
        index(db, "visit_item", "ix_visit_item_visit", ascending("visitId"));

        unique(db, "device_custody", "ux_device_tag_held", ascending("tagNo"), new Document("status", "HELD"), null);
        index(db, "device_custody", "ix_device_visit", ascending("visitId"));

        unique(db, "vehicle", "ux_vehicle_plate", ascending("plateNo"), null, null);
        index(db, "vehicle_movement", "ix_movement_vehicle", compoundIndex(ascending("vehicleId"), descending("occurredAt")));
        index(db, "vehicle_movement", "ix_movement_time", ascending("occurredAt"));

        unique(db, "audit_event", "ux_audit_hash", ascending("hash"), null, null);
        // Two events can never follow the same event: the chain cannot fork under concurrent writes.
        unique(db, "audit_event", "ux_audit_prev_hash", ascending("prevHash"), null, null);
        index(db, "audit_event", "ix_audit_entity", compoundIndex(ascending("entityType"), ascending("entityId")));
        index(db, "audit_event", "ix_audit_time", ascending("occurredAt"));

        index(db, "visitor_card", "ix_visitor_card_visit", ascending("visitId"));
        unique(db, "visitor_card", "ux_visitor_card_active_uid", ascending("cardUid"), new Document("status", "ISSUED"), null);

        seedSettings(db);
    }

    private void seedSettings(MongoDatabase db) {
        var col = db.getCollection("system_setting");
        if (col.countDocuments() > 0) return;
        col.insertMany(List.of(
                setting("ID_SCAN_REUSE_DAYS", "180", "A stored identity scan may be reused for this many days before a fresh scan is required."),
                setting("HOST_RESPONSE_TIMEOUT_MINUTES", "15", "Raise a reception alert when a host has not responded within this many minutes."),
                setting("VEHICLE_MAX_STAY_HOURS", "12", "Raise a gate exception when a vehicle stays inside longer than this."),
                setting("MAX_VISITS_PER_HOST_PER_DAY", "25", "Registration is blocked once a host has this many visits on the same day."),
                setting("MAX_ITEMS_PER_VISIT", "20", "Maximum declared items that can be recorded against one visit."),
                setting("QUEUE_REFRESH_SECONDS", "10", "How often live screens (queue, host inbox, dashboards) refresh.")));
        log.info("Seeded default system settings");
    }

    private static Document setting(String key, String value, String description) {
        return new Document("_id", key).append("value", value).append("valueType", "INTEGER").append("description", description);
    }

    private static void unique(MongoDatabase db, String col, String name, Bson keys, Document partial, Collation collation) {
        IndexOptions o = new IndexOptions().name(name).unique(true);
        if (partial != null) o.partialFilterExpression(partial);
        if (collation != null) o.collation(collation);
        create(db, col, keys, o);
    }

    private static void index(MongoDatabase db, String col, String name, Bson keys) {
        create(db, col, keys, new IndexOptions().name(name));
    }

    private static void create(MongoDatabase db, String col, Bson keys, IndexOptions o) {
        try {
            db.getCollection(col).createIndex(keys, o);
        } catch (RuntimeException e) {
            log.warn("Could not create index {} on {}: {}", o.getName(), col, e.getMessage());
        }
    }
}
