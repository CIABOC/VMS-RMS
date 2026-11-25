package lk.gov.ciaboc.rvm.audit;

import com.fasterxml.jackson.annotation.JsonIgnore;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Document("audit_event")
@Getter
@Setter
public class AuditEvent implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;

    /** Stored as a BSON date (milliseconds) for searching. */
    private Instant occurredAt;
    /**
     * DEMO (MongoDB): the exact time as text. The hash covers the time to the microsecond
     * (PostgreSQL precision), which a BSON date cannot hold, so this keeps the chain verifiable.
     */
    @JsonIgnore
    private String occurredAtExact;
    private String actor;
    private String action;
    private String entityType;
    private String entityId;
    private String details;
    private String prevHash;
    private String hash;

    public Instant getOccurredAt() {
        return occurredAtExact != null ? Instant.parse(occurredAtExact) : occurredAt;
    }

    public void setOccurredAt(Instant occurredAt) {
        this.occurredAt = occurredAt;
        this.occurredAtExact = occurredAt == null ? null : occurredAt.toString();
    }
}
