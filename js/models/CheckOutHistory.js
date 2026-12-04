/**
 * CheckOutHistory: one entry in the transaction log.
 * Layer: Data. UML: Check-Out History (one entry).
 * Replaces: the entry object built in tx(), txid().
 *
 * All fields are private with getters only. Entries are never edited (FR-GN-2, SE.5).
 * Requirements: FR-CO-6, FR-CI-4, SA.3, SE.1.
 */
export class CheckOutHistory {
    /**
     * Readable name of each transaction type, for the history table and its
     * Type filter. Requirements: FR-ED-6.
     */
    static ACTION_LABELS = {
        'checkout': 'Check out',
        'checkin': 'Check in',
        'item-add': 'Item added',
        'item-edit': 'Item edited',
        'item-remove': 'Item removed',
        'member-add': 'Member added',
        'member-role': 'Role changed',
        'member-edit': 'Member edited',
        'member-deactivate': 'Member deactivated',
        'member-reactivate': 'Member reactivated'
    };

    #id;
    #timestamp;
    #memberId;
    #action;
    #itemId;
    #itemName;
    #quantity;
    #detail;
    #hazardAcknowledged;
    #targetMemberId;

    /**
     * member-* entries (UC7) have no item: itemId is null, itemName is '' and
     * quantity is 0. targetMemberId is the member whose account changed.
     * @param {{id: number, timestamp: number, memberId: string,
     *          action: string, itemId: number | null, itemName: string,
     *          quantity: number, detail?: string, hazardAcknowledged?: boolean,
     *          targetMemberId?: string | null}} fields
     */
    constructor(fields) {
        this.#id = fields.id;
        this.#timestamp = fields.timestamp;
        this.#memberId = fields.memberId;
        this.#action = fields.action;
        this.#itemId = fields.itemId ?? null;
        this.#itemName = fields.itemName || '';
        this.#quantity = fields.quantity;
        this.#detail = fields.detail || '';
        this.#hazardAcknowledged = !!fields.hazardAcknowledged;
        this.#targetMemberId = fields.targetMemberId || null;
    }

    /** @returns {number} */
    getId() {
        return this.#id;
    }

    /** @returns {number} */
    getTimestamp() {
        return this.#timestamp;
    }

    /** @returns {string} Student ID of the member who acted */
    getMemberId() {
        return this.#memberId;
    }

    /**
     * Student ID of the member whose account was changed, for member-* entries.
     * Requirements: FR-EM-8.
     * @returns {string | null} null for item transactions
     */
    getTargetMemberId() {
        return this.#targetMemberId;
    }

    /**
     * item-* entries record inventory edits (UC6); quantity is then the item's total.
     * member-* entries record member account changes (UC7).
     * @returns {string} a key of ACTION_LABELS
     */
    getAction() {
        return this.#action;
    }

    /**
     * Readable transaction type, e.g. "Check out". Requirements: FR-ED-6.
     * @returns {string}
     */
    getActionLabel() {
        return CheckOutHistory.ACTION_LABELS[this.#action] || this.#action;
    }

    /** @returns {number | null} null for member-* entries */
    getItemId() {
        return this.#itemId;
    }

    /** @returns {string} */
    getItemName() {
        return this.#itemName;
    }

    /** @returns {number} */
    getQuantity() {
        return this.#quantity;
    }

    /** @returns {string} e.g. "Partial return, 1 still held" */
    getDetail() {
        return this.#detail;
    }

    /**
     * Requirements: SA.3. Tests: TC-CO-04.
     * @returns {boolean}
     */
    isHazardAcknowledged() {
        return this.#hazardAcknowledged;
    }

    /**
     * Display ID such as "T-0001". Replaces: txid().
     * Tests: TC-CO-01, TC-CI-02.
     * @returns {string}
     */
    getDisplayId() {
        return 'T-' + String(this.#id).padStart(4, '0');
    }
}
