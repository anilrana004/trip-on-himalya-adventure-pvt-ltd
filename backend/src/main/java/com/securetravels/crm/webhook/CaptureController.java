package com.securetravels.crm.webhook;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import org.springframework.http.MediaType;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Read side + dry-run diagnostics for form capture. The public HMAC intake
 * stays on {@code POST /api/webhook/lead}. This path is authenticated and never
 * returns the stored form body.
 */
@RestController
@RequestMapping("/api/capture")
@SecurityRequirement(name = "bearerAuth")
public class CaptureController {

    private final WebhookService webhookService;

    public CaptureController(WebhookService webhookService) {
        this.webhookService = webhookService;
    }

    @Operation(summary = "Recent website/storefront form posts, filterable by status or source")
    @GetMapping(path = "/website-attempts", produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public List<WebhookAttemptResponse> websiteAttempts(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "40") int limit) {
        return webhookService.recentAttempts(status, source, limit);
    }

    @Operation(summary = "Dry-run validate a capture payload without creating a lead")
    @PostMapping(path = "/validate", consumes = MediaType.APPLICATION_JSON_VALUE, produces = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('MANAGER', 'ADMIN', 'CEO')")
    public WebhookService.CaptureValidationResponse validatePayload(@RequestBody WebhookLeadRequest request) {
        return webhookService.dryRunValidate(request);
    }
}
