package com.securetravels.crm.booking.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record BookingTransferBatchRequest(
        @NotNull(message = "targetBatchId is required")
        UUID targetBatchId,
        Boolean switchTrip,
        @Size(max = 500)
        String reason
) {
}
