package com.securetravels.crm.common.util;

import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Optional owner filter for desk APIs (work queue, journey, follow-ups).
 *
 * <p>Inspired by HubSpot Assignee / Salesforce queue ownership filters: blank or
 * "whole team" tokens mean no owner restriction; {@code unassigned} means
 * owner is null; anything else must be a UUID or it is ignored (never 400 the desk).
 */
public final class OwnerScope {

    public enum Mode {
        /** Manager/CEO team book — no owner restriction. */
        ALL,
        /** One named owner. */
        OWNER,
        /** Leads with no owner yet (HubSpot "assignee is unknown"). */
        UNASSIGNED
    }

    private static final Set<String> ALL_TOKENS = Set.of(
            "ALL", "TEAM", "EVERYONE", "WHOLE_TEAM", "ANY", "NULL", "UNDEFINED", "");

    private final Mode mode;
    private final UUID ownerId;

    private OwnerScope(Mode mode, UUID ownerId) {
        this.mode = mode;
        this.ownerId = ownerId;
    }

    public Mode mode() {
        return mode;
    }

    public UUID ownerId() {
        return ownerId;
    }

    public boolean isAll() {
        return mode == Mode.ALL;
    }

    public boolean isUnassigned() {
        return mode == Mode.UNASSIGNED;
    }

    /**
     * Parse a free-form query value. Never throws for garbage input — optional
     * filters fall back to {@link Mode#ALL}.
     */
    public static OwnerScope parse(String raw) {
        if (raw == null) {
            return all();
        }
        String n = raw.trim();
        if (n.isEmpty()) {
            return all();
        }
        String key = n.toUpperCase(Locale.ROOT).replace(' ', '_').replace('-', '_');
        if (ALL_TOKENS.contains(key)) {
            return all();
        }
        if (key.equals("UNASSIGNED") || key.equals("NONE") || key.equals("NO_OWNER") || key.equals("UNOWNED")) {
            return unassigned();
        }
        try {
            return owner(UUID.fromString(n));
        } catch (IllegalArgumentException ex) {
            return all();
        }
    }

    /** Convenience for callers that only need a UUID-or-null (ALL and UNASSIGNED → null). */
    public static UUID parseOwnerIdOrNull(String raw) {
        OwnerScope scope = parse(raw);
        return scope.mode == Mode.OWNER ? scope.ownerId : null;
    }

    public static OwnerScope all() {
        return new OwnerScope(Mode.ALL, null);
    }

    public static OwnerScope owner(UUID id) {
        if (id == null) {
            return all();
        }
        return new OwnerScope(Mode.OWNER, id);
    }

    public static OwnerScope unassigned() {
        return new OwnerScope(Mode.UNASSIGNED, null);
    }
}
