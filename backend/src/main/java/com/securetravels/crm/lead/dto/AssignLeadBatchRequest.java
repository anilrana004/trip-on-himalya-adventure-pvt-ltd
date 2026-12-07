package com.securetravels.crm.lead.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record AssignLeadBatchRequest(
        UUID batchId,
        @Min(0) @Max(90) Integer dateFlexibilityDays,
        Boolean syncTravelDate,
        @Size(max = 500) String notes
) {
}
