package com.securetravels.crm.task;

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
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Team board, activity ledger and manager-assigned tasks, against real SQL. */
class TeamWorkIT extends BaseIT {

    @Autowired private LeadRepository leadRepository;

    private UUID managerId;
    private String manager;
    private UUID raviId;
    private String ravi;
    private UUID meeraId;
    private String meera;

    private void people() throws Exception {
        managerId = createUser("mgr@securetravels.in", "Mgr", Role.MANAGER, "Passw0rd!x");
        manager = login("mgr@securetravels.in", "Passw0rd!x");
        raviId = createUser("ravi@securetravels.in", "Ravi", Role.SALES, "Passw0rd!x");
        ravi = login("ravi@securetravels.in", "Passw0rd!x");
        meeraId = createUser("meera@securetravels.in", "Meera", Role.SALES, "Passw0rd!x");
        meera = login("meera@securetravels.in", "Passw0rd!x");
    }

    private UUID overdueLead(UUID owner, String phone) {
        Lead l = new Lead();
        l.setCustomerName("Guest " + phone);
        l.setMobileNumber(phone);
        l.setMobileDigits(phone);
        l.setSource(Lead.Source.WEBSITE);
        l.setOwnerId(owner);
        l.setStatus(Lead.Status.INTERESTED);
        l.setConsentGiven(true);
        l.setCreatedBy(owner);
        l.scheduleFollowUp(Instant.now().minus(3, ChronoUnit.DAYS));
        return leadRepository.save(l).getId();
    }

    private JsonNode json(MvcResult r) throws Exception {
        return objectMapper.readTree(r.getResponse().getContentAsString());
    }

    @Test
    void boardLedgerAndFollowUpNotesShowWhatEachRepDid() throws Exception {
        people();
        UUID a = overdueLead(raviId, "9810000001");
        overdueLead(raviId, "9810000002");
        overdueLead(meeraId, "9810000003");

        mockMvc.perform(post("/api/leads/" + a + "/follow-ups/complete")
                        .header("Authorization", authHeader(ravi))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notes\":\"Spoke, wants Kedarnath in May\"}"))
                .andExpect(status().isOk());

        JsonNode board = json(mockMvc.perform(get("/api/work/board")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk()).andReturn());
        JsonNode raviRow = null;
        JsonNode meeraRow = null;
        for (JsonNode r : board.get("reps")) {
            if (r.get("fullName").asText().equals("Ravi")) raviRow = r;
            if (r.get("fullName").asText().equals("Meera")) meeraRow = r;
        }
        assertThat(raviRow).isNotNull();
        assertThat(raviRow.get("followUpsOverdue").asInt()).isEqualTo(1);
        assertThat(raviRow.get("followUpsDone").asInt()).isEqualTo(1);
        assertThat(meeraRow.get("followUpsOverdue").asInt()).isEqualTo(1);
        assertThat(meeraRow.get("followUpsDone").asInt()).isZero();

        // A lead owned by someone outside the active sales roster still shows up, so the
        // board adds up to the call queue.
        overdueLead(managerId, "9810000009");
        JsonNode board2 = json(mockMvc.perform(get("/api/work/board")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk()).andReturn());
        assertThat(board2.get("otherOwners").get("followUpsOverdue").asInt()).isEqualTo(1);

        JsonNode ledger = json(mockMvc.perform(get("/api/work/ledger")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk()).andReturn());
        boolean found = false;
        for (JsonNode e : ledger) {
            if ("FOLLOWUP_DONE".equals(e.get("kind").asText())) {
                found = true;
                assertThat(e.get("actorName").asText()).isEqualTo("Ravi");
                assertThat(e.get("notes").asText()).contains("Kedarnath");
            }
        }
        assertThat(found).isTrue();

        // Sales: no board, and the ledger is forced to their own actions.
        mockMvc.perform(get("/api/work/board").header("Authorization", authHeader(ravi)))
                .andExpect(status().isForbidden());
        JsonNode meeraLedger = json(mockMvc.perform(get("/api/work/ledger")
                        .param("userId", raviId.toString())
                        .header("Authorization", authHeader(meera)))
                .andExpect(status().isOk()).andReturn());
        assertThat(meeraLedger).isEmpty();
    }

    @Test
    void managerAssignsTeamTaskAndMembersCompleteIt() throws Exception {
        people();
        String body = "{\"title\":\"Chase every quote\",\"notes\":\"Today\",\"dueAt\":\""
                + Instant.now().plus(4, ChronoUnit.HOURS) + "\",\"priority\":\"HIGH\",\"assignToTeam\":true}";

        JsonNode created = json(mockMvc.perform(post("/api/tasks")
                        .header("Authorization", authHeader(manager))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isCreated()).andReturn());
        assertThat(created).hasSize(2);
        assertThat(created.get(0).get("teamTotal").asInt()).isEqualTo(2);

        // Sales cannot assign.
        mockMvc.perform(post("/api/tasks").header("Authorization", authHeader(ravi))
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());

        // Ravi sees only his own and completes it with an outcome.
        JsonNode mine = json(mockMvc.perform(get("/api/tasks/desk")
                        .header("Authorization", authHeader(ravi)))
                .andExpect(status().isOk()).andReturn());
        assertThat(mine).hasSize(1);
        String taskId = mine.get(0).get("id").asText();
        mockMvc.perform(patch("/api/tasks/" + taskId + "/complete")
                        .header("Authorization", authHeader(ravi))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notes\":\"Called all 6\"}"))
                .andExpect(status().isOk());

        // Manager sees progress 1/2 and the ledger line.
        JsonNode open = json(mockMvc.perform(get("/api/tasks/desk").param("source", "manager")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk()).andReturn());
        assertThat(open).hasSize(1);
        assertThat(open.get(0).get("teamDone").asInt()).isEqualTo(1);

        JsonNode ledger = json(mockMvc.perform(get("/api/work/ledger")
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk()).andReturn());
        int assigned = 0;
        int done = 0;
        for (JsonNode e : ledger) {
            if ("TASK_ASSIGNED".equals(e.get("kind").asText())) assigned++;
            if ("TASK_DONE".equals(e.get("kind").asText())) done++;
        }
        assertThat(assigned).isEqualTo(2);
        assertThat(done).isEqualTo(1);
        assertThat(managerId).isNotNull();
    }
}
