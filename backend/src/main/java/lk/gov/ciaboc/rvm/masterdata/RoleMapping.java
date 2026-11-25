package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lk.gov.ciaboc.rvm.security.Role;
import lombok.Getter;
import lombok.Setter;

/** SSO directory group -> application role. Consumed by the SSO integration once merged. */
@Document("role_mapping")
@Getter
@Setter
public class RoleMapping implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;
    private String ssoGroup;
    private Role role;
}
