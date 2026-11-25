package lk.gov.ciaboc.rvm.vehicle;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.time.Instant;
import java.util.List;

public interface VehicleMovementRepository extends MongoRepository<VehicleMovement, Long> {
    List<VehicleMovement> findByVehicleIdOrderByOccurredAtDescIdDesc(Long vehicleId, Pageable pageable);

    List<VehicleMovement> findByOccurredAtGreaterThanEqualOrderByOccurredAtDescIdDesc(Instant since, Pageable pageable);
}
