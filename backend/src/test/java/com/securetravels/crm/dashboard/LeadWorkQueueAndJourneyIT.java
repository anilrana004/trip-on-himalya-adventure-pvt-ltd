package com.securetravels.crm.dashboard;

import com.fasterxml.jackson.databind.JsonNode;
import com.securetravels.crm.BaseIT;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.user.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Rep work queue and lead-journey report, against real SQL. */
class LeadWorkQueueAndJourneyIT extends BaseIT {

    @Autowired private LeadRepository leadRepository;

    private UUID raviId;
    private String ravi;
    private UUID meeraId;
    private String manager;

    private UUID lead(UUID owner, String phone, Lead.Status status) {
        Lead l = new Lead();
        l.setCustomerName("Guest " + phone);
        l.setMobileNumber(phone);
        l.setMobileDigits(phone);
        l.setSource(Lead.Source.WEBSITE);
        l.setOwnerId(owner);
        l.setStatus(status);
        l.setConsentGiven(true);
        l.setCreatedBy(owner);
        return leadRepository.save(l).getId();
    }

    private JsonNode json(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode getJson(String url, String token, String... params) throws Exception {
        var req = get(url).header("Authorization", authHeader(token));
        for (int i = 0; i + 1 < params.length; i += 2) req = req.param(params[i], params[i + 1]);
        return json(mockMvc.perform(req).andExpect(status().isOk()).andReturn());
    }

    @Test
    void queueOrdersTheBookAndJourneyFollowsTheCohort() throws Exception {
        createUser("mgr@securetravels.in", "Mgr", Role.MANAGER, "Passw0rd!x");
        manager = login("mgr@securetravels.in", "Passw0rd!x");
        raviId = createUser("ravi@securetravels.in", "Ravi", Role.SALES, "Passw0rd!x");
        ravi = login("ravi@securetravels.in", "Passw0rd!x");
        meeraId = createUser("meera@securetravels.in", "Meera", Role.SALES, "Passw0rd!x");
        createUser("ops@securetravels.in", "Ops", Role.OPS, "Passw0rd!x");
        String ops = login("ops@securetravels.in", "Passw0rd!x");

        UUID late = lead(raviId, "9810000101", Lead.Status.NEW);
        jdbcTemplate.update("UPDATE leads SET created_at = now() - interval '2 hours' WHERE id = ?", late);
        UUID fresh = lead(raviId, "9810000102", Lead.Status.NEW);

        UUID overdue = lead(raviId, "9810000103", Lead.Status.INTERESTED);
        Lead o = leadRepository.findById(overdue).orElseThrow();
        o.scheduleFollowUp(Instant.now().minus(3, ChronoUnit.DAYS));
        leadRepository.save(o);

        UUID today = lead(raviId, "9810000104", Lead.Status.INTERESTED);
        Lead t = leadRepository.findById(today).orElseThrow();
        t.scheduleFollowUp(Instant.now().plus(1, ChronoUnit.MINUTES));
        leadRepository.save(t);

        UUID quoted = lead(raviId, "9810000105", Lead.Status.QUOTATION_SENT);
        jdbcTemplate.update("UPDATE leads SET last_contacted_at = now() - interval '9 days', call_count = 1 WHERE id = ?",
                quoted);

        UUID lost = lead(raviId, "9810000106", Lead.Status.NEW);
        Lead lostLead = leadRepository.findById(lost).orElseThrow();
        lostLead.markLost(Lead.LostReason.PRICE_TOO_HIGH);
        leadRepository.save(lostLead);

        UUID meeraLead = lead(meeraId, "9810000107", Lead.Status.INTERESTED);
        Lead m = leadRepository.findById(meeraLead).orElseThrow();
        m.scheduleFollowUp(Instant.now().minus(1, ChronoUnit.DAYS));
        leadRepository.save(m);

        // --- Work queue: canonical desk path (never under /api/leads/{id}).
        JsonNode q = getJson("/api/work/call-queue", ravi);
        assertThat(q.get("scope").asText()).isEqualTo("SELF");
        JsonNode c = q.get("counts");
        assertThat(c.get("firstCallLate").asInt()).isEqualTo(1);
        assertThat(c.get("firstCall").asInt()).isEqualTo(1);
        assertThat(c.get("overdue").asInt()).isEqualTo(1);
        assertThat(c.get("dueToday").asInt()).isEqualTo(1);
        assertThat(c.get("noNextStep").asInt()).isEqualTo(1);
        assertThat(c.get("total").asInt()).isEqualTo(5);
        List<String> order = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (JsonNode item : q.get("items")) {
            order.add(item.get("bucket").asText());
            ids.add(item.get("leadId").asText());
        }
        assertThat(order).containsExactly("FIRST_CALL_LATE", "FIRST_CALL", "OVERDUE", "DUE_TODAY", "NO_NEXT_STEP");
        assertThat(ids).containsExactly(late.toString(), fresh.toString(), overdue.toString(),
                today.toString(), quoted.toString());

        // Sales cannot widen the scope by passing someone else's id.
        JsonNode spoof = getJson("/api/work/call-queue", ravi, "ownerId", meeraId.toString());
        assertThat(spoof.get("counts").get("total").asInt()).isEqualTo(5);

        JsonNode team = getJson("/api/work/call-queue", manager);
        assertThat(team.get("scope").asText()).isEqualTo("TEAM");
        assertThat(team.get("counts").get("total").asInt()).isEqualTo(6);
        assertThat(team.get("counts").get("overdue").asInt()).isEqualTo(2);
        JsonNode overdueOnly = getJson("/api/work/call-queue", manager, "bucket", "overdue");
        assertThat(overdueOnly.get("items")).hasSize(2);
        JsonNode meeraOnly = getJson("/api/work/call-queue", manager, "ownerId", meeraId.toString());
        assertThat(meeraOnly.get("counts").get("total").asInt()).isEqualTo(1);

        // Legacy alias still works; garbage owner tokens never 400 the desk.
        JsonNode legacy = getJson("/api/leads/work-queue", manager);
        assertThat(legacy.get("scope").asText()).isEqualTo("TEAM");
        JsonNode garbage = getJson("/api/work/call-queue", manager, "ownerId", "not-a-uuid");
        assertThat(garbage.get("scope").asText()).isEqualTo("TEAM");
        assertThat(garbage.get("counts").get("total").asInt()).isEqualTo(6);
        JsonNode allToken = getJson("/api/work/call-queue", manager, "ownerId", "all");
        assertThat(allToken.get("scope").asText()).isEqualTo("TEAM");
        JsonNode unassigned = getJson("/api/work/call-queue", manager, "ownerId", "unassigned");
        assertThat(unassigned.get("scope").asText()).isEqualTo("UNASSIGNED");

        // Reserved word must not bind as lead id (the old Team call queue blanking bug).
        mockMvc.perform(get("/api/leads/work-queue").header("Authorization", authHeader(manager)))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/leads/not-a-uuid").header("Authorization", authHeader(manager)))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/work/call-queue").param("bucket", "nope")
                        .header("Authorization", authHeader(ravi)))
                .andExpect(status().isBadRequest());

