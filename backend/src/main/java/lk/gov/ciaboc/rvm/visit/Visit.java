package lk.gov.ciaboc.rvm.visit;

import lk.gov.ciaboc.rvm.appointment.Appointment;
import lk.gov.ciaboc.rvm.masterdata.VisitorCategory;
import lk.gov.ciaboc.rvm.mongo.References;
import lk.gov.ciaboc.rvm.mongo.Sequenced;
import lk.gov.ciaboc.rvm.staff.StaffUser;
import lk.gov.ciaboc.rvm.visitor.Visitor;
import lombok.Getter;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Transient;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.time.LocalDate;

@Document("visit")
@Getter
@Setter
public class Visit implements Sequenced {
    @Id
    private Long id;

    // DEMO (MongoDB): the document stores the linked ids; the linked objects are loaded by References
    // (in batches for query results, otherwise on first access by the getters below).
    private Long visitorId;
    private Long categoryId;
    private Long hostId;
    private Long appointmentId;
    @Transient
    private Visitor visitor;
    @Transient
    private VisitorCategory category;
    @Transient
    private StaffUser host;
    @Transient
    private Appointment appointment;

    private String purpose;
    private LocalDate visitDate;
    private Integer tokenNo;

    private VisitStatus status;

    private String idVerification;
    private String idVerificationNote;
    private Instant verifiedAt;
    private String verifiedBy;

    private Long ackTextId;
    private String ackLanguage;
    private String signaturePng;
    private Instant signedAt;

    private String hostResponseNote;
    private Instant hostRespondedAt;
    private Instant delayUntil;

    private String badgeNo;
    private Instant entryApprovedAt;
    private String entryApprovedBy;
    private Instant checkedOutAt;

    private Instant createdAt = Instant.now();
    private String createdBy;

    public Visitor getVisitor() {
        if (visitor == null && visitorId != null) visitor = References.visitor(visitorId);
        return visitor;
    }

    public void setVisitor(Visitor visitor) {
        this.visitor = visitor;
        this.visitorId = visitor == null ? null : visitor.getId();
    }

    public VisitorCategory getCategory() {
        if (category == null && categoryId != null) category = References.category(categoryId);
        return category;
    }

    public void setCategory(VisitorCategory category) {
        this.category = category;
        this.categoryId = category == null ? null : category.getId();
    }

    public StaffUser getHost() {
        if (host == null && hostId != null) host = References.staff(hostId);
        return host;
    }

    public void setHost(StaffUser host) {
        this.host = host;
        this.hostId = host == null ? null : host.getId();
    }

    public Appointment getAppointment() {
        if (appointment == null && appointmentId != null) appointment = References.appointment(appointmentId);
        return appointment;
    }

    public void setAppointment(Appointment appointment) {
        this.appointment = appointment;
        this.appointmentId = appointment == null ? null : appointment.getId();
    }

    /** Sets already-loaded linked objects without changing the stored ids. */
    public void attach(Visitor visitor, VisitorCategory category, StaffUser host, Appointment appointment) {
        if (visitor != null) this.visitor = visitor;
        if (category != null) this.category = category;
        if (host != null) this.host = host;
        if (appointment != null) this.appointment = appointment;
    }
}
