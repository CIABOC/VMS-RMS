package lk.gov.ciaboc.rvm.mongo;

import lk.gov.ciaboc.rvm.audit.AuditEvent;
import org.bson.Document;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.mapping.event.AfterConvertCallback;
import org.springframework.data.mongodb.core.mapping.event.AfterSaveCallback;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.ArrayList;
import java.util.IdentityHashMap;
import java.util.Map;

/**
 * DEMO (branch demo/mongodb-atlas): stands in for JPA's automatic dirty checking.
 * <p>
 * The services were written for JPA: they load an entity, change it and rely on the change being
 * written when the transaction commits, without calling save(). Here every document loaded or saved
 * inside a read-write transaction is remembered with a snapshot, and just before the transaction
 * commits every document that differs from its snapshot is saved, in the same transaction.
 * {@link #flush()} does the same on demand (like {@code EntityManager.flush()}).
 */
@Component
public class UnitOfWork implements AfterConvertCallback<Object>, AfterSaveCallback<Object> {
    private static final Object KEY = UnitOfWork.class;

    private final ObjectProvider<MongoTemplate> template;

    public UnitOfWork(ObjectProvider<MongoTemplate> template) {
        this.template = template;
    }

    @Override
    public Object onAfterConvert(Object entity, Document document, String collection) {
        track(entity, collection);
        return entity;
    }

    @Override
    public Object onAfterSave(Object entity, Document document, String collection) {
        track(entity, collection);
        return entity;
    }

    /** Writes pending changes now, inside the current transaction. */
    public void flush() {
        Object s = TransactionSynchronizationManager.getResource(KEY);
        if (s instanceof State state) state.writeChanges();
    }

    private void track(Object entity, String collection) {
        if (entity instanceof AuditEvent) return;   // append-only, never changed
        if (!entity.getClass().isAnnotationPresent(org.springframework.data.mongodb.core.mapping.Document.class)) return;
        if (!TransactionSynchronizationManager.isSynchronizationActive()
                || !TransactionSynchronizationManager.isActualTransactionActive()
                || TransactionSynchronizationManager.isCurrentTransactionReadOnly()) return;
        State state = (State) TransactionSynchronizationManager.getResource(KEY);
        if (state == null) {
            state = new State();
            TransactionSynchronizationManager.bindResource(KEY, state);
            TransactionSynchronizationManager.registerSynchronization(state);
        }
        state.tracked.put(entity, new Tracked(collection, snapshot(entity)));
    }

    private Document snapshot(Object entity) {
        Document d = new Document();
        template.getObject().getConverter().write(entity, d);
        return d;
    }

    private record Tracked(String collection, Document snapshot) {}

    private final class State implements TransactionSynchronization {
        final Map<Object, Tracked> tracked = new IdentityHashMap<>();
        boolean flushing;

        void writeChanges() {
            if (flushing) return;
            flushing = true;
            try {
                for (Map.Entry<Object, Tracked> e : new ArrayList<>(tracked.entrySet())) {
                    if (!snapshot(e.getKey()).equals(e.getValue().snapshot())) {
                        template.getObject().save(e.getKey(), e.getValue().collection());   // re-tracked by onAfterSave
                    }
                }
            } finally {
                flushing = false;
            }
        }

        @Override
        public void beforeCommit(boolean readOnly) {
            if (!readOnly) writeChanges();
        }

        @Override
        public void afterCompletion(int status) {
            TransactionSynchronizationManager.unbindResourceIfPossible(KEY);
        }
    }
}
