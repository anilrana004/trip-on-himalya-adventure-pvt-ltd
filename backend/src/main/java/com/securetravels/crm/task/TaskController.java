package com.securetravels.crm.task;

import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.task.dto.TaskCompleteRequest;
import com.securetravels.crm.task.dto.TaskCreateRequest;
import com.securetravels.crm.task.dto.TaskResponse;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/tasks")
public class TaskController {

    private final TaskService taskService;

    public TaskController(TaskService taskService) {
        this.taskService = taskService;
    }

    /** Task list. SALES/OPS see only their own; managers/admin/CEO see all and may filter. */
    @Operation(summary = "List follow-up tasks (SALES see own; managers see all)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public List<TaskResponse> list(@RequestParam(required = false) UUID leadId,
                                   @RequestParam(required = false) Task.Status status,
                                   @CurrentUser UserPrincipal caller) {
        return taskService.list(leadId, status, caller);
    }

    @Operation(summary = "Task desk: open or recently done, filter by member and source (manager/system)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(path = "/desk", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public List<TaskResponse> desk(@RequestParam(defaultValue = "open") String scope,
                                   @RequestParam(required = false) UUID assigneeId,
                                   @RequestParam(defaultValue = "all") String source,
                                   @RequestParam(defaultValue = "7") int days,
                                   @RequestParam(defaultValue = "200") int limit,
                                   @CurrentUser UserPrincipal caller) {
        return taskService.desk(scope, assigneeId, source, days, limit, caller);
    }

    @Operation(summary = "Assign a task to one member or the whole sales team (managers)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<TaskResponse> create(@Valid @RequestBody TaskCreateRequest request,
                                     @CurrentUser UserPrincipal caller) {
        return taskService.create(request, caller);
    }

    @Operation(summary = "Mark a task completed (optional outcome note)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PatchMapping(path = "/{id}/complete", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("isAuthenticated()")
    public TaskResponse complete(@PathVariable UUID id,
                                 @Valid @RequestBody(required = false) TaskCompleteRequest request,
                                 @CurrentUser UserPrincipal caller) {
        return taskService.complete(id, request == null ? null : request.notes(), caller);
    }

    @Operation(summary = "Withdraw an open manager-assigned task (managers)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @PatchMapping(path = "/{id}/cancel", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public TaskResponse cancel(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return taskService.cancel(id, caller);
    }
}
