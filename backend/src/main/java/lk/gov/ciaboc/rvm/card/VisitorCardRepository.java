package lk.gov.ciaboc.rvm.card;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface VisitorCardRepository extends MongoRepository<VisitorCard, Long> {
    List<VisitorCard> findByVisitIdOrderByIssuedAtDesc(Long visitId);

    Optional<VisitorCard> findFirstByVisitIdAndStatus(Long visitId, String status);

    Optional<VisitorCard> findFirstByCardUidAndStatus(String cardUid, String status);
}
