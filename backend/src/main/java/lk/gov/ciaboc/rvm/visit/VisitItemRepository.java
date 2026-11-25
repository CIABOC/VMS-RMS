package lk.gov.ciaboc.rvm.visit;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface VisitItemRepository extends MongoRepository<VisitItem, Long> {
    List<VisitItem> findByVisitIdOrderByIdAsc(Long visitId);

    long countByVisitId(Long visitId);
}
