// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Group talks at orbs (0.2.6), so each group hears only itself, without the next group's voices.
 *
 * A student touches an orb and confirms Join (or, at their own orb, Leave); a teacher joins with one touch, or from the
 * teacher's list of the room's orbs from anywhere, and joining another orb leaves the current one in the same step. A
 * student who walks more than WALK_AWAY metres from the orb leaves its talk; a teacher does not (they may fly above the
 * groups). Changing room leaves it too. Who is in which group travels in each person's own state (go, live/people.js);
 * hearing follows from it (people.hears()). The group panel (grouppanel.js) lists the members while one is in a group.
 *
 * @module     vrroomruntime_builtin/orbtalk
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** A student this far from their orb (m, on the floor plan) leaves its group talk. */
export const WALK_AWAY = 8;

/**
 * What touching an orb does.
 *
 * @param {Object|null} own My group ({sc, go}) or null.
 * @param {string} sceneid The room I am in.
 * @param {string} orbid The orb touched.
 * @param {boolean} teacher Whether I may moderate.
 * @returns {string} 'askleave' (my own orb), 'join' (a teacher: at once), or 'askjoin' (a student: Join or Cancel)
 */
export const touchAction = (own, sceneid, orbid, teacher) => {
    if (own && own.sc === sceneid && own.go === orbid) {
        return 'askleave';
    }
    return teacher ? 'join' : 'askjoin';
};

/**
 * Whether I leave my group talk now: I changed room, the orb is gone, or (a student) I walked away from it.
 *
 * @param {Object|null} own My group ({sc, go}) or null.
 * @param {string} sceneid The room I am in.
 * @param {Object|null} orb The orb ({position}) in this room, or null when there is none of that id.
 * @param {number[]} position Where I am.
 * @param {boolean} teacher Whether I may moderate.
 * @returns {string|null} 'room', 'gone', 'walked' or null (stay).
 */
export const leaveReason = (own, sceneid, orb, position, teacher) => {
    if (!own) {
        return null;
    }
    if (own.sc !== sceneid) {
        return 'room';
    }
    if (!orb) {
        return 'gone';
    }
    if (teacher) {
        return null;
    }
    const at = Array.isArray(orb.position) ? orb.position : [0, 0, 0];
    const dx = Number(position[0]) - Number(at[0]);
    const dz = Number(position[2]) - Number(at[2]);
    return Math.hypot(dx, dz) > WALK_AWAY ? 'walked' : null;
};

/**
 * The teacher's list: every orb of the room with how many are in its talk.
 *
 * @param {Object[]} orbs The room's orbs ({id, label}).
 * @param {Map<string, string[]>} groups people.groupsInRoom(): '<room>/<orb>' => peer ids.
 * @param {string} sceneid The room.
 * @returns {Object[]} [{id, label, count}]
 */
export const orbList = (orbs, groups, sceneid) => orbs.map((orb) => ({
    id: orb.id, label: String(orb.label || orb.id), count: (groups.get(`${sceneid}/${orb.id}`) || []).length,
}));

/**
 * The group talks of one visitor.
 *
 * Options: persons (live/personlive), str(key, a), toast(text, actions), panel (grouppanel), sceneid(), orbs() (the
 * room's orbs), position(), teacher() (may moderate), joined() (in the live room), selfId(), selfName(), name(peerid),
 * isTeacher(peerid), speaking(peerid) (myself included), colourOf(orb).
 *
 * @param {Object} options Options.
 * @returns {Object} {touch(orb), join(orbid), leave(reason), list(), tick(), news({what, peerid}), state()}
 */
