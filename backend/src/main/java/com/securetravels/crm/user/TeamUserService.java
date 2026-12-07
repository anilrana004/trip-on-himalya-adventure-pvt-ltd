package com.securetravels.crm.user;

import com.securetravels.crm.common.audit.AuditAction;
import com.securetravels.crm.common.audit.AuditService;
import com.securetravels.crm.common.exception.BadRequestException;
import com.securetravels.crm.common.exception.ConflictException;
import com.securetravels.crm.common.exception.ForbiddenException;
import com.securetravels.crm.common.exception.NotFoundException;
import com.securetravels.crm.user.dto.TeamUserCreateRequest;
import com.securetravels.crm.user.dto.TeamUserResponse;
import com.securetravels.crm.user.dto.TeamUserUpdateRequest;
import com.securetravels.crm.vendors.Vendor;
import com.securetravels.crm.vendors.VendorRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Team directory for managers+. Role assignment is scoped:
 * <ul>
 *   <li>MANAGER — may create/edit SALES, OPS, and partner logins</li>
 *   <li>ADMIN — any role except CEO</li>
 *   <li>CEO — any role</li>
 * </ul>
 */
@Service
public class TeamUserService {

    private static final Set<Role> DIRECTORY = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO);
    /** Soft-remove from active roster — ADMIN/CEO only (managers edit, they do not delete). */
    private static final Set<Role> CAN_DELETE = EnumSet.of(Role.ADMIN, Role.CEO);
    private static final Set<Role> MANAGER_ASSIGNABLE =
            EnumSet.of(Role.SALES, Role.OPS, Role.TRANSPORT, Role.VENDOR);
    private static final Set<Role> PARTNERS = EnumSet.of(Role.TRANSPORT, Role.VENDOR);
    private static final Set<Role> LINE_MANAGERS = EnumSet.of(Role.MANAGER, Role.ADMIN, Role.CEO);
    private static final int MAX_REPORTING_DEPTH = 16;

    private final UserRepository users;
    private final VendorRepository vendors;
    private final PasswordEncoder passwordEncoder;
    private final AuditService auditService;

    public TeamUserService(UserRepository users, VendorRepository vendors, PasswordEncoder passwordEncoder,
                           AuditService auditService) {
        this.users = users;
        this.vendors = vendors;
        this.passwordEncoder = passwordEncoder;
        this.auditService = auditService;
    }

    @Transactional(readOnly = true)
    public List<TeamUserResponse> list(UserPrincipal caller, Role roleFilter, Boolean activeFilter) {
        requireDirectory(caller);
        List<User> rows = users.findAllByOrderByFullNameAsc().stream()
                .filter(u -> roleFilter == null || u.getRole() == roleFilter)
                .filter(u -> activeFilter == null || u.isActive() == activeFilter)
                .toList();
        Map<UUID, Vendor> vendorById = vendorNames(rows);
        Map<UUID, String> userNamesById = managerNames(rows);
        return rows.stream().map(u -> toResponse(u, vendorById, userNamesById)).toList();
    }

    @Transactional
    public TeamUserResponse create(TeamUserCreateRequest request, UserPrincipal caller) {
        requireDirectory(caller);
        assertCanAssign(caller, request.role(), null);

        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (users.existsByEmailIgnoreCase(email)) {
            throw new ConflictException("A user with this email already exists");
        }

        User user = new User(
                email,
                passwordEncoder.encode(request.password()),
                request.fullName().trim(),
                request.role(),
                normalizePhone(request.phone()));
        bindVendor(user, request.role(), request.vendorId(), null);
        if (request.reportsTo() != null) {
            user.setReportsTo(validateReportsTo(null, request.reportsTo()));
        }
        return toResponse(users.save(user), null, null);
    }

    @Transactional
    public TeamUserResponse update(UUID id, TeamUserUpdateRequest request, UserPrincipal caller) {
        requireDirectory(caller);
        User user = users.findById(id).orElseThrow(() -> new NotFoundException("User not found: " + id));

        // Must be allowed to manage the user's *current* role, and the new role if changing.
        assertCanAssign(caller, user.getRole(), user);
        boolean wasPartner = PARTNERS.contains(user.getRole());
        if (request.role() != null && request.role() != user.getRole()) {
            assertCanAssign(caller, request.role(), user);
            if (user.getId().equals(caller.id())) {
                throw new BadRequestException("You cannot change your own role");
            }
            user.setRole(request.role());
        }

        Role nextRole = user.getRole();
        if (PARTNERS.contains(nextRole) || wasPartner || request.vendorId() != null) {
            UUID vendorId = request.vendorId() != null ? request.vendorId() : user.getVendorId();
            bindVendor(user, nextRole, vendorId, user.getId());
        }

        if (request.fullName() != null) {
            String name = request.fullName().trim();
            if (name.isEmpty()) {
                throw new BadRequestException("fullName cannot be blank");
            }
            user.setFullName(name);
        }
        if (request.phone() != null) {
            user.setPhone(normalizePhone(request.phone()));
        }
        if (request.active() != null) {
            if (user.getId().equals(caller.id()) && !request.active()) {
                throw new BadRequestException("You cannot deactivate your own account");
            }
            user.setActive(request.active());
        }
        if (request.password() != null && !request.password().isBlank()) {
            user.setPasswordHash(passwordEncoder.encode(request.password()));
        }
        if (Boolean.TRUE.equals(request.clearReportsTo())) {
            UUID prev = user.getReportsTo();
            if (prev != null) {
                user.setReportsTo(null);
                auditService.record("User", user.getId(), AuditAction.UPDATE, "reportsTo", prev.toString(), null);
            }
        } else if (request.reportsTo() != null && !request.reportsTo().equals(user.getReportsTo())) {
            UUID prev = user.getReportsTo();
            UUID nextManager = validateReportsTo(user.getId(), request.reportsTo());
            user.setReportsTo(nextManager);
            auditService.record("User", user.getId(), AuditAction.UPDATE, "reportsTo",
                    prev == null ? null : prev.toString(), nextManager.toString());
        }
        return toResponse(users.save(user), null, null);
    }

    /**
     * Remove a staff login from the active team. Soft-delete: sets {@code is_active=false}
     * so lead ownership, payroll and audit history stay intact. ADMIN/CEO only.
     */
    @Transactional
    public void delete(UUID id, UserPrincipal caller) {
        requireDirectory(caller);
        if (!CAN_DELETE.contains(caller.role())) {
            throw new ForbiddenException("Only admins can delete team members");
        }
        User user = users.findById(id).orElseThrow(() -> new NotFoundException("User not found: " + id));
        assertCanAssign(caller, user.getRole(), user);
        if (user.getId().equals(caller.id())) {
            throw new BadRequestException("You cannot delete your own account");
        }
        if (!user.isActive()) {
            throw new ConflictException("This login is already inactive");
        }
        user.setActive(false);
        users.save(user);
        auditService.record("USER", user.getId(), AuditAction.DELETE, "active",
                "true", "false — removed from team by " + caller.email());
    }

    private void requireDirectory(UserPrincipal caller) {
        if (!DIRECTORY.contains(caller.role())) {
            throw new ForbiddenException("Only managers and above can manage the team directory");
        }
    }

    /**
     * @param existing the user being edited (null on create); used to block ADMIN from
     *                 touching CEO accounts.
     */
    private void assertCanAssign(UserPrincipal caller, Role targetRole, User existing) {
        if (existing != null && existing.getRole() == Role.CEO && caller.role() != Role.CEO) {
            throw new ForbiddenException("Only the CEO can manage CEO accounts");
        }
        if (targetRole == Role.CEO && caller.role() != Role.CEO) {
            throw new ForbiddenException("Only the CEO can assign the CEO role");
        }
        if (caller.role() == Role.MANAGER && !MANAGER_ASSIGNABLE.contains(targetRole)) {
            throw new ForbiddenException("Managers can only assign sales, ops, transport, or vendor logins");
        }
    }

    private void bindVendor(User user, Role role, UUID vendorId, UUID ignoreUserId) {
        if (!PARTNERS.contains(role)) {
            user.setVendorId(null);
            return;
        }
        if (vendorId == null) {
            throw new BadRequestException("A transport or vendor login must be linked to an existing vendor");
        }
        Vendor vendor = vendors.findById(vendorId)
                .orElseThrow(() -> new NotFoundException("Vendor not found: " + vendorId));
        if (!vendor.isActive()) {
            throw new BadRequestException("That vendor is inactive");
        }
        boolean transport = vendor.getCategory() == Vendor.Category.TRANSPORT
                || vendor.getCategory() == Vendor.Category.DRIVER;
        if (role == Role.TRANSPORT && !transport) {
            throw new BadRequestException("A transport login must use a transport or driver vendor");
        }
        if (role == Role.VENDOR && transport) {
            throw new BadRequestException("A vendor login must use a hotel or guide vendor");
        }
        users.findAllByOrderByFullNameAsc().stream()
                .filter(other -> vendorId.equals(other.getVendorId()))
                .filter(other -> ignoreUserId == null || !ignoreUserId.equals(other.getId()))
                .findFirst()
                .ifPresent(other -> {
                    throw new ConflictException("That vendor already has a login");
                });
        user.setVendorId(vendorId);
    }

    private Map<UUID, Vendor> vendorNames(List<User> rows) {
        List<UUID> ids = rows.stream().map(User::getVendorId).filter(id -> id != null).distinct().toList();
        Map<UUID, Vendor> byId = new HashMap<>();
        if (!ids.isEmpty()) {
            vendors.findAllById(ids).forEach(v -> byId.put(v.getId(), v));
        }
        return byId;
    }

    private Map<UUID, String> managerNames(List<User> rows) {
        List<UUID> ids = rows.stream().map(User::getReportsTo).filter(id -> id != null).distinct().toList();
        Map<UUID, String> byId = new HashMap<>();
        if (!ids.isEmpty()) {
            users.findAllById(ids).forEach(m -> byId.put(m.getId(), m.getFullName()));
        }
        return byId;
    }

    private UUID validateReportsTo(UUID employeeId, UUID reportsTo) {
        if (employeeId != null && reportsTo.equals(employeeId)) {
            throw new BadRequestException("A person cannot report to themselves");
        }
        User manager = users.findById(reportsTo)
                .orElseThrow(() -> new NotFoundException("Manager not found: " + reportsTo));
        if (!manager.isActive()) {
            throw new BadRequestException("The selected manager is inactive");
        }
        if (!LINE_MANAGERS.contains(manager.getRole())) {
            throw new BadRequestException("Reports-to must be a manager, admin, or CEO");
        }
        if (employeeId != null) {
            UUID cursor = manager.getId();
            for (int depth = 0; depth < MAX_REPORTING_DEPTH; depth++) {
                if (cursor.equals(employeeId)) {
                    throw new BadRequestException("That assignment would make a reporting cycle");
                }
                User current = users.findById(cursor).orElse(null);
                if (current == null || current.getReportsTo() == null) {
                    return reportsTo;
                }
                cursor = current.getReportsTo();
            }
            throw new BadRequestException("The reporting line is too deep to check");
        }
        return reportsTo;
    }

    private TeamUserResponse toResponse(User user, Map<UUID, Vendor> knownVendors, Map<UUID, String> knownManagers) {
        Vendor vendor = null;
        if (user.getVendorId() != null) {
            vendor = knownVendors != null
                    ? knownVendors.get(user.getVendorId())
                    : vendors.findById(user.getVendorId()).orElse(null);
        }
        String reportsToName = null;
        if (user.getReportsTo() != null) {
            reportsToName = knownManagers != null
                    ? knownManagers.get(user.getReportsTo())
                    : users.findById(user.getReportsTo()).map(User::getFullName).orElse(null);
        }
        return TeamUserResponse.from(
                user,
                vendor == null ? null : vendor.getName(),
                vendor == null ? null : vendor.getCategory().name(),
                reportsToName);
    }

    /** Strip spaces / +91 / leading 0 → canonical 10-digit mobile, or null if blank. */
    static String normalizePhone(String value) {
        if (value == null) return null;
        String digits = value.replaceAll("[^0-9]", "");
        if (digits.isEmpty()) return null;
        if (digits.startsWith("91") && digits.length() == 12) {
            digits = digits.substring(2);
        }
        if (digits.startsWith("0") && digits.length() == 11) {
            digits = digits.substring(1);
        }
        return digits;
    }
}
