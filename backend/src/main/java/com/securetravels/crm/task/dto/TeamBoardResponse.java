package com.securetravels.crm.task.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Manager board: one row per active sales member. Queue numbers (overdue /
 * today / next 7 days / unscheduled) are live as of {@code generatedAt};
 * activity numbers (done / moved / calls / tasksDone) cover {@code day} (IST).
 */
public record TeamBoardResponse(
        String day,
        Instant generatedAt,
        List<Rep> reps,
        long unassignedLeads,
        /** Queue left on leads whose owner is unassigned, inactive or not in sales — so the board adds up to the queue. */
        Rep otherOwners
) {
    public record Rep(
            UUID userId,
            String fullName,
            long openLeads,
            long followUpsOverdue,
            long followUpsToday,
            long followUpsUpcoming,
            long unscheduledLeads,
            Instant oldestOverdueAt,
            long followUpsDone,
            long followUpsMoved,
            long callsLogged,
            long callsConnected,
            long tasksOpen,
            long tasksOverdue,
            long managerTasksOpen,
            long tasksDone,
            Instant lastActivityAt
    ) {
    }
}
