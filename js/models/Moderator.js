import { User } from './User.js';

/**
 * Moderator: club officer who can edit inventory records and view the
 * transaction history.
 * Layer: Data. UML: Moderator extends User.
 * Inherits id, name and password from User (no repeated fields).
 *
 * canEditMembers() stays false: UC7 and FR-EM-1 give member management to
 * Administrators only. (SRS 1.3 still says Moderators update user roles; the
 * functional requirements win.)
 */
export class Moderator extends User {
    /** @returns {'Moderator'} */
    getRole() {
        return 'Moderator';
    }

    /**
     * Requirements: FR-EI-1 (UC6: add, edit and delete items).
     * @returns {boolean} true
     */
    canEditInventory() {
        return true;
    }

    /**
     * Requirements: FR-ED-6 (view, search and filter the transaction log).
     * Moderators make the item-* entries (UC6), so they can review the log too.
     * @returns {boolean} true
     */
    canViewHistory() {
        return true;
    }
}
