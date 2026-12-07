package com.securetravels.crm.trip.dto;

import java.util.List;

public record BatchBroadcastResponse(
        int totalTargeted,
        int sentCount,
        int blockedCount,
        int skippedNoContact,
        List<String> recipientOutcomes
) {
}
