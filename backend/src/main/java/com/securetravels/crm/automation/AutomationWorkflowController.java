package com.securetravels.crm.automation;

import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/automation/workflows")
@Tag(name = "Automation Workflows")
@SecurityRequirement(name = "bearerAuth")
public class AutomationWorkflowController {

    private final AutomationMonitorService monitor;

    public AutomationWorkflowController(AutomationMonitorService monitor) {
        this.monitor = monitor;
    }

    @Operation(summary = "List workflow definitions, step chains, outbox health, and live run counts")
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public AutomationMonitorService.AutomationOverviewResponse overview() {
        return monitor.getOverview();
    }

    @Operation(summary = "Recent runs for one workflow")
    @GetMapping(path = "/{id}/runs", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<AutomationMonitorService.WorkflowRunRow> runs(
            @PathVariable UUID id,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "50") int limit) {
        return monitor.getRuns(id, status, limit);
    }

    @Operation(summary = "Pause an ACTIVE workflow version")
    @PostMapping(path = "/{id}/pause", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public AutomationMonitorService.WorkflowStatusMutationResponse pause(
            @PathVariable UUID id,
            @CurrentUser UserPrincipal caller) {
        return monitor.pause(id, caller);
    }

    @Operation(summary = "Resume a PAUSED workflow version")
    @PostMapping(path = "/{id}/resume", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public AutomationMonitorService.WorkflowStatusMutationResponse resume(
            @PathVariable UUID id,
            @CurrentUser UserPrincipal caller) {
        return monitor.resume(id, caller);
    }

    @Operation(summary = "Workflow failure inbox")
    @GetMapping(path = "/failures", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<AutomationMonitorService.WorkflowFailureRow> failures(
            @RequestParam(defaultValue = "OPEN") String status,
            @RequestParam(defaultValue = "50") int limit) {
        return monitor.getFailures(status, limit);
    }

    @Operation(summary = "Resolve / acknowledge a workflow failure item")
    @PostMapping(path = "/failures/{id}/resolve", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public AutomationMonitorService.WorkflowFailureRow resolveFailure(
            @PathVariable UUID id,
            @CurrentUser UserPrincipal caller) {
        return monitor.resolveFailure(id, caller);
    }
}
