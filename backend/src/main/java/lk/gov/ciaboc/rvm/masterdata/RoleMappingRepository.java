package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface RoleMappingRepository extends MongoRepository<RoleMapping, Long> {
    List<RoleMapping> findAllByOrderBySsoGroupAsc();
}
