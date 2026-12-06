package com.securetravels.crm.webhook;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface WebhookLogRepository extends JpaRepository<WebhookLog, UUID> {

    interface AttemptRow {
        UUID getId();
        String getSource();
        String getStatus();
        String getErrorMessage();
        UUID getLeadId();
        Instant getCreatedAt();
    }

    @Query("""
            select w.id as id, w.source as source, w.status as status, w.errorMessage as errorMessage,
                   w.leadId as leadId, w.createdAt as createdAt
            from WebhookLog w
            order by w.createdAt desc
            """)
    List<AttemptRow> latestAttempts(Pageable pageable);

    @Query(value = """
            select w.id as id, w.source as source, w.status as status, w.error_message as errorMessage,
                   w.lead_id as leadId, w.created_at as createdAt
            from webhook_logs w
            where (CAST(:status AS varchar) is null or w.status = CAST(:status AS varchar))
              and (CAST(:source AS varchar) is null or upper(w.source) = upper(CAST(:source AS varchar)))
            order by w.created_at desc
            """, nativeQuery = true)
    List<AttemptRow> searchAttempts(@Param("status") String status,
                                    @Param("source") String source,
                                    Pageable pageable);
}
