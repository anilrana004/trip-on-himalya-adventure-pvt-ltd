package com.securetravels.crm.trip.dto;

import jakarta.validation.constraints.Size;

public record BatchLifecycleRequest(
        @Size(max = 3000) String notes,
        Boolean notifyTravellers
) {
}
