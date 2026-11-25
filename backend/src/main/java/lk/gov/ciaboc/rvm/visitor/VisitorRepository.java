package lk.gov.ciaboc.rvm.visitor;

import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;

import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

public interface VisitorRepository extends MongoRepository<Visitor, Long> {

    /** Name, document number or mobile contains the term (case-insensitive). */
    default List<Visitor> search(String q, Pageable pageable) {
        return searchRegex(escape(q), pageable);
    }

    @Query(value = """
            { '$or': [ { 'fullName': { '$regex': ?0, '$options': 'i' } },
                       { 'idNumber': { '$regex': ?0, '$options': 'i' } },
                       { 'mobile':   { '$regex': ?0 } } ] }
            """, sort = "{ 'fullName': 1 }")
    List<Visitor> searchRegex(String regex, Pageable pageable);

    Optional<Visitor> findFirstByIdTypeAndIdNumberIgnoreCase(String idType, String idNumber);

    default Optional<Visitor> findByIdentity(String idType, String idNumber) {
        return findFirstByIdTypeAndIdNumberIgnoreCase(idType, idNumber);
    }

    /** Possible duplicates: same document number under any type, same mobile, or same name. */
    default List<Visitor> possibleDuplicates(String idNumber, String mobile, String fullName, Pageable pageable) {
        return possibleDuplicatesRegex("^" + escape(idNumber) + "$",
                mobile == null || mobile.isEmpty() ? "\u0000no-mobile" : mobile,
                "^" + escape(fullName) + "$", pageable);
    }

    @Query(value = """
            { '$or': [ { 'idNumber': { '$regex': ?0, '$options': 'i' } },
                       { 'mobile': ?1 },
                       { 'fullName': { '$regex': ?2, '$options': 'i' } } ] }
            """, sort = "{ 'fullName': 1 }")
    List<Visitor> possibleDuplicatesRegex(String idNumberRegex, String mobile, String fullNameRegex, Pageable pageable);

    private static String escape(String s) {
        return s == null ? "" : Pattern.quote(s);
    }
}
