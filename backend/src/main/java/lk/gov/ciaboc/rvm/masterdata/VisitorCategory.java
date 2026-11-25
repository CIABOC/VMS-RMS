package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

@Document("visitor_category")
@Getter
@Setter
public class VisitorCategory implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;
    private String code;
    private String name;
    private boolean requiresAppointment;
    private boolean requiresDeviceCustody;
    private boolean active = true;
}
