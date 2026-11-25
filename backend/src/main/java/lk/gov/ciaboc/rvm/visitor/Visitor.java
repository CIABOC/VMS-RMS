package lk.gov.ciaboc.rvm.visitor;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.time.LocalDate;

@Document("visitor")
@Getter
@Setter
public class Visitor implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;
    private String fullName;
    private String idType;
    private String idNumber;
    private String mobile;
    private String email;
    private String organization;
    private String address;
    private LocalDate dateOfBirth;

    // The scan bytes are deliberately kept out of this document so searches never load them.
    // DEMO (MongoDB): VisitorController keeps them in the "visitor_id_scan" collection (_id = visitor id).
    private Instant idScanAt;

    private Instant createdAt = Instant.now();
    private String createdBy;

    public boolean isHasIdScan() {
        return idScanAt != null;
    }
}
