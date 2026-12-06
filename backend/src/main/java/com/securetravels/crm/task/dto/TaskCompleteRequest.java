package com.securetravels.crm.task.dto;

import jakarta.validation.constraints.Size;

/** Optional outcome note when closing a task. */
public record TaskCompleteRequest(
        @Size(max = 2000, message = "notes too long")
        String notes
) {
}
