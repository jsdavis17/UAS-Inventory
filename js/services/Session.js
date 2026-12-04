import { Database } from '../data/Database.js';
import { User } from '../models/User.js';
import { burnPasswordCheck, prepareDummyHash } from './Credentials.js';

/**
 * Session: who is signed in, and logging in and out.
 * Layer: Business. New (replaces the UML's User.validLogIn(), User.endSession()
 * and Main.validLogin()).
 * Replaces: the credential check in onLogin(), endSession(), sess, me().
 */
export class Session {
    /** @type {Database} */
    #database;
    /** @type {User | null} */
    #currentUser;
    /** @type {number} timestamp of the last user action */
    #lastActivity;

    /** Not in the prototype yet (FR-LO-2): 30 minutes in ms. */
    static TIMEOUT_MS = 30 * 60 * 1000;

    /** @param {Database} database */
    constructor(database) {
        this.#database = database;
        this.#currentUser = null;
        this.#lastActivity = 0;
        prepareDummyHash();
    }

    /** Shown when a deactivated member signs in (UC1 exception, FR-LI-4). */
    static DEACTIVATED_MESSAGE =
        'This account has been deactivated. Contact a club officer to have it turned back on.';

    /**
     * Check the Student ID and password and start a session if they match.
     * Blank-field messages stay in LoginView; this only checks credentials.
     * A deactivated account is refused with its own message, but only after the
     * password matches, so the message can't be used to find out which IDs exist.
     * Requirements: FR-LI-2, FR-LI-3, FR-LI-4, FR-EM-5.
     * Tests: TC-LI-01, TC-LI-02, TC-LI-03.
     * @param {string} studentId
     * @param {string} password
     * @returns {{user: User} | {error: string}}
     *          error: "Student ID or password is incorrect." or DEACTIVATED_MESSAGE
     */
    login(studentId, password) {
        const user = this.#database.getUserById(studentId);

        if (!user) {
            // Same bcrypt cost as a real check, so response time doesn't reveal valid IDs
            burnPasswordCheck(password);
        }

        if (!user || !user.checkPassword(password)) {
            return {
                error: 'Student ID or password is incorrect.'
            };
        }

        if (!user.isActive()) {
            return {
                error: Session.DEACTIVATED_MESSAGE
            };
        }

        this.#currentUser = user;
        this.recordActivity();
        return {
            user
        };
    }

    /**
     * End the session. Replaces: endSession() (minus the screen change).
     * Requirements: FR-LO-1. Tests: TC-LO-01.
     */
    logout() {
        this.#currentUser = null;
    }

    /**
     * Requirements: FR-LI-1, FR-LO-3.
     * @returns {boolean}
     */
    isSignedIn() {
        return this.#currentUser !== null;
    }

    /**
     * Replaces: me().
     * @returns {User | null}
     */
    getCurrentUser() {
        return this.#currentUser;
    }

    /**
     * Read the signed-in member again after their account was edited (for example
     * an Administrator changing their own name), so the header shows the new
     * details. User objects are copies of rows, like Holding.
     */
    refreshCurrentUser() {
        if (this.#currentUser) {
            this.#currentUser = this.#database.getUserById(this.#currentUser.getId()) || null;
        }
    }

    /**
     * Note a user action so the inactivity timer restarts.
     * Not in the prototype yet (FR-LO-2).
     */
    recordActivity() {
        this.#lastActivity = Date.now();
    }

    /**
     * True when 30 minutes have passed with no action.
     * Not in the prototype yet (FR-LO-2).
     * @returns {boolean}
     */
    hasTimedOut() {
        return Date.now() - this.#lastActivity > Session.TIMEOUT_MS;
    }
}
