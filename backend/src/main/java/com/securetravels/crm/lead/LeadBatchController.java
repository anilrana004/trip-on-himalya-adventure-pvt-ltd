package com.securetravels.crm.lead;

import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.lead.dto.AssignLeadBatchRequest;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchRequest;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchResponse;
import com.securetravels.crm.lead.dto.LeadBatchMatchResponse;
import com.securetravels.crm.lead.dto.LeadResponse;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.UUID;

@RestController
public class LeadBatchController {

    private final LeadBatchService leadBatches;

    public LeadBatchController(LeadBatchService leadBatches) {
        this.leadBatches = leadBatches;
    }

    @Operation(summary = "Find matching departure batches for a lead based on trek interest, travel date & party size",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/api/leads/{id}/matching-batches", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public LeadBatchMatchResponse matchingBatches(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return leadBatches.matchingBatches(id, caller);
    }

    @Operation(summary = "Recommend open departure batches for a trek/destination/date/party size",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/api/batches/recommend", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public LeadBatchMatchResponse recommend(
            @RequestParam(required = false) UUID tripId,
            @RequestParam(required = false) String destination,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate travelDate,
            @RequestParam(defaultValue = "1") int pax) {
        return leadBatches.recommendBatches(tripId, destination, travelDate, pax);
    }

    @Operation(summary = "Push/assign a lead onto a target departure batch date (before or during quoting)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/api/leads/{id}/assign-batch",
            consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public LeadResponse assignBatch(@PathVariable UUID id,
                                    @Valid @RequestBody AssignLeadBatchRequest request,
                                    @CurrentUser UserPrincipal caller) {
        return leadBatches.assignBatch(id, request, caller);
    }

    @Operation(summary = "1-click convert a lead directly into a batch booking (2h hold or immediate confirm) or waitlist if full",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/api/leads/{id}/convert-to-batch",
            consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public ConvertLeadToBatchResponse convertToBatch(@PathVariable UUID id,
                                                     @Valid @RequestBody ConvertLeadToBatchRequest request,
                                                     @CurrentUser UserPrincipal caller) {
        return leadBatches.convertToBatch(id, request, caller);
    }
}
