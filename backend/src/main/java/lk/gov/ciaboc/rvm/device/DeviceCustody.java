package lk.gov.ciaboc.rvm.device;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Document("device_custody")
@Getter
@Setter
public class DeviceCustody implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    public static final String HELD = "HELD";
    public static final String RETURNED = "RETURNED";

    @Id
    private Long id;
    private Long visitId;
    private String tagNo;
    private String deviceType;
    private String description;
    private String status = HELD;
    private Instant receivedAt = Instant.now();
    private String receivedBy;
    private Instant returnedAt;
    private String returnedBy;
}