export const createOrbTalk = (options) => {
    const persons = options.persons;
    const people = persons.people;
    const str = options.str;
    const orbOf = (orbid) => options.orbs().find((orb) => orb.id === orbid) || null;
    const labelOf = (orb) => String((orb && (orb.label || orb.id)) || '');

    const api = {
        /**
         * Join the talk at an orb of this room (leaving any other group or one-to-one talk).
         *
         * @param {string} orbid The orb.
         */
        join(orbid) {
            const orb = orbOf(orbid);
            if (!orb) {
                return;
            }
            persons.setGroup({sc: options.sceneid(), go: orb.id});
            options.toast(str('orbjoined', labelOf(orb)));
            api.tick();
        },

        /**
         * Leave my group talk.
         *
         * @param {string} [reason] Why: 'walked' or 'room' say so; anything else is a plain leave.
         */
        leave(reason) {
            const own = people.ownGroup();
            if (!own) {
                return;
            }
            const orb = own.sc === options.sceneid() ? orbOf(own.go) : null;
            persons.setGroup(null);
            options.panel.hide();
            if (reason === 'walked') {
                options.toast(str('orbwalkedaway', labelOf(orb)));
            } else if (reason !== 'room') {
                options.toast(str('orbleft', labelOf(orb) || own.go));
            }
        },

        /**
         * A touch on an orb (click, tap, the trigger, Enter in the list view).
         *
         * @param {Object} orb The orb item.
         */
        touch(orb) {
            const label = labelOf(orb);
            if (!options.joined()) {
                options.toast(str('orbnotlive', label));
                return;
            }
            const action = touchAction(people.ownGroup(), options.sceneid(), orb.id, options.teacher());
            if (action === 'join') {
                api.join(orb.id);
            } else if (action === 'askjoin') {
                options.toast(str('orbjoinask', label), [{label: str('orbjoin'), run: () => api.join(orb.id)},
                    {label: str('orbcancel'), run: () => undefined}]);
            } else {
                options.toast(str('orbleaveask', label), [{label: str('orbleave'), run: () => api.leave()},
                    {label: str('orbcancel'), run: () => undefined}]);
            }
        },

        /**
         * The teacher's list of the room's orbs, each with a Join (a toast with buttons; in a headset the bar at the
         * view's edge).
         */
        list() {
            const orbs = orbList(options.orbs(), people.groupsInRoom(), options.sceneid());
            if (!orbs.length) {
                options.toast(str('orbsnone'));
                return;
            }
            options.toast(str('orbsteacher'), orbs.map((orb) => ({label: str('orbcount', {label: orb.label, count: orb.count}),
                run: () => api.join(orb.id)})));
        },

        /**
         * Every so often: leave when I walked away or changed room, and keep the panel current.
         */
        tick() {
            const own = people.ownGroup();
            if (!own) {
                if (options.panel.isOpen()) {
                    options.panel.hide();
                }
                return;
            }
            const orb = own.sc === options.sceneid() ? orbOf(own.go) : null;
            const reason = leaveReason(own, options.sceneid(), orb, options.position(), options.teacher());
            if (reason) {
                api.leave(reason);
                return;
            }
            options.panel.show(api.state());
        },

        /**
         * Someone joined or left my group (personlive's 'persongroup'): the panel says so.
         *
         * @param {Object} event {what: 'joined'|'left', peerid}
         */
        news(event) {
            if (!people.ownGroup() || !event || !event.peerid) {
                return;
            }
            const who = options.isTeacher(event.peerid) ? str('groupnameteacher', options.name(event.peerid))
                : options.name(event.peerid);
            options.panel.highlight(str(event.what === 'joined' ? 'groupjoined' : 'groupleft', who));
            api.tick();
        },

        /**
         * The panel's state: the orb's label and colour, and the members (myself first).
         *
         * @returns {Object|null} {orbid, label, colour, members: [{peerid, name, teacher, speaking, self}]}
         */
        state() {
            const own = people.ownGroup();
            if (!own) {
                return null;
            }
            const orb = orbOf(own.go);
            const me = options.selfId();
            const members = [{peerid: me, name: options.selfName(), teacher: options.teacher(), speaking: options.speaking(me),
                self: true}].concat(people.groupMembers().map((peerid) => ({peerid: peerid, name: options.name(peerid),
                teacher: options.isTeacher(peerid), speaking: options.speaking(peerid), self: false})));
            return {orbid: own.go, label: labelOf(orb) || own.go, colour: options.colourOf(orb), members: members};
        },
    };
    return api;
};
