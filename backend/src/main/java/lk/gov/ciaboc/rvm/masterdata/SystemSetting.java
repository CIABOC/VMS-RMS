package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;

@Document("system_setting")
@Getter
@Setter
public class SystemSetting {
    @Id
    private String key;
    private String value;
    private String valueType;
    private String description;
    private Instant updatedAt;
    private String updatedBy;
}
