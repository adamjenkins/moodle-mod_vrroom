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
 * Presence in a live room, witnessed by a server.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\live;

use mod_vrroom\local\attempt\attempt_manager;

/**
 * Presence in a live room, witnessed by a server (DESIGN-shared-state §5): server-written `present` events.
 *
 * Each row of vrroom_events with clientasserted 0, verb present, objecttype activity and objectid the room key
 * (g<groupid>r<room>) says the attempt's student was in that live room at that second (timestamp). A browser can never
 * write one: the xAPI handler refuses the verb. Two witnesses call record(): the built-in mesh's live_poll (Moodle sees
 * every poll) and the companion's signed presence receipts.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class presence {
    /** @var int Seconds: at most one presence row per attempt and room in this time (the witnesses' rhythm). */
    public const INTERVAL = 30;

    /** @var int Seconds: two rows at most this far apart are one stretch of presence (the rhythm and slack). */
    public const GAP = 75;

    /** @var int Seconds: a stretch of presence ends this long after its last row. */
    public const TAIL = 45;

    /** @var string The verb of a presence row. */
    public const VERB = 'present';

    /** @var string[] Who witnessed a presence. */
    public const SOURCES = ['mesh', 'companion'];

    /** @var string Pattern of a room key. */
    private const ROOM_KEY_PATTERN = '/^g\d{1,10}r\d{1,10}$/';

    /**
     * The key of a live room: its group (0 without groups) and its number within the group.
     *
     * @param int $groupid The group whose room it is; 0 without groups.
     * @param int $room The room's number, 1 upwards.
     * @return string g<groupid>r<room>
     */
    public static function room_key(int $groupid, int $room): string {
        return 'g' . $groupid . 'r' . $room;
    }

    /**
     * Record that an attempt's student was in a live room at a second: a server-asserted `present` row.
     *
     * Only for an attempt in progress; at most one row per INTERVAL seconds per attempt and room (a row within
     * INTERVAL seconds of $time either way throttles it); a given statement id is stored once.
     *
     * @param \stdClass $attempt vrroom_attempts row (id, state); the caller has checked it is the witnessed person's own
     * @param string $roomkey room_key() of the room the witness holds the person in (never from a request)
     * @param int $time The second the witness saw them (unix time).
     * @param string $source Who witnessed it: 'mesh' or 'companion'.
     * @param string|null $statementid A statement id (at most 36 characters, e.g. a hash of a receipt, so a receipt is
     *     taken once); null: a new uuid.
     * @return bool Whether a row was written (false: not in progress, throttled, or the statement id already stored).
     */
    public static function record(
        \stdClass $attempt,
        string $roomkey,
        int $time,
        string $source,
        ?string $statementid = null
    ): bool {
        global $DB;
        if (!in_array($source, self::SOURCES, true)) {
            throw new \coding_exception('Unknown presence source: ' . $source);
        }
        if (!preg_match(self::ROOM_KEY_PATTERN, $roomkey)) {
            throw new \coding_exception('Invalid room key: ' . $roomkey);
        }
        $statementid = strtolower($statementid ?? \core\uuid::generate());
        if ($statementid === '' || \core_text::strlen($statementid) > 36) {
            throw new \coding_exception('Invalid statement id');
        }
        if (($attempt->state ?? null) !== attempt_manager::STATE_INPROGRESS || empty($attempt->id)) {
            return false;
        }
        $attemptid = (int)$attempt->id;
        if ($DB->record_exists('vrroom_events', ['statementid' => $statementid])) {
            return false;
        }
        $throttled = $DB->record_exists_select(
            'vrroom_events',
            'attemptid = :attemptid AND verb = :verb AND objecttype = :type AND objectid = :roomkey
                AND clientasserted = 0 AND timestamp > :from AND timestamp < :to',
            [
                'attemptid' => $attemptid,
                'verb' => self::VERB,
                'type' => 'activity',
                'roomkey' => $roomkey,
                'from' => $time - self::INTERVAL,
                'to' => $time + self::INTERVAL,
            ]
        );
        if ($throttled) {
            return false;
        }
        $record = (object)[
            'attemptid' => $attemptid,
            'statementid' => $statementid,
            'verb' => self::VERB,
            'objecttype' => 'activity',
            'sceneid' => null,
            // Not through event_store::insert(), which keeps no object id for the activity.
            'objectid' => $roomkey,
            'relatedid' => null,
            'resultjson' => json_encode(['source' => $source]),
            'clientasserted' => 0,
            'timestamp' => $time,
            'timecreated' => time(),
        ];
        try {
            $DB->insert_record('vrroom_events', $record);
        } catch (\dml_write_exception $e) {
            // A concurrent request stored the same statement id first.
            return false;
        }
        return true;
    }

    /**
     * Presence intervals from presence rows' timestamps (one room): a stretch runs from a row to the next one when they
     * are at most GAP seconds apart, else it ends TAIL seconds after its last row.
     *
     * @param array $rows presence rows (objects or arrays with timestamp) or plain unix times, in any order
     * @return array[] [[from, to], ...] in unix seconds, sorted, disjoint
     */
    public static function intervals(array $rows): array {
        $times = [];
        foreach ($rows as $row) {
            if (is_int($row) || (is_string($row) && is_numeric($row))) {
                $times[] = (int)$row;
            } else if (is_object($row) && isset($row->timestamp)) {
                $times[] = (int)$row->timestamp;
            } else if (is_array($row) && isset($row['timestamp'])) {
                $times[] = (int)$row['timestamp'];
            }
        }
        if (!$times) {
            return [];
        }
        sort($times, SORT_NUMERIC);
        $intervals = [];
        $from = $times[0];
        $last = $times[0];
        foreach (array_slice($times, 1) as $time) {
            if ($time - $last > self::GAP) {
                $intervals[] = [$from, $last + self::TAIL];
                $from = $time;
            }
            $last = $time;
        }
        $intervals[] = [$from, $last + self::TAIL];
        return $intervals;
    }
}
