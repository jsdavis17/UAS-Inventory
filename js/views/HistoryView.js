import { Database } from '../data/Database.js';
import { Session } from '../services/Session.js';
import { InventoryService } from '../services/InventoryService.js';
import { CheckOutHistory } from '../models/CheckOutHistory.js';
import { $, esc, formatDateTime, showFieldError } from '../utils.js';

/**
 * HistoryView: the transaction log, with a search box and member, item, type and
 * date range filters. Read-only: entries can't be edited or deleted here.
 * Layer: Presentation. New (not in the skeleton). Moderators and Administrators
 * only: Main shows the tab when the user's canViewHistory() is true, and
 * InventoryService.searchHistory() checks the role again.
 * Member account changes (UC7) are listed too, with the member whose account changed.
 * Requirements: UI-4 (viewing inventory history), FR-ED-6, FR-EM-8, FR-GN-1, FR-GN-2, SE.5.
 */
export class HistoryView {
    /** @type {HTMLElement} */
    #root;
    /** @type {Database} */
    #database;
    /** @type {Session} */
    #session;
    /** @type {InventoryService} */
    #inventoryService;
    /**
     * Kept between tab switches, like InventoryView's filters.
     * @type {{text: string, memberId: string, itemId: string, action: string,
     *         from: string, to: string}}
     */
    #filters;

    /** Each filter's input id, so handleInput() can match an event to a filter. */
    static FILTER_IDS = {
        hq: 'text',
        hmem: 'memberId',
        hitem: 'itemId',
        htype: 'action',
        hfrom: 'from',
        hto: 'to'
    };

    /**
     * @param {HTMLElement} root
     * @param {Database} database
     * @param {Session} session  the signed-in member, passed to searchHistory()
     * @param {InventoryService} inventoryService
     */
    constructor(root, database, session, inventoryService) {
        this.#root = root;
        this.#database = database;
        this.#session = session;
        this.#inventoryService = inventoryService;
        this.#filters = HistoryView.#emptyFilters();
    }

