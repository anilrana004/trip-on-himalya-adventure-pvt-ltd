package com.securetravels.crm.trip;

import com.securetravels.crm.booking.dto.BookingResponse;
import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.lead.dto.ConvertLeadToBatchRequest;
import com.securetravels.crm.trip.dto.BatchBroadcastRequest;
import com.securetravels.crm.trip.dto.BatchBroadcastResponse;
import com.securetravels.crm.trip.dto.BatchCommandCenterResponse;
import com.securetravels.crm.trip.dto.BatchLeadDemandResponse;
import com.securetravels.crm.trip.dto.BatchLifecycleRequest;
import com.securetravels.crm.trip.dto.BatchOperationsUpdateRequest;
import com.securetravels.crm.trip.dto.BatchWaitlistRequest;
import com.securetravels.crm.trip.dto.BatchWaitlistResponse;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/batches")
public class BatchCommandController {

    private final BatchCommandService command;

    public BatchCommandController(BatchCommandService command) {
        this.command = command;
    }

    @Operation(summary = "Unified batch operations command center (manifest, holds, compliance, leads, waitlist, financials, itinerary)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/{id}/command-center", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public BatchCommandCenterResponse commandCenter(@PathVariable UUID id,
                                                    @CurrentUser UserPrincipal caller) {
        return command.commandCenter(id, caller);
    }

    @Operation(summary = "Update batch operations readiness, basecamp, cutoffs, permits, hotel/transport status & notes",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PatchMapping(value = "/{id}/operations", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BatchCommandCenterResponse updateOperations(@PathVariable UUID id,
                                                       @Valid @RequestBody BatchOperationsUpdateRequest request,
                                                       @CurrentUser UserPrincipal caller) {
        return command.updateOperations(id, request, caller);
    }

    @Operation(summary = "Dispatch batch onto trek (IN_PROGRESS; compliance gate enforced)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/{id}/dispatch", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BatchCommandCenterResponse dispatch(@PathVariable UUID id,
                                               @Valid @RequestBody(required = false) BatchLifecycleRequest request,
                                               @CurrentUser UserPrincipal caller) {
        return command.dispatch(id, request, caller);
    }

    @Operation(summary = "Complete end-of-batch closeout (marks batch + confirmed bookings COMPLETED and retires open waitlist)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/{id}/complete", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BatchCommandCenterResponse complete(@PathVariable UUID id,
                                               @Valid @RequestBody(required = false) BatchLifecycleRequest request,
                                               @CurrentUser UserPrincipal caller) {
        return command.completeBatch(id, request, caller);
    }

    @Operation(summary = "List waitlist queue for a batch",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/{id}/waitlist", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public List<BatchWaitlistResponse> waitlist(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return command.listWaitlist(id, caller);
    }

    @Operation(summary = "Add a lead or walk-in party to a batch waitlist",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/{id}/waitlist", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('SALES', 'OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BatchWaitlistResponse addWaitlist(@PathVariable UUID id,
                                             @Valid @RequestBody BatchWaitlistRequest request,
                                             @CurrentUser UserPrincipal caller) {
        return command.addWaitlist(id, request, caller);
    }

    @Operation(summary = "Promote a waitlisted party into a booking when seats are open",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/{id}/waitlist/{entryId}/promote", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BookingResponse promoteWaitlist(@PathVariable UUID id,
                                           @PathVariable UUID entryId,
                                           @Valid @RequestBody(required = false) ConvertLeadToBatchRequest request,
                                           @CurrentUser UserPrincipal caller) {
        return command.promoteWaitlist(id, entryId, request, caller);
    }

    @Operation(summary = "Cancel / remove a waitlist entry",
            security = @SecurityRequirement(name = "bearerAuth"))
    @DeleteMapping(value = "/{id}/waitlist/{entryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('SALES', 'OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public void cancelWaitlist(@PathVariable UUID id,
                               @PathVariable UUID entryId,
                               @CurrentUser UserPrincipal caller) {
        command.cancelWaitlist(id, entryId, caller);
    }

    @Operation(summary = "Cross-batch lead demand & unmatched date-ready leads",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/lead-demand", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public BatchLeadDemandResponse leadDemand(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @CurrentUser UserPrincipal caller) {
        return command.leadDemand(from, to, caller);
    }

    @Operation(summary = "Broadcast a consent-gated WhatsApp or Email update to travellers or waitlist on a batch",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(value = "/{id}/broadcast", consumes = MediaType.APPLICATION_JSON_VALUE,
            produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('OPS', 'MANAGER', 'ADMIN', 'CEO')")
    public BatchBroadcastResponse broadcast(@PathVariable UUID id,
                                            @Valid @RequestBody BatchBroadcastRequest request,
                                            @CurrentUser UserPrincipal caller) {
        return command.broadcast(id, request, caller);
    }

    @Operation(summary = "Export batch rooming, compliance & receivables manifest CSV",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(value = "/{id}/manifest.csv", produces = "text/csv")
    @PreAuthorize("hasAnyRole('OPS', 'MANAGER', 'ADMIN', 'CEO', 'FINANCE')")
    public ResponseEntity<byte[]> manifestCsv(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        String csv = command.exportManifestCsv(id, caller);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"batch-manifest-" + id + ".csv\"")
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .body(csv.getBytes(StandardCharsets.UTF_8));
    }
}
