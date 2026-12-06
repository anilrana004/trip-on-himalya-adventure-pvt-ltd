package com.securetravels.crm.marketing;

import com.fasterxml.jackson.databind.JsonNode;
import com.securetravels.crm.BaseIT;
import com.securetravels.crm.automation.WorkflowService;
import com.securetravels.crm.automation.definition.ActionType;
import com.securetravels.crm.automation.definition.StepDefinition;
import com.securetravels.crm.automation.definition.TriggerDefinition;
import com.securetravels.crm.automation.definition.WorkflowDefinition;
import com.securetravels.crm.automation.domain.Workflow;
import com.securetravels.crm.automation.runtime.WorkflowRun;
import com.securetravels.crm.automation.runtime.WorkflowRunFailure;
import com.securetravels.crm.automation.runtime.WorkflowRunFailureRepository;
import com.securetravels.crm.automation.runtime.WorkflowRunRepository;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.trip.Trip;
import com.securetravels.crm.trip.TripRepository;
import com.securetravels.crm.user.Role;
import com.securetravels.crm.webhook.WebhookLog;
import com.securetravels.crm.webhook.WebhookLogRepository;
import com.securetravels.crm.webhook.WebhookSignature;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class MarketingCrmUpgradeIT extends BaseIT {

    @Autowired private TripRepository tripRepository;
    @Autowired private LeadRepository leadRepository;
    @Autowired private WebhookLogRepository webhookLogRepository;
    @Autowired private MetaLeadgenEventRepository metaLeadgenEventRepository;
    @Autowired private WorkflowService workflowService;
    @Autowired private WorkflowRunRepository workflowRunRepository;
    @Autowired private WorkflowRunFailureRepository workflowRunFailureRepository;

    @Value("${app.webhook.secret}")
    private String webhookSecret;

    private Trip seedTrip(String name, String slug, boolean withSeo) {
        Trip t = new Trip();
        t.setName(name);
        t.setSlug(slug);
        t.setCategory(Trip.Category.TREK);
        t.setBookingType(Trip.BookingType.CUSTOM_FIT);
        t.setBaseCost(new BigDecimal("18500.00"));
        t.setDurationDays(6);
        t.setActive(true);
        if (withSeo) {
            t.setMetaTitle(name + " Trek");
            t.setMetaDescription("Complete " + name + " itinerary and dates.");
            t.setCoverImageUrl("https://cdn.example.com/" + slug + ".jpg");
        }
        return tripRepository.save(t);
    }

    private JsonNode json(MvcResult res) throws Exception {
        return objectMapper.readTree(res.getResponse().getContentAsString());
    }

    @Test
    void fullMarketingAttributionLandingPagesCaptureAndRbac() throws Exception {
        UUID mgrId = createUser("mktmgr@securetravels.in", "Marketing Mgr", Role.MANAGER, "Passw0rd!x");
        String mgr = login("mktmgr@securetravels.in", "Passw0rd!x");
        createUser("salesrep@securetravels.in", "Sales Rep", Role.SALES, "Passw0rd!x");
        String sales = login("salesrep@securetravels.in", "Passw0rd!x");

        Trip kedar = seedTrip("Kedarkantha Winter Trek", "kedarkantha-winter", true);
        seedTrip("Hampta Pass Trek", "hampta-pass", false);

        // 1. Storefront HMAC webhook with UTM & landing page attribution
        String payload = """
                {
                  "customer_name": "Rohan Negi",
                  "mobile_number": "9811223344",
                  "email": "rohan@example.com",
                  "lead_source": "STOREFRONT",
                  "trip_slug": "kedarkantha-winter",
                  "utm_source": "instagram",
                  "utm_medium": "paid_social",
                  "utm_campaign": "winter_kedar_2026",
                  "utm_content": "reel_snow_01",
                  "landing_page": "/treks/kedarkantha-winter",
                  "consent_given": true
                }
                """;
        byte[] raw = payload.getBytes(StandardCharsets.UTF_8);
        String sig = "sha256=" + WebhookSignature.compute(webhookSecret, raw);

        MvcResult hookRes = mockMvc.perform(post("/api/webhook/lead")
                        .contentType(MediaType.APPLICATION_JSON)
                        .header(WebhookSignature.HEADER, sig)
                        .content(raw))
                .andExpect(status().isCreated())
                .andReturn();
        UUID storefrontLeadId = UUID.fromString(json(hookRes).get("leadId").asText());

        Lead savedLead = leadRepository.findById(storefrontLeadId).orElseThrow();
        assertThat(savedLead.getUtmCampaign()).isEqualTo("winter_kedar_2026");
        assertThat(savedLead.getLandingPage()).isEqualTo("/treks/kedarkantha-winter");

        // Create and confirm a CUSTOM_FIT booking via the real API so revenue attribution lights up
        String bookingJson = """
                {
                  "leadId": "%s",
                  "tripId": "%s",
                  "travelDate": "%s",
                  "numTravellers": 2,
                  "travellers": [
                    { "fullName": "Rohan Negi", "age": 29, "gender": "M", "medicalCertRequired": false },
                    { "fullName": "Ananya Negi", "age": 27, "gender": "F", "medicalCertRequired": false }
                  ]
                }
                """.formatted(storefrontLeadId, kedar.getId(), LocalDate.now().plusDays(20));

        MvcResult bookingRes = mockMvc.perform(post("/api/bookings")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(bookingJson))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode bookingNode = json(bookingRes);
        String bookingId = bookingNode.get("id").asText();
        String bookingRef = bookingNode.get("bookingRef").asText();

        mockMvc.perform(patch("/api/bookings/" + bookingId + "/status")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CONFIRMED\"}"))
                .andExpect(status().isOk());

        // Add one failed webhook attempt + one Meta leadgen event
        webhookLogRepository.save(new WebhookLog("WEBSITE", "{}", null,
                WebhookLog.Status.failed, "Explicit consent (consent_given=true) is required"));

        Lead igLead = new Lead();
        igLead.setCustomerName("Meera IG");
        igLead.setMobileNumber("9822334455");
        igLead.setMobileDigits("9822334455");
        igLead.setSource(Lead.Source.INSTAGRAM);
        igLead.setOwnerId(mgrId);
        igLead.setStatus(Lead.Status.INTERESTED);
        igLead.setHeat(Lead.Heat.HOT);
        igLead.setConsentGiven(true);
        igLead.setCreatedBy(mgrId);
        igLead.applyAttribution(null, null, null, null, null, null, null, "cmp_meta_99", "ad_1", "form_ig_77");
        igLead = leadRepository.save(igLead);

        MetaLeadgenEvent lg = new MetaLeadgenEvent("lg_1001", "page_1", "form_ig_77", "ad_1", "adset_1", "cmp_meta_99");
        lg.markProcessed(igLead.getId());
        metaLeadgenEventRepository.save(lg);

        // 2. Verify Marketing Overview API
        JsonNode overview = json(mockMvc.perform(get("/api/marketing/overview")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andReturn());
        assertThat(overview.get("topline").get("leads").asLong()).isEqualTo(2L);
        assertThat(overview.get("topline").get("booked").asLong()).isEqualTo(1L);
        assertThat(overview.get("topline").get("bookedRevenue").decimalValue())
                .isEqualByComparingTo("37000.00");

        // 3. Verify Campaign Leads Drill-down
        mockMvc.perform(get("/api/marketing/campaigns/leads")
                        .param("campaignKey", "winter_kedar_2026")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("Rohan Negi"))
                .andExpect(jsonPath("$.content[0].bookingRef").value(bookingRef));

        // 4. Verify Landing Pages (includes STOREFRONT lead!)
        JsonNode lp = json(mockMvc.perform(get("/api/marketing/landing-pages")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andReturn());
        assertThat(lp.get("summary").get("totalEnquiries").asLong()).isEqualTo(1L);
        assertThat(lp.get("summary").get("bookedEnquiries").asLong()).isEqualTo(1L);
        assertThat(lp.get("summary").get("bookedRevenue").decimalValue()).isEqualByComparingTo("37000.00");

        mockMvc.perform(get("/api/marketing/landing-pages/" + kedar.getId() + "/leads")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].customerName").value("Rohan Negi"));

        // 5. Verify Capture Summary + Dry-Run Payload Validation
        mockMvc.perform(get("/api/marketing/capture/summary")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.topRejections[0].count").value(1))
                .andExpect(jsonPath("$.metaLeadgen.processed").value(1));

        mockMvc.perform(post("/api/capture/validate")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "customerName": "Test Check",
                                  "mobileNumber": "+91 99887 76655",
                                  "source": "STOREFRONT",
                                  "tripSlug": "kedarkantha-winter",
                                  "consentGiven": true
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.normalizedMobile").value("9988776655"))
                .andExpect(jsonPath("$.resolvedDestination").value("Kedarkantha Winter Trek"));

        // 6. Verify Meta Leadgen Events Report + Retry + Filterable Webhook Attempts + Template Catalogs
        MetaLeadgenEvent failedLg = new MetaLeadgenEvent("lg_failed_1", "page_1", "form_ig_77", "ad_1", "adset_1", "cmp_meta_99");
        failedLg.markFailed("Simulated transient timeout");
        failedLg = metaLeadgenEventRepository.save(failedLg);

        mockMvc.perform(get("/api/marketing/meta/leadgen-events")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stats.processed").value(1))
                .andExpect(jsonPath("$.stats.failed").value(1))
                .andExpect(jsonPath("$.forms[0].formId").value("form_ig_77"))
                .andExpect(jsonPath("$.events[?(@.metaLeadId=='lg_1001')].leadName").value("Meera IG"));

        mockMvc.perform(post("/api/marketing/meta/leadgen-events/" + failedLg.getId() + "/retry")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("FAILED"))
                .andExpect(jsonPath("$.errorMessage").value("META_ACCESS_TOKEN is not configured"));

        mockMvc.perform(get("/api/capture/website-attempts")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2));

        mockMvc.perform(get("/api/capture/website-attempts")
                        .param("status", "failed")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("failed"));

        mockMvc.perform(get("/api/capture/website-attempts")
                        .param("source", "STOREFRONT")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].source").value("STOREFRONT"));

        mockMvc.perform(get("/api/whatsapp/templates")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].category").isNotEmpty())
                .andExpect(jsonPath("$[0].approvalStatus").isNotEmpty());

        mockMvc.perform(get("/api/v1/email/templates")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].body").isNotEmpty());

        // 7. RBAC: SALES cannot read manager-only marketing analytics
        mockMvc.perform(get("/api/marketing/overview")
                        .header("Authorization", authHeader(sales)))
                .andExpect(status().isForbidden());
    }

    @Test
    void automationWorkflowsPauseResumeFailuresAndMessagingUpgrades() throws Exception {
        UUID mgrId = createUser("ops2@securetravels.in", "Ops Mgr", Role.MANAGER, "Passw0rd!x");
        String mgr = login("ops2@securetravels.in", "Passw0rd!x");

        // Create & activate a workflow, record a run + failure
        Workflow wf = workflowService.createWorkflow("test-first-call", "Test First Call", "Calls new leads", mgrId);
        WorkflowDefinition def = WorkflowDefinition.simple(
                "Test First Call",
                TriggerDefinition.event("lead.created"),
                List.of(new StepDefinition("s1", 1, ActionType.CREATE_TASK, null,
                        Map.of("type", "INITIAL_CALL", "assignee", "OWNER", "dueInMinutes", 5), null)));
        var v1 = workflowService.saveDraft(wf.getId(), def, mgrId);
        workflowService.activate(wf.getId(), mgrId);

        Lead lead = new Lead();
        lead.setCustomerName("Kabir Rawat");
        lead.setMobileNumber("9877665544");
        lead.setMobileDigits("9877665544");
        lead.setEmail("kabir@example.com");
        lead.setSource(Lead.Source.FACEBOOK_ADS);
        lead.setStatus(Lead.Status.INTERESTED);
        lead.setHeat(Lead.Heat.HOT);
        lead.setDestination("Valley of Flowers");
        lead.setOwnerId(mgrId);
        lead.setConsentGiven(true);
        lead.setCreatedBy(mgrId);
        lead.setLastContactedAt(Instant.now().minus(10, ChronoUnit.DAYS));
        lead = leadRepository.save(lead);

        WorkflowRun run = new WorkflowRun(wf.getId(), v1.getId(), "LEAD", lead.getId(), "lead.created", "k1");
        run.fail("Test step timeout");
        run = workflowRunRepository.save(run);

        WorkflowRunFailure failure = workflowRunFailureRepository.save(
                new WorkflowRunFailure(run.getId(), "s1", wf.getId(), "LEAD", lead.getId(), "Timeout error", 3));

        // Overview + Pause + Resume + Runs + Failure Resolve
        mockMvc.perform(get("/api/v1/automation/workflows")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.runs.openFailures").value(1))
                .andExpect(jsonPath("$.workflows[0].slug").value("test-first-call"))
                .andExpect(jsonPath("$.workflows[0].status").value("ACTIVE"));

        mockMvc.perform(get("/api/v1/automation/workflows/" + wf.getId() + "/runs")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].subjectLabel").value("Kabir Rawat"));

        mockMvc.perform(post("/api/v1/automation/workflows/" + wf.getId() + "/pause")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAUSED"));

        mockMvc.perform(post("/api/v1/automation/workflows/" + wf.getId() + "/resume")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ACTIVE"));

        mockMvc.perform(post("/api/v1/automation/workflows/failures/" + failure.getId() + "/resolve")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("RESOLVED"));

        // WhatsApp Numbers segmentation (heat + source + quietDays)
        mockMvc.perform(get("/api/whatsapp/recipients")
                        .param("heat", "HOT")
                        .param("source", "FACEBOOK_ADS")
                        .param("quietDays", "7")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("Kabir Rawat"));

        // Bulk WhatsApp campaign -> inspect recipients -> cancel
        JsonNode campRes = json(mockMvc.perform(post("/api/whatsapp/campaigns")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Hot quiet FB leads",
                                  "leadIds": ["%s"],
                                  "templateCode": "LEAD_FOLLOW_UP",
                                  "deliveryMode": "INLINE"
                                }
                                """.formatted(lead.getId())))
                .andExpect(status().isCreated())
                .andReturn());
        String campId = campRes.get("id").asText();

        mockMvc.perform(get("/api/whatsapp/campaigns/" + campId + "/recipients")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].customerName").value("Kabir Rawat"));

        mockMvc.perform(post("/api/whatsapp/campaigns/" + campId + "/cancel")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        // Bulk Email campaign -> inspect recipients -> cancel
        JsonNode emailCamp = json(mockMvc.perform(post("/api/v1/email/campaigns")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "VoF July Blast",
                                  "leadIds": ["%s"],
                                  "subject": "Valley of Flowers fixed dates",
                                  "body": "Hi Kabir, our July departure dates are open.",
                                  "deliveryMode": "INLINE"
                                }
                                """.formatted(lead.getId())))
                .andExpect(status().isCreated())
                .andReturn());
        String emailCampId = emailCamp.get("id").asText();

        mockMvc.perform(get("/api/v1/email/campaigns/" + emailCampId + "/recipients")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].customerName").value("Kabir Rawat"));

        mockMvc.perform(post("/api/v1/email/campaigns/" + emailCampId + "/cancel")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        // Custom free-form email + thread search
        mockMvc.perform(post("/api/v1/email/send")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "subjectType": "LEAD",
                                  "subjectId": "%s",
                                  "email": "kabir@example.com",
                                  "subject": "Custom Valley of Flowers dates",
                                  "bodyValues": ["Hi Kabir, sharing our July slots for Valley of Flowers."]
                                }
                                """.formatted(lead.getId())))
                .andExpect(status().isAccepted());

        mockMvc.perform(get("/api/v1/threads")
                        .param("search", "Kabir")
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].customerName").value("Kabir Rawat"))
                .andExpect(jsonPath("$.content[0].customerMobile").value("9877665544"));
    }
}
