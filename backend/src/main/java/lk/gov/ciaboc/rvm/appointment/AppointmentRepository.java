package lk.gov.ciaboc.rvm.appointment;

import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.time.Instant;
import java.util.List;

public interface AppointmentRepository extends MongoRepository<Appointment, Long> {

    @Query(value = "{ 'startsAt': { '$lt': ?1 }, 'endsAt': { '$gt': ?0 } }", sort = "{ 'startsAt': 1 }")
    List<Appointment> findInRange(Instant from, Instant to);

    @Query(value = "{ 'hostId': ?0, 'startsAt': { '$lt': ?2 }, 'endsAt': { '$gt': ?1 } }", sort = "{ 'startsAt': 1 }")
    List<Appointment> findInRangeForHost(Long hostId, Instant from, Instant to);

    @Query(value = "{ 'hostId': ?0, 'status': 'SCHEDULED', 'startsAt': { '$lt': ?2 }, 'endsAt': { '$gt': ?1 } }", exists = true)
    boolean overlaps(Long hostId, Instant startsAt, Instant endsAt);
}
