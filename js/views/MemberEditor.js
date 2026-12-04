import { Database } from '../data/Database.js';
import { Session } from '../services/Session.js';
import { MemberService } from '../services/MemberService.js';
import { PASSWORD_MIN_LENGTH } from '../services/Credentials.js';
import { Dialogs, Toaster } from '../ui/Dialogs.js';
import { $, esc } from '../utils.js';

/**
 * MemberEditor: the add and edit member form, the deactivate confirmation and
 * the reactivate action.
 * Layer: Presentation. New (UC7, not in the prototype).
 * Shown to Administrators only (User.canEditMembers()); the rules and the role
 * check itself live in MemberService.
 * Requirements: FR-EM-2 to FR-EM-7, UI-8, UI-9.
 */
export class MemberEditor {
    /**
     * Form fields: input id and the field name MemberService.validateMember() uses
     * for its errors. In form order, so the first bad field gets the focus.
     */
    static FIELDS = [
        { id: 'mbId', field: 'id' },
        { id: 'mbName', field: 'name' },
        { id: 'mbEmail', field: 'email' },
        { id: 'mbRole', field: 'role' },
        { id: 'mbPw', field: 'password' }
    ];

    /** @type {Dialogs} */
    #dialogs;
    /** @type {Toaster} */
    #toaster;
    /** @type {Database} */
    #database;
    /** @type {Session} */
    #session;
    /** @type {MemberService} */
    #memberService;
    /** @type {() => void} redraws the page after a change */
    #onChanged;
    /** @type {string | null} member being edited, or null when adding */
    #memberId;
    /** @type {string | null} member waiting for deactivate confirmation */
    #pendingDeactivate;

    /**
     * @param {Dialogs} dialogs
     * @param {Toaster} toaster
     * @param {Database} database
     * @param {Session} session
     * @param {MemberService} memberService
     * @param {() => void} onChanged  called after an account changes
     */
    constructor(dialogs, toaster, database, session, memberService, onChanged) {
        this.#dialogs = dialogs;
        this.#toaster = toaster;
        this.#database = database;
        this.#session = session;
        this.#memberService = memberService;
        this.#onChanged = onChanged;
        this.#memberId = null;
        this.#pendingDeactivate = null;
    }

    /**
     * @returns {boolean} true when the signed-in user may manage members; shows a
     *          toast if not. Requirements: FR-EM-1, FR-GN-1.
     */
    #canEdit() {
        const user = this.#session.getCurrentUser();

        if (user && user.canEditMembers()) {
            return true;
        }

