package com.securetravels.crm.communications.thread;

import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.communications.SubjectType;
import com.securetravels.crm.communications.thread.dto.ThreadResponse;
import com.securetravels.crm.communications.thread.dto.ThreadUpdateRequest;
import com.securetravels.crm.customer.Customer360;
import com.securetravels.crm.customer.Customer360Repository;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.user.UserPrincipal;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * The unified inbox: every WhatsApp, email and SMS conversation in one list
 * (Phase 5 Module 2).
 *
 * <p>Read access is open to all staff roles — a sales rep must be able to see
 * what a customer said on any channel. Mutation is Manager+ because assigning a
 * teammate's inbox is a supervisory action.
 */
@RestController
@RequestMapping("/api/v1/threads")
public class ThreadController {

    private final CommunicationThreadService threads;
    private final AuditService auditService;
    private final LeadRepository leads;
    private final Customer360Repository customers;

    public ThreadController(CommunicationThreadService threads, AuditService auditService) {
        this(threads, auditService, null, null);
    }

    @Autowired
    public ThreadController(CommunicationThreadService threads, AuditService auditService,
                            LeadRepository leads, Customer360Repository customers) {
        this.threads = threads;
        this.auditService = auditService;
        this.leads = leads;
        this.customers = customers;
    }

    @GetMapping
    @PreAuthorize("hasAnyRole('SALES','OPS','MANAGER','ADMIN','CEO')")
    public ResponseEntity<Page<ThreadResponse>> inbox(
            @RequestParam(required = false) UUID assignedTo,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String channel,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @CurrentUser UserPrincipal caller) {

        ThreadStatus parsedStatus = status == null || status.isBlank() ? null
                : ThreadStatus.valueOf(status.trim().toUpperCase(Locale.ROOT));
        CommunicationChannel parsedChannel = channel == null || channel.isBlank() ? null
                : CommunicationChannel.valueOf(channel.trim().toUpperCase(Locale.ROOT));

        Page<CommunicationThread> raw = threads.inbox(assignedTo, parsedStatus, parsedChannel, unreadOnly, search,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100),
                        Sort.by(Sort.Direction.DESC, "lastMessageAt")));
        Map<UUID, ContactMeta> contactLookup = loadMissingContacts(raw.getContent());
        Page<ThreadResponse> result = raw.map(t -> toResponse(t, contactLookup.get(t.getSubjectId())));
        return ResponseEntity.ok(result);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('SALES','OPS','MANAGER','ADMIN','CEO')")
    public ResponseEntity<ThreadResponse> get(@PathVariable UUID id) {
        CommunicationThread t = threads.get(id);
        Map<UUID, ContactMeta> contactLookup = loadMissingContacts(List.of(t));
        return ResponseEntity.ok(toResponse(t, contactLookup.get(t.getSubjectId())));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAnyRole('MANAGER','ADMIN','CEO')")
    public ResponseEntity<ThreadResponse> update(@PathVariable UUID id,
                                                 @RequestBody ThreadUpdateRequest request,
                                                 @CurrentUser UserPrincipal caller) {
        if (request.assignedTo() != null) {
            threads.assign(id, request.assignedTo());
            auditService.record("COMMUNICATION_THREAD", id,
                    AuditAction.UPDATE,
                    "assigned_to", null, request.assignedTo().toString());
        }
        if (request.status() != null) {
            // Every status is set through the same door. This used to collapse
            // anything that was not CLOSED into OPEN, so asking for PENDING
            // silently reopened the conversation and moved an agent's work
            // backwards.
            ThreadStatus next = ThreadStatus.valueOf(request.status().trim().toUpperCase(Locale.ROOT));
            threads.changeStatus(id, next);
            auditService.record("COMMUNICATION_THREAD", id,
                    AuditAction.UPDATE,
                    "status", null, next.name());
        }
        CommunicationThread t = threads.get(id);
        Map<UUID, ContactMeta> contactLookup = loadMissingContacts(List.of(t));
        return ResponseEntity.ok(toResponse(t, contactLookup.get(t.getSubjectId())));
    }

    @PostMapping("/{id}/read")
    @PreAuthorize("hasAnyRole('SALES','OPS','MANAGER','ADMIN','CEO')")
    public ResponseEntity<ThreadResponse> markRead(@PathVariable UUID id) {
        CommunicationThread t = threads.markRead(id);
        Map<UUID, ContactMeta> contactLookup = loadMissingContacts(List.of(t));
        return ResponseEntity.ok(toResponse(t, contactLookup.get(t.getSubjectId())));
    }

    private record ContactMeta(String name, String mobile) {}

    private Map<UUID, ContactMeta> loadMissingContacts(List<CommunicationThread> items) {
        Map<UUID, ContactMeta> out = new HashMap<>();
        if (items.isEmpty()) return out;
        List<UUID> leadIds = items.stream()
                .filter(t -> t.getSubjectType() == SubjectType.LEAD
                        && (t.getCustomerName() == null || t.getCustomerMobile() == null))
                .map(CommunicationThread::getSubjectId)
                .distinct()
                .toList();
        if (!leadIds.isEmpty() && leads != null) {
            for (Lead l : leads.findAllById(leadIds)) {
                out.put(l.getId(), new ContactMeta(l.getCustomerName(), l.getMobileNumber()));
            }
        }
        List<UUID> customerIds = items.stream()
                .filter(t -> t.getSubjectType() == SubjectType.CUSTOMER
                        && (t.getCustomerName() == null || t.getCustomerMobile() == null))
                .map(CommunicationThread::getSubjectId)
                .distinct()
                .toList();
        if (!customerIds.isEmpty() && customers != null) {
            for (Customer360 c : customers.findAllById(customerIds)) {
                out.put(c.getId(), new ContactMeta(c.getFullName(), c.getMobileNumber()));
            }
        }
        return out;
    }

    private static ThreadResponse toResponse(CommunicationThread t, ContactMeta meta) {
        String mobile = t.getCustomerMobile() != null && !t.getCustomerMobile().isBlank()
                ? t.getCustomerMobile()
                : (meta == null ? null : meta.mobile());
        String name = t.getCustomerName() != null && !t.getCustomerName().isBlank()
                ? t.getCustomerName()
                : (meta == null ? null : meta.name());
        return new ThreadResponse(
                t.getId(), t.getSubjectType(), t.getSubjectId(), t.getChannel(),
                mobile, name, t.getStatus(), t.getUnreadCount(),
                t.getAssignedTo(), t.getLastMessageAt(), t.getLastDirection().name(), t.getLastPreview(),
                t.getWindowExpiresAt(),
                t.getChannel() != CommunicationChannel.WHATSAPP || t.isServiceWindowOpen(Instant.now()));
    }
}
