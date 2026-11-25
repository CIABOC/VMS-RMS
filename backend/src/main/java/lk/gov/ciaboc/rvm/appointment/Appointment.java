package lk.gov.ciaboc.rvm.appointment;

import lk.gov.ciaboc.rvm.mongo.References;
import lk.gov.ciaboc.rvm.mongo.Sequenced;
import lk.gov.ciaboc.rvm.staff.StaffUser;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Transient;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

@Document("appointment")
@Getter
@Setter
public class Appointment implements Sequenced {
    public static final String SCHEDULED = "SCHEDULED";
    public static final String CANCELLED = "CANCELLED";
    public static final String COMPLETED = "COMPLETED";

    @Id
    private Long id;

    // DEMO (MongoDB): the document stores the host's id; the StaffUser is loaded by References.
    private Long hostId;
    @Transient
    private StaffUser host;

    private Long visitorId;
    private String visitorName;
    private String purpose;
    private Instant startsAt;
    private Instant endsAt;
    private String status = SCHEDULED;
    private Instant createdAt = Instant.now();
    private String createdBy;

    public StaffUser getHost() {
        if (host == null && hostId != null) host = References.staff(hostId);
        return host;
    }

    public void setHost(StaffUser host) {
        this.host = host;
        this.hostId = host == null ? null : host.getId();
    }

    /** Sets the loaded host without changing the stored id. */
    public void attach(StaffUser host) {
        if (host != null) this.host = host;
    }
}
