/**
 * InventoryItem: one item in the lab inventory.
 * Layer: Data. UML: Inventory Item.
 * Replaces: the item records built in seed(), codeOf().
 *
 * Available quantity is not stored here. It is calculated by
 * Database.getAvailableQuantity() from the holdings, so it can't drift.
 * search(), filter() and editInventory() from the UML moved to InventoryService.
 */
export class InventoryItem {
    #id;
    #name;
    #category;
    #description;
    #location;
    #totalQuantity;
    #hazardous;

    /**
     * @param {{id: number, name: string, category: string, description: string,
     *          location: string, totalQuantity: number, hazardous: boolean}} details
     */
    constructor(details) {
        this.#id = details.id;
        this.#name = details.name;
        this.#category = details.category;
        this.#description = details.description;
        this.#location = details.location;
        this.#totalQuantity = details.totalQuantity;
        this.#hazardous = details.hazardous;
    }

    /** @returns {number} */
    getId() {
        return this.#id;
    }

    /** @returns {string} */
    getName() {
        return this.#name;
    }

    /** @returns {string} */
    getCategory() {
        return this.#category;
    }

    /** @returns {string} */
    getDescription() {
        return this.#description;
    }

    /** @returns {string} */
    getLocation() {
        return this.#location;
    }

    /** @returns {number} */
    getTotalQuantity() {
        return this.#totalQuantity;
    }

    /**
     * Requirements: SA.2, FR-SF-4. Tests: TC-SF-05, TC-CO-04.
     * @returns {boolean}
     */
    isHazardous() {
        return this.#hazardous;
    }

    /**
     * Display code such as "UAS-001". Replaces: codeOf().
     * @returns {string}
     */
    getCode() {
        return 'UAS-' + String(this.#id).padStart(3, '0');
    }

    /**
     * Change the item's details in this object. Fields left undefined keep their
     * value. Like Holding, this is a copy of a row: Database.updateItem() saves it.
     * Rules (blank names, quantities below what is checked out) are checked by
     * InventoryService.validateItem() and Database.updateItem(), not here.
     * Replaces the UML's duplicate changeDetails() and editInventory().
     * Requirements: FR-EI-3, FR-EI-4 (UC6).
     * @param {{name?: string, category?: string, description?: string,
     *          location?: string, totalQuantity?: number, hazardous?: boolean}} details
     */
    update(details) {
        if (details.name !== undefined) {
            this.#name = details.name;
        }
        if (details.category !== undefined) {
            this.#category = details.category;
        }
        if (details.description !== undefined) {
            this.#description = details.description;
        }
        if (details.location !== undefined) {
            this.#location = details.location;
        }
        if (details.totalQuantity !== undefined) {
            this.#totalQuantity = details.totalQuantity;
        }
        if (details.hazardous !== undefined) {
            this.#hazardous = !!details.hazardous;
        }
    }
}
