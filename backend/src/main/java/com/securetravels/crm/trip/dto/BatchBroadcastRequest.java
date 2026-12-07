package com.securetravels.crm.trip.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record BatchBroadcastRequest(
        @NotNull(message = "audience is required")
        Audience audience,
        @NotNull(message = "channel is required")
        Channel channel,
        @Size(max = 200)
        String subject,
        @NotBlank(message = "message is required")
        @Size(max = 2000)
        String message
) {
    public enum Audience { CONFIRMED_TRAVELLERS, ALL_BOOKINGS, WAITLIST }
    public enum Channel { WHATSAPP, EMAIL }
}
