<?php
// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\story;

/**
 * Story checker problems a teacher has dismissed: a warning or notice that is fine by design (the airport's nested
 * zones), kept out of the Story tab's Problems for that teacher. A teacher's view preference, one per activity
 * (mod_vrroom_storydismissed_<cmid>), never room content: dismissing changes no graph version and customises nothing.
 * Errors are never dismissed (the Story tab offers no Dismiss on them and ignores a dismissal of one).
 *
 * A dismissal is the problem's key, "code kind:id,kind:id" (its code and its refs), so it lapses on its own when the
 * problem changes. Set through core's preference web service (lib.php vrroom_user_preferences()).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class dismissals {
    /** @var string The preference's name before the activity's course module id. */
    public const PREFIX = 'mod_vrroom_storydismissed_';

    /** @var string The preference names, as a regular expression for core's preference definitions. */
    public const NAME_PATTERN = '/^mod_vrroom_storydismissed_[1-9][0-9]{0,9}$/';

    /** @var int Most dismissals kept for one activity. */
    public const MAX_KEYS = 50;

    /** @var int Longest stored value (user_preferences.value is 1333 characters). */
    public const MAX_LENGTH = 1333;

    /** @var string One dismissal: a checker code, a space, then its refs "kind:id" joined by commas. */
    private const KEY_PATTERN = '/^[a-z][a-z0-9_]{0,39} [a-z][a-z_]{0,19}:[^,\s]{1,100}(,[a-z][a-z_]{0,19}:[^,\s]{1,100}){0,7}$/';

    /**
     * The preference's name for an activity.
     *
     * @param int $cmid
     * @return string
     */
    public static function name(int $cmid): string {
        return self::PREFIX . $cmid;
    }

    /**
     * The activity a preference name is for.
     *
     * @param string $name
     * @return int|null the course module id, or null for a name that is not one of these
     */
    public static function cmid_of(string $name): ?int {
        return preg_match(self::NAME_PATTERN, $name) ? (int)substr($name, strlen(self::PREFIX)) : null;
    }

    /**
     * Clean a value as stored: a JSON list of dismissal keys, malformed ones and repeats dropped, at most MAX_KEYS and
     * MAX_LENGTH characters (the last ones dropped first).
     *
     * @param mixed $value
     * @return string the JSON list ('[]' for nothing usable)
     */
    public static function clean($value): string {
        $list = is_string($value) ? json_decode($value, true) : null;
        $keys = [];
        foreach (is_array($list) ? $list : [] as $key) {
            if (is_string($key) && preg_match(self::KEY_PATTERN, $key) && !in_array($key, $keys, true)) {
                $keys[] = $key;
            }
        }
        $keys = array_slice($keys, 0, self::MAX_KEYS);
        while ($keys && strlen(json_encode($keys)) > self::MAX_LENGTH) {
            array_pop($keys);
        }
        return json_encode($keys);
    }

    /**
     * Whether the current user may set this preference for a user: only their own, and only for an activity of this
     * course whose room they may edit (mod/vrroom:manage in its context).
     *
     * @param \stdClass $user the user whose preference it is
     * @param string $name the preference's name
     * @return bool
     */
    public static function can_set(\stdClass $user, string $name): bool {
        global $USER;
        $cmid = self::cmid_of($name);
        if ($cmid === null || (int)$user->id !== (int)$USER->id || isguestuser($user)) {
            return false;
        }
        $cm = get_coursemodule_from_id('vrroom', $cmid, 0, false, IGNORE_MISSING);
        if (!$cm) {
            return false;
        }
        $context = \context_module::instance($cm->id, IGNORE_MISSING);
        return $context && has_capability('mod/vrroom:manage', $context);
    }

    /**
     * The current user's dismissals for an activity.
     *
     * @param int $cmid
     * @return string[]
     */
    public static function of(int $cmid): array {
        return json_decode(self::clean(get_user_preferences(self::name($cmid), '[]')), true);
    }

    /**
     * Forget every user's dismissals for an activity (it is being deleted).
     *
     * @param int $cmid
     */
    public static function delete_for_cm(int $cmid): void {
        global $DB;
        $name = self::name($cmid);
        foreach ($DB->get_fieldset_select('user_preferences', 'userid', 'name = ?', [$name]) as $userid) {
            unset_user_preference($name, (int)$userid);
        }
    }
}
