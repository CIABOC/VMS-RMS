package lk.gov.ciaboc.rvm.mongo;

/** An entity with a numeric id taken from a per-collection counter (like a PostgreSQL BIGSERIAL). */
public interface Sequenced {
    Long getId();

    void setId(Long id);
}
