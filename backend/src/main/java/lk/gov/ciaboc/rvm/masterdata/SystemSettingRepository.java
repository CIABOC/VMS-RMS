package lk.gov.ciaboc.rvm.masterdata;

import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface SystemSettingRepository extends MongoRepository<SystemSetting, String> {
    List<SystemSetting> findAllByOrderByKeyAsc();
}
