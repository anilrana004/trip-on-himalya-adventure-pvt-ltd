package com.securetravels.crm.trip;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BatchRepository extends JpaRepository<Batch, UUID> {

    List<Batch> findByTripIdOrderByDepartureDateAsc(UUID tripId);

    Optional<Batch> findByTripIdAndDepartureDate(UUID tripId, LocalDate departureDate);

    /** Serialises seat-pool writes (I3) — booking/confirm/cancel/sweep all go through this. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from Batch b where b.id = :id")
    Optional<Batch> findWithLockById(@Param("id") UUID id);

    /**
     * Module 3 — candidates for the minimum-viable-group sweep. Narrow by the
     * V11 latch and the departure window in SQL so the sweep never loads the
     * whole (ever-growing) batch table, and so an already-alerted departure is
     * never even considered twice.
     */
    @Query("""
            select b from Batch b
            where b.minGroupAlertedAt is null
              and b.status = com.securetravels.crm.trip.Batch.Status.OPEN
              and b.departureDate >= :today
              and b.departureDate <= :horizon
            order by b.departureDate asc
            """)
    List<Batch> findMinGroupAlertCandidates(@Param("today") LocalDate today, @Param("horizon") LocalDate horizon);

    /** Calendar / dashboard: departures in a date window, cancelled excluded. */
    @Query("""
            select b from Batch b
            where b.departureDate >= :from
              and b.departureDate <= :to
              and b.status <> com.securetravels.crm.trip.Batch.Status.CANCELLED
            order by b.departureDate asc
            """)
    List<Batch> findUpcomingBetween(@Param("from") LocalDate from, @Param("to") LocalDate to);

    /** Same window, including cancelled departures, for the batch desk. */
    @Query("""
            select b from Batch b
            where b.departureDate >= :from
              and b.departureDate <= :to
            order by b.departureDate asc
            """)
    List<Batch> findInWindow(@Param("from") LocalDate from, @Param("to") LocalDate to);

    @Query("""
            select b from Batch b
            where b.departureDate >= :from
              and b.status in (com.securetravels.crm.trip.Batch.Status.OPEN,
                               com.securetravels.crm.trip.Batch.Status.CLOSED)
            order by b.departureDate asc
            """)
    List<Batch> findActiveUpcoming(@Param("from") LocalDate from);
}