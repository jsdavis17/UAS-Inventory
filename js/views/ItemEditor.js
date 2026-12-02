import { Database } from '../data/Database.js';
import { Session } from '../services/Session.js';
import { InventoryService } from '../services/InventoryService.js';
import { Dialogs, Toaster } from '../ui/Dialogs.js';
import { $, esc } from '../utils.js';

/**
 * ItemEditor: the add and edit item form, and the delete confirmation.
 * Layer: Presentation. New (UC6, not in the prototype).
 * Shown to Moderators and Administrators only (User.canEditInventory()); the rules
 * and the role check itself live in InventoryService.
 * Requirements: FR-EI-1 to FR-EI-5, UI-9.
 */
export class ItemEditor {
    /**
     * Form fields: input id and the field name InventoryService.validateItem() uses
     * for its errors. In form order, so the first bad field gets the focus.
     */
    static FIELDS = [
        { id: 'itName', field: 'name' },
        { id: 'itCat', field: 'category' },
        { id: 'itLoc', field: 'location' },
        { id: 'itTotal', field: 'totalQuantity' },
        { id: 'itDesc', field: 'description' }
    ];

    /** @type {Dialogs} */
    #dialogs;
    /** @type {Toaster} */
    #toaster;
    /** @type {Database} */
    #database;
    /** @type {Session} */
    #session;
    /** @type {InventoryService} */
    #inventoryService;
    /** @type {(itemId: number) => void} shows an item's details */
    #onShowItem;
    /** @type {number | null} item being edited, or null when adding */
    #itemId;
    /** @type {number | null} item waiting for delete confirmation */
    #pendingDelete;

    /**
     * @param {Dialogs} dialogs
     * @param {Toaster} toaster
     * @param {Database} database
     * @param {Session} session
     * @param {InventoryService} inventoryService
     * @param {(itemId: number) => void} onShowItem  opens the item dialog
     */
    constructor(dialogs, toaster, database, session, inventoryService, onShowItem) {
        this.#dialogs = dialogs;
        this.#toaster = toaster;
        this.#database = database;
        this.#session = session;
        this.#inventoryService = inventoryService;
        this.#onShowItem = onShowItem;
        this.#itemId = null;
        this.#pendingDelete = null;
    }

    /**
     * @returns {boolean} true when the signed-in user may edit; shows a toast if not
     */
    #canEdit() {
        const user = this.#session.getCurrentUser();

        if (user && user.canEditInventory()) {
            return true;
        }