        // --- Work the late lead: connect, then qualify. It leaves the first-call buckets.
        mockMvc.perform(post("/api/leads/" + late + "/calls")
                        .header("Authorization", authHeader(ravi))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"outcome\":\"CONNECTED\",\"notes\":\"Wants Kedarnath\"}"))
                .andExpect(status().isCreated());
        mockMvc.perform(patch("/api/leads/" + late + "/status")
                        .header("Authorization", authHeader(ravi))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"INTERESTED\"}"))
                .andExpect(status().isOk());
        JsonNode after = getJson("/api/work/call-queue", ravi);
        assertThat(after.get("counts").get("firstCallLate").asInt()).isZero();

        // --- Journey: own cohort.
        JsonNode j = getJson("/api/dashboard/lead-journey", ravi);
        assertThat(j.get("scope").asText()).isEqualTo("SELF");
        JsonNode f = j.get("funnel");
        assertThat(f.get("created").asInt()).isEqualTo(6);
        assertThat(f.get("contacted").asInt()).isEqualTo(5);
        assertThat(f.get("qualified").asInt()).isEqualTo(4);
        assertThat(f.get("quoted").asInt()).isEqualTo(1);
        assertThat(f.get("booked").asInt()).isZero();
        assertThat(f.get("lost").asInt()).isEqualTo(1);
        assertThat(j.get("speed").get("contacted").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(j.get("reps")).hasSize(1);
        assertThat(j.get("reps").get(0).get("fullName").asText()).isEqualTo("Ravi");
        assertThat(j.get("lostReasons").get(0).get("reason").asText()).isEqualTo("PRICE_TOO_HIGH");
        long trendCreated = 0;
        for (JsonNode p : j.get("trend")) trendCreated += p.get("created").asLong();
        assertThat(trendCreated).isEqualTo(6);
        List<String> risky = new ArrayList<>();
        for (JsonNode r : j.get("atRisk")) risky.add(r.get("leadId").asText());
        assertThat(risky).contains(quoted.toString(), overdue.toString());
        assertThat(risky).doesNotContain(meeraLead.toString());

        // --- Manager: whole team, one row per rep.
        JsonNode tj = getJson("/api/dashboard/lead-journey", manager);
        assertThat(tj.get("scope").asText()).isEqualTo("TEAM");
        assertThat(tj.get("funnel").get("created").asInt()).isEqualTo(7);
        JsonNode raviRow = null;
        JsonNode meeraRow = null;
        for (JsonNode r : tj.get("reps")) {
            if ("Ravi".equals(r.get("fullName").asText())) raviRow = r;
            if ("Meera".equals(r.get("fullName").asText())) meeraRow = r;
        }
        assertThat(raviRow).isNotNull();
        assertThat(meeraRow).isNotNull();
        assertThat(raviRow.get("created").asInt()).isEqualTo(6);
        assertThat(raviRow.get("noNextStepNow").asInt()).isGreaterThanOrEqualTo(1);
        assertThat(meeraRow.get("created").asInt()).isEqualTo(1);

        mockMvc.perform(get("/api/dashboard/lead-journey").param("from", "2026-02-01").param("to", "2026-01-01")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/dashboard/lead-journey").header("Authorization", authHeader(ops)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/work/call-queue").header("Authorization", authHeader(ops)))
                .andExpect(status().isForbidden());
    }
}
