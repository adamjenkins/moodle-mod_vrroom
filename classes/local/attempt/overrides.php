<?php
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

namespace mod_vrroom\local\attempt;

/**
 * User overrides: a teacher's settings for one student of an activity, in place of the activity's own, as a quiz's user
 * overrides are. So far the time pressure (mechanics): a student who needs more time gets half or none, the rest of the
 * class the activity's. The server's evaluators (attempt_manager, the xAPI handler) and the runtime (config_builder)
 * all take a student's value from effective_timepressure(), so a meter runs down at the same rate in both.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class overrides {
    /** @var string The table. */
    public const TABLE = 'vrroom_overrides';

    /**
     * A student's override at an activity, or null without one.
     *
     * @param int $vrroomid The activity.
     * @param int $userid The student.
     * @return \stdClass|null the row
     */
    public static function get(int $vrroomid, int $userid): ?\stdClass {
        global $DB;
        return $DB->get_record(self::TABLE, ['vrroomid' => $vrroomid, 'userid' => $userid]) ?: null;
    }

    /**
     * Set a student's time pressure at an activity (100, 50 or 0; anything else is 100, as the activity's setting).
     *
     * @param int $vrroomid The activity.
     * @param int $userid The student.
     * @param mixed $timepressure Per cent.
     * @param bool|null $groupalone Whether the student can do group tasks alone; null: unchanged (no for a new one).
     * @return void
     */
    public static function set(int $vrroomid, int $userid, $timepressure, ?bool $groupalone = null): void {
        global $DB, $USER;
        $row = self::get($vrroomid, $userid) ?? (object)['vrroomid' => $vrroomid, 'userid' => $userid, 'groupalone' => 0];
        $row->timepressure = mechanics::clean_timepressure($timepressure);
        if ($groupalone !== null) {
            $row->groupalone = $groupalone ? 1 : 0;
        }
        $row->usermodified = (int)($USER->id ?? 0);
        $row->timemodified = time();
        if (isset($row->id)) {
            $DB->update_record(self::TABLE, $row);
        } else {
            $DB->insert_record(self::TABLE, $row);
        }
    }

    /**
     * Remove a student's override at an activity: the activity's own settings apply again.
     *
     * @param int $vrroomid The activity.
     * @param int $userid The student.
     * @return void
     */
    public static function delete(int $vrroomid, int $userid): void {
        global $DB;
        $DB->delete_records(self::TABLE, ['vrroomid' => $vrroomid, 'userid' => $userid]);
    }

    /**
     * Every override at an activity.
     *
     * @param int $vrroomid The activity.
     * @return \stdClass[] rows by id
     */
    public static function get_all(int $vrroomid): array {
        global $DB;
        return $DB->get_records(self::TABLE, ['vrroomid' => $vrroomid], 'id');
    }

    /**
     * The students a teacher may give an override at an activity, by id (their full names): the enrolled users who may
     * make an attempt there; in separate groups mode, for a teacher without moodle/site:accessallgroups, only those in
     * the teacher's own groups (of the activity's grouping), as a quiz's user overrides are.
     *
     * @param \stdClass|\cm_info $cm The activity's course module.
     * @param \context_module $context Its context.
     * @return string[] user id => full name, by last name
     */
    public static function students($cm, \context_module $context): array {
        global $USER;
        $groupids = null;
        if (self::groups_restricted($cm, $context)) {
            $groupids = array_keys(groups_get_all_groups((int)$cm->course, (int)$USER->id, (int)($cm->groupingid ?? 0)));
        }
        $students = [];
        foreach (get_enrolled_users($context, 'mod/vrroom:attempt', 0, 'u.*', 'u.lastname, u.firstname', 0, 0, true) as $user) {
            if ($groupids !== null && !array_filter($groupids, fn($groupid) => groups_is_member($groupid, (int)$user->id))) {
                continue;
            }
            $students[(int)$user->id] = fullname($user);
        }
        return $students;
    }

    /**
     * Whether the current teacher sees only their own groups' students at an activity (separate groups, without
     * moodle/site:accessallgroups).
     *
     * @param \stdClass|\cm_info $cm The activity's course module.
     * @param \context_module $context Its context.
     * @return bool
     */
    public static function groups_restricted($cm, \context_module $context): bool {
        return groups_get_activity_groupmode($cm) == SEPARATEGROUPS && !has_capability('moodle/site:accessallgroups', $context);
    }

    /**
     * Whether the current teacher may edit or delete a user's override at an activity: one of their students(), or,
     * for a teacher who sees every group, someone no longer enrolled with an override left behind.
     *
     * @param \stdClass|\cm_info $cm The activity's course module.
     * @param \context_module $context Its context.
     * @param int $userid The user.
     * @return bool
     */
    public static function may_manage($cm, \context_module $context, int $userid): bool {
        if (isset(self::students($cm, $context)[$userid])) {
            return true;
        }
        return !self::groups_restricted($cm, $context) && !is_enrolled($context, $userid, 'mod/vrroom:attempt', true);
    }

    /**
     * A teacher saves a student's override (adds or changes it), logged as created or updated. Refused unless the user is
     * one of the teacher's students() here: an id from another course, another group or a non-student is not trusted.
     *
     * @param \stdClass|\cm_info $cm The activity's course module.
     * @param \context_module $context Its context.
     * @param int $userid The student.
     * @param mixed $timepressure Per cent.
     * @param bool $groupalone Whether the student can do group tasks (together) alone.
     * @return void
     * @throws \moodle_exception overridenotstudent
     */
    public static function save($cm, \context_module $context, int $userid, $timepressure, bool $groupalone = false): void {
        if (!isset(self::students($cm, $context)[$userid])) {
            throw new \moodle_exception('overridenotstudent', 'mod_vrroom');
        }
        $vrroomid = (int)$cm->instance;
        $existed = self::get($vrroomid, $userid) !== null;
        self::set($vrroomid, $userid, $timepressure, $groupalone);
        $row = self::get($vrroomid, $userid);
        $class = $existed ? \mod_vrroom\event\user_override_updated::class : \mod_vrroom\event\user_override_created::class;
        $class::create([
            'objectid' => $row->id,
            'context' => $context,
            'relateduserid' => $userid,
            'other' => ['vrroomid' => $vrroomid, 'timepressure' => (int)$row->timepressure,
                'groupalone' => (int)$row->groupalone],
        ])->trigger();
    }

    /**
     * A teacher deletes a user's override, logged. Refused unless may_manage() and the override is this activity's.
     *
     * @param \stdClass|\cm_info $cm The activity's course module.
     * @param \context_module $context Its context.
     * @param int $userid The user.
     * @return void
     * @throws \moodle_exception overridenotfound
     */
    public static function remove($cm, \context_module $context, int $userid): void {
        $vrroomid = (int)$cm->instance;
        $row = self::get($vrroomid, $userid);
        if (!$row || !self::may_manage($cm, $context, $userid)) {
            throw new \moodle_exception('overridenotfound', 'mod_vrroom');
        }
        self::delete($vrroomid, $userid);
        \mod_vrroom\event\user_override_deleted::create([
            'objectid' => $row->id,
            'context' => $context,
            'relateduserid' => $userid,
            'other' => ['vrroomid' => $vrroomid, 'timepressure' => 0],
        ])->trigger();
    }

    /**
     * A student's time pressure at an activity, per cent: their override, else the activity's.
     *
     * @param \stdClass $vrroom The activity row (id, timepressure).
     * @param int $userid The student (0: nobody's, the activity's own).
     * @return int 100, 50 or 0
     */
    public static function effective_timepressure(\stdClass $vrroom, int $userid): int {
        $override = $userid > 0 && !empty($vrroom->id) ? self::get((int)$vrroom->id, $userid) : null;
        return mechanics::clean_timepressure($override ? $override->timepressure : ($vrroom->timepressure ?? null));
    }

    /**
     * Whether a student can do group tasks (together) alone at an activity: their own part is enough (their override;
     * no without one).
     *
     * @param \stdClass $vrroom The activity row.
     * @param int $userid The student.
     * @return bool
     */
    public static function effective_groupalone(\stdClass $vrroom, int $userid): bool {
        $override = $userid > 0 && !empty($vrroom->id) ? self::get((int)$vrroom->id, $userid) : null;
        return $override !== null && !empty($override->groupalone);
    }

    /**
     * The edit and delete icons of one student's row on the overrides page.
     *
     * @param \moodle_url $url The overrides page.
     * @param int $userid The student.
     * @param string $fullname The student's full name, as text.
     * @return string HTML
     */
    public static function action_icons(\moodle_url $url, int $userid, string $fullname): string {
        global $OUTPUT;
        // As text: the icon's template escapes its title and label itself.
        $who = $fullname;
        return $OUTPUT->action_icon(
            new \moodle_url($url, ['action' => 'edit', 'edit' => $userid]),
            new \pix_icon('t/edit', get_string('overrideeditfor', 'mod_vrroom', $who))
        ) . $OUTPUT->action_icon(
            new \moodle_url($url, ['action' => 'delete', 'userid' => $userid]),
            new \pix_icon('t/delete', get_string('overridedeletefor', 'mod_vrroom', $who))
        );
    }
}
