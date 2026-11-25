package lk.gov.ciaboc.rvm.vehicle;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface VehicleRepository extends MongoRepository<Vehicle, Long> {
    Optional<Vehicle> findByPlateNo(String plateNo);

    List<Vehicle> findByFlaggedTrueOrBlockedTrueOrderByPlateNoAsc();
}