        this.#toaster.show('Your role can’t edit the inventory.', 'err');
        return false;
    }

    /** Open an empty form for a new item. Requirements: FR-EI-2. */
    openAdd() {
        if (!this.#canEdit()) {
            return;
        }

        this.#itemId = null;
        this.render({
            values: {
                name: '',
                category: '',
                location: '',
                totalQuantity: '1',
                description: '',
                hazardous: false
            }
        });
        $('#itName').focus();
    }

    /**
     * Open the form filled with an item's current details.
     * Requirements: FR-EI-3, FR-EI-4.
     * @param {number} itemId
     */
    openEdit(itemId) {
        if (!this.#canEdit()) {
            return;
        }

        const item = this.#database.getItemById(itemId);

        if (!item) {
            this.#toaster.show('That item no longer exists.', 'err');
            this.#dialogs.close(this.#dialogs.getPrimary());
            return;
        }

        this.#itemId = itemId;
        this.render({
            values: {
                name: item.getName(),
                category: item.getCategory(),
                location: item.getLocation(),
                totalQuantity: String(item.getTotalQuantity()),
                description: item.getDescription(),
                hazardous: item.isHazardous()
            }
        });
        $('#itName').focus();
    }

    /**
     * Draw the form in the main dialog, keeping typed values and showing errors.
     * @param {{values: Record<string, any>, errors?: Record<string, string>}} state
     */
    render(state) {
        const values = state.values;
        const errors = state.errors || {};
        const limits = InventoryService.ITEM_LIMITS;
        const editing = this.#itemId != null;
        const item = editing ? this.#database.getItemById(this.#itemId) : null;
        const out = editing ? this.#database.getCheckedOutQuantity(this.#itemId) : 0;

        // Attributes shared by every field: invalid state and the error it points to
        const invalid = id => {
            const field = ItemEditor.FIELDS.find(f => f.id === id).field;
            return errors[field] ? `aria-invalid="true" aria-describedby="e-${id}"` : '';
        };
        const error = id => {
            const field = ItemEditor.FIELDS.find(f => f.id === id).field;
            return `<p class="err" id="e-${id}" role="alert">${esc(errors[field] || '')}</p>`;
        };

        const title = editing
            ? `Edit ${esc(item.getName())} <span class="mono small muted" style="font-weight:normal">${item.getCode()}</span>`
            : 'Add item';

        const body = `
            <form id="itemForm" class="form-grid" novalidate>
                <div class="fld">
                    <label class="lbl" for="itName">Name</label>
                    <input id="itName" type="text" maxlength="${limits.name}" autocomplete="off"
                           value="${esc(values.name)}" ${invalid('itName')}>
                    ${error('itName')}
                </div>
                <div class="two-col">
                    <div class="fld">
                        <label class="lbl" for="itCat">Category</label>
                        <input id="itCat" type="text" list="itCatList" maxlength="${limits.category}" autocomplete="off"
                               value="${esc(values.category)}" ${invalid('itCat')}>
                        <datalist id="itCatList">
                            ${this.#database.getCategories().map(c => `<option value="${esc(c)}"></option>`).join('')}
                        </datalist>
                        ${error('itCat')}
                    </div>
                    <div class="fld">
                        <label class="lbl" for="itLoc">Storage location</label>
                        <input id="itLoc" type="text" maxlength="${limits.location}" autocomplete="off"
                               value="${esc(values.location)}" ${invalid('itLoc')}>
                        ${error('itLoc')}
                    </div>
                </div>
                <div class="fld qty-fld">
                    <label class="lbl" for="itTotal">Total quantity</label>
                    <input id="itTotal" type="text" inputmode="numeric" autocomplete="off"
                           value="${esc(values.totalQuantity)}" ${invalid('itTotal')}>
                    ${editing ? `<p class="small muted">${out} checked out right now.</p>` : ''}
                    ${error('itTotal')}
                </div>
                <div class="fld">
                    <label class="lbl" for="itDesc">Description</label>
                    <textarea id="itDesc" rows="3" maxlength="${limits.description}" ${invalid('itDesc')}>${esc(values.description)}</textarea>
                    ${error('itDesc')}
                </div>
                <label class="check">
                    <input type="checkbox" id="itHaz" ${values.hazardous ? 'checked' : ''}>
                    <span>Hazardous: members must acknowledge a safety warning before they check it out.</span>
                </label>
                <p class="err" id="e-itForm" role="alert">${esc(errors.form || '')}</p>
                <div class="actions">
                    <button class="btn" type="button" data-act="editcancel">Cancel</button>
                    <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Add item'}</button>
                </div>
            </form>
        `;

        this.#dialogs.open(this.#dialogs.getPrimary(), this.#dialogs.frame(title, body));
    }

    /** @returns {Record<string, any>} what is typed in the form now */
    #readForm() {
        return {
            name: $('#itName').value,
            category: $('#itCat').value,
            location: $('#itLoc').value,
            totalQuantity: $('#itTotal').value,
            description: $('#itDesc').value,
            hazardous: $('#itHaz').checked
        };
    }

    /**
     * Save the form: add or update through InventoryService, then show the item.
     * On errors, redraw with the typed values and focus the first bad field.
     * Requirements: FR-EI-2, FR-EI-3, FR-EI-4, UI-9.
     */
    submit() {
        const values = this.#readForm();
        const user = this.#session.getCurrentUser();
        const editing = this.#itemId != null;
        const result = editing
            ? this.#inventoryService.updateItem(user, this.#itemId, values)
            : this.#inventoryService.addItem(user, values);

        if (result.errors || result.error) {
            this.render({
                values,
                errors: result.errors || { form: result.error }
            });

            const first = ItemEditor.FIELDS.find(f => result.errors && result.errors[f.field]);
            $('#' + (first ? first.id : 'itName')).focus();
            return;
        }

        if (!editing) {
            this.#toaster.show('Added ' + result.item.getName() + '.', 'ok');
        } else if (result.entry) {
            this.#toaster.show('Saved changes to ' + result.item.getName() + '.', 'ok');
        } else {
            this.#toaster.show('Nothing changed.', 'info');
        }

        this.#onShowItem(result.item.getId());
    }

    /**
     * Cancel the form: back to the item's details when editing, closed when adding.
     */
    cancel() {
        if (this.#itemId != null && this.#database.getItemById(this.#itemId)) {
            this.#onShowItem(this.#itemId);
        } else {
            this.#dialogs.close(this.#dialogs.getPrimary());
        }
    }

    /**
     * Ask before deleting. When units are checked out, say why it can't be deleted
     * instead of offering the button. Requirements: FR-EI-5.
     * @param {number} itemId
     */
    confirmDelete(itemId) {
        if (!this.#canEdit()) {
            return;
        }

        const item = this.#database.getItemById(itemId);

        if (!item) {
            this.#toaster.show('That item no longer exists.', 'err');
            return;
        }

        const out = this.#database.getCheckedOutQuantity(itemId);
        this.#pendingDelete = out > 0 ? null : itemId;

        this.#dialogs.open(this.#dialogs.getSecondary(), `
            <div class="dlg-hd">
                <h2 id="dlg2Title">Delete ${esc(item.getName())}?</h2>
            </div>
            <div class="dlg-bd">
                ${out > 0
                    ? `<p>${out} ${out === 1 ? 'is' : 'are'} still checked out. They must be returned before this item can be deleted.</p>
                       <div class="actions">
                           <button class="btn btn-primary" data-act="delcancel">OK</button>
                       </div>`
                    : `<p>This removes <strong>${esc(item.getName())}</strong> (${item.getTotalQuantity()} units, ${esc(item.getLocation())}) from the inventory. Past check-out history keeps its name. This can’t be undone.</p>
                       <div class="actions">
                           <button class="btn" data-act="delcancel">Cancel</button>
                           <button class="btn btn-danger" data-act="delok">Delete item</button>
                       </div>`}
            </div>
        `);
    }

    /** Delete the confirmed item, close both dialogs and say so. Requirements: FR-EI-5. */
    deleteItem() {
        const itemId = this.#pendingDelete;
        this.#pendingDelete = null;

        if (itemId == null) {
            return;
        }

        const result = this.#inventoryService.removeItem(this.#session.getCurrentUser(), itemId);

        if (result.error) {
            this.#dialogs.close(this.#dialogs.getSecondary());
            this.#toaster.show(result.error, 'err');
            return;
        }

        // Closing the main dialog makes Main redraw the inventory without the item
        this.#dialogs.closeAll();
        this.#toaster.show('Deleted ' + result.item.getName() + '.', 'ok');
    }

    /**
     * Handle a click on a data-act button that belongs to this editor
     * (additem, edititem, editcancel, delitem, delok, delcancel).
     * @param {string} action
     * @param {HTMLElement} element
     * @returns {boolean} true if handled
     */
    handleAction(action, element) {
        switch (action) {
            case 'additem':
                this.openAdd();
                return true;
            case 'edititem':
                this.openEdit(+element.dataset.id);
                return true;
            case 'editcancel':
                this.cancel();
                return true;
            case 'delitem':
                this.confirmDelete(+element.dataset.id);
                return true;
            case 'delok':
                this.deleteItem();
                return true;
            case 'delcancel':
                this.#pendingDelete = null;
                this.#dialogs.close(this.#dialogs.getSecondary());
                return true;
            default:
                return false;
        }
    }
}
