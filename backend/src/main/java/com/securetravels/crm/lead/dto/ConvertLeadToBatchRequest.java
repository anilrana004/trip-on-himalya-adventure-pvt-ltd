package com.securetravels.crm.lead.dto;

import com.securetravels.crm.booking.dto.TravellerInput;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record ConvertLeadToBatchRequest(
        UUID tripId,
        UUID batchId,
        LocalDate travelDate,
        @Min(value = 1, message = "numTravellers must be at least 1")
        @Max(value = 50, message = "numTravellers must be at most 50")
        Integer numTravellers,
        @DecimalMin(value = "0.0", message = "discountAmount must not be negative")
        BigDecimal discountAmount,
        Boolean confirmImmediately,
        Boolean waitlistIfFull,
        @Size(max = 2000)
        String notes,
        @Valid
        List<TravellerInput> travellers
) {
}
