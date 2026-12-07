package com.securetravels.crm.trip.dto;

import com.securetravels.crm.trip.Batch;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record BatchOperationsUpdateRequest(
        @Min(value = 1, message = "minCapacity must be at least 1")
        Integer minCapacity,
        @Size(max = 120) String baseCamp,
        Batch.PermitStatus permitStatus,
        Batch.ArrangementStatus hotelStatus,
        Batch.ArrangementStatus transportStatus,
        Batch.BriefingStatus briefingStatus,
        @Size(max = 2000) String supportStaff,
        LocalDate roomingCutoffDate,
        LocalDate paymentCutoffDate,
        LocalDate transportCutoffDate,
        @Size(max = 3000) String dispatchNotes,
        @Size(max = 3000) String closeoutNotes
) {
}
