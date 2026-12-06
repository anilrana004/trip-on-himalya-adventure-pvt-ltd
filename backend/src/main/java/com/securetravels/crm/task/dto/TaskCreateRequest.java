package com.securetravels.crm.task.dto;

import com.securetravels.crm.task.Task;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.UUID;

/**
 * Manager-assigned work. Exactly one of {@code assigneeId} or
 * {@code assignToTeam=true} (one row per active sales member).
 */
public record TaskCreateRequest(
        @NotBlank(message = "title is required")
        @Size(max = 200, message = "title too long")
        String title,

        @Size(max = 2000, message = "details too long")
        String notes,

        @NotNull(message = "dueAt is required")
        Instant dueAt,

        Task.Priority priority,

        /** Optional link back to a lead so the task opens the real record. */
        UUID leadId,

        UUID assigneeId,

        Boolean assignToTeam
) {
}
