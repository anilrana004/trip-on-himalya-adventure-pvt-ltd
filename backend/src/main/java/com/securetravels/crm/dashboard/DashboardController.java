package com.securetravels.crm.dashboard;

import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.common.util.OwnerScope;
import com.securetravels.crm.dashboard.dto.DashboardSummaryResponse;
import com.securetravels.crm.dashboard.dto.LeadHygieneResponse;
import com.securetravels.crm.dashboard.dto.LeadJourneyResponse;
import com.securetravels.crm.dashboard.dto.PerformanceResponse;
import com.securetravels.crm.user.UserPrincipal;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

/**
 * Module 4/5 dashboard: aggregate summary cards + per-employee performance
 * + sales lead-hygiene accountability for managers/admins.
 * All authenticated users (roles see their own data via scoping in the service).
 */
@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final DashboardService service;
    private final LeadJourneyService journey;

    public DashboardController(DashboardService service, LeadJourneyService journey) {
        this.service = service;
        this.journey = journey;
    }

    @GetMapping("/summary")
    @PreAuthorize("isAuthenticated()")
    public DashboardSummaryResponse summary(
            @RequestParam(required = false) String period,
            @CurrentUser UserPrincipal caller) {
        return service.summary(period, caller);
    }

    @GetMapping("/performance")
    @PreAuthorize("isAuthenticated()")
    public PerformanceResponse performance(
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String day,
            @CurrentUser UserPrincipal caller) {
        return service.performance(month, day, caller);
    }

    /**
     * On-time follow-up desk: per-rep SLA/overdue/hot/quiet KPIs, attention
     * queue, and 48h activity feed. Managers see the team; sales see self.
     */
    @GetMapping("/lead-hygiene")
    @PreAuthorize("isAuthenticated()")
    public LeadHygieneResponse leadHygiene(
            @RequestParam(required = false) String ownerId,
            @CurrentUser UserPrincipal caller) {
        return service.leadHygiene(OwnerScope.parseOwnerIdOrNull(ownerId), caller);
    }

    /**
     * Lead-to-booking journey for leads created in [from, to] (IST days, default
     * last 30): reached-stage funnel, speed to first contact, per-rep and
     * per-source conversion, lost reasons, trend, and warm deals at risk.
     * Managers see the team (or one owner); sales see their own book.
     */
    @GetMapping("/lead-journey")
    @PreAuthorize("hasAnyRole('SALES', 'MANAGER', 'ADMIN', 'CEO')")
    public LeadJourneyResponse leadJourney(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String ownerId,
            @CurrentUser UserPrincipal caller) {
        return journey.journey(from, to, OwnerScope.parseOwnerIdOrNull(ownerId), caller);
    }
}