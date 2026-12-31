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

namespace mod_vrroom\external;

use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\instance_manager;

/**
 * Shared pieces of VR room's external functions.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class helper {
    /**
     * External structure of the §4.6 attempt state.
     *
     * @param int $required VALUE_REQUIRED or VALUE_OPTIONAL
     * @return external_single_structure
     */
    public static function attempt_state_structure(int $required = VALUE_REQUIRED): external_single_structure {
        return new external_single_structure([
            'attemptid' => new external_value(PARAM_INT, 'Attempt id'),
            'state' => new external_value(PARAM_ALPHA, 'Attempt state'),
            'graphversion' => new external_value(PARAM_INT, 'Graph version the attempt is evaluated with'),
            'eventcount' => new external_value(PARAM_INT, 'Number of events evaluated'),
            'score' => new external_value(PARAM_FLOAT, 'Score fraction 0..1'),
            'earnedpoints' => new external_value(PARAM_FLOAT, 'Points earned'),
            'maxpoints' => new external_value(PARAM_FLOAT, 'Points available'),
            'finished' => new external_value(PARAM_BOOL, 'Whether a finish rule fired'),
            'ended' => new external_value(
                PARAM_BOOL,
                'Whether an end_attempt rule ended the attempt as complete',
                VALUE_DEFAULT,
                false
            ),
            'allrequiredcompleted' => new external_value(PARAM_BOOL, 'Whether every required objective is completed'),
            'objectives' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_ALPHANUMEXT, 'Objective id'),
                    'status' => new external_value(PARAM_ALPHA, 'locked, available or completed'),
                    'earned' => new external_value(PARAM_FLOAT, 'Points earned'),
                    'points' => new external_value(PARAM_FLOAT, 'Points available'),
                    'required' => new external_value(PARAM_BOOL, 'Whether the objective is required'),
                    'hintsused' => new external_value(PARAM_INT, 'Number of hints requested for the objective'),
                    'before' => new external_value(
                        PARAM_BOOL,
                        'Whether it was completed before the room started again',
                        VALUE_OPTIONAL
                    ),
                ]),
                'Objectives in graph order'
            ),
            'hidden' => new external_multiple_structure(
                new external_value(PARAM_ALPHANUMEXT, 'Hidden scene item id'),
                'Hidden scene item ids'
            ),
            'items' => new external_multiple_structure(
                new external_value(PARAM_ALPHANUMEXT, 'Item id'),
                'Ids of the items the student holds (given by the room rules and not taken back), sorted',
                VALUE_DEFAULT,
                []
            ),
            'roles' => new external_single_structure([
                'held' => new external_multiple_structure(
                    new external_value(PARAM_ALPHANUMEXT, 'Role id'),
                    'Ids of the roles the student holds, sorted'
                ),
                'notyours' => new external_multiple_structure(
                    new external_value(PARAM_ALPHANUMEXT, 'Objective id'),
                    'Ids of the tasks of roles the student does not hold, sorted'
                ),
                'claimed' => new external_value(PARAM_ALPHANUMEXT, 'The role taken; empty before a claim', VALUE_OPTIONAL),
                'alone' => new external_value(PARAM_BOOL, 'Whether never in a live room (alone)', VALUE_OPTIONAL),
                'full' => new external_multiple_structure(
                    new external_single_structure([
                        'role' => new external_value(PARAM_ALPHANUMEXT, 'Role id'),
                        'names' => new external_multiple_structure(
                            new external_value(PARAM_TEXT, 'Full name of one who holds it'),
                            'Who holds it in the live room'
                        ),
                    ]),
                    'The roles full for the student in the live room now, with who holds them',
                    VALUE_DEFAULT,
                    []
                ),
            ], 'Roles (empty lists when the graph has none)', VALUE_OPTIONAL),
            'weather' => new external_value(
                PARAM_ALPHA,
                'The weather the room rules set last (clear, a weather or a season), derived by the server; absent while none has',
                VALUE_OPTIONAL
            ),
            'dark' => new external_multiple_structure(
                new external_single_structure([
                    'scene' => new external_value(PARAM_ALPHANUMEXT, 'Scene id; empty: every room'),
                    'level' => new external_value(PARAM_FLOAT, 'How dark, 0 to 1'),
                ]),
                'How dark the room rules made the rooms; absent while none has',
                VALUE_OPTIONAL
            ),
            'round' => new external_value(
                PARAM_INT,
                'Which time the room has started in this attempt; absent while no rule has started it again',
                VALUE_OPTIONAL
            ),
            'people' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_ALPHANUMEXT, 'Character id'),
                    'place' => new external_value(
                        PARAM_NOTAGS,
                        'The start point or zone they stand at, @visitor (they walk with the visitor) or @home (their own place)'
                    ),
                ]),
                'The people the room rules moved; absent while nobody was',
                VALUE_OPTIONAL
            ),
            'serverendings' => new external_multiple_structure(
                new external_single_structure([
                    'id' => new external_value(PARAM_ALPHANUMEXT, 'Object id: <character>-<ending or strategy>'),
                    'scene' => new external_value(PARAM_ALPHANUMEXT, 'Scene id'),
                    't' => new external_value(PARAM_FLOAT, 'Seconds into the attempt'),
                    'related' => new external_value(PARAM_ALPHANUMEXT, 'Of a strategy: the turn it was used on; else empty'),
                ]),
                'The conversation endings and strategies the server recorded itself, in order; absent where not re-read',
                VALUE_OPTIONAL
            ),
            'timedue' => new external_value(PARAM_INT, 'When the time of the attempt runs out; 0 = no limit'),
            'servertime' => new external_value(PARAM_INT, 'Server time when the state was built'),
        ], 'Attempt state', $required);
    }

    /**
     * Module context of an attempt (for validate_context before any ownership check).
     *
     * An attempt that is gone (a teacher deleted it, or the whole activity, while the student was in
     * the room) fails with errorattemptmissing, which tells the student what happened, instead of
     * the database error. An activity that was hidden or restricted meanwhile fails in the caller's
     * validate_context() with core's requireloginerror.
     *
     * @param int $attemptid
     * @return \context_module
     * @throws \moodle_exception errorattemptmissing
     */
    public static function context_for_attempt(int $attemptid): \context_module {
        global $DB;
        $vrroomid = $DB->get_field('vrroom_attempts', 'vrroomid', ['id' => $attemptid]);
        $cm = $vrroomid ? get_coursemodule_from_instance('vrroom', $vrroomid, 0, false, IGNORE_MISSING) : false;
        if (!$cm) {
            throw new \moodle_exception('errorattemptmissing', 'mod_vrroom');
        }
        return \context_module::instance($cm->id);
    }

    /**
     * Load an attempt of the user in any state, with the capability to attempt.
     *
     * An attempt in progress whose time ran out is finished first, so the row returned shows it
     * finished.
     *
     * @param int $attemptid
     * @param int $userid
     * @return array{0: \stdClass, 1: \stdClass, 2: \cm_info, 3: \context_module} [attempt, vrroom, cm, context]
     * @throws \moodle_exception errorattemptmissing, errornotyourattempt or a missing capability
     */
    public static function require_own_attempt(int $attemptid, int $userid): array {
        $attempt = attempt_manager::get_attempt($attemptid);
        if ((int)$attempt->userid !== $userid) {
            throw new \moodle_exception('errornotyourattempt', 'mod_vrroom');
        }
        [$vrroom, $cm, $context] = attempt_manager::load_activity($attempt);
        require_capability('mod/vrroom:attempt', $context, $userid);
        if (attempt_manager::close_if_overdue($attempt)) {
            $attempt = attempt_manager::get_attempt($attemptid);
        }
        return [$attempt, $vrroom, $cm, $context];
    }

    /**
     * Find the answer_question objective of a graph slot and its status after a server replay.
     *
     * Throws errorinvalidslot when the slot is not in the attempt's usage or has no objective, and errorattemptclosed when
     * the replay ends the attempt as failed.
     *
     * @param \stdClass $attempt attempt row (open)
     * @param int $slot graph slot
     * @return array{0: string, 1: array, 2: \mod_vrroom\local\graph\evaluation_result} [status, objective, result]
     * @throws \moodle_exception errorinvalidslot, errorattemptclosed
     */
    public static function question_status(\stdClass $attempt, int $slot): array {
        $slotmap = json_decode((string)$attempt->slotmap, true) ?: [];
        if ($slot < 1 || !array_key_exists((string)$slot, $slotmap)) {
            throw new \moodle_exception('errorinvalidslot', 'mod_vrroom');
        }
        $graph = instance_manager::get_graph((int)$attempt->vrroomid, (int)$attempt->graphversion);
        $objective = null;
        foreach ($graph['objectives'] ?? [] as $candidate) {
            if (($candidate['type'] ?? '') === 'answer_question' && (int)($candidate['slot'] ?? 0) === $slot) {
                $objective = $candidate;
                break;
            }
        }
        if ($objective === null) {
            throw new \moodle_exception('errorinvalidslot', 'mod_vrroom');
        }
        $result = attempt_manager::recompute($attempt);
        if ($attempt->state !== attempt_manager::STATE_INPROGRESS) {
            // A meter ran out meanwhile: the room failed the attempt just now.
            throw new \moodle_exception('errorattemptclosed', 'mod_vrroom');
        }
        $status = (string)($result->objectives[(string)$objective['id']]['status'] ?? 'locked');
        return [$status, $objective, $result];
    }
}
