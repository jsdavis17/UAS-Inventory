import { User } from './User.js';

/**
 * Administrator: inventory manager with full control.
 * Layer: Data. UML: Administrator extends User.
 * Inherits id, name and password from User (no repeated fields).
 * Requirements: SE.2. Inventory editing (UC6), member management (UC7) and the
 * transaction history part of UC8 (FR-ED-6) are built; the rest of UC8 is not yet.
 */
export class Administrator extends User {
    /** @returns {'Administrator'} */
    getRole() {
        return 'Administrator';
    }

    /**
     * Requirements: FR-EI-1.
     * @returns {boolean} true
     */
    canEditInventory() {
        return true;
    }

    /**
     * Requirements: FR-EM-1.
     * @returns {boolean} true
     */
    canEditMembers() {
        return true;
    }

    /**
     * Requirements: FR-ED-1.
     * @returns {boolean} true
     */
    canEditDatabase() {
        return true;
    }

    /**
     * Requirements: FR-ED-6.
     * @returns {boolean} true
     */
    canViewHistory() {
        return true;
    }
}
