package com.securetravels.crm.task;

import com.securetravels.crm.common.security.CurrentUser;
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
import java.util.UUID;

/** Team work desk: per-member board and the activity ledger behind it. */
@RestController
@RequestMapping("/api/work")
public class TeamWorkController {

    private final TeamWorkService work;

    public TeamWorkController(TeamWorkService work) {
        this.work = work;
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
                                        @RequestParam(required = false) UUID userId,
                                        @RequestParam(defaultValue = "300") int limit,
                                        @CurrentUser UserPrincipal caller) {
        return work.ledger(day, days, userId, limit, caller);
    }
}
