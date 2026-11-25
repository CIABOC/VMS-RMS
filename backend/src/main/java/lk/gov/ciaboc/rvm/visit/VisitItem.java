package lk.gov.ciaboc.rvm.visit;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** An item a visitor declares on arrival (documents, parcels, equipment). */
@Document("visit_item")
@Getter
@Setter
public class VisitItem implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;
    private Long visitId;
    private String description;
    private int quantity = 1;
    private Instant recordedAt = Instant.now();
    private String recordedBy;
}
