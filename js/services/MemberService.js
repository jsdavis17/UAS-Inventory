import { Database } from '../data/Database.js';
import { User } from '../models/User.js';
import { CheckOutHistory } from '../models/CheckOutHistory.js';
import { validateStudentId, validatePassword } from './Credentials.js';

/**
 * MemberService: add member accounts, change their details and role, and
 * deactivate or reactivate them, logging every change.
 * Layer: Business. New (UC7 Edit Members).
 *
 * Like InventoryService, no method here touches the page: each returns a result
 * for the view to show. The Administrator making the change is passed in, and
 * every method checks the role itself, so a faked button can't get through.
 *
 * Rules:
 * - Only Administrators manage members (FR-EM-1, FR-GN-1).
 * - A change that would leave no active Administrator is rejected (FR-EM-7).
 * - Administrators can't change their own role or deactivate themselves, so the
 *   signed-in session never ends up with a role it no longer has. (Not in the
 *   SRS; added so an Administrator can't lock themselves out by mistake.)
 * - Accounts are deactivated, never deleted, so their history stays (FR-EM-5).
 *
 * Requirements: FR-EM-1 to FR-EM-8, FR-GN-1.
 */
export class MemberService {
    /** Roles a member can hold, lowest first. */
    static ROLES = ['User', 'Moderator', 'Administrator'];

    /** Longest text allowed in each member field. */
    static LIMITS = {
        name: 80,
        email: 120
    };

    /** Something@something.something with no spaces: enough to catch typos. */
    static EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    /** @type {Database} */
    #database;

    /** @param {Database} database */
    constructor(database) {
        this.#database = database;
    }

    /* Checks */

    /**
     * Check what was typed in the member form and tidy it up (trim the text).
     * The Student ID and password are only checked when adding, since neither
     * can be changed on the edit form.
     * Requirements: FR-EM-2, FR-EM-3, UC7 step 6 (all fields complete), UI-9.
     * @param {{id?: string, name?: string, email?: string, role?: string,
     *          password?: string}} input  values as typed
     * @param {string | null} studentId  the member being edited, or null when adding
     * @returns {{fields: {id: string, name: string, email: string,
     *            role: 'User' | 'Moderator' | 'Administrator', password: string}}
     *          | {errors: Record<string, string>}}  errors are keyed by field name
     */
    validateMember(input, studentId = null) {
        const limits = MemberService.LIMITS;
        const text = value => String(value ?? '').trim();
        const adding = studentId == null;
        const errors = {};

        const id = adding ? text(input.id) : studentId;
        const name = text(input.name);
        const email = text(input.email);
        const role = text(input.role);
        const password = typeof input.password === 'string' ? input.password : '';

        if (adding) {
            const idError = validateStudentId(id);

            if (idError) {
                errors.id = idError;
            } else if (this.#database.getUserById(id)) {
                errors.id = `Student ID ${id} is already in use.`;
            }
        }

        if (!name) {
            errors.name = 'Enter a name.';
        } else if (name.length > limits.name) {
            errors.name = `Use ${limits.name} characters or fewer.`;
        }

        if (!email) {
            errors.email = 'Enter an email address.';
        } else if (email.length > limits.email) {
            errors.email = `Use ${limits.email} characters or fewer.`;
        } else if (!MemberService.EMAIL_PATTERN.test(email)) {
            errors.email = 'Enter an email address such as name@example.edu.';
        }

        if (!MemberService.ROLES.includes(role)) {
            errors.role = 'Choose a role.';
        }

        if (adding) {
            const problems = validatePassword(password, errors.id ? '' : id);

            if (!password) {
                errors.password = 'Enter a temporary password.';
            } else if (problems.length) {
                errors.password = 'The password needs: ' + problems.join(' ');
            }
        }

        if (Object.keys(errors).length) {
            return {
                errors
            };
        }

        return {
            fields: {
                id,
                name,
                email,
                role: /** @type {'User' | 'Moderator' | 'Administrator'} */ (role),
                password
            }
        };
    }

    /**
     * True when the member is the only active Administrator, so demoting or
     * deactivating them would leave none. Requirements: FR-EM-7.
     * @param {string} studentId
     * @returns {boolean}
     */
    isLastActiveAdministrator(studentId) {
        const admins = this.#database.getUsers()
            .filter(u => u.getRole() === 'Administrator' && u.isActive());

        return admins.length === 1 && admins[0].getId() === studentId;
    }

