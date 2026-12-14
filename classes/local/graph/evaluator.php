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
 * Server-side evaluator for vrroom-graph/1 task graphs.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\graph;

use mod_vrroom\local\scene\conditions;
use mod_vrroom\local\scene\room_characters;
use mod_vrroom\local\scene\room_houserules;

/**
 * Server-side evaluator for vrroom-graph/1 task graphs (contract §4.4.1, normative).
 *
 * Pure: no database, no globals. The client evaluator (vrroomruntime_builtin/graph, file
 * runtime/builtin/amd/src/graph.js) implements the same semantics step by step; the golden
 * fixtures in tests/fixtures/graph are run against both. Any change here must be made there too.
 *
 * Events are arrays {verb, type, id, scene, fraction}; see {@see self::event_from_record()}.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class evaluator {
    /** @var string Event matched an objective that is available or completed. */
    public const STATUS_APPLIED = 'applied';

    /** @var string Event matched no objective. */
    public const STATUS_IGNORED = 'ignored';

    /** @var string Event matched only locked objectives (rejected by trust rule 3). */
    public const STATUS_LOCKED = 'locked';

    /**
     * @var string A delivery (carried) that counts for nothing it matched: the piece was not taken since its last
     *     counted delivery into that zone, or came within min_interval of it. Stored, without effect.
     */
    public const STATUS_REFUSED = 'refused';

    /** @var float Seconds before the same piece's next delivery into the same zone counts, unless a trigger says. */
    public const DEFAULT_MIN_INTERVAL = 5.0;

    /** @var float A meter with max_rate rises at most max_rate times this many seconds at once (its bucket). */
    public const METER_WINDOW = 10.0;

    /** @var string Objective unlock conditions are not met yet. */
    public const OBJECTIVE_LOCKED = 'locked';

    /** @var string Objective can be worked on. */
    public const OBJECTIVE_AVAILABLE = 'available';

    /** @var string Objective is done. */
    public const OBJECTIVE_COMPLETED = 'completed';

    /** @var int Most rule triggers processed for one event; the rest are dropped. */
    public const TRIGGER_CAP = 100;

    /** @var array[] Normalised objectives, in graph order. */
    private array $objectives = [];

    /** @var array Objective id (string) => position in $objectives. */
    private array $index = [];

    /** @var array[] Normalised rules, in graph order. */
    private array $rules = [];

    /** @var string[] Initially hidden interactable ids. */
    private array $initialhidden = [];

    /** @var string[] Run state: status per objective position. */
    private array $status = [];

    /** @var float[] Run state: earned points per objective position. */
    private array $earned = [];

    /** @var array Run state: objective position => [target id => true] for collect objectives. */
    private array $collected = [];

    /** @var int[] Run state: objective position => next step index for sequence objectives. */
    private array $pointer = [];

    /** @var array Run state: objective position => [hint id => true] in request order. */
    private array $hintsused = [];

    /** @var float[] Run state: objective position => points taken off by requested hints. */
    private array $penalty = [];

    /** @var array Run state: hidden id => true. */
    private array $hidden = [];

    /** @var bool Run state: whether a finish action has run. */
    private bool $finished = false;

    /** @var bool Run state: whether an end_attempt action has run (the attempt ended as complete). */
    private bool $ended = false;

    /** @var array[] Run state: effects produced so far. */
    private array $effects = [];

    /** @var bool Run state: whether all_required_completed has been enqueued. */
    private bool $allreqfired = false;

    /** @var bool[] Run state: rule position => fired. */
    private array $fired = [];

    /** @var array[] Run state: pending triggers (FIFO). */
    private array $queue = [];

    /** @var string[] Run state: status per processed event. */
    private array $eventstatus = [];

    /** @var array Run state: house rule id => ['strikes' => int, 'resets' => int, 'cleared' => bool], first named first. */
    private array $houserules = [];

    /** @var array[] Normalised meters, in graph order: id => {start, min, max, decay, thresholds [{id, at, up}]}. */
    private array $meters = [];

    /** @var array Run state: meter id => ['value' => float, 'rate' => float (decay a second, before time pressure)]. */
    private array $meterstate = [];

    /** @var float Run state: the time the meters stand at (seconds into the attempt). */
    private float $clock = 0.0;

    /** @var string|null Run state: why a fail_attempt ended the attempt, or null. */
    private ?string $failed = null;

    /** @var array Run state: piece id => index of the event that last took it. */
    private array $tookat = [];

    /** @var array Run state: "scope|piece|zone" => ['i' => event index, 't' => ?float] of the last counted delivery. */
    private array $delivered = [];

    /** @var bool Run state: whether the event being processed is a delivery that something counted. */
    private bool $deliverycounted = false;

    /** @var bool Run state: whether the event being processed is a delivery that something refused. */
    private bool $deliveryrefused = false;

    /** @var string|null Run state: the piece of the carried_into trigger whose rule is running, or null. */
    private ?string $carriedpiece = null;

    /** @var float Option: how fast meters decay (the activity's time pressure, a student's own: 0 off, 0.5, 1). */
    private float $timepressure = 1.0;

    /** @var float|null Option: evaluate up to this time (seconds into the attempt) after the events; null: the last. */
    private ?float $now = null;

    /** @var bool Option: questions are retried until fully correct (activity question mode retry). */
    private bool $retry = false;

    /** @var float Option: share of an objective's points lost per wrong try in retry mode. */
    private float $retrypenalty = 0.0;

    /** @var array Option (room): clock time name => seconds into the attempt when it comes (time pressure applied), or null. */
    private array $times = [];

    /** @var array Option (room): "<charid>-<Ending>" => list of the start conditions that reach it (null: always holds). */
    private array $starts = [];

    /** @var array Option (room): house rule id => ['from' => conditions, 'until' => conditions]. */
    private array $roomrules = [];

    /** @var int[] Option (room): the course activities the student had completed (course module ids). */
    private array $activities = [];

    /** @var array Run state: clock time name => true once its time_reached has fired (a reset never undoes it). */
    private array $timesfired = [];

    /** @var array Run state: id => true for every object interacted with (endings and things) since the last reset. */
    private array $used = [];

    /**
     * Constructor.
     *
     * @param array $graph decoded, validated vrroom-graph/1 (assoc arrays). Pure: no DB, no globals.
     * @param array $options ['retry' => bool, 'retrypenalty' => float] from the activity's question mode
     *     (\mod_vrroom\local\questions\mode::evaluator_options()); none = one try per question. Also 'timepressure'
     *     (float 0..1: how fast meters decay; default 1) and 'now' (seconds into the attempt to evaluate up to). And
     *     'room' (room_options() of the activity's scenes, with 'activities' => the course module ids the student has
     *     completed): the room clock for time_reached and time conditions, dialogue starts by condition (an ending
     *     no start that held could reach is refused) and house rules' from; none (or []) = none of them.
     */
    public function __construct(array $graph, array $options = []) {
        $pressure = $options['timepressure'] ?? 1;
        $this->timepressure = is_numeric($pressure) ? max(0.0, min(1.0, (float)$pressure)) : 1.0;
        $now = $options['now'] ?? null;
        $this->now = is_int($now) || is_float($now) ? (float)$now : null;
        $room = is_array($options['room'] ?? null) ? $options['room'] : [];
        $this->times = conditions::clock_seconds(
            conditions::clean_clock($room['clock'] ?? null),
            (int)round($this->timepressure * 100)
        );
        $this->starts = is_array($room['starts'] ?? null) ? $room['starts'] : [];
        $this->roomrules = is_array($room['houserules'] ?? null) ? $room['houserules'] : [];
        $this->activities = array_values(array_filter(self::as_list($room['activities'] ?? []), 'is_int'));
        foreach (self::as_list($graph['meters'] ?? []) as $raw) {
            if (!is_array($raw) || !isset($raw['id']) || array_key_exists(self::str($raw['id']), $this->meters)) {
                continue;
            }
            $min = self::num($raw['min'] ?? 0, 0.0);
            $max = self::num($raw['max'] ?? 100, 100.0);
            $thresholds = [];
            foreach (self::as_list($raw['thresholds'] ?? []) as $t) {
                if (is_array($t) && isset($t['id'])) {
                    $thresholds[] = ['id' => self::str($t['id']), 'at' => self::num($t['at'] ?? 0, 0.0),
                        'up' => ($t['direction'] ?? '') === 'up'];
                }
            }
            $this->meters[self::str($raw['id'])] = ['min' => $min, 'max' => $max,
                'start' => max($min, min($max, self::num($raw['start'] ?? $min, $min))),
                'decay' => max(0.0, self::num($raw['decay'] ?? 0, 0.0)), 'thresholds' => $thresholds,
                'max_rate' => self::num($raw['max_rate'] ?? 0, 0.0) > 0 ? self::num($raw['max_rate'], 0.0) : null];
        }
        $this->retry = !empty($options['retry']);
        $penalty = $options['retrypenalty'] ?? 0;
        $this->retrypenalty = $this->retry && is_numeric($penalty) ? max(0.0, min(1.0, (float)$penalty)) : 0.0;
        $position = 0;
        foreach (self::as_list($graph['objectives'] ?? []) as $raw) {
            if (!is_array($raw) || !isset($raw['id'])) {
                continue;
            }
            $objective = self::normalise_objective($raw);
            if (array_key_exists($objective['id'], $this->index)) {
                continue;
            }
            $this->objectives[$position] = $objective;
            $this->index[$objective['id']] = $position;
            $position++;
        }
        foreach (self::as_list($graph['rules'] ?? []) as $raw) {
            if (!is_array($raw)) {
                continue;
            }
            $this->rules[] = [
                'id' => self::str($raw['id'] ?? ''),
                'on' => is_array($raw['on'] ?? null) ? $raw['on'] : [],
                'once' => !array_key_exists('once', $raw) || $raw['once'] !== false,
                'actions' => array_values(array_filter(self::as_list($raw['actions'] ?? []), 'is_array')),
            ];
        }
        foreach (self::as_list($graph['hidden'] ?? []) as $id) {
            $this->initialhidden[] = self::str($id);
        }
    }

    /**
     * Evaluate the graph against an ordered event list.
     *
     * @param array[] $events §4.4.1 events in order.
     * @return evaluation_result
     */
    public function evaluate(array $events): evaluation_result {
        $this->initialise();
        $i = 0;
        foreach ($events as $event) {
            $this->process($i, self::normalise_event((array) $event));
            $i++;
        }
        if ($this->now !== null) {
            $this->advance($this->now, $i);
        }
        return $this->build_result();
    }

    /**
     * Status the candidate event would get after $events (§4.4.1 Classify): the status evaluate() records for it.
     *
     * @param array[] $events §4.4.1 events already accepted, in order.
     * @param array $candidate the §4.4.1 event to classify.
     * @return string one of the STATUS_* constants
     */
    public function classify(array $events, array $candidate): string {
        $this->initialise();
        $i = 0;
        foreach ($events as $event) {
            $this->process($i, self::normalise_event((array) $event));
            $i++;
        }
        // Processed exactly as evaluate() would process it: a delivery's refusal depends on the run, not only on matches.
        $this->process($i, self::normalise_event($candidate));
        return $this->eventstatus[count($this->eventstatus) - 1];
    }

    /**
     * Convert a vrroom_events row into a §4.4.1 event (fraction from resultjson for 'answered'). Given the attempt's start,
     * the event carries t, seconds into the attempt by the server's clock (timecreated), for meters that run down.
     *
     * @param \stdClass $record vrroom_events row (verb, objecttype, sceneid, objectid, resultjson, timecreated)
     * @param int|null $timestart the attempt's timestart, or null for an event without t
     * @return array {verb, type, id, scene, fraction} and t when timestart is given
     */
    public static function event_from_record(\stdClass $record, ?int $timestart = null): array {
        $fraction = null;
        if (($record->verb ?? '') === 'answered' && isset($record->resultjson) && $record->resultjson !== '') {
            $result = json_decode((string) $record->resultjson, true);
            if (is_array($result) && isset($result['fraction']) && is_numeric($result['fraction'])) {
                $fraction = (float) $result['fraction'];
            }
        }
        $scene = $record->sceneid ?? null;
        return [
            'verb' => (string) ($record->verb ?? ''),
            'type' => (string) ($record->objecttype ?? ''),
            'id' => (string) ($record->objectid ?? ''),
            'scene' => ($scene === null || $scene === '') ? null : (string) $scene,
            'fraction' => $fraction,
        ] + ($timestart === null ? [] : ['t' => (float)max(0, (int)($record->timecreated ?? 0) - $timestart)])
            + (($record->relatedid ?? null) === null || $record->relatedid === '' ? [] : ['related' => (string)$record->relatedid]);
    }

    /**
     * What the evaluator needs of an activity's rooms (its option 'room'), or [] when none of them uses a room clock,
     * dialogue starts by condition or a house rule's from (an old room: evaluated exactly as before).
     *
     * - clock: the rooms' clocks together (a time two rooms name: the first room's), as conditions::clean_clock();
     * - starts: "<charid>-<Ending>" => the when of every start entry whose line leads to that ending (null for the last
     *   entry, which always holds), for each character whose start is a list; an ending no entry reaches has none;
     * - houserules: id => ['from' => conditions, 'until' => conditions] of every house rule.
     *
     * Pure: the caller adds 'activities' (activity_gates::completed()) when it knows the student.
     *
     * @param array $scenes the activity's scene documents
     * @return array ['clock' => ?array, 'starts' => array, 'houserules' => array], or []
     */
    public static function room_options(array $scenes): array {
        $clock = null;
        $starts = [];
        $rules = [];
        $used = false;
        foreach ($scenes as $scene) {
            if (!is_array($scene)) {
                continue;
            }
            $own = conditions::clean_clock($scene['clock'] ?? null);
            if ($own !== null) {
                $used = true;
                $clock = $clock ?? ['times' => [], 'deadlines' => []];
                foreach ($own['times'] as $name => $minutes) {
                    if (array_key_exists($name, $clock['times'])) {
                        continue;
                    }
                    $clock['times'][$name] = $minutes;
                    if (in_array($name, $own['deadlines'], true)) {
                        $clock['deadlines'][] = $name;
                    }
                }
            }
            foreach (room_characters::of($scene) as $character) {
                $start = $character['dialogue']['start'] ?? null;
                if (!is_array($start) || !$start || !isset($character['id'])) {
                    continue;
                }
                $used = true;
                $lines = is_array($character['dialogue']['lines'] ?? null) ? $character['dialogue']['lines'] : [];
                $prefix = self::str($character['id']) . '-';
                foreach (self::endings_from($lines, array_keys($lines)) as $end) {
                    $starts[$prefix . $end] = $starts[$prefix . $end] ?? [];
                }
                $start = array_values($start);
                $last = count($start) - 1;
                foreach ($start as $k => $entry) {
                    $line = is_array($entry) ? self::str($entry['line'] ?? '') : '';
                    $when = $k === $last ? null : (is_array($entry) ? ($entry['when'] ?? []) : []);
                    foreach (self::endings_from($lines, [$line]) as $end) {
                        $starts[$prefix . $end][] = $when;
                    }
                }
            }
            foreach (room_houserules::of($scene) as $rule) {
                $from = is_array($rule['from'] ?? null) ? array_values($rule['from']) : [];
                $used = $used || $from !== [];
                $rules[self::str($rule['id'])] = [
                    'from' => $from,
                    'until' => is_array($rule['until'] ?? null) ? array_values($rule['until']) : [],
                ];
            }
        }
        return $used ? ['clock' => $clock, 'starts' => $starts, 'houserules' => $rules] : [];
    }

    /**
     * The endings a dialogue reaches from some of its lines (through the replies' next lines).
     *
     * @param array $lines the dialogue's lines by id
     * @param array $from the line ids to start from
     * @return string[] the endings, each once
     */
    private static function endings_from(array $lines, array $from): array {
        $seen = [];
        $ends = [];
        $todo = array_map([self::class, 'str'], $from);
        while ($todo) {
            $id = array_pop($todo);
            if (isset($seen[$id]) || !is_array($lines[$id] ?? null)) {
                continue;
            }
            $seen[$id] = true;
            foreach (self::as_list($lines[$id]['replies'] ?? []) as $reply) {
                if (!is_array($reply)) {
                    continue;
                }
                if (is_string($reply['end'] ?? null) && $reply['end'] !== '') {
                    $ends[$reply['end']] = true;
                } else if (is_string($reply['next'] ?? null)) {
                    $todo[] = $reply['next'];
                }
            }
        }
        return array_map('strval', array_keys($ends));
    }

    /**
     * Round half-up to 7 decimal places (JS: Math.round(x * 1e7) / 1e7).
     *
     * @param float $value
     * @return float
     */
    public static function round7(float $value): float {
        return round($value, 7);
    }

    /**
     * Round half-up to 5 decimal places (JS: Math.round(x * 1e5) / 1e5).
     *
     * @param float $value
     * @return float
     */
    public static function round5(float $value): float {
        return round($value, 5);
    }

    /**
     * Normalise one event to {verb, type, id, scene, fraction} with string ids.
     *
     * @param array $event raw event
     * @return array
     */
    private static function normalise_event(array $event): array {
        $fraction = $event['fraction'] ?? null;
        $scene = $event['scene'] ?? null;
        $t = $event['t'] ?? null;
        return [
            'verb' => self::str($event['verb'] ?? ''),
            'type' => self::str($event['type'] ?? ''),
            'id' => self::str($event['id'] ?? ''),
            'scene' => ($scene === null) ? null : self::str($scene),
            'fraction' => (is_int($fraction) || is_float($fraction)) ? (float) $fraction : null,
            't' => (is_int($t) || is_float($t)) ? (float) $t : null,
            'related' => self::str($event['related'] ?? ''),
        ];
    }

    /**
     * Normalise one objective, applying the §4.4 defaults.
     *
     * @param array $raw objective from the graph
     * @return array
     */
    private static function normalise_objective(array $raw): array {
        $unlock = is_array($raw['unlock'] ?? null) ? $raw['unlock'] : [];
        $scoreatleast = $unlock['score_at_least'] ?? null;
        $points = $raw['points'] ?? 0;
        $hints = [];
        $penalties = [];
        foreach (self::as_list($raw['hints'] ?? []) as $hint) {
            if (!is_array($hint) || !array_key_exists('id', $hint)) {
                continue;
            }
            $hintid = self::str($hint['id']);
            if (array_key_exists($hintid, $penalties)) {
                continue;
            }
            $penalty = $hint['penalty'] ?? 0;
            $hints[] = $hintid;
            $penalties[$hintid] = (is_int($penalty) || is_float($penalty)) ? (float) $penalty : 0.0;
        }
        $passfraction = $raw['pass_fraction'] ?? null;
        return [
            'id' => self::str($raw['id']),
            'type' => self::str($raw['type'] ?? ''),
            'points' => (is_int($points) || is_float($points)) ? (float) $points : 0.0,
            'required' => ($raw['required'] ?? false) === true,
            'after' => array_map([self::class, 'str'], self::as_list($unlock['after'] ?? [])),
            'score_at_least' => (is_int($scoreatleast) || is_float($scoreatleast)) ? (float) $scoreatleast : null,
            'zone' => self::str($raw['zone'] ?? ''),
            'target' => self::str($raw['target'] ?? ''),
            'slot' => self::slot_string($raw['slot'] ?? null),
            'targets' => array_map([self::class, 'str'], self::as_list($raw['targets'] ?? [])),
            'count' => (is_int($raw['count'] ?? null) || is_float($raw['count'] ?? null)) ? (int) $raw['count'] : 0,
            'steps' => array_map([self::class, 'str'], self::as_list($raw['steps'] ?? [])),
            'hints' => $hints,
            'penalties' => $penalties,
            'pass_fraction' => (is_int($passfraction) || is_float($passfraction)) ? (float) $passfraction : null,
            'meter' => self::str($raw['meter'] ?? ''),
            'threshold' => self::str($raw['threshold'] ?? ''),
            'into' => self::str($raw['into'] ?? ''),
            'min_interval' => self::interval($raw['min_interval'] ?? null),
        ];
    }

    /**
     * Reset the run state and run the §4.4.1 initialisation.
     */
    private function initialise(): void {
        $this->status = [];
        $this->earned = [];
        $this->collected = [];
        $this->pointer = [];
        $this->hintsused = [];
        $this->penalty = [];
        foreach ($this->objectives as $pos => $objective) {
            $this->status[$pos] = self::OBJECTIVE_LOCKED;
            $this->earned[$pos] = 0.0;
            $this->collected[$pos] = [];
            $this->pointer[$pos] = 0;
            $this->hintsused[$pos] = [];
            $this->penalty[$pos] = 0.0;
        }
        $this->hidden = [];
        foreach ($this->initialhidden as $id) {
            $this->hidden[$id] = true;
        }
        $this->finished = false;
        $this->ended = false;
        $this->effects = [];
        $this->allreqfired = false;
        $this->fired = array_fill(0, count($this->rules), false);
        $this->queue = [];
        $this->eventstatus = [];
        $this->houserules = [];
        $this->clock = 0.0;
        $this->reset_meters();
        $this->failed = null;
        $this->tookat = [];
        $this->delivered = [];
        $this->used = [];
        $this->timesfired = [];

        $this->unlock_pass(false);
        $this->queue[] = ['on' => 'start'];
        $this->process_queue(-1);
    }

    /**
     * Whether the attempt has stopped in the replay: a fail_attempt failed it or an end_attempt ended it.
     *
     * @return bool
     */
    private function stopped(): bool {
        return $this->failed !== null || $this->ended;
    }

    /**
     * Process one event (§4.4.1 Process, steps 1-6).
     *
     * @param int $i event index
     * @param array $event normalised event
     */
    private function process(int $i, array $event): void {
        if ($event['t'] !== null) {
            $this->advance($event['t'], $i);
        }
        if ($this->stopped()) {
            // The attempt failed or ended: nothing after that counts.
            $this->eventstatus[] = self::STATUS_IGNORED;
            return;
        }
        if ($this->refused_ending($event)) {
            // A conversation ending no start that held then could lead to: stored, counted for nothing.
            $this->eventstatus[] = self::STATUS_REFUSED;
            return;
        }
        if ($event['verb'] === 'interacted' && $event['type'] === 'object') {
            $this->used[$event['id']] = true;
        }
        $matches = $this->matching($event);
        $status = $this->classify_matches($matches);
        $this->eventstatus[] = $status;
        if ($status === self::STATUS_LOCKED) {
            return;
        }
        if ($event['type'] === 'rule') {
            $this->house_rule($i, $event);
        }
        if ($event['verb'] === 'took' && $event['type'] === 'object') {
            // The piece taken (related), or the object itself when it is not one of a set.
            $this->tookat[$event['related'] !== '' ? $event['related'] : $event['id']] = $i;
        }
        $delivery = $event['verb'] === 'carried' && $event['type'] === 'zone' && $event['related'] !== '';
        $this->deliverycounted = false;
        $this->deliveryrefused = false;
        $this->queue = [];
        $this->queue[] = ['on' => 'event', 'event' => $event];
        if ($delivery) {
            $this->queue[] = ['on' => 'carried_into', 'piece' => $event['related'], 'zone' => $event['id'],
                't' => $event['t'], 'i' => $i];
        }

        if ($status === self::STATUS_APPLIED) {
            $hintevent = self::is_hint_event($event);
            foreach ($matches as $pos) {
                if ($this->status[$pos] !== self::OBJECTIVE_AVAILABLE) {
                    continue;
                }
                $objective = $this->objectives[$pos];
                if ($hintevent) {
                    // A hint only costs points; it never completes anything.
                    if (!array_key_exists($event['id'], $this->hintsused[$pos])) {
                        $this->hintsused[$pos][$event['id']] = true;
                        $this->penalty[$pos] = self::round7($this->penalty[$pos]
                            + ($objective['penalties'][$event['id']] ?? 0.0));
                    }
                    continue;
                }
                switch ($objective['type']) {
                    case 'visit_zone':
                    case 'interact':
                        $this->complete($pos, $objective['points']);
                        break;
                    case 'answer_question':
                        $fraction = $event['fraction'] ?? 0.0;
                        $fraction = max(0.0, min(1.0, $fraction));
                        // Retry mode needs a fully correct answer; otherwise the objective's own pass_fraction.
                        $threshold = $this->retry ? 1.0 : $objective['pass_fraction'];
                        if ($threshold !== null && $fraction < $threshold - 1e-9) {
                            // Not good enough: the objective stays available for another try, which in
                            // retry mode costs a share of its points.
                            if ($this->retrypenalty > 0) {
                                $this->penalty[$pos] = self::round7($this->penalty[$pos]
                                    + $objective['points'] * $this->retrypenalty);
                            }
                            break;
                        }
                        $this->complete($pos, self::round7($objective['points'] * $fraction));
                        break;
                    case 'collect':
                        if ($objective['into'] !== '') {
                            // Delivered into its zone: each counted delivery counts.
                            $interval = $objective['min_interval'] ?? self::DEFAULT_MIN_INTERVAL;
                            if (!$this->delivery_counts('o:' . $objective['id'], $event, $interval, $i)) {
                                break;
                            }
                            $this->collected[$pos]['#' . $i] = true;
                        } else {
                            $this->collected[$pos][$event['id']] = true;
                        }
                        if (count($this->collected[$pos]) >= $objective['count']) {
                            $this->complete($pos, $objective['points']);
                        }
                        break;
                }
            }
        }

        $this->unlock_pass(true);

        if (!$this->allreqfired && $this->all_required_completed()) {
            $this->allreqfired = true;
            $this->queue[] = ['on' => 'all_required_completed'];
        }

        $this->process_queue($i);
        if ($delivery && $this->deliveryrefused && !$this->deliverycounted) {
            $this->eventstatus[count($this->eventstatus) - 1] = self::STATUS_REFUSED;
        }
    }

    /**
     * Whether a delivery counts for one rule or task (its scope), and if so note it. It counts when the piece was
     * taken after its last counted delivery into that zone for that scope, and min_interval seconds have passed since
     * (by the events' times; without them, the taking alone). A delivery that does not count is refused.
     *
     * @param string $scope "r:<rule position>" or "o:<objective id>"
     * @param array $event the carried event (id: the zone, related: the piece, t)
     * @param float $interval min_interval in seconds
     * @param int $i the event's index
     * @return bool
     */
    private function delivery_counts(string $scope, array $event, float $interval, int $i): bool {
        $piece = $event['related'];
        $key = $scope . '|' . $piece . '|' . $event['id'];
        $took = $this->tookat[$piece] ?? null;
        $last = $this->delivered[$key] ?? null;
        $ok = $took !== null && ($last === null || ($took > $last['i']
            && ($event['t'] === null || $last['t'] === null || $event['t'] - $last['t'] >= $interval - 1e-9)));
        if ($ok) {
            $this->delivered[$key] = ['i' => $i, 't' => $event['t']];
            $this->deliverycounted = true;
        } else {
            $this->deliveryrefused = true;
        }
        return $ok;
    }

    /**
     * The group a piece belongs to: "wood" for "wood#3", the id itself otherwise.
     *
     * @param string $piece
     * @return string
     */
    private static function group_of(string $piece): string {
        $hash = strpos($piece, '#');
        return $hash === false ? $piece : substr($piece, 0, $hash);
    }

    /**
     * A min_interval as given, or null when it is missing or not a number from 0 up.
     *
     * @param mixed $value
     * @return float|null
     */
    private static function interval(mixed $value): ?float {
        return (is_int($value) || is_float($value)) && $value >= 0 ? (float)$value : null;
    }

    /**
     * A house rule's event: a strike (entered), cleared by someone in an enforcer's role (interacted), or the reset.
     *
     * @param int $i event index
     * @param array $event normalised event of type rule
     */
    private function house_rule(int $i, array $event): void {
        $id = $event['id'];
        if (!array_key_exists($id, $this->houserules)) {
            $this->houserules[$id] = ['strikes' => 0, 'resets' => 0, 'cleared' => false];
        }
        if ($event['verb'] === 'entered' && !$this->houserules[$id]['cleared']) {
            // Not a strike while the rule is not in force yet (its from: DESIGN-airport-round §4).
            if ($this->in_force($id, $event)) {
                $this->houserules[$id]['strikes']++;
            }
        } else if ($event['verb'] === 'interacted') {
            $this->houserules[$id]['cleared'] = true;
        } else if ($event['verb'] === 'reset') {
            $this->houserules[$id]['resets']++;
            $this->restart($i);
        }
    }

    /**
     * Whether a house rule is in force at an event: it has no from (or an empty one), or one of its from conditions
     * holds then.
     *
     * @param string $id the house rule
     * @param array $event the normalised event
     * @return bool
     */
    private function in_force(string $id, array $event): bool {
        $from = $this->roomrules[$id]['from'] ?? [];
        return !$from || conditions::any_holds($from, $this->facts($event['t'] ?? $this->clock));
    }

    /**
     * Whether an event is a conversation ending reached from no start entry whose condition held at its time
     * (DESIGN-airport-round §5). Only endings of dialogues whose start is a list are ever refused.
     *
     * @param array $event the normalised event
     * @return bool
     */
    private function refused_ending(array $event): bool {
        if ($event['verb'] !== 'interacted' || $event['type'] !== 'object' || !array_key_exists($event['id'], $this->starts)) {
            return false;
        }
        $facts = null;
        foreach ($this->starts[$event['id']] as $when) {
            if ($when === null) {
                return false;
            }
            $facts = $facts ?? $this->facts($event['t'] ?? $this->clock);
            if (conditions::holds($when, $facts)) {
                return false;
            }
        }
        return true;
    }

    /**
     * The facts conditions are held against now (conditions::holds()): what was used since the last reset, the
     * objectives completed, the activities completed, the house rules cleared (an enforcer let the student through,
     * or one of the rule's until conditions holds), the room clock's times and the moment.
     *
     * @param float $now seconds into the attempt
     * @return array
     */
    private function facts(float $now): array {
        $completed = [];
        foreach ($this->objectives as $pos => $objective) {
            if ($this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                $completed[] = $objective['id'];
            }
        }
        $facts = [
            'used' => array_map('strval', array_keys($this->used)),
            'objectives' => $completed,
            'activities' => $this->activities,
            'times' => $this->times,
            'now' => $now,
            'rules' => [],
        ];
        foreach ($this->roomrules as $id => $rule) {
            $id = (string)$id;
            if (!empty($this->houserules[$id]['cleared']) || conditions::any_holds($rule['until'] ?? [], $facts)) {
                $facts['rules'][] = $id;
            }
        }
        return $facts;
    }

    /**
     * A house rule's reset: the room starts again within the same attempt, as if just entered.
     *
     * Kept: questions already answered (an answer_question objective completed keeps its answer and mark, so a reset can
     * never be used to answer again for a better mark), hints already taken and what they cost, and a finish. Everything
     * else starts again: objectives, things collected, sequences, what is shown and hidden, rules that fired, and every
     * house rule's strikes and clearance.
     *
     * @param int $i index of the reset event
     */
    private function restart(int $i): void {
        foreach ($this->objectives as $pos => $objective) {
            if ($objective['type'] === 'answer_question' && $this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                continue;
            }
            $this->status[$pos] = self::OBJECTIVE_LOCKED;
            $this->earned[$pos] = 0.0;
            $this->collected[$pos] = [];
            $this->pointer[$pos] = 0;
        }
        $this->hidden = [];
        foreach ($this->initialhidden as $hiddenid) {
            $this->hidden[$hiddenid] = true;
        }
        $this->allreqfired = false;
        $this->fired = array_fill(0, count($this->rules), false);
        foreach ($this->houserules as $ruleid => $rule) {
            $this->houserules[$ruleid]['strikes'] = 0;
            $this->houserules[$ruleid]['cleared'] = false;
        }
        // Endings and things used count again only once reached again (the room clock's times are not undone).
        $this->used = [];
        $this->reset_meters();
        $this->queue = [];
        $this->unlock_pass(false);
        $this->queue[] = ['on' => 'start'];
        $this->process_queue($i);
    }

    /**
     * Positions of the objectives the event matches, in graph order (§4.4.1 Matching).
     *
     * @param array $event normalised event
     * @return int[]
     */
    private function matching(array $event): array {
        $matches = [];
        foreach ($this->objectives as $pos => $objective) {
            $match = false;
            switch ($objective['type']) {
                case 'visit_zone':
                    $match = ($event['verb'] === 'entered' || $event['verb'] === 'interacted')
                        && $event['type'] === 'zone' && $event['id'] === $objective['zone'];
                    break;
                case 'interact':
                    $match = $event['verb'] === 'interacted' && $event['type'] === 'object'
                        && $event['id'] === $objective['target'];
                    break;
                case 'answer_question':
                    $match = $event['verb'] === 'answered' && $event['type'] === 'question'
                        && $event['id'] === $objective['slot'];
                    break;
                case 'collect':
                    $match = $objective['into'] === ''
                        ? $event['verb'] === 'interacted' && $event['type'] === 'object'
                            && in_array($event['id'], $objective['targets'], true)
                        : $event['verb'] === 'carried' && $event['type'] === 'zone' && $event['id'] === $objective['into']
                            && $event['related'] !== '' && (in_array($event['related'], $objective['targets'], true)
                                || in_array(self::group_of($event['related']), $objective['targets'], true));
                    break;
            }
            if (!$match && $objective['type'] !== 'sequence' && self::is_hint_event($event)) {
                $match = in_array($event['id'], $objective['hints'], true);
            }
            if ($match) {
                $matches[] = $pos;
            }
        }
        return $matches;
    }

    /**
     * Whether an event is a hint request (verb requested, object type hint).
     *
     * @param array $event normalised event
     * @return bool
     */
    private static function is_hint_event(array $event): bool {
        return $event['verb'] === 'requested' && $event['type'] === 'hint';
    }

    /**
     * Classify a set of matching objectives against the current state (§4.4.1 Classify).
     *
     * @param int[] $matches objective positions
     * @return string STATUS_* constant
     */
    private function classify_matches(array $matches): string {
        if (!$matches) {
            return self::STATUS_IGNORED;
        }
        foreach ($matches as $pos) {
            if ($this->status[$pos] === self::OBJECTIVE_AVAILABLE || $this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                return self::STATUS_APPLIED;
            }
        }
        return self::STATUS_LOCKED;
    }

    /**
     * Complete an objective, then advance sequences that wait for it (depth-first).
     *
     * The points earned are the base points less the hint penalty, never below zero.
     *
     * @param int $pos objective position
     * @param float $base points earned before hint penalties
     */
    private function complete(int $pos, float $base): void {
        $this->status[$pos] = self::OBJECTIVE_COMPLETED;
        $this->earned[$pos] = max(0.0, self::round7($base - $this->penalty[$pos]));
        $id = $this->objectives[$pos]['id'];
        $this->queue[] = ['on' => 'objective_completed', 'objective' => $id];
        foreach ($this->objectives as $spos => $sequence) {
            if ($sequence['type'] !== 'sequence' || $this->status[$spos] !== self::OBJECTIVE_AVAILABLE) {
                continue;
            }
            $steps = $sequence['steps'];
            if (($steps[$this->pointer[$spos]] ?? null) !== $id) {
                continue;
            }
            $this->pointer[$spos]++;
            if ($this->pointer[$spos] === count($steps)) {
                $this->complete($spos, $sequence['points']);
            }
        }
    }

    /**
     * Sum of earned points of completed objectives, rounded to 7 places.
     *
     * @return float
     */
    private function earned_points(): float {
        $sum = 0.0;
        foreach ($this->objectives as $pos => $objective) {
            if ($this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                $sum += $this->earned[$pos];
            }
        }
        return self::round7($sum);
    }

    /**
     * Whether an objective's unlock conditions are met (§4.4.1 Conditions met).
     *
     * @param array $objective normalised objective
     * @param float $earnedpoints current earned points
     * @return bool
     */
    private function conditions_met(array $objective, float $earnedpoints): bool {
        foreach ($objective['after'] as $id) {
            if (!array_key_exists($id, $this->index) || $this->status[$this->index[$id]] !== self::OBJECTIVE_COMPLETED) {
                return false;
            }
        }
        return $objective['score_at_least'] === null || $earnedpoints >= $objective['score_at_least'];
    }

    /**
     * Unlock pass: make locked objectives with met conditions available until nothing changes.
     *
     * @param bool $triggers whether to enqueue objective_unlocked triggers
     */
    private function unlock_pass(bool $triggers): void {
        do {
            $changed = false;
            $earnedpoints = $this->earned_points();
            foreach ($this->objectives as $pos => $objective) {
                if ($this->status[$pos] !== self::OBJECTIVE_LOCKED || !$this->conditions_met($objective, $earnedpoints)) {
                    continue;
                }
                $this->status[$pos] = self::OBJECTIVE_AVAILABLE;
                $changed = true;
                if ($triggers) {
                    $this->queue[] = ['on' => 'objective_unlocked', 'objective' => $objective['id']];
                }
            }
        } while ($changed);
    }

    /**
     * Counts of required objectives: [done, total].
     *
     * @return int[]
     */
    private function required_counts(): array {
        $done = 0;
        $total = 0;
        foreach ($this->objectives as $pos => $objective) {
            if ($objective['required']) {
                $total++;
                if ($this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                    $done++;
                }
            }
        }
        return [$done, $total];
    }

    /**
     * Whether there is at least one required objective and all are completed.
     *
     * @return bool
     */
    private function all_required_completed(): bool {
        [$done, $total] = $this->required_counts();
        return $total > 0 && $done === $total;
    }

    /**
     * Process the trigger queue FIFO, at most TRIGGER_CAP triggers; the rest are dropped.
     *
     * @param int $i index of the event being processed (-1 during initialisation)
     */
    private function process_queue(int $i): void {
        $processed = 0;
        while ($this->queue && $processed < self::TRIGGER_CAP && !$this->stopped()) {
            $trigger = array_shift($this->queue);
            $processed++;
            foreach ($this->rules as $rpos => $rule) {
                if (!$this->trigger_matches($trigger, $rule['on'])) {
                    continue;
                }
                if ($rule['once'] && $this->fired[$rpos]) {
                    continue;
                }
                if ($trigger['on'] === 'carried_into') {
                    $interval = self::interval($rule['on']['min_interval'] ?? null) ?? self::DEFAULT_MIN_INTERVAL;
                    $event = ['id' => $trigger['zone'], 'related' => $trigger['piece'], 't' => $trigger['t']];
                    if (!$this->delivery_counts('r:' . $rpos, $event, $interval, $trigger['i'])) {
                        continue;
                    }
                }
                $this->fired[$rpos] = true;
                $this->carriedpiece = $trigger['on'] === 'carried_into' ? $trigger['piece'] : null;
                foreach ($rule['actions'] as $action) {
                    if (!$this->stopped()) {
                        $this->run_action($i, $rule['id'], $action);
                    }
                }
                $this->carriedpiece = null;
            }
        }
        $this->queue = [];
    }

    /**
     * Whether a trigger matches a rule's "on" definition.
     *
     * @param array $trigger queued trigger
     * @param array $on rule trigger definition
     * @return bool
     */
    private function trigger_matches(array $trigger, array $on): bool {
        $kind = $on['on'] ?? null;
        if ($kind !== $trigger['on']) {
            return false;
        }
        switch ($kind) {
            case 'event':
                foreach (['verb', 'type', 'id'] as $field) {
                    if (
                        array_key_exists($field, $on) && $on[$field] !== null
                            && self::str($on[$field]) !== $trigger['event'][$field]
                    ) {
                        return false;
                    }
                }
                return true;
            case 'objective_completed':
            case 'objective_unlocked':
                return self::str($on['objective'] ?? '') === $trigger['objective'];
            case 'meter':
                return self::str($on['meter'] ?? '') === $trigger['meter']
                    && self::str($on['threshold'] ?? '') === $trigger['threshold'];
            case 'carried_into':
                $object = self::str($on['object'] ?? '');
                return self::str($on['zone'] ?? '') === $trigger['zone']
                    && ($object === $trigger['piece'] || $object === self::group_of($trigger['piece']));
            case 'time_reached':
                return self::str($on['time'] ?? '') === $trigger['time'];
            case 'start':
            case 'all_required_completed':
                return true;
        }
        return false;
    }

    /**
     * Run one rule action.
     *
     * @param int $i event index
     * @param string $ruleid rule id
     * @param array $action action definition
     */
    private function run_action(int $i, string $ruleid, array $action): void {
        $do = self::str($action['do'] ?? '');
        switch ($do) {
            case 'show':
                unset($this->hidden[self::str($action['target'] ?? '')]);
                break;
            case 'hide':
                $this->hidden[self::str($action['target'] ?? '')] = true;
                break;
            case 'unlock':
                $id = self::str($action['objective'] ?? '');
                if (array_key_exists($id, $this->index) && $this->status[$this->index[$id]] === self::OBJECTIVE_LOCKED) {
                    $this->status[$this->index[$id]] = self::OBJECTIVE_AVAILABLE;
                    $this->queue[] = ['on' => 'objective_unlocked', 'objective' => $id];
                }
                break;
            case 'finish':
                $this->finished = true;
                break;
            case 'end_attempt':
                // Ended as complete: no later event, trigger, clock time or fail counts (a "missed" deadline after
                // boarding fails nothing).
                $this->ended = true;
                break;
            case 'teleport':
            case 'play_media':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['target'] ?? '')];
                break;
            case 'open_question':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::slot_string($action['slot'] ?? null)];
                break;
            case 'meter_add':
            case 'meter_set':
                $id = self::str($action['meter'] ?? '');
                if (array_key_exists($id, $this->meterstate)) {
                    $value = $do === 'meter_add'
                        ? $this->meterstate[$id]['value'] + self::num($action['amount'] ?? 0, 0.0)
                        : self::num($action['value'] ?? 0, 0.0);
                    $this->change_meter($id, $value);
                }
                break;
            case 'meter_decay':
                $id = self::str($action['meter'] ?? '');
                if (array_key_exists($id, $this->meterstate)) {
                    $this->meterstate[$id]['rate'] = max(0.0, self::num($action['rate'] ?? 0, 0.0));
                }
                break;
            case 'fail_attempt':
                $this->failed = self::str($action['reason'] ?? '');
                break;
            case 'remove_object':
                $object = self::str($action['object'] ?? '');
                $piece = $object === 'carried' ? $this->carriedpiece : $object;
                if ($piece !== null && $piece !== '') {
                    $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => $piece];
                }
                break;
            case 'scale':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'meter' => self::str($action['meter'] ?? ''),
                    'value' => array_key_exists('meter', $action) ? null : self::num($action['value'] ?? 1, 1.0)];
                break;
            case 'light':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'meter' => self::str($action['meter'] ?? ''),
                    'color' => strtolower(self::str($action['color'] ?? graph_validator::DEFAULT_LIGHT_COLOR))];
                break;
            case 'say':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['character'] ?? ''), 'text' => self::str($action['text'] ?? ''),
                    'from' => self::str($action['from'] ?? '')];
                break;
            case 'sound':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['media'] ?? ''), 'loop' => ($action['loop'] ?? false) === true];
                break;
        }
    }

    /**
     * Put every meter back at its start, decaying at its own rate.
     */
    private function reset_meters(): void {
        $this->meterstate = [];
        foreach ($this->meters as $id => $meter) {
            $this->meterstate[$id] = ['value' => $meter['start'], 'rate' => $meter['decay'],
                'bucket' => $meter['max_rate'] === null ? 0.0 : $meter['max_rate'] * self::METER_WINDOW, 'filled' => $this->clock];
        }
    }

    /**
     * Let time run to a moment: meters decay (time pressure applied), and each threshold passed on the way down fires
     * its trigger at the moment it is passed, in time order, so what a crossing does (a meter_decay, a fail) acts from
     * then on. Each room clock time that comes on the way fires its time_reached at its own second (once an attempt;
     * one already past fires now, in the order of the times). Never backwards; nothing after a fail.
     *
     * @param float $to Seconds into the attempt.
     * @param int $i Index of the event about to be processed (the number of events, after them).
     */
    private function advance(float $to, int $i): void {
        while (!$this->stopped()) {
            $time = $this->next_time($to);
            if ($time === null && $to <= $this->clock) {
                return;
            }
            $next = null;
            foreach ($this->meters as $id => $meter) {
                $rate = $this->meterstate[$id]['rate'] * $this->timepressure;
                $value = $this->meterstate[$id]['value'];
                if ($rate <= 0) {
                    continue;
                }
                foreach ($meter['thresholds'] as $threshold) {
                    if ($threshold['up'] || $threshold['at'] >= $value || $threshold['at'] < $meter['min']) {
                        continue;
                    }
                    $when = $this->clock + ($value - $threshold['at']) / $rate;
                    if ($when <= $to && ($next === null || $when < $next['when'] - 1e-9)) {
                        $next = ['when' => $when, 'meter' => $id, 'threshold' => $threshold];
                    }
                }
            }
            if ($time !== null && ($next === null || $time['when'] <= $next['when'] + 1e-9)) {
                $this->decay_meters($time['when'] - $this->clock);
                $this->clock = max($this->clock, $time['when']);
                $this->timesfired[$time['name']] = true;
                $this->queue = [];
                $this->queue[] = ['on' => 'time_reached', 'time' => $time['name']];
                $this->process_queue($i);
                continue;
            }
            $until = $next === null ? $to : $next['when'];
            $this->decay_meters($until - $this->clock);
            $this->clock = $until;
            if ($next === null) {
                return;
            }
            $this->meterstate[$next['meter']]['value'] = $next['threshold']['at'];
            $this->queue = [];
            $this->crossed($next['meter'], $next['threshold']['id']);
            $this->process_queue($i);
        }
    }

    /**
     * The earliest room clock time not fired yet that has come by a moment, or null: its name and when it fires (its own
     * second, or now when that is past).
     *
     * @param float $to Seconds into the attempt.
     * @return array|null ['name' => string, 'when' => float]
     */
    private function next_time(float $to): ?array {
        $first = null;
        foreach ($this->times as $name => $at) {
            if ($at === null || isset($this->timesfired[$name]) || $at > $to) {
                continue;
            }
            // Earliest first; equal times in name order (as graph.js).
            if ($first === null || $at < $first['at'] || ($at == $first['at'] && strcmp((string)$name, $first['name']) < 0)) {
                $first = ['name' => (string)$name, 'at' => (float)$at];
            }
        }
        return $first === null ? null : ['name' => $first['name'], 'when' => max($first['at'], $this->clock)];
    }

    /**
     * Every meter down by its decay over some seconds (time pressure applied), never below its minimum.
     *
     * @param float $seconds How long.
     */
    private function decay_meters(float $seconds): void {
        foreach ($this->meters as $id => $meter) {
            $rate = $this->meterstate[$id]['rate'] * $this->timepressure;
            if ($rate > 0 && $seconds > 0) {
                $this->meterstate[$id]['value'] = self::round7(max(
                    $meter['min'],
                    $this->meterstate[$id]['value'] - $rate * $seconds
                ));
            }
        }
    }

    /**
     * Set a meter (kept within its range); each threshold it passes, in the order passed, fires its trigger.
     *
     * @param string $id The meter.
     * @param float $value Its new value.
     */
    private function change_meter(string $id, float $value): void {
        $meter = $this->meters[$id];
        $old = $this->meterstate[$id]['value'];
        $new = self::round7(max($meter['min'], min($meter['max'], $value)));
        if ($new > $old && $meter['max_rate'] !== null) {
            // It rises no faster than max_rate: a bucket of max_rate x METER_WINDOW, refilled at max_rate a second.
            $state = &$this->meterstate[$id];
            $state['bucket'] = min(
                $meter['max_rate'] * self::METER_WINDOW,
                $state['bucket'] + $meter['max_rate'] * max(0.0, $this->clock - $state['filled'])
            );
            $state['filled'] = $this->clock;
            $rise = min($new - $old, $state['bucket']);
            $state['bucket'] = self::round7($state['bucket'] - $rise);
            $new = self::round7($old + $rise);
            unset($state);
        }
        $this->meterstate[$id]['value'] = $new;
        $passed = array_values(array_filter($meter['thresholds'], fn($t) => $t['up']
            ? $old < $t['at'] && $new >= $t['at'] : $old > $t['at'] && $new <= $t['at']));
        usort($passed, fn($a, $b) => $new >= $old ? $a['at'] <=> $b['at'] : $b['at'] <=> $a['at']);
        foreach ($passed as $threshold) {
            $this->crossed($id, $threshold['id']);
        }
    }

    /**
     * A meter passed a threshold: its trigger, and any meter_reached task waiting on it completes.
     *
     * @param string $meter The meter.
     * @param string $threshold The threshold.
     */
    private function crossed(string $meter, string $threshold): void {
        $this->queue[] = ['on' => 'meter', 'meter' => $meter, 'threshold' => $threshold];
        $done = false;
        foreach ($this->objectives as $pos => $objective) {
            if (
                $objective['type'] === 'meter_reached' && $objective['meter'] === $meter
                    && $objective['threshold'] === $threshold && $this->status[$pos] === self::OBJECTIVE_AVAILABLE
            ) {
                $this->complete($pos, $objective['points']);
                $done = true;
            }
        }
        if ($done) {
            $this->unlock_pass(true);
            if (!$this->allreqfired && $this->all_required_completed()) {
                $this->allreqfired = true;
                $this->queue[] = ['on' => 'all_required_completed'];
            }
        }
    }

    /**
     * Build the result from the current run state (§4.4.1 Outputs).
     *
     * @return evaluation_result
     */
    private function build_result(): evaluation_result {
        $objectives = [];
        $maxpoints = 0.0;
        foreach ($this->objectives as $pos => $objective) {
            $maxpoints += $objective['points'];
            $objectives[$objective['id']] = [
                'status' => $this->status[$pos],
                'earned' => $this->status[$pos] === self::OBJECTIVE_COMPLETED ? (float) $this->earned[$pos] : 0.0,
                'points' => $objective['points'],
                'required' => $objective['required'],
                'hintsused' => count($this->hintsused[$pos]),
            ];
        }
        $maxpoints = self::round7($maxpoints);
        $earnedpoints = $this->earned_points();
        [$done, $total] = $this->required_counts();
        if ($maxpoints > 0) {
            $score = self::round5($earnedpoints / $maxpoints);
        } else if ($total > 0) {
            $score = self::round5($done / $total);
        } else {
            $score = 0.0;
        }
        $hidden = array_map('strval', array_keys($this->hidden));
        sort($hidden, SORT_STRING);
        $meters = [];
        foreach ($this->meterstate as $id => $state) {
            $meters[(string)$id] = self::round7($state['value']);
        }

        return new evaluation_result(
            eventstatus: $this->eventstatus,
            objectives: $objectives,
            earnedpoints: $earnedpoints,
            maxpoints: $maxpoints,
            score: (float) $score,
            requireddone: $done,
            requiredtotal: $total,
            finished: $this->finished,
            allrequiredcompleted: $total > 0 && $done === $total,
            hidden: $hidden,
            effects: $this->effects,
            houserules: $this->houserules,
            meters: $meters,
            failed: $this->failed,
            ended: $this->ended,
        );
    }

    /**
     * Values of an array if it is one, else an empty list.
     *
     * @param mixed $value
     * @return array
     */
    private static function as_list(mixed $value): array {
        return is_array($value) ? array_values($value) : [];
    }

    /**
     * A JSON number as a float, else a default.
     *
     * @param mixed $value
     * @param float $default
     * @return float
     */
    private static function num(mixed $value, float $default): float {
        return (is_int($value) || is_float($value)) && is_finite((float)$value) ? (float)$value : $default;
    }

    /**
     * String form of a question slot number (truncated to an integer); '' when not a number.
     *
     * @param mixed $slot
     * @return string
     */
    private static function slot_string(mixed $slot): string {
        return (is_int($slot) || is_float($slot)) ? (string) (int) $slot : '';
    }

    /**
     * String form of a scalar id (null and non-scalars become '').
     *
     * @param mixed $value
     * @return string
     */
    private static function str(mixed $value): string {
        if (is_string($value)) {
            return $value;
        }
        if (is_int($value)) {
            return (string) $value;
        }
        if (is_float($value)) {
            return (string) $value;
        }
        return '';
    }
}
