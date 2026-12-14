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

namespace vrroomruntime_builtin\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\external\helper;
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\live\presence;

/**
 * The server's replay of the live room a learner's own attempt is in (DESIGN-shared-state, "Reload").
 *
 * A browser that drives a live room it started afresh (an empty room, or a reload) asks for this and carries on from it,
 * so the room it shows is the room the server grades. The answer is ready only once a server has witnessed the attempt
 * in a room recently (a presence row of the mesh's live_poll or a companion's receipt, at most READY seconds old): the
 * room's session is then the one the grading replay sees. The room is the one of the attempt's own last presence row,
 * never one the request names.
 *
 * @package    vrroomruntime_builtin
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class room_state extends external_api {
    /** @var int Seconds: a presence row this recent means this page is witnessed (INTERVAL, and some slack). */
    public const READY = presence::INTERVAL + 10;

    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'attemptid' => new external_value(PARAM_INT, 'The caller\'s own attempt'),
        ]);
    }

    /**
     * The room now, as the server replays it for the attempt.
     *
     * @param int $attemptid The caller's own attempt.
     * @return array
     */
    public static function execute(int $attemptid): array {
        global $DB, $USER;
        ['attemptid' => $attemptid] = self::validate_parameters(self::execute_parameters(), ['attemptid' => $attemptid]);
        $context = helper::context_for_attempt($attemptid);
        self::validate_context($context);
        require_capability('mod/vrroom:view', $context);
        [$attempt] = helper::require_own_attempt($attemptid, (int)$USER->id);

        $now = time();
        $notready = ['ready' => false, 'time' => $now, 'meters' => [], 'counts' => []];
        if ($attempt->state !== attempt_manager::STATE_INPROGRESS) {
            return $notready;
        }
        $last = $DB->get_field_sql(
            "SELECT MAX(timestamp)
               FROM {vrroom_events}
              WHERE attemptid = :attemptid AND verb = :verb AND objecttype = :type AND clientasserted = 0",
            ['attemptid' => (int)$attempt->id, 'verb' => presence::VERB, 'type' => 'activity']
        );
        if (!$last || (int)$last < $now - self::READY) {
            return $notready;
        }
        $graph = instance_manager::get_graph((int)$attempt->vrroomid, (int)$attempt->graphversion);
        $options = attempt_manager::evaluator_options($attempt, $graph);
        if (empty($options['shared'])) {
            return ['ready' => true] + $notready;
        }
        $evaluator = new evaluator($graph, $options);
        $evaluator->evaluate(event_store::get_events((int)$attempt->id));
        $room = $evaluator->room_state();
        $out = ['ready' => true, 'time' => $now, 'meters' => [], 'counts' => []];
        foreach ($room['meters'] ?? [] as $id => $meter) {
            $out['meters'][] = ['id' => (string)$id, 'value' => (float)$meter['value'], 'rate' => (float)$meter['rate']];
        }
        foreach ($room['counts'] ?? [] as $id => $count) {
            $out['counts'][] = ['id' => (string)$id, 'count' => (int)$count];
        }
        return $out;
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'ready' => new external_value(PARAM_BOOL, 'Whether a server has witnessed the attempt in a room recently'),
            'time' => new external_value(PARAM_INT, 'Server time the room is given at'),
            'meters' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_ALPHANUMEXT, 'Room meter id'),
                'value' => new external_value(PARAM_FLOAT, 'Its value'),
                'rate' => new external_value(PARAM_FLOAT, 'Its decay a second, before time pressure'),
            ]), 'The open session\'s room meters (none when no session is open)'),
            'counts' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_ALPHANUMEXT, 'Room collect task id'),
                'count' => new external_value(PARAM_INT, 'Its room count'),
            ]), 'The open session\'s room counts'),
        ]);
    }
}
