package com.securetravels.crm.communications;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Operator-initiated outbound email (Phase 5 Module 2).
 *
 * @param templateCode a cross-channel template code, or null to send bodyValues as free text
 * @param bodyValues   positional {@code {{1}}..{{4}} substitutions; free text is
 *                     joined with newlines when there is no template
 * @param subject      optional subject line when sending a free-form email (templateCode is null)
 */
public record EmailSendRequest(
        @NotNull SubjectType subjectType,
        @NotNull UUID subjectId,
        @Size(max = 80) String templateCode,
        @NotNull @Email @Size(max = 255) String email,
        @Size(max = 4) List<@Size(max = 2000) String> bodyValues,
        @Size(max = 200) String subject
) {
    public EmailSendRequest(SubjectType subjectType, UUID subjectId, String templateCode,
                            String email, List<String> bodyValues) {
        this(subjectType, subjectId, templateCode, email, bodyValues, null);
    }

    public SendRequest toSendRequest(UUID actorId) {
        String cleanCode = templateCode == null || templateCode.isBlank() ? null : templateCode.trim();
        String cleanSubject = subject == null || subject.isBlank() ? null : subject.trim();
        return SendRequest.emailWithSubject(subjectType, subjectId, cleanCode, email, cleanSubject, bodyValues, actorId);
    }
}
