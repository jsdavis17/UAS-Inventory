import { Database } from '../data/Database.js';
import { InventoryItem } from '../models/InventoryItem.js';
import { CheckOutHistory } from '../models/CheckOutHistory.js';
import { User } from '../models/User.js';
import { Holding } from '../models/Holding.js';

/**
 * InventoryService: search, quantity checks, check-out, check-in, hazard rules and
 * transaction history search.
 * Layer: Business. New (takes search(), filter() and editInventory() off the UML's
 * Inventory Item, and absorbs the safety notes).
 * Replaces: filteredItems(), parseQty(), the data changes in finishCheckout() and
 * onReturn(), the hazard check in onCheckout(), CAT_NOTES, DEFAULT_NOTES.
 *
 * No method here touches the page. Each one returns a result for the view to show.
 * The member is passed in, instead of reading a global session.
 */
export class InventoryService {
    /** @type {Database} */
    #database;

    /** Safety notes by category. */
    static SAFETY_NOTES = {
        'Batteries': [
            'Charge and store the pack only in a LiPo bag, and never leave it charging unattended.',
            'Check the pack for swelling, punctures, or damaged leads before you use it.'
        ],
        'Chemicals': [
            'Wear safety glasses and nitrile gloves while you handle it.',
            'Work with ventilation and keep it away from heat, sparks, and open flames.',
            'Close the container fully and return it to the flammables cabinet.'
        ]
    };
    /** Notes for hazardous items with no category entry. */
    static DEFAULT_SAFETY_NOTES = [
        'Wear safety glasses and gloves while you handle it.',
        'Follow the club lab safety policy for this item.',
        'Return it to its storage location when you are done.'
    ];

    /** @param {Database} database */
    constructor(database) {
        this.#database = database;
    }

    /* Search and filter (UC3) */