    /**
     * What the member holds right now, for the deactivate confirmation and its
     * history entry. Requirements: FR-EM-6.
     * @param {string} studentId
     * @returns {{itemId: number, name: string, quantity: number}[]}
     */
    getHeldItems(studentId) {
        return this.#database.getHoldingsForMember(studentId).map(holding => {
            const item = this.#database.getItemById(holding.getItemId());

            return {
                itemId: holding.getItemId(),
                name: item ? item.getName() : 'Item ' + holding.getItemId(),
                quantity: holding.getQuantity()
            };
        });
    }

    /* Changes */

    /**
     * Create an account with a temporary password and log it.
     * Requirements: FR-EM-2, FR-EM-3, FR-EM-8.
     * @param {User} admin  must be an Administrator
     * @param {object} input  form values, see validateMember()
     * @returns {{member: User, entry: CheckOutHistory}
     *          | {errors: Record<string, string>} | {error: string}}
     */
    addMember(admin, input) {
        const denied = this.#checkCanEdit(admin);

        if (denied) {
            return denied;
        }

        const check = this.validateMember(input, null);

        if (check.errors) {
            return check;
        }

        const member = this.#database.addUser(check.fields);

        // Database.addUser() checks the ID and password again; validateMember() should
        // have caught anything it refuses
        if (member.error) {
            return {
                error: member.error
            };
        }

        const entry = this.#log(admin, 'member-add', member,
            `Added as ${member.getRole()}`);

        return {
            member,
            entry
        };
    }

    /**
     * Change a member's name, email and role, and log what changed in one entry.
     * The entry is "Role changed" when the role changed, otherwise "Member edited".
     * Saving with nothing changed writes nothing and returns entry: null.
     * Requirements: FR-EM-4, FR-EM-7, FR-EM-8.
     * @param {User} admin  must be an Administrator
     * @param {string} studentId
     * @param {{name?: string, email?: string, role?: string}} input  form values
     * @returns {{member: User, entry: CheckOutHistory | null}
     *          | {errors: Record<string, string>} | {error: string}}
     */
    updateMember(admin, studentId, input) {
        const denied = this.#checkCanEdit(admin);

        if (denied) {
            return denied;
        }

        const before = this.#database.getUserById(studentId);

        if (!before) {
            return {
                error: 'That member no longer exists.'
            };
        }

        const check = this.validateMember(input, studentId);

        if (check.errors) {
            return check;
        }

        const after = check.fields;
        const roleChanged = before.getRole() !== after.role;

        if (roleChanged && studentId === admin.getId()) {
            return {
                errors: {
                    role: 'You can’t change your own role. Ask another Administrator.'
                }
            };
        }

        if (roleChanged && before.isActive() && this.isLastActiveAdministrator(studentId)) {
            return {
                errors: {
                    role: `${before.getName()} is the only active Administrator, so their role can’t change. Make someone else an Administrator first.`
                }
            };
        }

        const changes = [];

        if (roleChanged) {
            changes.push(`Role ${before.getRole()} → ${after.role}`);
        }
        if (before.getName() !== after.name) {
            changes.push(`Name “${before.getName()}” → “${after.name}”`);
        }
        if (before.getEmail() !== after.email) {
            changes.push(`Email ${before.getEmail() || '(none)'} → ${after.email}`);
        }

        if (!changes.length) {
            return {
                member: before,
                entry: null
            };
        }

        const member = this.#database.updateUser(studentId, {
            name: after.name,
            email: after.email,
            role: after.role
        });

        if (member.error) {
            return member;
        }

        const entry = this.#log(admin, roleChanged ? 'member-role' : 'member-edit', member,
            changes.join('; '));

        return {
            member,
            entry
        };
    }

    /**
     * Deactivate an account: it can't sign in, but keeps its holdings and history.
     * A member who still holds items can be deactivated; the view lists the items
     * and asks first (FR-EM-6), and the entry records what they still hold.
     * Requirements: FR-EM-5, FR-EM-6, FR-EM-7, FR-EM-8.
     * @param {User} admin  must be an Administrator
     * @param {string} studentId
     * @returns {{member: User, entry: CheckOutHistory} | {error: string}}
     */
    deactivate(admin, studentId) {
        const denied = this.#checkCanEdit(admin);

        if (denied) {
            return denied;
        }

        const member = this.#database.getUserById(studentId);

        if (!member) {
            return {
                error: 'That member no longer exists.'
            };
        }

        if (!member.isActive()) {
            return {
                error: `${member.getName()} is already deactivated.`
            };
        }

        if (studentId === admin.getId()) {
            return {
                error: 'You can’t deactivate your own account.'
            };
        }

        if (this.isLastActiveAdministrator(studentId)) {
            return {
                error: `${member.getName()} is the only active Administrator, so they can’t be deactivated.`
            };
        }

        const held = this.getHeldItems(studentId);
        const updated = this.#database.setUserActive(studentId, false);

        if (updated.error) {
            return updated;
        }

        const entry = this.#log(admin, 'member-deactivate', updated, held.length
            ? 'Still holding ' + held.map(h => h.quantity + ' × ' + h.name).join(', ')
            : 'Holds no items');

        return {
            member: updated,
            entry
        };
    }

    /**
     * Let a deactivated account sign in again. Requirements: FR-EM-8.
     * @param {User} admin  must be an Administrator
     * @param {string} studentId
     * @returns {{member: User, entry: CheckOutHistory} | {error: string}}
     */
    reactivate(admin, studentId) {
        const denied = this.#checkCanEdit(admin);

        if (denied) {
            return denied;
        }

        const member = this.#database.getUserById(studentId);

        if (!member) {
            return {
                error: 'That member no longer exists.'
            };
        }

        if (member.isActive()) {
            return {
                error: `${member.getName()} is already active.`
            };
        }

        const updated = this.#database.setUserActive(studentId, true);

        if (updated.error) {
            return updated;
        }

        const entry = this.#log(admin, 'member-reactivate', updated, 'Can sign in again');

        return {
            member: updated,
            entry
        };
    }

    /* Helpers */

    /**
     * Requirements: FR-EM-1, FR-GN-1.
     * @param {User | null} admin
     * @returns {{error: string} | null}
     */
    #checkCanEdit(admin) {
        if (!admin || !admin.canEditMembers()) {
            return {
                error: 'Your role can’t manage members.'
            };
        }

        return null;
    }

    /**
     * Write the history entry for a member change. Requirements: FR-EM-8.
     * @param {User} admin
     * @param {string} action  a member-* key of CheckOutHistory.ACTION_LABELS
     * @param {User} member  the account that changed
     * @param {string} detail
     * @returns {CheckOutHistory}
     */
    #log(admin, action, member, detail) {
        return this.#database.addHistory({
            memberId: admin.getId(),
            action,
            targetMemberId: member.getId(),
            detail
        });
    }
}
