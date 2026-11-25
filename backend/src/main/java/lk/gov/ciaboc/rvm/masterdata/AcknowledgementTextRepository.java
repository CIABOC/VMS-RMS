package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;

import java.util.List;
import java.util.Optional;

public interface AcknowledgementTextRepository extends MongoRepository<AcknowledgementText, Long> {
    Optional<AcknowledgementText> findFirstByActiveTrue();

    List<AcknowledgementText> findAllByOrderByVersionDesc();

    Optional<AcknowledgementText> findFirstByOrderByVersionDesc();

    default int maxVersion() {
        return findFirstByOrderByVersionDesc().map(AcknowledgementText::getVersion).orElse(0);
    }

    @Query("{ 'active': true }")
    @Update("{ '$set': { 'active': false } }")
    long deactivateAll();
}
