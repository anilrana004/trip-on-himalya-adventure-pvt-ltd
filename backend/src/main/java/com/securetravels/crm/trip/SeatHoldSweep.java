package com.securetravels.crm.trip;

import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.notification.Notification;
import com.securetravels.crm.notification.NotificationRepository;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Releases provisional seats whose 2-hour hold expired without a confirmed
 * booking. Each release happens inside the batch row's PESSIMISTIC_WRITE
 * lock so seats and the derived pool stay consistent (I3).
 */
@Component
public class SeatHoldSweep {

    private static final Logger log = LoggerFactory.getLogger(SeatHoldSweep.class);

    private final SeatHoldRepository seatHolds;
    private final BatchRepository batches;
    private final AuditService auditService;
    private final BatchWaitlistRepository waitlists;
    private final TripRepository trips;
    private final UserRepository users;
    private final NotificationRepository notifications;

    public SeatHoldSweep(SeatHoldRepository seatHolds, BatchRepository batches, AuditService auditService) {
        this(seatHolds, batches, auditService, null, null, null, null);
    }

    @Autowired
    public SeatHoldSweep(SeatHoldRepository seatHolds, BatchRepository batches, AuditService auditService,
                         BatchWaitlistRepository waitlists, TripRepository trips,
                         UserRepository users, NotificationRepository notifications) {
        this.seatHolds = seatHolds;
        this.batches = batches;
        this.auditService = auditService;
        this.waitlists = waitlists;
        this.trips = trips;
        this.users = users;
        this.notifications = notifications;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 30_000)
    @Transactional
    public void releaseExpired() {
        Instant now = Instant.now();
        List<SeatHold> expired = seatHolds.findByStatusAndHeldUntilBefore(SeatHold.Status.HELD, now);
        if (expired.isEmpty()) return;

        for (SeatHold hold : expired) {
            batches.findWithLockById(hold.getBatchId()).ifPresent(batch -> {
                boolean wasFull = batch.seatsAvailable() == 0;
                batch.setSeatsBooked(Math.max(0, batch.getSeatsBooked() - hold.getNumSeats()));
                if (wasFull && batch.getStatus() == Batch.Status.CLOSED) {
                    batch.setStatus(Batch.Status.OPEN);
                    auditService.statusChange("BATCH", batch.getId(), "status", "CLOSED", "OPEN");
                }
                batches.save(batch);
                notifyWaitlistIfReady(batch);
            });
            hold.mark(SeatHold.Status.EXPIRED);
            seatHolds.save(hold);
            log.info("[seat-hold] expired hold={} batch={} seats={}", hold.getId(), hold.getBatchId(), hold.getNumSeats());
        }
    }

    private void notifyWaitlistIfReady(Batch batch) {
        if (waitlists == null || notifications == null || users == null || trips == null) return;
        if (batch.seatsAvailable() <= 0) return;
        long fitCount = waitlists.findByBatchIdAndStatusInOrderByPriorityScoreDescCreatedAtAsc(
                        batch.getId(), List.of(BatchWaitlist.Status.WAITING)).stream()
                .filter(w -> w.getNumSeats() <= batch.seatsAvailable())
                .count();
        if (fitCount == 0) return;
        String tripName = trips.findById(batch.getTripId()).map(Trip::getName).orElse("Trip");
        String title = "Expired hold opened seats: " + tripName + " " + batch.getDepartureDate();
        String body = batch.seatsAvailable() + " seat(s) freed on " + tripName + " ("
                + batch.getDepartureDate() + "). " + fitCount + " waitlisted party(ies) ready to promote.";
        users.findFirstByRoleOrderByCreatedAtAsc(Role.MANAGER)
                .or(() -> users.findFirstByRoleOrderByCreatedAtAsc(Role.OPS))
                .ifPresent(target -> notifications.save(
                        new Notification(target.getId(), Notification.Channel.IN_APP, title, body, "/batches")));
    }
}