package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface VisitorCategoryRepository extends MongoRepository<VisitorCategory, Long> {
    List<VisitorCategory> findAllByOrderByNameAsc();

    List<VisitorCategory> findByActiveTrueOrderByNameAsc();
}
