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

/**
 * The activity's settings for a room's mechanics.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\attempt;

/**
 * The activity's settings for a room's mechanics (meters that run down, an attempt that can fail).
 *
 * - Time pressure (timepressure, percent): how fast meters run down, 100 (as the room is made), 50 or 0 (off). A
 *   decaying meter is a time limit, so a teacher can slow it or switch it off (WCAG 2.2.1, Timing Adjustable).
 * - A failed attempt's grade (failgrade): 0 (FAILGRADE_ZERO), or what its tasks earned (FAILGRADE_EARNED).
 * - After a failed attempt (failretry): the student may start another at once, within the attempts allowed
 *   (FAILRETRY_NOW), or only once a teacher has deleted the failed one (FAILRETRY_TEACHER).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class mechanics {
    /** @var int[] Time pressure choices, percent of the room's own decay. */
    public const TIMEPRESSURES = [100, 50, 0];

    /** @var int Time pressure as the room is made. */
    public const TIMEPRESSURE_DEFAULT = 100;

    /** @var int A failed attempt's grade is 0. */
    public const FAILGRADE_ZERO = 0;

    /** @var int A failed attempt's grade is what its tasks earned. */
    public const FAILGRADE_EARNED = 1;

    /** @var int After a failed attempt, another may start at once (within the attempts allowed). */
    public const FAILRETRY_NOW = 1;

    /** @var int After a failed attempt, another starts only once a teacher has deleted the failed one. */
    public const FAILRETRY_TEACHER = 0;

    /**
     * A time pressure as stored: one of TIMEPRESSURES, else the default.
     *
     * @param mixed $value
     * @return int
     */
    public static function clean_timepressure($value): int {
        $value = is_numeric($value) ? (int)$value : self::TIMEPRESSURE_DEFAULT;
        return in_array($value, self::TIMEPRESSURES, true) ? $value : self::TIMEPRESSURE_DEFAULT;
    }

    /**
     * A failed attempt's grade setting as stored.
     *
     * @param mixed $value
     * @return int
     */
    public static function clean_failgrade($value): int {
        return (int)$value === self::FAILGRADE_EARNED ? self::FAILGRADE_EARNED : self::FAILGRADE_ZERO;
    }

    /**
     * The after-a-failed-attempt setting as stored.
     *
     * @param mixed $value
     * @return int
     */
    public static function clean_failretry($value): int {
        return $value !== null && (string)$value !== '' && (int)$value === self::FAILRETRY_TEACHER
            ? self::FAILRETRY_TEACHER : self::FAILRETRY_NOW;
    }

    /**
     * The form's time pressure choices.
     *
     * @return array percent => label
     */
    public static function timepressure_options(): array {
        return [
            100 => get_string('timepressure_full', 'vrroom'),
            50 => get_string('timepressure_half', 'vrroom'),
            0 => get_string('timepressure_off', 'vrroom'),
        ];
    }

    /**
     * The evaluator's options for an attempt's meters: the time pressure (the attempt's student's), and the time it is
     * evaluated up to.
     *
     * @param \stdClass $vrroom The activity row.
     * @param \stdClass $attempt The attempt row.
     * @param int|null $timenow Now; null: the attempt's finish if it has one, else the current time.
     * @return array ['timepressure' => float 0..1, 'now' => float seconds into the attempt, 'groupalone' => bool]
     */
    public static function evaluator_options(\stdClass $vrroom, \stdClass $attempt, ?int $timenow = null): array {
        $end = $timenow ?? ((int)($attempt->timefinish ?? 0) > 0 ? (int)$attempt->timefinish : time());
        return [
            // The student's own time pressure when a teacher set one (overrides), else the activity's.
            'timepressure' => overrides::effective_timepressure($vrroom, (int)($attempt->userid ?? 0)) / 100.0,
            'now' => (float)max(0, $end - (int)($attempt->timestart ?? 0)),
            // The student can do group tasks alone (their override): their own part in a together is enough.
            'groupalone' => overrides::effective_groupalone($vrroom, (int)($attempt->userid ?? 0)),
        ];
    }
}
