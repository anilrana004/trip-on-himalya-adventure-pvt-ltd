package com.securetravels.crm.trip;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BatchWaitlistRepository extends JpaRepository<BatchWaitlist, UUID> {

    List<BatchWaitlist> findByBatchIdOrderByPriorityScoreDescCreatedAtAsc(UUID batchId);

    List<BatchWaitlist> findByBatchIdAndStatusInOrderByPriorityScoreDescCreatedAtAsc(
            UUID batchId, List<BatchWaitlist.Status> statuses);

    List<BatchWaitlist> findByBatchIdInAndStatusIn(List<UUID> batchIds, List<BatchWaitlist.Status> statuses);

    Optional<BatchWaitlist> findFirstByBatchIdAndLeadIdAndStatusIn(
            UUID batchId, UUID leadId, List<BatchWaitlist.Status> statuses);
}
