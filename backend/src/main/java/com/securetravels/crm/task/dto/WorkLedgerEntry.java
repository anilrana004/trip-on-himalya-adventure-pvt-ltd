package com.securetravels.crm.task.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * One thing a team member did, read from the records the CRM already owns:
 * call attempts, lead audit rows (follow-up done / scheduled) and tasks.
 *
 * <p>{@code kind}: CALL, FOLLOWUP_DONE, FOLLOWUP_SET, TASK_DONE, TASK_ASSIGNED.
 * {@code detail}/{@code extra} meaning by kind — CALL: outcome; FOLLOWUP_SET: new/previous time;
 * TASK_DONE: title/type; TASK_ASSIGNED: title/assignee name.
 */
public record WorkLedgerEntry(
        Instant at,
        UUID actorId,
        String actorName,
        String kind,
        UUID leadId,
        String leadName,
        String detail,
        String extra,
        String notes
) {
}