    /** @returns {{text: string, memberId: string, itemId: string, action: string, from: string, to: string}} */
    static #emptyFilters() {
        return {
            text: '',
            memberId: '',
            itemId: '',
            action: '',
            from: '',
            to: ''
        };
    }

    /**
     * Draw the heading, toolbar and table.
     * Requirements: FR-ED-6.
     */
    render() {
        const f = this.#filters;

        this.#root.innerHTML = `
            <h1>Transaction history</h1>
            <p class="lede">Every check-out, check-in, inventory edit and member account change, newest first. Entries can’t be changed.</p>
            <p class="stats" id="hstats"></p>
            <form class="toolbar" role="search" data-noop="1" novalidate>
                <div class="fld grow">
                    <label class="lbl" for="hq">Search</label>
                    <input id="hq" type="search" autocomplete="off" placeholder="Item, member, transaction ID or details" value="${esc(f.text)}">
                </div>
                <div class="fld">
                    <label class="lbl" for="hmem">Member</label>
                    <select id="hmem">
                        <option value="">All members</option>
                        ${this.getMemberOptions().map(m => `
                            <option value="${esc(m.id)}" ${f.memberId === m.id ? 'selected' : ''}>${esc(m.label)}</option>
                        `).join('')}
                    </select>
                </div>
                <div class="fld">
                    <label class="lbl" for="hitem">Item</label>
                    <select id="hitem">
                        <option value="">All items</option>
                        ${this.getItemOptions().map(i => `
                            <option value="${i.id}" ${f.itemId === String(i.id) ? 'selected' : ''}>${esc(i.name)}</option>
                        `).join('')}
                    </select>
                </div>
                <div class="fld">
                    <label class="lbl" for="htype">Type</label>
                    <select id="htype">
                        <option value="">All types</option>
                        ${Object.entries(CheckOutHistory.ACTION_LABELS).map(([value, label]) => `
                            <option value="${value}" ${f.action === value ? 'selected' : ''}>${label}</option>
                        `).join('')}
                    </select>
                </div>
                <div class="fld date-fld">
                    <label class="lbl" for="hfrom">From</label>
                    <input id="hfrom" type="date" value="${esc(f.from)}">
                </div>
                <div class="fld date-fld">
                    <label class="lbl" for="hto">To</label>
                    <input id="hto" type="date" value="${esc(f.to)}">
                </div>
                <div class="fld">
                    <button class="btn" type="button" data-act="clearHist">Clear filters</button>
                </div>
            </form>
            <p class="err" id="e-hfrom" role="alert"></p>
            <p class="err" id="e-hto" role="alert"></p>
            <div id="hlist"></div>
        `;

        this.renderList();
    }

    /**
     * Redraw only the count line and the table, so typing in the search box keeps
     * its focus. Shows the date error instead of the table when the range is bad.
     * Tests: FR-ED-6.
     */
    renderList() {
        // Clear any date error from the last redraw
        for (const id of ['hfrom', 'hto']) {
            $('#' + id).removeAttribute('aria-invalid');
            $('#e-' + id).textContent = '';
        }

        const result = this.#inventoryService.searchHistory(
            this.#session.getCurrentUser(), this.#filters);

        if (result.error) {
            $('#hstats').textContent = '';
            $('#hlist').innerHTML = '';

            if (result.field) {
                showFieldError(result.field === 'from' ? 'hfrom' : 'hto', result.error);
            } else {
                $('#hlist').innerHTML = `<div class="empty"><p class="err">${esc(result.error)}</p></div>`;
            }
            return;
        }

        const entries = result.entries;
        const total = this.#database.getHistory().length;
        $('#hstats').textContent = 'Showing ' + entries.length + ' of ' + total +
            (total === 1 ? ' entry' : ' entries');

        if (!entries.length) {
            this.renderEmpty(total);
            return;
        }

        $('#hlist').innerHTML = `
            <div class="tablewrap">
                <table class="tbl hist-tbl">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Date and time</th>
                            <th>Member</th>
                            <th>Type</th>
                            <th>Item or member</th>
                            <th class="num">Qty</th>
                            <th>Details</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${entries.map(entry => {
                            const user = this.#database.getUserById(entry.getMemberId());
                            const targetId = entry.getTargetMemberId();
                            const target = targetId ? this.#database.getUserById(targetId) : null;

                            return `
                                <tr>
                                    <td class="mono">${entry.getDisplayId()}</td>
                                    <td>${formatDateTime(entry.getTimestamp())}</td>
                                    <td>${user ? esc(user.getName()) + ' ' : ''}(<span class="mono">${esc(entry.getMemberId())}</span>)</td>
                                    <td>${esc(entry.getActionLabel())}</td>
                                    <td>${targetId
                                        ? `Member: ${target ? esc(target.getName()) + ' ' : ''}(<span class="mono">${esc(targetId)}</span>)`
                                        : esc(entry.getItemName())}</td>
                                    <td class="num">${targetId ? '' : entry.getQuantity()}</td>
                                    <td class="detail">
                                        ${entry.isHazardAcknowledged() ? '<span class="badge b-haz">Hazard acknowledged</span> ' : ''}${esc(entry.getDetail())}
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    /**
     * "No entries found" panel that keeps the filters set above, or a note that
     * the log is empty.
     * Requirements: UC8 exception "No transaction log entries match the filters".
     * @param {number} total  entries in the whole log
     */
    renderEmpty(total) {
        if (!total) {
            $('#hlist').innerHTML = `
                <div class="panel">
                    <h3>No transactions yet</h3>
                    <p class="muted" style="margin-top:4px">Check-outs, check-ins, inventory edits and member changes will be listed here.</p>
                </div>
            `;
            return;
        }

        $('#hlist').innerHTML = `
            <div class="empty">
                <h3>No entries found</h3>
                <p class="muted">Nothing in the log matches these filters. Your filters are still set above.</p>
                <p style="margin-top:8px">
                    <button class="btn btn-sm" data-act="clearHist">Show all entries</button>
                </p>
            </div>
        `;
    }

    /**
     * Every member account plus any Student ID in the log (as the member who
     * acted or whose account changed) that has no account, sorted by name, for
     * the Member filter.
     * @returns {{id: string, label: string}[]}
     */
    getMemberOptions() {
        const options = new Map(this.#database.getUsers().map(u =>
            [u.getId(), u.getName() + ' (' + u.getId() + ')']));

        for (const entry of this.#database.getHistory()) {
            for (const id of [entry.getMemberId(), entry.getTargetMemberId()]) {
                if (id && !options.has(id)) {
                    options.set(id, id);
                }
            }
        }

        return [...options].map(([id, label]) => ({
            id,
            label
        })).sort((a, b) => a.label.localeCompare(b.label));
    }

    /**
     * Every item that appears in the log, named as in its newest entry (deleted
     * items keep their name), sorted by name, for the Item filter. Member
     * changes have no item and are left out.
     * @returns {{id: number, name: string}[]}
     */
    getItemOptions() {
        const names = new Map();

        // Oldest first, so later entries overwrite with the newest name
        for (const entry of this.#database.getHistory()) {
            if (entry.getItemId() != null) {
                names.set(entry.getItemId(), entry.getItemName());
            }
        }

        return [...names].map(([id, name]) => ({
            id,
            name
        })).sort((a, b) => a.name.localeCompare(b.name));
    }

    /**
     * "Clear filters" and "Show all entries": reset every filter.
     */
    clearFilters() {
        this.#filters = HistoryView.#emptyFilters();
        this.render();
    }

    /**
     * Handle a click on a data-act button that belongs to this view (clearHist).
     * @param {string} action
     * @param {HTMLElement} element
     * @returns {boolean} true if handled
     */
    handleAction(action, element) {
        if (action === 'clearHist') {
            this.clearFilters();
            return true;
        }

        return false;
    }

    /**
     * Handle input events from the search box and change events from the
     * selects and date inputs. Like InventoryView (fix D-01), the search box is
     * read on input only, the rest on change only.
     * @param {Event} event
     * @returns {boolean} true if handled
     */
    handleInput(event) {
        const id = event.target.id;
        const key = HistoryView.FILTER_IDS[id];

        if (!key) {
            return false;
        }

        if ((id === 'hq') !== (event.type === 'input')) {
            return false;
        }

        this.#filters[key] = event.target.value;
        this.renderList();
        return true;
    }
}
