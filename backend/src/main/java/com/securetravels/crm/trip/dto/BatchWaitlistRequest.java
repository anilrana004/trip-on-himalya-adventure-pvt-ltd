package com.securetravels.crm.trip.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record BatchWaitlistRequest(
        UUID leadId,
        @Size(max = 200) String customerName,
        @Size(max = 30) String mobileNumber,
        @Email @Size(max = 255) String email,
        @Min(1) @Max(50) Integer numSeats,
        @Size(max = 1000) String notes
) {
}
