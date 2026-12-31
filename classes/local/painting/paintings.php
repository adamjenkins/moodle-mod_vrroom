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

namespace mod_vrroom\local\painting;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\scene\room_canvases;

/**
 * The paintings visitors make on the canvases of a room: one for each attempt and canvas, kept as its strokes.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class paintings {
    /** @var string The table of the paintings. */
    public const TABLE = 'vrroom_paintings';
    /** @var string The table of their strokes. */
    public const STROKES = 'vrroom_strokes';

    /**
     * A canvas of an activity.
     *
     * @param int $vrroomid The activity.
     * @param string $sceneid Its room.
     * @param string $canvasid The canvas.
     * @return array The canvas.
     * @throws \moodle_exception errornocanvas when the activity has no such canvas
     */
    public static function canvas(int $vrroomid, string $sceneid, string $canvasid): array {
        global $DB;
        $json = $DB->get_field('vrroom_scenes', 'scenejson', ['vrroomid' => $vrroomid, 'idnumber' => $sceneid]);
        $canvas = $json === false ? null : room_canvases::find(json_decode((string)$json, true), $canvasid);
        if ($canvas === null) {
            throw new \moodle_exception('errornocanvas', 'mod_vrroom');
        }
        return $canvas;
    }

    /**
     * The painting of an attempt on a canvas; when there is none yet and the canvas keeps a person's painting, the last one they
     * made there. Nothing is written: the attempt gets its own copy with the first strokes that are kept (save()).
     *
     * @param \stdClass $attempt The attempt.
     * @param string $sceneid The room.
     * @param string $canvasid The canvas.
     * @return \stdClass|null The row, or null when nothing has been painted. One of an earlier attempt has the id 0, and in copyof
     *     the painting that its strokes are read from.
     */
    public static function open(\stdClass $attempt, string $sceneid, string $canvasid): ?\stdClass {
        global $DB;
        $canvas = self::canvas((int)$attempt->vrroomid, $sceneid, $canvasid);
        $where = ['sceneid' => $sceneid, 'canvasid' => $canvasid];
        $painting = $DB->get_record(self::TABLE, ['attemptid' => $attempt->id] + $where);
        if ($painting || ($canvas['keeps'] ?? 'visit') !== 'person' || $attempt->state !== attempt_manager::STATE_INPROGRESS) {
            return $painting ?: null;
        }
        $last = $DB->get_records(
            self::TABLE,
            ['vrroomid' => $attempt->vrroomid, 'userid' => $attempt->userid] + $where,
            'id DESC',
            '*',
            0,
            1
        );
        $last = reset($last);
        if (!$last || !(int)$last->strokes) {
            return null;
        }
        $last->copyof = (int)$last->id;
        $last->id = 0;
        $last->attemptid = $attempt->id;
        $last->finished = 0;
        $last->timecreated = $last->timemodified = time();
        return $last;
    }

    /**
     * Keep strokes: those from one number on are replaced by these, so that what was undone goes too.
     *
     * @param \stdClass $attempt The attempt, its owner's and open (checked by the caller).
     * @param string $sceneid The room.
     * @param string $canvasid The canvas.
     * @param int $from How many of the strokes kept so far stay.
     * @param string $json The strokes that follow them, a JSON list.
     * @param bool $finished Whether the visitor says that it is finished.
     * @return \stdClass The row. Its number of strokes is less than from when some are missing: the page sends them again
     *     from there.
     * @throws \moodle_exception errorstrokes, errornocanvas, errorpaintingfull
     */
    public static function save(
        \stdClass $attempt,
        string $sceneid,
        string $canvasid,
        int $from,
        string $json,
        bool $finished
    ): \stdClass {
        global $DB;
        $canvas = self::canvas((int)$attempt->vrroomid, $sceneid, $canvasid);
        $key = ['attemptid' => $attempt->id, 'sceneid' => $sceneid, 'canvasid' => $canvasid];
        $painting = self::open($attempt, $sceneid, $canvasid);
        $now = time();
        if (!$painting) {
            $painting = (object)($key + [
                'vrroomid' => $attempt->vrroomid,
                'userid' => $attempt->userid,
                'width' => (int)round($canvas['width'] * 10000),
                'height' => (int)round($canvas['height'] * 10000),
                'ground' => strtolower($canvas['ground'] ?? room_canvases::GROUND),
                'surface' => $canvas['surface'] ?? room_canvases::SURFACES[0],
                'strokes' => 0,
                'points' => 0,
                'finished' => 0,
                'timecreated' => $now,
                'timemodified' => $now,
            ]);
        }
        $strokes = strokes::read($json, (int)$painting->width, (int)$painting->height);
        if ($from < 0) {
            throw new \moodle_exception('errorstrokes', 'mod_vrroom');
        }
        if ($from > (int)$painting->strokes) {
            return $painting;
        }

        $transaction = $DB->start_delegated_transaction();
        try {
            if (empty($painting->id)) {
                unset($painting->id);
                $painting->id = $DB->insert_record(self::TABLE, $painting);
                if (!empty($painting->copyof)) {
                    $id = (int)$painting->id;
                    $DB->execute(
                        "INSERT INTO {" . self::STROKES . "} (paintingid, seq, data)
                         SELECT {$id}, seq, data FROM {" . self::STROKES . "} WHERE paintingid = :last AND seq < :from",
                        ['last' => $painting->copyof, 'from' => (int)$painting->strokes]
                    );
                }
            }
            $longest = max((int)$painting->width, (int)$painting->height);
            $points = (int)$painting->points;
            if ($from < (int)$painting->strokes) {
                $gone = $DB->get_records_select(
                    self::STROKES,
                    'paintingid = :id AND seq >= :from',
                    ['id' => $painting->id, 'from' => $from],
                    'seq ASC',
                    'id, data'
                );
                foreach ($gone as $row) {
                    $points -= strokes::points(json_decode($row->data, true), $longest);
                }
                $DB->delete_records_select(
                    self::STROKES,
                    'paintingid = :id AND seq >= :from',
                    ['id' => $painting->id, 'from' => $from]
                );
            }
            foreach ($strokes as $i => $stroke) {
                $points += strokes::points($stroke, $longest);
                $DB->insert_record(
                    self::STROKES,
                    ['paintingid' => $painting->id, 'seq' => $from + $i, 'data' => json_encode($stroke)],
                    false
                );
            }
            if ($from + count($strokes) > room_canvases::MAX_STROKES || $points > strokes::MAX_ALL_POINTS) {
                throw new \moodle_exception('errorpaintingfull', 'mod_vrroom');
            }
            $done = $finished && !(int)$painting->finished;
            $painting->strokes = $from + count($strokes);
            $painting->points = max(0, $points);
            $painting->finished = $finished ? 1 : 0;
            $painting->timemodified = $now;
            $DB->update_record(self::TABLE, $painting);
            $transaction->allow_commit();
        } catch (\Throwable $e) {
            $transaction->rollback($e);
        }
        if ($done) {
            $cm = get_coursemodule_from_instance('vrroom', $attempt->vrroomid, 0, false, MUST_EXIST);
            \mod_vrroom\event\painting_finished::create([
                'objectid' => $painting->id,
                'context' => \context_module::instance($cm->id),
                'other' => ['attemptid' => (int)$attempt->id],
            ])->trigger();
        }
        return $painting;
    }

    /**
     * The strokes of a painting, in their order.
     *
     * @param int $paintingid The painting.
     * @return array[]
     */
    public static function strokes(int $paintingid): array {
        return array_map(fn($data) => json_decode($data, true), self::kept($paintingid));
    }

    /**
     * The strokes of a painting as one JSON list, as the browser reads them.
     *
     * @param int $paintingid The painting.
     * @return string
     */
    public static function json(int $paintingid): string {
        return '[' . implode(',', self::kept($paintingid)) . ']';
    }

    /**
     * The strokes of a painting as they are kept, in their order.
     *
     * @param int $paintingid The painting.
     * @return string[]
     */
    private static function kept(int $paintingid): array {
        global $DB;
        return array_values($DB->get_records_menu(self::STROKES, ['paintingid' => $paintingid], 'seq ASC', 'seq, data'));
    }

    /**
     * The paintings of some attempts that have something on them, for a page that shows them.
     *
     * @param \stdClass $vrroom The activity.
     * @param \context_module $context Its context.
     * @param int[] $attemptids The attempts, all of this activity.
     * @return array[] For the template mod_vrroom/paintings.
     */
    public static function listed(\stdClass $vrroom, \context_module $context, array $attemptids): array {
        global $DB;
        if (!$attemptids) {
            return [];
        }
        [$in, $params] = $DB->get_in_or_equal($attemptids, SQL_PARAMS_NAMED);
        $rows = $DB->get_records_sql(
            "SELECT p.*, a.attempt
               FROM {" . self::TABLE . "} p
               JOIN {vrroom_attempts} a ON a.id = p.attemptid
              WHERE p.vrroomid = :vrroomid AND p.strokes > 0 AND p.attemptid {$in}
           ORDER BY a.attempt DESC, p.id ASC",
            ['vrroomid' => $vrroom->id] + $params
        );
        $names = $rows ? self::names((int)$vrroom->id, $context) : [];
        return array_values(array_map(fn($row) => [
            'id' => (int)$row->id,
            'name' => $names["{$row->sceneid} {$row->canvasid}"] ?? get_string('painting', 'mod_vrroom'),
            'attempt' => (int)$row->attempt,
            'time' => userdate($row->timemodified, get_string('strftimedatetimeshort', 'core_langconfig')),
            'finished' => (int)$row->finished === 1,
        ], $rows));
    }

    /**
     * What the canvases of an activity are called.
     *
     * @param int $vrroomid The activity.
     * @param \context_module $context Its context.
     * @return string[] "room canvas" => name, as plain text
     */
    public static function names(int $vrroomid, \context_module $context): array {
        global $DB;
        $names = [];
        $scenes = $DB->get_records_menu('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'idnumber, scenejson');
        foreach ($scenes as $sceneid => $json) {
            foreach (json_decode((string)$json, true)['interactables'] ?? [] as $item) {
                if (is_array($item) && ($item['kind'] ?? null) === 'canvas' && trim((string)($item['name'] ?? '')) !== '') {
                    $names["{$sceneid} {$item['id']}"] = html_entity_decode(
                        format_string((string)$item['name'], true, ['context' => $context]),
                        ENT_QUOTES
                    );
                }
            }
        }
        return $names;
    }

    /**
     * Delete the paintings of some attempts.
     *
     * @param int[] $attemptids The attempts.
     */
    public static function delete_for_attempts(array $attemptids): void {
        global $DB;
        foreach (array_chunk($attemptids, 500) as $chunk) {
            [$in, $params] = $DB->get_in_or_equal($chunk, SQL_PARAMS_NAMED);
            $DB->delete_records_select(
                self::STROKES,
                "paintingid IN (SELECT id FROM {" . self::TABLE . "} WHERE attemptid {$in})",
                $params
            );
            $DB->delete_records_select(self::TABLE, "attemptid {$in}", $params);
        }
    }
}
