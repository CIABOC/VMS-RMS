package lk.gov.ciaboc.rvm.staff;

import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;
import lk.gov.ciaboc.rvm.security.Role;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.EnumSet;
import java.util.Set;

@Document("staff_user")
@Getter
@Setter
public class StaffUser implements lk.gov.ciaboc.rvm.mongo.Sequenced {
    @Id
    private Long id;

    private String email;
    private String fullName;
    private String designation;
    private String department;
    private String mobile;
    private boolean active = true;
    private Instant createdAt = Instant.now();

    private Set<Role> roles = EnumSet.noneOf(Role.class);
}
