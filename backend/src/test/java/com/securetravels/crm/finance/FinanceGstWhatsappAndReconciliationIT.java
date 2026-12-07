package com.securetravels.crm.finance;

import com.fasterxml.jackson.databind.JsonNode;
import com.securetravels.crm.BaseIT;
import com.securetravels.crm.communications.SubjectType;
import com.securetravels.crm.communications.WhatsAppMessage;
import com.securetravels.crm.communications.WhatsAppMessageRepository;
import com.securetravels.crm.customer.Customer360;
import com.securetravels.crm.customer.Customer360Repository;
import com.securetravels.crm.user.Role;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class FinanceGstWhatsappAndReconciliationIT extends BaseIT {

    @Autowired private Customer360Repository customers;
    @Autowired private WhatsAppMessageRepository whatsappMessages;

    @Test
    void settingsFlowIntoInvoiceWhatsappDispatchesAndPaymentsReconcileInvoiceStatus() throws Exception {
        createUser("admin@toh.in", "Admin", Role.ADMIN, "admin12345");
        createUser("fin@toh.in", "Finance Officer", Role.FINANCE, "finance123");
        createUser("mgr@toh.in", "Manager", Role.MANAGER, "manager123");
        createUser("sales@toh.in", "Sales Rep", Role.SALES, "sales12345");

        String admin = login("admin@toh.in", "admin12345");
        String fin = login("fin@toh.in", "finance123");
        String mgr = login("mgr@toh.in", "manager123");
        String sales = login("sales@toh.in", "sales12345");

        // 1. Admin configures bank & state settings used on GST invoices.
        for (Map.Entry<String, String> entry : Map.of(
                "company.legal_name", "Trip On Himalaya Pvt Ltd",
                "company.state", "Uttarakhand",
                "company.state_code", "05",
                "company.bank_name", "ICICI Bank",
                "company.bank_account", "001122334455",
                "company.bank_ifsc", "ICIC0000123"
        ).entrySet()) {
            mockMvc.perform(post("/api/basecamp/settings")
                            .header("Authorization", authHeader(admin))
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(objectMapper.writeValueAsString(Map.of(
                                    "key", entry.getKey(),
                                    "value", entry.getValue()))))
                    .andExpect(status().isOk());
        }

        // 2. Sales moves lead -> INTERESTED (creates OPEN Opportunity), then creates & confirms booking -> Opportunity becomes WON.
        String travelDate = LocalDate.now().plusDays(25).toString();
        String leadJson = mockMvc.perform(post("/api/leads")
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerName", "Vikram Bisht",
                                "mobileNumber", "9811122233",
                                "whatsappNumber", "9811122233",
                                "source", "WEBSITE",
                                "destination", "Kedarkantha Trek",
                                "travelDate", travelDate,
                                "numPersons", 1,
                                "budget", 10500,
                                "consentGiven", true))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID leadId = UUID.fromString(objectMapper.readTree(leadJson).get("id").asText());

        mockMvc.perform(patch("/api/leads/{id}/status", leadId)
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"INTERESTED\"}"))
                .andExpect(status().isOk());

        String tripJson = mockMvc.perform(post("/api/trips")
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Kedarkantha Integration",
                                "category", "TREK",
                                "bookingType", "CUSTOM_FIT",
                                "baseCost", 10000,
                                "durationDays", 5))))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        UUID tripId = UUID.fromString(objectMapper.readTree(tripJson).get("id").asText());

        Customer360 customer = customers.save(Customer360.fromLead(
                "Vikram Bisht", "9811122233", "9811122233", "9811122233",
                "vikram@example.com", true, "booking"));

        String bookingJson = mockMvc.perform(post("/api/bookings")
                        .header("Authorization", authHeader(sales))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerId", customer.getId().toString(),
                                "leadId", leadId.toString(),
                                "tripId", tripId.toString(),
                                "numTravellers", 1,
                                "travelDate", travelDate,
                                "travellers", List.of(Map.of("fullName", "Vikram Bisht", "age", 28, "gender", "M", "medicalCertRequired", false))))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID bookingId = UUID.fromString(objectMapper.readTree(bookingJson).get("id").asText());

        mockMvc.perform(patch("/api/bookings/{id}/status", bookingId)
                        .header("Authorization", authHeader(mgr))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"CONFIRMED\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/opportunities")
                        .param("leadId", leadId.toString())
                        .header("Authorization", authHeader(mgr)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("WON"));

        // 3. Finance issues GST invoice (10,000 + 5% = 10,500) -> seller fields read settings & WhatsApp dispatches INVOICE_TAX_BILL.
        String invJson = mockMvc.perform(post("/api/finance/invoices")
                        .header("Authorization", authHeader(fin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("bookingId", bookingId.toString()),
                                Map.entry("customerName", "Vikram Bisht"),
                                Map.entry("customerWhatsapp", "9811122233"),
                                Map.entry("customerState", "Delhi"),
                                Map.entry("customerStateCode", "07"),
                                Map.entry("issueDate", LocalDate.now().toString()),
                                Map.entry("dueDate", LocalDate.now().plusDays(7).toString()),
                                Map.entry("queueWhatsapp", true),
                                Map.entry("lines", List.of(Map.of(
                                        "description", "Kedarkantha Trek Package",
                                        "quantity", 1,
                                        "rate", 10000,
                                        "gstRate", 5.00)))))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.sellerLegalName").value("Trip On Himalaya Pvt Ltd"))
                .andExpect(jsonPath("$.sellerBankName").value("ICICI Bank"))
                .andExpect(jsonPath("$.sellerBankAccount").value("001122334455"))
                .andExpect(jsonPath("$.sellerBankIfsc").value("ICIC0000123"))
                .andExpect(jsonPath("$.supplyType").value("INTER"))
                .andExpect(jsonPath("$.igstAmount").value(500.0))
                .andExpect(jsonPath("$.totalAmount").value(10500.0))
                .andExpect(jsonPath("$.whatsappDeliveryStatus").value("SENT"))
                .andExpect(jsonPath("$.whatsappSentAt").isNotEmpty())
                .andExpect(jsonPath("$.status").value("SENT"))
                .andReturn().getResponse().getContentAsString();
        JsonNode invNode = objectMapper.readTree(invJson);
        UUID invoiceId = UUID.fromString(invNode.get("id").asText());

        List<WhatsAppMessage> sentWa = whatsappMessages.findBySubjectTypeAndSubjectIdOrderByQueuedAtDesc(
                SubjectType.BOOKING, bookingId);
        assertThat(sentWa).anySatisfy(m -> {
            assertThat(m.getTemplateCode()).isEqualTo("INVOICE_TAX_BILL");
            assertThat(m.getStatus()).isEqualTo(WhatsAppMessage.Status.SENT);
        });

        // 4. Advance payment (5,000 COMPLETED) moves invoice SENT -> PARTIALLY_PAID; remaining 5,500 -> PAID; refund reverts.
        String p1Json = mockMvc.perform(post("/api/payments")
                        .header("Authorization", authHeader(fin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookingId", bookingId.toString(),
                                "amount", 5000,
                                "amountType", "ADVANCE",
                                "dueDate", LocalDate.now().plusDays(1).toString()))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID p1Id = UUID.fromString(objectMapper.readTree(p1Json).get("id").asText());

        mockMvc.perform(patch("/api/payments/{id}/status", p1Id)
                        .header("Authorization", authHeader(fin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "COMPLETED",
                                "paidAt", Instant.now().toString(),
                                "gatewayRef", "ADV-1"))))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/finance/invoices/{id}", invoiceId)
                        .header("Authorization", authHeader(fin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PARTIALLY_PAID"));

        String p2Json = mockMvc.perform(post("/api/payments")
                        .header("Authorization", authHeader(fin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "bookingId", bookingId.toString(),
                                "amount", 5500,
                                "amountType", "BALANCE",
                                "dueDate", LocalDate.now().plusDays(2).toString()))))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        UUID p2Id = UUID.fromString(objectMapper.readTree(p2Json).get("id").asText());

        mockMvc.perform(patch("/api/payments/{id}/status", p2Id)
                        .header("Authorization", authHeader(fin))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "status", "COMPLETED",
                                "paidAt", Instant.now().toString(),
                                "gatewayRef", "BAL-2"))))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/finance/invoices/{id}", invoiceId)
                        .header("Authorization", authHeader(fin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"));
    }
}
