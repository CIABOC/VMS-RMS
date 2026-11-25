package lk.gov.ciaboc.rvm.visit;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface VisitRepository extends MongoRepository<Visit, Long> {

    List<Visit> findByVisitDateOrderByIdAsc(LocalDate date);

    List<Visit> findByVisitDateAndStatusInOrderByIdAsc(LocalDate date, Collection<VisitStatus> statuses);

    List<Visit> findByVisitDateAndHostIdAndStatusInOrderByIdAsc(LocalDate date, Long hostId, Collection<VisitStatus> statuses);

    long countByVisitDateAndHostIdAndStatusNot(LocalDate date, Long hostId, VisitStatus status);

    /** Visitors still inside from earlier days (forgot to check out) are included in "in premises". */
    List<Visit> findByStatusOrderByEntryApprovedAtAsc(VisitStatus status);

    Optional<Visit> findFirstByVisitDateAndTokenNoNotNullOrderByTokenNoDesc(LocalDate date);

    default int maxToken(LocalDate date) {
        return findFirstByVisitDateAndTokenNoNotNullOrderByTokenNoDesc(date).map(Visit::getTokenNo).orElse(0);
    }
}
