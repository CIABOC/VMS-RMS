package lk.gov.ciaboc.rvm.mongo;

import jakarta.annotation.PostConstruct;
import lk.gov.ciaboc.rvm.appointment.Appointment;
import lk.gov.ciaboc.rvm.appointment.AppointmentRepository;
import lk.gov.ciaboc.rvm.masterdata.VisitorCategory;
import lk.gov.ciaboc.rvm.masterdata.VisitorCategoryRepository;
import lk.gov.ciaboc.rvm.staff.StaffUser;
import lk.gov.ciaboc.rvm.staff.StaffUserRepository;
import lk.gov.ciaboc.rvm.visit.Visit;
import lk.gov.ciaboc.rvm.visitor.Visitor;
import lk.gov.ciaboc.rvm.visitor.VisitorRepository;
import org.aspectj.lang.annotation.AfterReturning;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * DEMO (branch demo/mongodb-atlas): resolves the links that JPA used to join
 * (visit -> visitor, category, host, appointment; appointment -> host).
 * <p>
 * Documents store only the linked id. Whenever the Visit or Appointment repository returns results,
 * the linked documents are loaded in one query per kind (not one per row, which would be slow over
 * the network to Atlas). Anything not loaded that way is fetched on first access by the getters.
 */
@Aspect
@Component
public class References {
    private static References instance;

    private final ObjectProvider<VisitorRepository> visitors;
    private final ObjectProvider<StaffUserRepository> staff;
    private final ObjectProvider<VisitorCategoryRepository> categories;
    private final ObjectProvider<AppointmentRepository> appointments;

    public References(ObjectProvider<VisitorRepository> visitors, ObjectProvider<StaffUserRepository> staff,
                      ObjectProvider<VisitorCategoryRepository> categories,
                      ObjectProvider<AppointmentRepository> appointments) {
        this.visitors = visitors;
        this.staff = staff;
        this.categories = categories;
        this.appointments = appointments;
    }

    @PostConstruct
    void init() {
        instance = this;
    }

    // ------------------------------------------------------------------ single lookups (lazy getters)
    public static Visitor visitor(Long id) {
        return id == null ? null : instance.visitors.getObject().findById(id).orElse(null);
    }

    public static StaffUser staff(Long id) {
        return id == null ? null : instance.staff.getObject().findById(id).orElse(null);
    }

    public static VisitorCategory category(Long id) {
        return id == null ? null : instance.categories.getObject().findById(id).orElse(null);
    }

    public static Appointment appointment(Long id) {
        return id == null ? null : instance.appointments.getObject().findById(id).orElse(null);
    }

    // ------------------------------------------------------------------ batch loading of query results
    @AfterReturning(pointcut = "(target(lk.gov.ciaboc.rvm.visit.VisitRepository) "
            + "|| target(lk.gov.ciaboc.rvm.appointment.AppointmentRepository)) && !execution(* save*(..))", returning = "result")
    public void afterQuery(Object result) {
        List<Object> rows = new ArrayList<>();
        if (result instanceof Optional<?> o) o.ifPresent(rows::add);
        else if (result instanceof Iterable<?> it) it.forEach(rows::add);
        else if (result != null) rows.add(result);

        List<Visit> vs = rows.stream().filter(Visit.class::isInstance).map(Visit.class::cast).toList();
        List<Appointment> as = rows.stream().filter(Appointment.class::isInstance).map(Appointment.class::cast).toList();
        if (!vs.isEmpty()) hydrateVisits(vs);
        if (!as.isEmpty()) hydrateAppointments(as);
    }

    private void hydrateVisits(List<Visit> vs) {
        Map<Long, Visitor> visitorMap = byId(visitors.getObject().findAllById(ids(vs, Visit::getVisitorId)), Visitor::getId);
        Map<Long, VisitorCategory> categoryMap = byId(categories.getObject().findAllById(ids(vs, Visit::getCategoryId)), VisitorCategory::getId);
        Map<Long, StaffUser> staffMap = byId(staff.getObject().findAllById(ids(vs, Visit::getHostId)), StaffUser::getId);
        Set<Long> apptIds = ids(vs, Visit::getAppointmentId);
        Map<Long, Appointment> apptMap = apptIds.isEmpty() ? new HashMap<>()
                : byId(appointments.getObject().findAllById(apptIds), Appointment::getId);
        for (Visit v : vs) {
            v.attach(visitorMap.get(v.getVisitorId()), categoryMap.get(v.getCategoryId()),
                    staffMap.get(v.getHostId()), apptMap.get(v.getAppointmentId()));
        }
    }

    private void hydrateAppointments(List<Appointment> as) {
        Map<Long, StaffUser> staffMap = byId(staff.getObject().findAllById(ids(as, Appointment::getHostId)), StaffUser::getId);
        for (Appointment a : as) a.attach(staffMap.get(a.getHostId()));
    }

    private static <T> Set<Long> ids(Collection<T> rows, Function<T, Long> id) {
        return rows.stream().map(id).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    private static <T> Map<Long, T> byId(List<T> list, Function<T, Long> id) {
        return list.stream().collect(Collectors.toMap(id, Function.identity(), (a, b) -> a));
    }
}
