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
 * Immutable result of evaluating a vrroom-graph/1 task graph against an event list.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\graph;

/**
 * Immutable result of evaluating a vrroom-graph/1 task graph against an event list.
 *
 * The shape returned by {@see self::to_array()} is identical to the value returned by the
 * client evaluator's evaluate() in vrroomruntime_builtin/graph.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class evaluation_result {
    /**
     * Constructor.
     *
     * @param string[] $eventstatus status of each input event, in input order
     *     (evaluator::STATUS_APPLIED, STATUS_IGNORED or STATUS_LOCKED)
     * @param array $objectives objective id => ['status' => string, 'earned' => float,
     *     'points' => float, 'required' => bool, 'hintsused' => int], in graph order; and 'before' => true for one that was
     *     done in a round that start_again ended (its earned is then the best of all rounds)
     * @param float $earnedpoints sum of earned points of completed objectives (rounded to 7 places)
     * @param float $maxpoints sum of points of all objectives (rounded to 7 places)
     * @param float $score attempt score 0..1 (rounded to 5 places)
     * @param int $requireddone number of required objectives completed
     * @param int $requiredtotal number of required objectives
     * @param bool $finished whether a finish action has run
     * @param bool $allrequiredcompleted whether there are required objectives and all are completed
     * @param string[] $hidden ids of hidden interactables, sorted ascending (byte order)
     * @param array[] $effects client effects ['event' => int, 'rule' => string, 'do' => string,
     *     'target' => string], in the order they were produced
     * @param array $houserules house rule id => ['strikes' => int (since the last reset), 'resets' => int,
     *     'cleared' => bool], in the order the events first named them
     * @param array $meters meter id => its value now, in graph order
     * @param string|null $failed why a fail_attempt ended the attempt, or null
     * @param bool $ended whether an end_attempt action ended the attempt as complete
     * @param array|null $shared with room meters in a live room (the evaluator's shared option): ['contributed' =>
     *     ids of the room meters this attempt contributed to while present, 'room' => room meter id => the room's value
     *     while a session is open]; null without the option
     * @param string[] $items ids of the items the student holds, sorted ascending (byte order; DESIGN-carry-and-show)
     * @param array|null $roles roles held at the end and the tasks not the student's (['held' => ids, 'notyours' => ids],
     *     sorted); null without roles
     * @param string|null $weather the weather the rules set last (clear, a weather or a season), null while none has:
     *     the activity's own weather holds
     * @param array $dark how dark the rules have made the rooms: scene id => 0 to 1 ('' for all of them)
     * @param array $people person id => the start point or zone a rule moved them to, in the order first moved
     * @param array $claims event index => ['verdict' => the event's status, 'reason' => why] of each role claim, for the
     *     server to store (not in to_array())
     * @param array|null $again once start_again ran: ['round' => which round it is, 'since' => index of its first event,
     *     'target' => the start point it began at]; null while none has
     * @param string[] $withdrawn ids of the optional tasks a rule has withdrawn, sorted ascending: out of maxpoints
     * @param array|null $shuffles the orders drawn and how far each is; null in a graph without shuffles
     * @param string[] $notdrawn ids of the tasks on cards not drawn this round, sorted ascending
     */
    public function __construct(
        /** @var string[] status of each input event, in input order */
        public readonly array $eventstatus,
        /** @var array objective id => status, earned, points, required, hintsused; graph order */
        public readonly array $objectives,
        /** @var float sum of earned points of completed objectives */
        public readonly float $earnedpoints,
        /** @var float sum of points of all objectives */
        public readonly float $maxpoints,
        /** @var float attempt score 0..1 */
        public readonly float $score,
        /** @var int number of required objectives completed */
        public readonly int $requireddone,
        /** @var int number of required objectives */
        public readonly int $requiredtotal,
        /** @var bool whether a finish action has run */
        public readonly bool $finished,
        /** @var bool whether all required objectives are completed (and there is at least one) */
        public readonly bool $allrequiredcompleted,
        /** @var string[] ids of hidden interactables, sorted */
        public readonly array $hidden,
        /** @var array[] client effects in production order */
        public readonly array $effects,
        /** @var array house rule id => strikes (since the last reset), resets, cleared; first named first */
        public readonly array $houserules = [],
        /** @var array meter id => value now, graph order */
        public readonly array $meters = [],
        /** @var string|null why a fail_attempt ended the attempt, or null */
        public readonly ?string $failed = null,
        /** @var bool whether an end_attempt action ended the attempt as complete */
        public readonly bool $ended = false,
        /** @var array|null contributed room meters and the room's values; null without the shared option */
        public readonly ?array $shared = null,
        /** @var string[] ids of the items the student holds, sorted ascending */
        public readonly array $items = [],
        /** @var array|null roles held at the end and the tasks not the student's (held, notyours, sorted); null without roles */
        public readonly ?array $roles = null,
        /** @var string|null the weather the rules set last, null while none has */
        public readonly ?string $weather = null,
        /** @var array scene id ('' for all rooms) => how dark the rules have made it, 0 to 1 */
        public readonly array $dark = [],
        /** @var array person id => the start point or zone a rule moved them to */
        public readonly array $people = [],
        /** @var array event index => ['verdict', 'reason'] of each role claim, for the server to store (not in to_array) */
        public readonly array $claims = [],
        /** @var array|null round, since and target of the last start_again; null while none ran */
        public readonly ?array $again = null,
        /** @var string[] ids of the optional tasks a rule has withdrawn, sorted ascending: out of maxpoints */
        public readonly array $withdrawn = [],
        /** @var array|null shuffle id => order, done, next, over (shuffles::states()); null in a graph without shuffles */
        public readonly ?array $shuffles = null,
        /** @var string[] ids of the tasks on cards not drawn this round, sorted ascending: out of the points */
        public readonly array $notdrawn = [],
    ) {
    }

    /**
     * The result as the plain array shape shared with the client evaluator (contract §4.4.1).
     *
     * @return array
     */
    public function to_array(): array {
        $array = [
            'eventstatus' => array_values($this->eventstatus),
            'objectives' => $this->objectives,
            'earnedpoints' => $this->earnedpoints,
            'maxpoints' => $this->maxpoints,
            'score' => $this->score,
            'requireddone' => $this->requireddone,
            'requiredtotal' => $this->requiredtotal,
            'finished' => $this->finished,
            'allrequiredcompleted' => $this->allrequiredcompleted,
            'hidden' => array_values($this->hidden),
            'effects' => array_values($this->effects),
            'houserules' => $this->houserules,
            'meters' => $this->meters,
            'failed' => $this->failed,
            'ended' => $this->ended,
            'items' => array_values($this->items),
        ];
        // Only with the shared option, so a result without it keeps today's shape exactly.
        if ($this->shared !== null) {
            $array['shared'] = $this->shared;
        }
        // Only when the graph has roles, likewise.
        if ($this->roles !== null) {
            $array['roles'] = $this->roles;
        }
        // Only once a rule has set the weather, so a result without one keeps today's shape exactly.
        if ($this->weather !== null) {
            $array['weather'] = $this->weather;
        }
        // Only once a rule has changed the light, likewise.
        if ($this->dark !== []) {
            $array['dark'] = $this->dark;
        }
        // Only once a rule has moved somebody, likewise.
        if ($this->people !== []) {
            $array['people'] = $this->people;
        }
        // Only once a rule has started the room again, likewise.
        if ($this->again !== null) {
            $array['again'] = $this->again;
        }
        // Only once a rule has withdrawn a task, likewise.
        if ($this->withdrawn !== []) {
            $array['withdrawn'] = array_values($this->withdrawn);
        }
        // Only in a graph with shuffles, likewise.
        if ($this->shuffles !== null) {
            $array['shuffles'] = $this->shuffles;
            $array['notdrawn'] = array_values($this->notdrawn);
        }
        return $array;
    }

    /**
     * Ids of the completed objectives, in graph order.
     *
     * @return string[]
     */
    public function completed_ids(): array {
        $ids = [];
        foreach ($this->objectives as $id => $objective) {
            if ($objective['status'] === evaluator::OBJECTIVE_COMPLETED) {
                $ids[] = (string) $id;
            }
        }
        return $ids;
    }

    /**
     * Ids of the objectives completed now or in a round that start_again ended, in graph order. One that only stands at a place
     * reached before (placed) was not done itself.
     *
     * @return string[]
     */
    public function done_ids(): array {
        return array_map('strval', array_keys(array_filter(
            $this->objectives,
            fn(array $objective): bool => $objective['status'] === evaluator::OBJECTIVE_COMPLETED
                || (!empty($objective['before']) && empty($objective['placed']))
        )));
    }
}
