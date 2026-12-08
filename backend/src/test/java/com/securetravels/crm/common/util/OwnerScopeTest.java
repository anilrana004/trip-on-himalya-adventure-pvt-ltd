package com.securetravels.crm.common.util;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class OwnerScopeTest {

    @Test
    void blankAndTeamTokensMeanWholeBook() {
        assertThat(OwnerScope.parse(null).isAll()).isTrue();
        assertThat(OwnerScope.parse("").isAll()).isTrue();
        assertThat(OwnerScope.parse("all").isAll()).isTrue();
        assertThat(OwnerScope.parse("TEAM").isAll()).isTrue();
        assertThat(OwnerScope.parse("undefined").isAll()).isTrue();
    }

    @Test
    void garbageNeverThrowsAndFallsBackToAll() {
        assertThat(OwnerScope.parse("not-a-uuid").isAll()).isTrue();
        assertThat(OwnerScope.parse("ownerId").isAll()).isTrue();
        assertThat(OwnerScope.parseOwnerIdOrNull("bogus")).isNull();
    }

    @Test
    void unassignedPool() {
        assertThat(OwnerScope.parse("unassigned").isUnassigned()).isTrue();
        assertThat(OwnerScope.parse("no-owner").isUnassigned()).isTrue();
        assertThat(OwnerScope.parseOwnerIdOrNull("unassigned")).isNull();
    }

    @Test
    void validUuid() {
        UUID id = UUID.fromString("ef1c8476-396a-4e37-a839-3fed36f1e116");
        OwnerScope scope = OwnerScope.parse(id.toString());
        assertThat(scope.mode()).isEqualTo(OwnerScope.Mode.OWNER);
        assertThat(scope.ownerId()).isEqualTo(id);
        assertThat(OwnerScope.parseOwnerIdOrNull(id.toString())).isEqualTo(id);
    }
}
