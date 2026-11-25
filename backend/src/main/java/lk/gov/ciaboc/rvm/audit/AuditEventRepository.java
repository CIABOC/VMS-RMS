package lk.gov.ciaboc.rvm.audit;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

public interface AuditEventRepository extends MongoRepository<AuditEvent, Long> {
    Optional<AuditEvent> findTopByOrderByIdDesc();

    List<AuditEvent> findByEntityTypeAndEntityIdOrderByIdAsc(String entityType, String entityId);

    @Query(value = "{}", sort = "{ '_id': 1 }")
    Stream<AuditEvent> streamAllInOrder();
}
