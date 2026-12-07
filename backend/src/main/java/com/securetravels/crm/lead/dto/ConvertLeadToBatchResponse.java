package com.securetravels.crm.lead.dto;

import com.securetravels.crm.booking.dto.BookingResponse;
import com.securetravels.crm.trip.dto.BatchWaitlistResponse;

public record ConvertLeadToBatchResponse(
        boolean converted,
        boolean waitlisted,
        String outcomeMessage,
        BookingResponse booking,
        BatchWaitlistResponse waitlistEntry,
        LeadResponse lead
) {
}
