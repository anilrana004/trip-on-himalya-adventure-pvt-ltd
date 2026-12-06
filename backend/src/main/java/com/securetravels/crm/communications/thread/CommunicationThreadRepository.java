package com.securetravels.crm.communications.thread;

import com.securetravels.crm.communications.SubjectType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CommunicationThreadRepository extends JpaRepository<CommunicationThread, UUID> {

    /** The single inbox conversation for a subject on a channel. */
    Optional<CommunicationThread> findBySubjectTypeAndSubjectIdAndChannel(
            SubjectType subjectType, UUID subjectId, CommunicationChannel channel);

    /** Inbox listing. Every filter is optional; nulls mean "any". */
    @Query("""
            select t from CommunicationThread t
             where (:assignedTo is null or t.assignedTo = :assignedTo)
               and (:status      is null or t.status      = :status)
               and (:channel     is null or t.channel     = :channel)
               and (:unreadOnly  = false  or t.unreadCount > 0)
             order by t.lastMessageAt desc
            """)
    Page<CommunicationThread> inbox(@Param("assignedTo") UUID assignedTo,
                                   @Param("status") ThreadStatus status,
                                   @Param("channel") CommunicationChannel channel,
                                   @Param("unreadOnly") boolean unreadOnly,
                                   Pageable pageable);

    @Query("""
            select t from CommunicationThread t
             where (:assignedTo is null or t.assignedTo = :assignedTo)
               and (:status      is null or t.status      = :status)
               and (:channel     is null or t.channel     = :channel)
               and (:unreadOnly  = false  or t.unreadCount > 0)
               and (:search is null
                    or lower(coalesce(t.customerName, '')) like lower(concat('%', :search, '%'))
                    or lower(coalesce(t.customerMobile, '')) like lower(concat('%', :search, '%'))
                    or lower(coalesce(t.lastPreview, '')) like lower(concat('%', :search, '%'))
                    or (t.subjectType = com.securetravels.crm.communications.SubjectType.LEAD and exists (
                        select 1 from com.securetravels.crm.lead.Lead l
                         where l.id = t.subjectId
                           and (lower(coalesce(l.customerName, '')) like lower(concat('%', :search, '%'))
                             or lower(coalesce(l.mobileNumber, '')) like lower(concat('%', :search, '%'))
                             or lower(coalesce(l.email, '')) like lower(concat('%', :search, '%')))
                    ))
                    or (t.subjectType = com.securetravels.crm.communications.SubjectType.CUSTOMER and exists (
                        select 1 from com.securetravels.crm.customer.Customer360 c
                         where c.id = t.subjectId
                           and (lower(coalesce(c.fullName, '')) like lower(concat('%', :search, '%'))
                             or lower(coalesce(c.mobileNumber, '')) like lower(concat('%', :search, '%'))
                             or lower(coalesce(c.email, '')) like lower(concat('%', :search, '%')))
                    )))
             order by t.lastMessageAt desc
            """)
    Page<CommunicationThread> inboxSearch(@Param("assignedTo") UUID assignedTo,
                                          @Param("status") ThreadStatus status,
                                          @Param("channel") CommunicationChannel channel,
                                          @Param("unreadOnly") boolean unreadOnly,
                                          @Param("search") String search,
                                          Pageable pageable);

    /** Threads with an open service window, for the window-expiry sweeper. */
    @Query("select t from CommunicationThread t where t.windowExpiresAt is not null and t.windowExpiresAt <= :now")
    Page<CommunicationThread> findWithExpiredWindow(@Param("now") Instant now, Pageable pageable);
}