        this.#toaster.show('Your role can’t manage members.', 'err');
        return false;
    }

    /** Open an empty form for a new member. Requirements: FR-EM-2, UC7 step 4. */
    openAdd() {
        if (!this.#canEdit()) {
            return;
        }

        this.#memberId = null;
        this.render({
            values: {
                id: '',
                name: '',
                email: '',
                role: 'User',
                password: ''
            }
        });
        $('#mbId').focus();
    }

    /**
     * Open the form filled with a member's current details.
     * Requirements: FR-EM-4, UC7 step 8.
     * @param {string} studentId
     */
    openEdit(studentId) {
        if (!this.#canEdit()) {
            return;
        }

        const member = this.#database.getUserById(studentId);

        if (!member) {
            this.#toaster.show('That member no longer exists.', 'err');
            this.#onChanged();
            return;
        }

        this.#memberId = studentId;
        this.render({
            values: {
                id: member.getId(),
                name: member.getName(),
                email: member.getEmail(),
                role: member.getRole()
            }
        });
        $('#mbName').focus();
    }

    /**
     * Draw the form in the main dialog, keeping typed values and showing errors.
     * When editing, the Student ID can't change and there is no password field.
     * The role can't be changed on your own account or on the only active
     * Administrator (FR-EM-7); the select is disabled with the reason below it.
     * @param {{values: Record<string, string>, errors?: Record<string, string>}} state
     */
    render(state) {
        const values = state.values;
        const errors = state.errors || {};
        const limits = MemberService.LIMITS;
        const editing = this.#memberId != null;
        const isMe = editing && this.#memberId === this.#session.getCurrentUser().getId();
        const lastAdmin = editing && this.#memberService.isLastActiveAdministrator(this.#memberId);
        const roleLock = isMe
            ? 'You can’t change your own role. Ask another Administrator.'
            : lastAdmin
                ? 'This is the only active Administrator, so the role can’t change. Make someone else an Administrator first.'
                : '';

        // Attributes shared by every field: invalid state and the error it points to
        const invalid = id => {
            const field = MemberEditor.FIELDS.find(f => f.id === id).field;
            return errors[field] ? `aria-invalid="true" aria-describedby="e-${id}"` : '';
        };
        const error = id => {
            const field = MemberEditor.FIELDS.find(f => f.id === id).field;
            return `<p class="err" id="e-${id}" role="alert">${esc(errors[field] || '')}</p>`;
        };

        // The saved name, not what is typed, so the title doesn't change on an error
        const saved = editing ? this.#database.getUserById(this.#memberId) : null;
        const title = editing
            ? `Edit ${esc(saved ? saved.getName() : 'member')} <span class="mono small muted" style="font-weight:normal">${esc(this.#memberId)}</span>`
            : 'Add member';

        const body = `
            <form id="memberForm" class="form-grid" novalidate>
                <div class="two-col">
                    <div class="fld">
                        <label class="lbl" for="mbId">ERAU Student ID</label>
                        <input id="mbId" type="text" inputmode="numeric" maxlength="7" autocomplete="off"
                               placeholder="7 digits" value="${esc(values.id)}" ${editing ? 'readonly' : ''} ${invalid('mbId')}>
                        ${editing ? '<p class="small muted">The Student ID can’t be changed.</p>' : ''}
                        ${error('mbId')}
                    </div>
                    <div class="fld">
                        <label class="lbl" for="mbRole">Role</label>
                        <select id="mbRole" ${roleLock ? 'disabled' : ''} ${invalid('mbRole')}>
                            ${MemberService.ROLES.map(role => `
                                <option value="${role}" ${values.role === role ? 'selected' : ''}>${role}</option>
                            `).join('')}
                        </select>
                        ${roleLock ? `<p class="small muted">${esc(roleLock)}</p>` : ''}
                        ${error('mbRole')}
                    </div>
                </div>
                <div class="fld">
                    <label class="lbl" for="mbName">Name</label>
                    <input id="mbName" type="text" maxlength="${limits.name}" autocomplete="off"
                           value="${esc(values.name)}" ${invalid('mbName')}>
                    ${error('mbName')}
                </div>
                <div class="fld">
                    <label class="lbl" for="mbEmail">Email</label>
                    <input id="mbEmail" type="email" maxlength="${limits.email}" autocomplete="off"
                           value="${esc(values.email)}" ${invalid('mbEmail')}>
                    ${error('mbEmail')}
                </div>
                ${editing ? '' : `
                    <div class="fld">
                        <label class="lbl" for="mbPw">Temporary password</label>
                        <input id="mbPw" type="password" autocomplete="new-password"
                               value="${esc(values.password)}" ${invalid('mbPw')}>
                        <p class="small muted">At least ${PASSWORD_MIN_LENGTH} characters with an uppercase letter, a lowercase letter, a number and a symbol. Give it to the member in person.</p>
                        ${error('mbPw')}
                    </div>
                `}
                <p class="err" id="e-mbForm" role="alert">${esc(errors.form || '')}</p>
                <div class="actions">
                    <button class="btn" type="button" data-act="mbcancel">Cancel</button>
                    <button class="btn btn-primary" type="submit">${editing ? 'Save changes' : 'Add member'}</button>
                </div>
            </form>
        `;

        this.#dialogs.open(this.#dialogs.getPrimary(), this.#dialogs.frame(title, body));
    }

    /** @returns {Record<string, string>} what is typed in the form now */
    #readForm() {
        const password = $('#mbPw');

        return {
            id: $('#mbId').value,
            name: $('#mbName').value,
            email: $('#mbEmail').value,
            role: $('#mbRole').value,
            password: password ? password.value : ''
        };
    }

    /**
     * Save the form through MemberService, then close it and redraw the list.
     * On errors, redraw with the typed values and focus the first bad field.
     * Requirements: FR-EM-2, FR-EM-3, FR-EM-4, FR-EM-7, UI-9.
     */
    submit() {
        const values = this.#readForm();
        const admin = this.#session.getCurrentUser();
        const editing = this.#memberId != null;
        const result = editing
            ? this.#memberService.updateMember(admin, this.#memberId, values)
            : this.#memberService.addMember(admin, values);

        if (result.errors || result.error) {
            // Never redraw a typed password back into the page
            this.render({
                values: { ...values, password: '' },
                errors: result.errors || { form: result.error }
            });

            const first = MemberEditor.FIELDS.find(f => result.errors && result.errors[f.field]);
            const focus = first ? $('#' + first.id) : $('#mbName');

            if (focus && !focus.disabled) {
                focus.focus();
            }
            return;
        }

        if (!editing) {
            this.#toaster.show(`Added ${result.member.getName()} as ${result.member.getRole()}.`, 'ok');
        } else if (result.entry) {
            this.#toaster.show('Saved changes to ' + result.member.getName() + '.', 'ok');
        } else {
            this.#toaster.show('Nothing changed.', 'info');
        }

        // Closing the main dialog makes Main redraw the page
        this.#dialogs.close(this.#dialogs.getPrimary());
        this.#onChanged();
    }

    /**
     * Ask before deactivating. Lists the items the member still holds, or explains
     * why the account can't be deactivated instead of offering the button.
     * Requirements: FR-EM-5, FR-EM-6, FR-EM-7.
     * @param {string} studentId
     */
    confirmDeactivate(studentId) {
        if (!this.#canEdit()) {
            return;
        }

        const member = this.#database.getUserById(studentId);

        if (!member) {
            this.#toaster.show('That member no longer exists.', 'err');
            this.#onChanged();
            return;
        }

        const isMe = studentId === this.#session.getCurrentUser().getId();
        const lastAdmin = this.#memberService.isLastActiveAdministrator(studentId);
        const held = this.#memberService.getHeldItems(studentId);
        const blocked = isMe
            ? 'You can’t deactivate your own account.'
            : lastAdmin
                ? `${member.getName()} is the only active Administrator, so they can’t be deactivated. Make someone else an Administrator first.`
                : '';

        this.#pendingDeactivate = blocked ? null : studentId;

        this.#dialogs.open(this.#dialogs.getSecondary(), `
            <div class="dlg-hd">
                <h2 id="dlg2Title">Deactivate ${esc(member.getName())}?</h2>
            </div>
            <div class="dlg-bd">
                ${blocked
                    ? `<p>${esc(blocked)}</p>
                       <div class="actions">
                           <button class="btn btn-primary" data-act="deactcancel">OK</button>
                       </div>`
                    : `<p><strong>${esc(member.getName())}</strong> (<span class="mono">${esc(member.getId())}</span>) won’t be able to sign in. Their transaction history is kept, and you can reactivate the account later.</p>
                       ${held.length
                           ? `<p><strong>They still hold:</strong></p>
                              <ul class="notes">
                                  ${held.map(h => `<li>${h.quantity} × ${esc(h.name)}</li>`).join('')}
                              </ul>
                              <p class="small muted">These stay recorded under their name until they are returned.</p>`
                           : '<p class="muted">They hold no items.</p>'}
                       <div class="actions">
                           <button class="btn" data-act="deactcancel">Cancel</button>
                           <button class="btn btn-danger" data-act="deactok">Deactivate account</button>
                       </div>`}
            </div>
        `);
    }

    /** Deactivate the confirmed member and redraw. Requirements: FR-EM-5. */
    deactivate() {
        const studentId = this.#pendingDeactivate;
        this.#pendingDeactivate = null;
        this.#dialogs.close(this.#dialogs.getSecondary());

        if (studentId == null) {
            return;
        }

        const result = this.#memberService.deactivate(this.#session.getCurrentUser(), studentId);

        if (result.error) {
            this.#toaster.show(result.error, 'err');
            return;
        }

        this.#toaster.show('Deactivated ' + result.member.getName() + '.', 'ok');
        this.#onChanged();
    }

    /**
     * Turn a deactivated account back on. No confirmation: it's easy to undo.
     * @param {string} studentId
     */
    reactivate(studentId) {
        if (!this.#canEdit()) {
            return;
        }

        const result = this.#memberService.reactivate(this.#session.getCurrentUser(), studentId);

        if (result.error) {
            this.#toaster.show(result.error, 'err');
        } else {
            this.#toaster.show('Reactivated ' + result.member.getName() + '. They can sign in again.', 'ok');
        }

        this.#onChanged();
    }

    /**
     * Handle a click on a data-act button that belongs to this editor
     * (addmember, editmember, mbcancel, deactmember, deactok, deactcancel,
     * reactmember).
     * @param {string} action
     * @param {HTMLElement} element
     * @returns {boolean} true if handled
     */
    handleAction(action, element) {
        switch (action) {
            case 'addmember':
                this.openAdd();
                return true;
            case 'editmember':
                this.openEdit(element.dataset.id);
                return true;
            case 'mbcancel':
                this.#dialogs.close(this.#dialogs.getPrimary());
                return true;
            case 'deactmember':
                this.confirmDeactivate(element.dataset.id);
                return true;
            case 'deactok':
                this.deactivate();
                return true;
            case 'deactcancel':
                this.#pendingDeactivate = null;
                this.#dialogs.close(this.#dialogs.getSecondary());
                return true;
            case 'reactmember':
                this.reactivate(element.dataset.id);
                return true;
            default:
                return false;
        }
    }
}
