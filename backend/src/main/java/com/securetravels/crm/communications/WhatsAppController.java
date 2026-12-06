package com.securetravels.crm.communications;

import com.securetravels.crm.communications.dto.WhatsAppMessageResponse;
import com.securetravels.crm.communications.dto.WhatsAppSendRequest;
import com.securetravels.crm.communications.dto.WhatsAppTemplateResponse;
import com.securetravels.crm.communications.whatsapp.BulkWhatsAppCampaignRequest;
import com.securetravels.crm.communications.whatsapp.BulkWhatsAppCampaignResponse;
import com.securetravels.crm.communications.whatsapp.BulkWhatsAppCampaignService;
import com.securetravels.crm.communications.whatsapp.WhatsAppRecipientDirectoryService;
import com.securetravels.crm.communications.whatsapp.WhatsAppRecipientResponse;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.security.CurrentUser;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.user.UserPrincipal;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * WhatsApp operations: template catalogue, per-subject message history, and an
 * operator-initiated send (Module 4).
 *
 * <p>Message history is deliberately <strong>scoped by subject</strong> rather
 * than exposed as a global list. A global "all WhatsApp messages" endpoint would
 * hand every authenticated user every customer's phone number and message body,
 * which no other endpoint in this system does. Triage across subjects is a
 * broker/DB operator task, and belongs in the runbook.
 */
@RestController
@RequestMapping("/api/whatsapp")
@Tag(name = "WhatsApp")
@SecurityRequirement(name = "bearerAuth")
public class WhatsAppController {

    private final SendGateService sendGate;
    private final WhatsAppMessageRepository messages;
    private final WhatsAppTemplateRepository templates;
    private final TimelineService timeline;
    private final BulkWhatsAppCampaignService campaigns;
    private final WhatsAppRecipientDirectoryService recipients;

    public WhatsAppController(SendGateService sendGate, WhatsAppMessageRepository messages,
                              WhatsAppTemplateRepository templates, TimelineService timeline,
                              BulkWhatsAppCampaignService campaigns,
                              WhatsAppRecipientDirectoryService recipients) {
        this.sendGate = sendGate;
        this.messages = messages;
        this.templates = templates;
        this.timeline = timeline;
        this.campaigns = campaigns;
        this.recipients = recipients;
    }

    @Operation(summary = "List WhatsApp templates",
            description = "The nine Module 4 templates with their Interakt code names and expected "
                    + "parameter counts. interaktName is what must exist in the Interakt dashboard.")
    @GetMapping("/templates")
    @PreAuthorize("isAuthenticated()")
    public List<WhatsAppTemplateResponse> listTemplates() {
        return templates.findAll().stream()
                .sorted(java.util.Comparator.comparing(WhatsAppTemplate::getCode))
                .map(WhatsAppTemplateResponse::from)
                .toList();
    }

    @Operation(summary = "Message history for a lead, customer, or booking",
            description = "Delivery state per outbound message, including failures and the attempt count.")
    @GetMapping("/messages")
    @PreAuthorize("isAuthenticated()")
    public List<WhatsAppMessageResponse> listMessages(
            @RequestParam SubjectType subjectType,
            @RequestParam UUID subjectId,
            @CurrentUser UserPrincipal caller) {
        timeline.assertCanRead(subjectType, subjectId, caller);
        return messages.findBySubjectTypeAndSubjectIdOrderByQueuedAtDesc(subjectType, subjectId)
                .stream()
                .map(WhatsAppMessageResponse::from)
                .toList();
    }

    @Operation(summary = "Send a WhatsApp template to a customer",
            description = "Queues the message and routes it per the active messaging mode. Returns once "
                    + "the message is recorded, not once it is delivered — track delivery on the "
                    + "subject's timeline or via /api/whatsapp/messages.")
    @PostMapping("/send")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("isAuthenticated()")
    public WhatsAppMessageResponse send(@Valid @RequestBody WhatsAppSendRequest request,
                                         @CurrentUser UserPrincipal caller) {
        // Sending is a disclosure of the customer's data, so it is gated on the
        // same ownership check as reading their timeline.
        timeline.assertCanRead(request.subjectType(), request.subjectId(), caller);
        SendDecision decision = sendGate.request(SendRequest.whatsappTemplate(
                request.subjectType(), request.subjectId(), request.templateCode(),
                request.mobile(), request.bodyValues(), caller.id()));
        if (!decision.accepted()) {
            // Consent failures are 403s ("this is against the customer's
            // recorded preference"); input mistakes stay 400s, exactly as they
            // were before the gate existed.
            throw decision.httpStatus() == 403
                    ? new ForbiddenException(decision.reason())
                    : new BadRequestException(decision.reason());
        }
        return messages.findById(decision.messageId())
                .map(WhatsAppMessageResponse::from)
                .orElseThrow(() -> new IllegalStateException(
                        "Accepted send left no message row for " + decision.messageId()));
    }

    @Operation(summary = "WhatsApp numbers desk — unique mobiles on leads for bulk select")
    @GetMapping("/recipients")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public Page<WhatsAppRecipientResponse> listRecipients(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Lead.Status status,
            @RequestParam(required = false) Lead.Heat heat,
            @RequestParam(required = false) Lead.Source source,
            @RequestParam(required = false) Integer quietDays,
            @RequestParam(required = false) Boolean eligibleOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @CurrentUser UserPrincipal caller) {
        return recipients.list(caller, search, status, heat, source, quietDays, eligibleOnly, page, size);
    }

    @Operation(summary = "Summary counts for the WhatsApp numbers desk")
    @GetMapping("/recipients/summary")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public WhatsAppRecipientDirectoryService.WhatsAppRecipientSummary recipientSummary(
            @CurrentUser UserPrincipal caller) {
        return recipients.summary(caller);
    }

    @Operation(summary = "Launch a bulk WhatsApp campaign to selected leads (Zapier or inline)")
    @PostMapping("/campaigns")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public BulkWhatsAppCampaignResponse createCampaign(@Valid @RequestBody BulkWhatsAppCampaignRequest request,
                                                       @CurrentUser UserPrincipal caller) {
        return campaigns.create(request, caller);
    }

    @Operation(summary = "List recent bulk WhatsApp campaigns")
    @GetMapping("/campaigns")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<BulkWhatsAppCampaignResponse> listCampaigns(@CurrentUser UserPrincipal caller) {
        return campaigns.list(caller);
    }

    @Operation(summary = "Get one bulk WhatsApp campaign")
    @GetMapping("/campaigns/{id}")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public BulkWhatsAppCampaignResponse getCampaign(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return campaigns.get(id, caller);
    }

    @Operation(summary = "Per-recipient delivery breakdown for one WhatsApp campaign")
    @GetMapping("/campaigns/{id}/recipients")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<BulkWhatsAppCampaignService.WhatsAppCampaignRecipientRow> campaignRecipients(
            @PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return campaigns.listRecipients(id, caller);
    }

    @Operation(summary = "Cancel a queued or running WhatsApp campaign")
    @PostMapping("/campaigns/{id}/cancel")
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public BulkWhatsAppCampaignResponse cancelCampaign(@PathVariable UUID id, @CurrentUser UserPrincipal caller) {
        return campaigns.cancel(id, caller);
    }
}
