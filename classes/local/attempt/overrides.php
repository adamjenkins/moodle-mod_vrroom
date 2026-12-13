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
     * @return void
     */
    public static function set(int $vrroomid, int $userid, $timepressure): void {
        global $DB, $USER;
        $row = self::get($vrroomid, $userid) ?? (object)['vrroomid' => $vrroomid, 'userid' => $userid];
        $row->timepressure = mechanics::clean_timepressure($timepressure);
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
}
