package lk.gov.ciaboc.rvm.audit;

import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.regex.Pattern;

/** Screen 15 - audit log. */
@RestController
@RequestMapping("/api/audit")
@PreAuthorize("hasAnyRole('SYSTEM_ADMIN','SECURITY_SUPERVISOR')")
public class AuditController {
    private final MongoTemplate mongo;
    private final AuditService audit;

    public AuditController(MongoTemplate mongo, AuditService audit) {
        this.mongo = mongo;
        this.audit = audit;
    }

    public record PageResult<T>(List<T> items, int page, int size, long total, int totalPages) {}

    @GetMapping
    public PageResult<AuditEvent> search(@RequestParam(required = false) String actor,
                                         @RequestParam(required = false) String action,
                                         @RequestParam(required = false) String entityType,
                                         @RequestParam(required = false) String entityId,
                                         @RequestParam(required = false) Instant from,
                                         @RequestParam(required = false) Instant to,
                                         @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "50") int size) {
        Criteria c = new Criteria();
        if (notBlank(actor)) c.and("actor").regex(Pattern.quote(actor), "i");
        if (notBlank(action)) c.and("action").is(action);
        if (notBlank(entityType)) c.and("entityType").is(entityType);
        if (notBlank(entityId)) c.and("entityId").is(entityId);
        if (from != null || to != null) {
            Criteria t = c.and("occurredAt");
            if (from != null) t.gte(from);
            if (to != null) t.lt(to);
        }
        int p = Math.max(page, 0);
        int s = Math.min(Math.max(size, 1), 200);
        long total = mongo.count(Query.query(c), AuditEvent.class);
        List<AuditEvent> items = mongo.find(Query.query(c).with(Sort.by(Sort.Direction.DESC, "id"))
                .skip((long) p * s).limit(s), AuditEvent.class);
        return new PageResult<>(items, p, s, total, (int) ((total + s - 1) / s));
    }

    @GetMapping("/actions")
    public List<String> actions() {
        return mongo.findDistinct(new Query(), "action", AuditEvent.class, String.class).stream().sorted().toList();
    }

    @GetMapping("/verify")
    public AuditService.ChainCheck verify() {
        return audit.verifyChain();
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }
}
