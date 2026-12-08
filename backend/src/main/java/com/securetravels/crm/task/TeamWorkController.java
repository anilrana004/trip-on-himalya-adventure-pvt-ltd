package com.securetravels.crm.task;

import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.common.util.OwnerScope;
import com.securetravels.crm.lead.LeadService;
import com.securetravels.crm.lead.dto.LeadWorkQueueResponse;
import com.securetravels.crm.task.dto.TeamBoardResponse;
import com.securetravels.crm.task.dto.WorkLedgerEntry;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Team work desk: call queue, per-member board, and the activity ledger.
 *
 * <p>Call queue lives here (not under {@code /api/leads/{id}}) so it can never be
 * mistaken for a lead detail UUID — the failure mode that blanked the Team call
 * queue with {@code Parameter 'id' is not a valid UUID}.
 */
@RestController
@RequestMapping("/api/work")
public class TeamWorkController {

    private final TeamWorkService work;
    private final LeadService leads;

    public TeamWorkController(TeamWorkService work, LeadService leads) {
        this.work = work;
        this.leads = leads;
    }

    @Operation(summary = "Prioritised call queue (late first calls → no next step). "
            + "Sales see their book; managers see the team, one owner, or unassigned.",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(path = "/call-queue", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public LeadWorkQueueResponse callQueue(
            @RequestParam(required = false) String ownerId,
            @RequestParam(required = false) String bucket,
            @RequestParam(defaultValue = "100") int limit,
            @CurrentUser UserPrincipal caller) {
        return leads.workQueue(OwnerScope.parse(ownerId), bucket, limit, caller);
    }

    @Operation(summary = "Team board: queue health and a day's activity for every active sales member",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(path = "/board", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public TeamBoardResponse board(@RequestParam(required = false) String day) {
        return work.board(day);
    }

    @Operation(summary = "Activity ledger: calls, follow-ups and tasks done (sales see only their own)",
            security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping(path = "/ledger", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public List<WorkLedgerEntry> ledger(@RequestParam(required = false) String day,
                                        @RequestParam(defaultValue = "1") int days,
                                        @RequestParam(required = false) String userId,
                                        @RequestParam(defaultValue = "300") int limit,
                                        @CurrentUser UserPrincipal caller) {
        return work.ledger(day, days, OwnerScope.parseOwnerIdOrNull(userId), limit, caller);
    }
}
