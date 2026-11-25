package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

/** Versioned visitor acknowledgement in English, Sinhala and Tamil. Versions are never edited, only superseded. */
@Document("acknowledgement_text")
@Getter
@Setter
public class AcknowledgementText implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;
    private int version;
    private String textEn;
    private String textSi;
    private String textTa;
    private boolean active;
    private Instant createdAt = Instant.now();
    private String createdBy;
}
