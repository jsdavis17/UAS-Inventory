import { Database } from '../data/Database.js';
import { Session } from '../services/Session.js';
import { MemberService } from '../services/MemberService.js';
import { esc } from '../utils.js';

/**
 * MembersView: the member management page. Lists every account with its Student
 * ID, name, email, role, status and items held, with Add member, Edit and
 * Deactivate/Reactivate controls. MemberEditor handles those buttons.
 * Layer: Presentation. Administrators only: Main shows the tab when the user's
 * canEditMembers() is true, and MemberService checks the role again.
 * Replaces: viewMembers() from the single-file version.
 * Requirements: UC7 steps 1-2, FR-EM-1, FR-LI-5, FR-GN-1, UI-8.
 */
export class MembersView {
    /** @type {HTMLElement} */
    #root;
    /** @type {Database} */
    #database;
    /** @type {Session} */
    #session;
    /** @type {MemberService} */
    #memberService;

    /**
     * @param {HTMLElement} root
     * @param {Database} database
     * @param {Session} session  to mark the signed-in Administrator's own row
     * @param {MemberService} memberService
     */
    constructor(root, database, session, memberService) {
        this.#root = root;
        this.#database = database;
        this.#session = session;
        this.#memberService = memberService;
    }

    /**
     * Heading, counts and the member table, Administrators first, then by name.
     * Requirements: UC7 step 2.
     */
    render() {
        const me = this.#session.getCurrentUser();
        const roleOrder = MemberService.ROLES;
        const users = this.#database.getUsers().sort((a, b) =>
            roleOrder.indexOf(b.getRole()) - roleOrder.indexOf(a.getRole()) ||
            a.getName().localeCompare(b.getName()));
        const active = users.filter(u => u.isActive()).length;

        this.#root.innerHTML = `
            <div class="page-hd">
                <h1>Members</h1>
                <button class="btn btn-primary" type="button" data-act="addmember">Add member</button>
            </div>
            <p class="lede">Accounts that can sign in, and the role each one holds. Deactivated accounts can’t sign in but keep their history.</p>
            <p class="stats">${users.length} ${users.length === 1 ? 'account' : 'accounts'} · ${active} active · ${users.length - active} deactivated</p>
            <div class="tablewrap">
                <table class="tbl members-tbl">
                    <thead>
                        <tr>
                            <th>Name</th>
                            <th>Student ID</th>
                            <th>Email</th>
                            <th>Role</th>
                            <th>Status</th>
                            <th class="num">Items held</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        ${users.map(user => {
                            const isMe = user.getId() === me.getId();
                            const held = this.#database.getHoldingsForMember(user.getId())
                                .reduce((sum, h) => sum + h.getQuantity(), 0);

                            return `
                                <tr class="${user.isActive() ? '' : 'inactive'}">
                                    <td>${esc(user.getName())}${isMe ? ' <span class="small muted">(you)</span>' : ''}</td>
                                    <td class="mono">${esc(user.getId())}</td>
                                    <td>${esc(user.getEmail()) || '<span class="muted">None</span>'}</td>
                                    <td>${user.getRole()}</td>
                                    <td>${user.isActive()
                                        ? '<span class="badge b-std">Active</span>'
                                        : '<span class="badge b-crit">Deactivated</span>'}</td>
                                    <td class="num">${held}</td>
                                    <td class="row-actions">
                                        <button class="btn btn-sm" type="button" data-act="editmember" data-id="${esc(user.getId())}">Edit</button>
                                        ${isMe ? '' : user.isActive()
                                            ? `<button class="btn btn-sm btn-danger" type="button" data-act="deactmember" data-id="${esc(user.getId())}">Deactivate</button>`
                                            : `<button class="btn btn-sm" type="button" data-act="reactmember" data-id="${esc(user.getId())}">Reactivate</button>`}
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }
}