    /**
     * Items whose name or description contains the text, in the category if one is
     * chosen, sorted by name. Replaces: filteredItems().
     * Requirements: FR-SF-1, FR-SF-2, FR-SF-3.
     * Tests: TC-SF-01, TC-SF-02, TC-SF-03, TC-SF-04.
     * @param {string} text      search text ('' for all)
     * @param {string} category  category name ('' for all)
     * @returns {InventoryItem[]}
     */
    search(text, category) {
        const q = text.trim().toLowerCase();

        return this.#database.getInventoryList().filter(item => {
            const words = (item.getName() + ' ' + item.getDescription()).toLowerCase();

            if (q && !words.includes(q)) {
                return false;
            }

            if (category && item.getCategory() !== category) {
                return false;
            }

            return true;
        }).sort((a, b) => a.getName().localeCompare(b.getName()));
    }

    /* Transaction history (UC8) */

    /**
     * Log entries matching the search text, member, item, transaction type and date
     * range, newest first. An empty filter matches everything. Only Moderators and
     * Administrators may read the log. Entries are only read here, never changed
     * (FR-GN-2, SE.5).
     * Requirements: FR-ED-6, FR-GN-1, UC8 exception "no entries found".
     * @param {User} member  must be a Moderator or Administrator
     * @param {{text?: string, memberId?: string, itemId?: string,
     *          action?: string, from?: string, to?: string}} filters
     *        text: matches the transaction ID, item name, member ID or name (of the
     *        member who acted, or whose account changed), type and details.
     *        memberId: entries where that member acted or their account changed.
     *        from and to: 'YYYY-MM-DD' from a date input, both days included.
     * @returns {{entries: CheckOutHistory[]} | {error: string, field?: string}}
     *          field names the filter in error ('from' or 'to')
     */
    searchHistory(member, filters) {
        if (!member || !member.canViewHistory()) {
            return {
                error: 'Your role can’t view the transaction history.'
            };
        }

        const q = (filters.text || '').trim().toLowerCase();
        const from = InventoryService.#parseDay(filters.from, false);
        const to = InventoryService.#parseDay(filters.to, true);

        if (Number.isNaN(from)) {
            return {
                error: 'Enter a valid From date.',
                field: 'from'
            };
        }
        if (Number.isNaN(to)) {
            return {
                error: 'Enter a valid To date.',
                field: 'to'
            };
        }
        if (from !== null && to !== null && from > to) {
            return {
                error: 'The From date must be on or before the To date.',
                field: 'to'
            };
        }

        // Look names up once, not once per entry. Removed members show their ID only.
        const names = new Map(this.#database.getUsers().map(u => [u.getId(), u.getName()]));

        return {
            entries: this.#database.getHistory().filter(entry => {
                if (filters.memberId && entry.getMemberId() !== filters.memberId &&
                    entry.getTargetMemberId() !== filters.memberId) {
                    return false;
                }
                if (filters.itemId && entry.getItemId() !== +filters.itemId) {
                    return false;
                }
                if (filters.action && entry.getAction() !== filters.action) {
                    return false;
                }
                if (from !== null && entry.getTimestamp() < from) {
                    return false;
                }
                if (to !== null && entry.getTimestamp() > to) {
                    return false;
                }

                if (q) {
                    const target = entry.getTargetMemberId();
                    const words = [
                        entry.getDisplayId(),
                        entry.getItemName(),
                        entry.getMemberId(),
                        names.get(entry.getMemberId()) || '',
                        target || '',
                        target ? names.get(target) || '' : '',
                        entry.getActionLabel(),
                        entry.getDetail()
                    ].join(' ').toLowerCase();

                    if (!words.includes(q)) {
                        return false;
                    }
                }

                return true;
            }).reverse()
        };
    }

    /**
     * Turn a 'YYYY-MM-DD' date input value into a local-time timestamp.
     * @param {string | undefined} value
     * @param {boolean} endOfDay  true for the last millisecond of that day
     * @returns {number | null} null when empty, NaN when not a real date
     */
    static #parseDay(value, endOfDay) {
        if (!value) {
            return null;
        }

        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

        if (!match) {
            return NaN;
        }

        const date = endOfDay ?
            new Date(+match[1], match[2] - 1, +match[3], 23, 59, 59, 999) :
            new Date(+match[1], match[2] - 1, +match[3]);

        // Reject dates like 2026-02-31 that roll over into the next month
        if (date.getMonth() !== match[2] - 1) {
            return NaN;
        }

        return date.getTime();
    }

    /* Validation */

    /**
     * Check a typed quantity is a whole number from 1 to max. Replaces: parseQty().
     * Requirements: FR-CO-2, FR-CI-2. Tests: TC-CO-02, TC-CO-03, TC-CI-03.
     * @param {string} input
     * @param {number} max
     * @param {string} unitLabel  'available' or 'held', used in the error message
     * @returns {{quantity: number} | {error: string}}
     */
    parseQuantity(input, max, unitLabel) {
        const s = String(input).trim();

        if (!/^\d+$/.test(s) || +s < 1) {
            return {
                error: 'Enter a whole number greater than zero.'
            };
        }

        if (+s > max) {
            return {
                error: 'Only ' + max + ' ' + unitLabel + '. Enter ' + max + ' or fewer.'
            };
        }

        return {
            quantity: +s
        };
    }

    /* Hazard rules */

    /**
     * Requirements: FR-CO-3, SA.1. Tests: TC-CO-04, TC-CO-05.
     * @param {InventoryItem} item
     * @returns {boolean}
     */
    requiresHazardAck(item) {
        return item.isHazardous();
    }

    /**
     * Safety notes for the hazard warning. Tests: TC-CO-04.
     * @param {InventoryItem} item
     * @returns {string[]}
     */
    getSafetyNotes(item) {
        return InventoryService.SAFETY_NOTES[item.getCategory()] ||
            InventoryService.DEFAULT_SAFETY_NOTES;
    }

    /* Edit inventory (UC6) */

    /** Longest text allowed in each item field, and the largest total quantity. */
    static ITEM_LIMITS = {
        name: 80,
        category: 40,
        location: 80,
        description: 500,
        totalQuantity: 99999
    };

    /**
     * Check what was typed in the item form and tidy it up: trim text, turn the
     * quantity into a number, and reuse an existing category's spelling when only
     * the capitals differ, so "batteries" files under "Batteries".
     * Replaces the UML's Inventory Item.editInventory() checks.
     * Requirements: FR-EI-2, FR-EI-3, FR-EI-4, UI-9.
     * @param {{name?: string, category?: string, description?: string,
     *          location?: string, totalQuantity?: string | number,
     *          hazardous?: boolean}} input  values as typed
     * @param {number | null} itemId  the item being edited, or null for a new item
     * @returns {{fields: {name: string, category: string, description: string,
     *            location: string, totalQuantity: number, hazardous: boolean}}
     *          | {errors: Record<string, string>}}  errors are keyed by field name
     */
    validateItem(input, itemId = null) {
        const limits = InventoryService.ITEM_LIMITS;
        const text = value => String(value ?? '').trim();
        const errors = {};

        const name = text(input.name);
        const category = text(input.category);
        const location = text(input.location);
        const description = text(input.description);
        const total = text(input.totalQuantity);

        if (!name) {
            errors.name = 'Enter a name.';
        } else if (name.length > limits.name) {
            errors.name = `Use ${limits.name} characters or fewer.`;
        } else if (this.#database.getInventoryList().some(item =>
                item.getId() !== itemId && item.getName().toLowerCase() === name.toLowerCase())) {
            errors.name = 'Another item already has this name.';
        }

        if (!category) {
            errors.category = 'Enter a category.';
        } else if (category.length > limits.category) {
            errors.category = `Use ${limits.category} characters or fewer.`;
        }

        if (!location) {
            errors.location = 'Enter where the item is stored.';
        } else if (location.length > limits.location) {
            errors.location = `Use ${limits.location} characters or fewer.`;
        }

        if (description.length > limits.description) {
            errors.description = `Use ${limits.description} characters or fewer.`;
        }

        if (!/^\d+$/.test(total)) {
            errors.totalQuantity = 'Enter a whole number, 0 or more.';
        } else if (+total > limits.totalQuantity) {
            errors.totalQuantity = `Enter ${limits.totalQuantity} or less.`;
        } else if (itemId != null) {
            const out = this.#database.getCheckedOutQuantity(itemId);

            if (+total < out) {
                errors.totalQuantity = `${out} are checked out right now, so the total can’t be less than ${out}.`;
            }
        }

        if (Object.keys(errors).length) {
            return {
                errors
            };
        }

        const sameCategory = this.#database.getCategories()
            .find(c => c.toLowerCase() === category.toLowerCase());

        return {
            fields: {
                name,
                category: sameCategory || category,
                description,
                location,
                totalQuantity: +total,
                hazardous: !!input.hazardous
            }
        };
    }

    /**
     * Add an item and log it. Requirements: FR-EI-1, FR-EI-2.
     * @param {User} member  must be a Moderator or Administrator
     * @param {object} input  form values, see validateItem()
     * @returns {{item: InventoryItem, entry: CheckOutHistory}
     *          | {errors: Record<string, string>} | {error: string}}
     */
    addItem(member, input) {
        const denied = this.#checkCanEdit(member);

        if (denied) {
            return denied;
        }

        const check = this.validateItem(input, null);

        if (check.errors) {
            return check;
        }

        const item = this.#database.addItem(check.fields);
        const entry = this.#database.addHistory({
            memberId: member.getId(),
            action: 'item-add',
            itemId: item.getId(),
            itemName: item.getName(),
            quantity: item.getTotalQuantity(),
            detail: 'Added to the inventory'
        });

        return {
            item,
            entry
        };
    }

    /**
     * Change an item's details and log what changed. Saving with nothing changed
     * writes nothing and returns entry: null.
     * Requirements: FR-EI-1, FR-EI-3, FR-EI-4.
     * @param {User} member  must be a Moderator or Administrator
     * @param {number} itemId
     * @param {object} input  form values, see validateItem()
     * @returns {{item: InventoryItem, entry: CheckOutHistory | null}
     *          | {errors: Record<string, string>} | {error: string}}
     */
    updateItem(member, itemId, input) {
        const denied = this.#checkCanEdit(member);

        if (denied) {
            return denied;
        }

        const before = this.#database.getItemById(itemId);

        if (!before) {
            return {
                error: 'That item no longer exists.'
            };
        }

        const check = this.validateItem(input, itemId);

        if (check.errors) {
            return check;
        }

        const changes = InventoryService.#describeChanges(before, check.fields);

        if (!changes.length) {
            return {
                item: before,
                entry: null
            };
        }

        const item = this.#database.updateItem(itemId, check.fields);

        if (item.error) {
            return item;
        }

        const entry = this.#database.addHistory({
            memberId: member.getId(),
            action: 'item-edit',
            itemId,
            itemName: item.getName(),
            quantity: item.getTotalQuantity(),
            detail: changes.join('; ')
        });

        return {
            item,
            entry
        };
    }

    /**
     * Delete an item and log it. Refused while any units are checked out.
     * Past history entries keep the item's name.
     * Requirements: FR-EI-1, FR-EI-5.
     * @param {User} member  must be a Moderator or Administrator
     * @param {number} itemId
     * @returns {{item: InventoryItem, entry: CheckOutHistory} | {error: string}}
     */
    removeItem(member, itemId) {
        const denied = this.#checkCanEdit(member);

        if (denied) {
            return denied;
        }

        const item = this.#database.getItemById(itemId);

        if (!item) {
            return {
                error: 'That item no longer exists.'
            };
        }

        const out = this.#database.getCheckedOutQuantity(itemId);

        if (out > 0) {
            return {
                error: `${out} ${out === 1 ? 'is' : 'are'} still checked out. They must be returned before the item can be deleted.`
            };
        }

        const removed = this.#database.removeItem(itemId);

        if (removed !== true) {
            return removed;
        }

        const entry = this.#database.addHistory({
            memberId: member.getId(),
            action: 'item-remove',
            itemId,
            itemName: item.getName(),
            quantity: item.getTotalQuantity(),
            detail: 'Deleted from the inventory'
        });

        return {
            item,
            entry
        };
    }

    /**
     * The service checks the role too, so a faked button can't edit the inventory.
     * Requirements: FR-EI-1, FR-GN-1.
     * @param {User | null} member
     * @returns {{error: string} | null}
     */
    #checkCanEdit(member) {
        if (!member || !member.canEditInventory()) {
            return {
                error: 'Your role can’t edit the inventory.'
            };
        }

        return null;
    }

    /**
     * Short notes on what an edit changes, for the history entry.
     * @param {InventoryItem} before
     * @param {{name: string, category: string, description: string,
     *          location: string, totalQuantity: number, hazardous: boolean}} after
     * @returns {string[]} empty when nothing changed
     */
    static #describeChanges(before, after) {
        const changes = [];

        if (before.getName() !== after.name) {
            changes.push(`Name “${before.getName()}” → “${after.name}”`);
        }
        if (before.getCategory() !== after.category) {
            changes.push(`Category ${before.getCategory()} → ${after.category}`);
        }
        if (before.getLocation() !== after.location) {
            changes.push(`Location ${before.getLocation()} → ${after.location}`);
        }
        if (before.getTotalQuantity() !== after.totalQuantity) {
            changes.push(`Total ${before.getTotalQuantity()} → ${after.totalQuantity}`);
        }
        if (before.isHazardous() !== after.hazardous) {
            changes.push(after.hazardous ? 'Marked hazardous' : 'No longer hazardous');
        }
        if (before.getDescription() !== after.description) {
            changes.push('Description changed');
        }

        return changes;
    }

    /* Check out (UC4) and check in (UC5) */

    /**
     * Validate, add or grow the member's holding, and log the transaction.
     * Refuses a hazardous item unless hazardAcknowledged is true.
     * Replaces: the data half of finishCheckout().
     * Requirements: FR-CO-2, FR-CO-5, FR-CO-6, FR-CO-8, SA.3.
     * Tests: TC-CO-01, TC-CO-04, TC-CO-06.
     * Later: notify the safety officer for hazardous items (FR-CO-7).
     * @param {User} member
     * @param {number} itemId
     * @param {number} quantity
     * @param {boolean} hazardAcknowledged
     * @returns {{entry: CheckOutHistory, item: InventoryItem, remaining: number}
     *          | {error: string}}  error also when the item no longer exists
     */
    checkOut(member, itemId, quantity, hazardAcknowledged) {
        const item = this.#database.getItemById(itemId);

        // Items can be deleted now (UC6), so a stale ID must not crash
        if (!item) {
            return {
                error: 'That item no longer exists.'
            };
        }

        const check = this.parseQuantity(quantity,
            this.#database.getAvailableQuantity(itemId), 'available');

        if (check.error) {
            return check;
        }

        if (this.requiresHazardAck(item) && !hazardAcknowledged) {
            return {
                error: 'Acknowledge the hazard warning first.'
            };
        }

        const holding = this.#database.getHolding(member.getId(), itemId);

        if (holding) {
            holding.add(check.quantity);
            this.#database.updateHolding(holding);
        } else {
            this.#database.addHolding(new Holding(member.getId(), itemId,
                check.quantity, Date.now()));
        }

        const entry = this.#database.addHistory({
            memberId: member.getId(),
            action: 'checkout',
            itemId,
            itemName: item.getName(),
            quantity: check.quantity,
            detail: hazardAcknowledged ? 'Hazard warning acknowledged' : '',
            hazardAcknowledged
        });

        return {
            entry,
            item,
            remaining: this.#database.getAvailableQuantity(itemId)
        };
    }

    /**
     * Validate, shrink or remove the member's holding, and log the transaction.
     * Replaces: the data half of onReturn().
     * Requirements: FR-CI-2, FR-CI-3, FR-CI-4, FR-CI-5.
     * Tests: TC-CI-02, TC-CI-03, TC-CI-04.
     * @param {User} member
     * @param {number} itemId
     * @param {number} quantity
     * @returns {{entry: CheckOutHistory, item: InventoryItem, stillHeld: number}
     *          | {error: string}}
     */
    checkIn(member, itemId, quantity) {
        const item = this.#database.getItemById(itemId);
        const holding = this.#database.getHolding(member.getId(), itemId);
        const check = this.parseQuantity(quantity, holding.getQuantity(), 'held');

        if (check.error) {
            return check;
        }

        holding.remove(check.quantity);
        this.#database.updateHolding(holding);

        const stillHeld = holding.getQuantity();
        const entry = this.#database.addHistory({
            memberId: member.getId(),
            action: 'checkin',
            itemId,
            itemName: item.getName(),
            quantity: check.quantity,
            detail: stillHeld > 0 ? 'Partial return, ' + stillHeld + ' still held' : ''
        });

        return {
            entry,
            item,
            stillHeld
        };
    }
}
