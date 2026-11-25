package lk.gov.ciaboc.rvm.staff;

import lk.gov.ciaboc.rvm.security.Role;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;
import java.util.Optional;

public interface StaffUserRepository extends MongoRepository<StaffUser, Long> {
    Optional<StaffUser> findByEmailIgnoreCase(String email);

    @Query(value = "{ 'roles': ?0, 'active': true }", sort = "{ 'fullName': 1 }")
    List<StaffUser> findActiveByRole(Role role);

    List<StaffUser> findAllByOrderByFullNameAsc();
}
