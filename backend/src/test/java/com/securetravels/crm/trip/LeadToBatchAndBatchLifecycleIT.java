package com.securetravels.crm.trip;

import com.securetravels.crm.BaseIT;
import com.securetravels.crm.booking.Booking;
import com.securetravels.crm.booking.BookingRepository;
import com.securetravels.crm.lead.Lead;
import com.securetravels.crm.lead.LeadRepository;
import com.securetravels.crm.operations.OperationsHandoff;
import com.securetravels.crm.operations.OperationsHandoffRepository;
import com.securetravels.crm.user.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class LeadToBatchAndBatchLifecycleIT extends BaseIT {

    @Autowired private BatchRepository batchRepository;
    @Autowired private BookingRepository bookingRepository;
    @Autowired private SeatHoldRepository seatHoldRepository;
    @Autowired private LeadRepository leadRepository;
    @Autowired private OperationsHandoffRepository handoffRepository;
    @Autowired private BatchWaitlistRepository waitlistRepository;

    @Test
    void leadMatchesReadyDateAndConvertsToBatchThenConfirms() throws Exception {
        String manager = managerToken();
        String sales = salesToken("ravi", "ravi@securetravels.in");
        String tripId = createTrip(manager, "Kedarkantha Winter Trek", "FIXED_BATCH", "MODERATE", 12000);

        LocalDate exactDate = LocalDate.now().plusDays(20);
        LocalDate altDate = LocalDate.now().plusDays(27);
        String exactBatch = createBatch(manager, tripId, exactDate.toString(), 12);
        createBatch(manager, tripId, altDate.toString(), 12);

        String leadId = createLead(sales, "Aarav Rawat", "9876543001", "Kedarkantha",
                tripId, exactDate.toString(), 2);

        mockMvc.perform(get("/api/leads/{id}/matching-batches", leadId)
                        .header("Authorization", authHeader(sales)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasExactOpenMatch").value(true))
                .andExpect(jsonPath("$.matches[0].batchId").value(exactBatch))
                .andExpect(jsonPath("$.matches[0].exactDateMatch").value(true))
                .andExpect(jsonPath("$.matches[0].canFitParty").value(true));

        mockMvc.perform(post("/api/leads/{id}/assign-batch", leadId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", exactBatch,
                                "dateFlexibilityDays", 3,
                                "notes", "Guest locked onto target departure"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.preferredBatchId").value(exactBatch))
                .andExpect(jsonPath("$.preferredBatchDate").value(exactDate.toString()))
                .andExpect(jsonPath("$.dateFlexibilityDays").value(3));

        String convJson = mockMvc.perform(post("/api/leads/{id}/convert-to-batch", leadId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "tripId", tripId,
                                "batchId", exactBatch,
                                "numTravellers", 2,
                                "confirmImmediately", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.converted").value(true))
                .andExpect(jsonPath("$.waitlisted").value(false))
                .andExpect(jsonPath("$.booking.status").value("QUOTATION"))
                .andExpect(jsonPath("$.booking.batchId").value(exactBatch))
                .andExpect(jsonPath("$.lead.status").value("QUOTATION_SENT"))
                .andReturn().getResponse().getContentAsString();

        String bookingId = objectMapper.readTree(convJson).get("booking").get("id").asText();
        assertThat(batchRepository.findById(UUID.fromString(exactBatch)).orElseThrow().getSeatsBooked())
                .isEqualTo(2);

        mockMvc.perform(patch("/api/bookings/{id}/status", bookingId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CONFIRMED\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));

        assertThat(leadRepository.findById(UUID.fromString(leadId)).orElseThrow().getStatus())
                .isEqualTo(Lead.Status.BOOKING_CONFIRMED);
        assertThat(handoffRepository.findByBookingId(UUID.fromString(bookingId))).isPresent();

        mockMvc.perform(get("/api/batches/{id}/command-center", exactBatch)
                        .header("Authorization", authHeader(manager)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batch.seatsBooked").value(2))
                .andExpect(jsonPath("$.financials.confirmedNetRevenue").value(24000))
                .andExpect(jsonPath("$.bookings.length()").value(1))
                .andExpect(jsonPath("$.bookings[0].bookingId").value(bookingId));
    }

    @Test
    void fullBatchWaitlistsLeadAndPromotesWhenAnotherBookingCancels() throws Exception {
        String manager = managerToken();
        String sales = salesToken("priya", "priya@securetravels.in");
        String tripId = createTrip(manager, "Hampta Pass Trek", "FIXED_BATCH", "MODERATE", 10000);
        LocalDate depDate = LocalDate.now().plusDays(25);
        String batchId = createBatch(manager, tripId, depDate.toString(), 4);

        String lead1 = createLead(sales, "Guest One", "9876543011", "Hampta", tripId, depDate.toString(), 2);
        String lead2 = createLead(sales, "Guest Two", "9876543012", "Hampta", tripId, depDate.toString(), 2);
        String lead3 = createLead(sales, "Waitlist Party", "9876543013", "Hampta", tripId, depDate.toString(), 2);

        String conv1 = mockMvc.perform(post("/api/leads/{id}/convert-to-batch", lead1)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchId, "numTravellers", 2))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String booking1 = objectMapper.readTree(conv1).get("booking").get("id").asText();

        mockMvc.perform(post("/api/leads/{id}/convert-to-batch", lead2)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchId, "numTravellers", 2))))
                .andExpect(status().isOk());

        assertThat(batchRepository.findById(UUID.fromString(batchId)).orElseThrow().getStatus())
                .isEqualTo(Batch.Status.CLOSED);

        String wlJson = mockMvc.perform(post("/api/leads/{id}/convert-to-batch", lead3)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchId,
                                "numTravellers", 2,
                                "waitlistIfFull", true,
                                "notes", "Ready as soon as 2 seats open"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.converted").value(false))
                .andExpect(jsonPath("$.waitlisted").value(true))
                .andExpect(jsonPath("$.waitlistEntry.status").value("WAITING"))
                .andExpect(jsonPath("$.waitlistEntry.canPromoteNow").value(false))
                .andReturn().getResponse().getContentAsString();

        String waitlistId = objectMapper.readTree(wlJson).get("waitlistEntry").get("id").asText();

        // Cancel booking1 -> batch reopens -> waitlist entry becomes promotable & alert fires
        mockMvc.perform(patch("/api/bookings/{id}/status", booking1)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CANCELLED\"}"))
                .andExpect(status().isOk());

        assertThat(batchRepository.findById(UUID.fromString(batchId)).orElseThrow().getStatus())
                .isEqualTo(Batch.Status.OPEN);
        Integer wlAlerts = jdbcTemplate.queryForObject(
                "SELECT count(*) FROM notifications WHERE title LIKE 'Waitlist seat ready:%'", Integer.class);
        assertThat(wlAlerts).isGreaterThanOrEqualTo(1);

        mockMvc.perform(get("/api/batches/{id}/waitlist", batchId)
                        .header("Authorization", authHeader(sales)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(waitlistId))
                .andExpect(jsonPath("$[0].canPromoteNow").value(true));

        mockMvc.perform(post("/api/batches/{id}/waitlist/{entryId}/promote", batchId, waitlistId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"confirmImmediately\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.numTravellers").value(2));

        BatchWaitlist promoted = waitlistRepository.findById(UUID.fromString(waitlistId)).orElseThrow();
        assertThat(promoted.getStatus()).isEqualTo(BatchWaitlist.Status.PROMOTED);
        assertThat(promoted.getPromotedBookingId()).isNotNull();
        assertThat(batchRepository.findById(UUID.fromString(batchId)).orElseThrow().getStatus())
                .isEqualTo(Batch.Status.CLOSED);
    }

    @Test
    void atomicBookingTransferUpdatesSeatsHoldsHandoffAndLead() throws Exception {
        String manager = managerToken();
        String sales = salesToken("amit", "amit@securetravels.in");
        String tripId = createTrip(manager, "Valley of Flowers", "FIXED_BATCH", "MODERATE", 15000);
        LocalDate dateA = LocalDate.now().plusDays(30);
        LocalDate dateB = LocalDate.now().plusDays(37);
        String batchA = createBatch(manager, tripId, dateA.toString(), 2);
        String batchB = createBatch(manager, tripId, dateB.toString(), 6);

        String leadId = createLead(sales, "Meera Nair", "9876543022", "Valley of Flowers",
                tripId, dateA.toString(), 2);

        String conv = mockMvc.perform(post("/api/leads/{id}/convert-to-batch", leadId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchA,
                                "numTravellers", 2,
                                "confirmImmediately", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.booking.status").value("CONFIRMED"))
                .andReturn().getResponse().getContentAsString();

        String bookingId = objectMapper.readTree(conv).get("booking").get("id").asText();
        assertThat(batchRepository.findById(UUID.fromString(batchA)).orElseThrow().getStatus())
                .isEqualTo(Batch.Status.CLOSED);

        mockMvc.perform(post("/api/bookings/{id}/transfer-batch", bookingId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "targetBatchId", batchB,
                                "reason", "Customer postponed by one week"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batchId").value(batchB))
                .andExpect(jsonPath("$.travelDate").value(dateB.toString()));

        Batch reloadedA = batchRepository.findById(UUID.fromString(batchA)).orElseThrow();
        Batch reloadedB = batchRepository.findById(UUID.fromString(batchB)).orElseThrow();
        assertThat(reloadedA.getSeatsBooked()).isZero();
        assertThat(reloadedA.getStatus()).isEqualTo(Batch.Status.OPEN);
        assertThat(reloadedB.getSeatsBooked()).isEqualTo(2);

        assertThat(seatHoldRepository.findByBookingIdAndStatus(UUID.fromString(bookingId), SeatHold.Status.CONFIRMED))
                .hasSize(1)
                .allMatch(h -> h.getBatchId().equals(UUID.fromString(batchB)));

        OperationsHandoff handoff = handoffRepository.findByBookingId(UUID.fromString(bookingId)).orElseThrow();
        assertThat(handoff.getBatchId()).isEqualTo(UUID.fromString(batchB));
        assertThat(handoff.getTravelDate()).isEqualTo(dateB);

        Lead lead = leadRepository.findById(UUID.fromString(leadId)).orElseThrow();
        assertThat(lead.getPreferredBatchId()).isEqualTo(UUID.fromString(batchB));
        assertThat(lead.getTravelDate()).isEqualTo(dateB);
    }

    @Test
    void operationsDispatchGateCompleteAndCsvFormulaGuard() throws Exception {
        String manager = managerToken();
        createUser("ops@securetravels.in", "Ops Lead", Role.OPS, "ops123");
        String ops = login("ops@securetravels.in", "ops123");
        String sales = salesToken("neha", "neha@securetravels.in");

        String tripId = createTrip(manager, "Kuari Pass", "FIXED_BATCH", "DIFFICULT", 14000);
        LocalDate depDate = LocalDate.now().plusDays(12);
        String batchId = createBatch(manager, tripId, depDate.toString(), 8);

        mockMvc.perform(patch("/api/batches/{id}/operations", batchId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "minCapacity", 2,
                                "baseCamp", "Joshimath",
                                "permitStatus", "APPROVED",
                                "hotelStatus", "CONFIRMED",
                                "transportStatus", "CONFIRMED",
                                "briefingStatus", "SENT",
                                "supportStaff", "Co-guide: Vikram"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batch.baseCamp").value("Joshimath"))
                .andExpect(jsonPath("$.batch.permitStatus").value("APPROVED"));

        String leadId = createLead(sales, "-SUM(1,1)", "9876543033", "Kuari Pass",
                tripId, depDate.toString(), 1);

        String conv = mockMvc.perform(post("/api/leads/{id}/convert-to-batch", leadId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchId,
                                "numTravellers", 1,
                                "confirmImmediately", true))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String bookingId = objectMapper.readTree(conv).get("booking").get("id").asText();

        // Dispatch before compliance must be blocked (409)
        mockMvc.perform(post("/api/batches/{id}/dispatch", batchId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isConflict());

        // Verify checklist items for the traveller
        UUID travellerId = jdbcTemplate.queryForObject(
                "SELECT id FROM travellers WHERE booking_id = ? LIMIT 1",
                UUID.class, UUID.fromString(bookingId));
        mockMvc.perform(put("/api/compliance/travellers/{id}", travellerId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "items", List.of(
                                        Map.of("item", "ID_PROOF", "status", "VERIFIED"),
                                        Map.of("item", "MEDICAL_FITNESS", "status", "VERIFIED"),
                                        Map.of("item", "EMERGENCY_CONTACT", "status", "VERIFIED")),
                                "emergencyContactName", "Parent",
                                "emergencyContactPhone", "+919876500099"))))
                .andExpect(status().isOk());

        // Add a waitlist party so we can assert completeBatch expires open waitlists
        String wlResp = mockMvc.perform(post("/api/batches/{id}/waitlist", batchId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Late Guest",
                                "mobileNumber", "+919876543099",
                                "numSeats", 1))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String wlId = objectMapper.readTree(wlResp).get("id").asText();

        // Dispatch now succeeds -> IN_PROGRESS
        mockMvc.perform(post("/api/batches/{id}/dispatch", batchId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notes\":\"All gear checked, convoy left Dehradun\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batch.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.batch.departedAt").isNotEmpty());

        // Manifest CSV escapes leading formula characters safely
        String csv = mockMvc.perform(get("/api/batches/{id}/manifest.csv", batchId)
                        .header("Authorization", authHeader(ops)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertThat(csv).contains("\"'-SUM(1,1)\"");

        // Complete batch -> COMPLETED, CONFIRMED bookings -> COMPLETED, open waitlist -> EXPIRED
        mockMvc.perform(post("/api/batches/{id}/complete", batchId)
                        .header("Authorization", authHeader(ops))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"notes\":\"Summit completed safely\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.batch.status").value("COMPLETED"))
                .andExpect(jsonPath("$.batch.completedAt").isNotEmpty());

        assertThat(bookingRepository.findById(UUID.fromString(bookingId)).orElseThrow().getStatus())
                .isEqualTo(Booking.Status.COMPLETED);
        assertThat(waitlistRepository.findById(UUID.fromString(wlId)).orElseThrow().getStatus())
                .isEqualTo(BatchWaitlist.Status.EXPIRED);
    }

    @Test
    void leadDemandSurfacesUnmatchedDatesAndRbacIsStrictlyEnforced() throws Exception {
        String manager = managerToken();
        String salesA = salesToken("alice", "alice@securetravels.in");
        String salesB = salesToken("bob", "bob@securetravels.in");

        String tripId = createTrip(manager, "Sandakphu Trek", "FIXED_BATCH", "MODERATE", 16000);
        LocalDate batchDate = LocalDate.now().plusDays(15);
        LocalDate unmatchedDate = LocalDate.now().plusDays(45);
        String batchId = createBatch(manager, tripId, batchDate.toString(), 10);

        String leadA = createLead(salesA, "Alice Lead", "9876543044", "Sandakphu",
                tripId, unmatchedDate.toString(), 3);
        String leadB = createLead(salesB, "Bob Lead", "9876543055", "Sandakphu",
                tripId, batchDate.toString(), 2);

        // Bob converts his lead on the batch
        mockMvc.perform(post("/api/leads/{id}/convert-to-batch", leadB)
                        .header("Authorization", authHeader(salesB))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "batchId", batchId, "numTravellers", 2))))
                .andExpect(status().isOk());

        // Alice sees her unmatched lead on lead-demand (and NOT Bob's)
        mockMvc.perform(get("/api/batches/lead-demand")
                        .header("Authorization", authHeader(salesA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unmatchedDateReadyLeadsCount").value(1))
                .andExpect(jsonPath("$.unmatchedReadyLeads[0].leadId").value(leadA))
                .andExpect(jsonPath("$.unmatchedReadyLeads[0].canScheduleExactBatch").value(true));

        // Cross-owner access blocked for Sales B -> Sales A's lead
        mockMvc.perform(get("/api/leads/{id}/matching-batches", leadA)
                        .header("Authorization", authHeader(salesB)))
                .andExpect(status().isForbidden());

        // Sales A sees empty bookings inside command center (Bob's booking is hidden from Alice)
        mockMvc.perform(get("/api/batches/{id}/command-center", batchId)
                        .header("Authorization", authHeader(salesA)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookings.length()").value(0));

        // Sales cannot mutate ops, dispatch, complete, or download full CSV
        mockMvc.perform(patch("/api/batches/{id}/operations", batchId)
                        .header("Authorization", authHeader(salesA))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"baseCamp\":\"Manebhanjan\"}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(post("/api/batches/{id}/dispatch", batchId)
                        .header("Authorization", authHeader(salesA))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/batches/{id}/manifest.csv", batchId)
                        .header("Authorization", authHeader(salesA)))
                .andExpect(status().isForbidden());
    }

    // ------------------------------------------------------------------ helpers

    private String managerToken() throws Exception {
        createUser("manager@securetravels.in", "Manager", Role.MANAGER, "manager123");
        return login("manager@securetravels.in", "manager123");
    }

    private String salesToken(String name, String email) throws Exception {
        createUser(email, name, Role.SALES, "sales123");
        return login(email, "sales123");
    }

    private String createTrip(String token, String name, String bookingType, String difficulty, int baseCost)
            throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("category", "TREK");
        body.put("bookingType", bookingType);
        body.put("difficulty", difficulty);
        body.put("baseCost", baseCost);
        body.put("durationDays", 5);
        body.put("itinerary", "Day 1: Base Camp\nDay 2: Summit Ridge");
        String created = mockMvc.perform(post("/api/trips")
                        .header("Authorization", authHeader(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(created).get("id").asText();
    }

    private String createBatch(String token, String tripId, String departureDate, int capacity) throws Exception {
        String created = mockMvc.perform(post("/api/trips/{tripId}/batches", tripId)
                        .header("Authorization", authHeader(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "departureDate", departureDate,
                                "maxCapacity", capacity))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(created).get("id").asText();
    }

    private String createLead(String token, String name, String mobile, String destination,
                              String tripId, String travelDate, int numPersons) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("customerName", name);
        body.put("mobileNumber", mobile);
        body.put("source", "WEBSITE");
        body.put("destination", destination);
        body.put("tripId", tripId);
        body.put("travelDate", travelDate);
        body.put("numPersons", numPersons);
        body.put("consentGiven", true);
        String created = mockMvc.perform(post("/api/leads")
                        .header("Authorization", authHeader(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(created).get("id").asText();
    }
}
