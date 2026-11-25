package lk.gov.ciaboc.rvm.vehicle;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Document("vehicle_movement")
@Getter
@Setter
public class VehicleMovement implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    public static final String ENTRY = "ENTRY";
    public static final String EXIT = "EXIT";
    public static final String ADMITTED = "ADMITTED";
    public static final String DENIED = "DENIED";

    @Id
    private Long id;
    private Long vehicleId;
    private String direction;
    private String decision;
    private String reason;
    private Long visitId;
    private String driverName;
    private String gate;
    private Instant occurredAt = Instant.now();
    private String recordedBy;
}
