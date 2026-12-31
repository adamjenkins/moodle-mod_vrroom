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
use mod_vrroom\local\scene\scene_conditions;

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

    /**
     * @var int Most steps the clock may take in one evaluation (a threshold passed as time runs is one, and so is every
     *     action its rules run); what the clock's rules leave in memory is bounded with it. One stretch, from an event to
     *     the next, takes at most MAX_STRETCH_STEPS of them (MAX_ABSENCE_STEPS when it is long), or a quarter of what is left,
     *     step by step; the rest of its repeats are made up for at once (look_for_repeat()). graph.js has the same number.
     */
    public const MAX_CLOCK_STEPS = 300000;

    /**
     * @var int Most of them a stretch of up to LONG_STRETCH seconds may take step by step (fewer when it is over a quarter of
     *     what is left): enough for a timer of one second to ring all the while somebody sits and listens.
     */
    public const MAX_STRETCH_STEPS = 30000;

    /** @var int Seconds: a longer stretch is an absence. */
    public const LONG_STRETCH = 7200;

    /** @var int Most steps an absence may take, so that a visit every day for months leaves enough for the visits. */
    public const MAX_ABSENCE_STEPS = 1000;

    /** @var int Thresholds passed after that share in which a stretch's repeat is looked for, before it settles. */
    public const MAX_LOOKS = 300;

    /** @var float What two meter values may differ by and still be the same (values are kept to 7 decimals). */
    private const SAME_VALUE = 2e-7;

    /** @var float The smallest repeat, in seconds, and what two repeats may differ by and still be the same. */
    private const SAME_TIME = 1e-6;

    /**
     * @var float How long (s) after the student's last event a meter that waits for them (away) still runs: a page that died
     *     without a word, or a device asleep, is somebody away.
     */
    public const AWAY_AFTER = 900.0;

    /** @var string[] What the rules hear while its task is still locked, with rules_while_locked. */
    public const HEARD_LOCKED = ['interacted', 'entered', 'took', 'carried'];

    /** @var array[] Normalised objectives, in graph order. */
    private array $objectives = [];

    /** @var array Objective id (string) => position in $objectives. */
    private array $index = [];

    /** @var array[] Normalised rules, in graph order. */
    private array $rules = [];

    /** @var bool Whether some rule has a when: a condition that must hold at its trigger. */
    private bool $haswhen = false;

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

    /** @var array Run state: id => true of the tasks a rule has withdrawn (hide with withdraw). */
    private array $withdrawn = [];

    /** @var bool Whether rules hear a touch, a visit or a delivery whose task is still locked (rules_while_locked). */
    private bool $ruleswhilelocked = false;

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

    /** @var array[] Run state: the effects of this stretch's clock, each kept once (share_effects()). */
    private array $clockeffects = [];

    /** @var int Run state: steps the clock has taken (MAX_CLOCK_STEPS). */
    private int $clocksteps = 0;

    /** @var int Run state: the steps at which this stretch has had its share. */
    private int $allowance = 0;

    /** @var int Run state: thresholds looked at for a repeat in this stretch. */
    private int $looks = 0;

    /** @var array[] Run state: what was found at each of them since the last skip: key, t, state, values, buckets, low, high. */
    private array $sightings = [];

    /** @var array[] Run state: value key => [lowest, highest] since the last sighting. */
    private array $ranges = [];

    /** @var bool Run state: whether this stretch has settled: the meters the clock's rules keep going stand still. */
    private bool $settled = false;

    /** @var array Run state: value key => true for each meter the clock's rules changed since this stretch had its share. */
    private array $keptgoing = [];

    /** @var bool Run state: whether the rules running are those of a threshold passed as time ran. */
    private bool $byclock = false;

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

    /** @var array Whose goal a zone is: zone id => [thing or piece => true] (carried_into rules, collect tasks with into). */
    private array $goals = [];

    /** @var array Run state: "scope|piece|zone" => ['i' => event index, 't' => ?float] a thing last laid wrong there. */
    private array $laidwrong = [];

    /** @var string|null Run state: the piece of the carried_into or laid_wrong trigger whose rule is running, or null. */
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

    /** @var array<string, bool> What some rule shows, hides, gives or takes after a delay ("see:<id>", "have:<item>"). */
    private array $delayed = [];

    /** @var array<string, string> Run state: people a rule moved => the start point or zone they stand at. */
    private array $people = [];

    /** @var array<string, true> Run state: replies that counted, as "<id>\n<line>", since the last reset. */
    private array $countedon = [];

    /** @var array Run state: item id => true for every item the student holds (given and not taken back since the last
     *     reset; DESIGN-carry-and-show §1). */
    private array $items = [];

    /** @var string|null the weather the rules have set (clear, a weather or a season), null while none has */
    private ?string $weather = null;

    /** @var array<string, float> How dark the rules have made the rooms: scene id => 0 to 1; '' for all of them. */
    private array $dark = [];

    /** @var array<string, true> Items shown (an accepted showed) since the last reset: a show reply's way needs one. */
    private array $shown = [];

    /** @var array<string, true> The questions answered at least once, by slot: a talk goes on from one only then. */
    private array $answered = [];

    /**
     * @var array|null Option (shared, DESIGN-shared-state §5 "The rules engine's contract"), normalised: meters (ids of
     *     the graph's room meters), objectives, present [[from, to]], sessions [['from', 'to', 'starts']], others (events
     *     with by, sorted by t), pressure [[from, p]] and breaks (every second something changes, sorted); null when the
     *     option is absent, empty or names no meter of the graph: today's behaviour exactly.
     */
    private ?array $shared = null;

    /** @var array Option (shared): room meter id => true. */
    private array $roomids = [];

    /** @var array Run state (shared): room meter id => ['value', 'rate', 'bucket', 'filled'] while a session is open. */
    private array $roomstate = [];

    /** @var int|null Run state (shared): the open session (index into sessions), or null. */
    private ?int $session = null;

    /** @var bool Run state (shared): whether the attempt is present in an open session (room meters read the room). */
    private bool $active = false;

    /** @var float Run state (shared): the room's time pressure now. */
    private float $roompressure = 1.0;

    /** @var array Run state (shared): room meter id => true once the attempt contributed to it while present. */
    private array $contributed = [];

    /** @var array Run state (shared): objective position => true for a room meter_reached crossed before a contribution. */
    private array $pending = [];

    /** @var bool Run state (shared): whether the actions running are the attempt's own event's (for credit). */
    private bool $owncontext = false;

    /** @var int Run state (shared): the next of the others' events to process. */
    private int $otherpos = 0;

    /** @var int Run state (shared): sequence number of the others' events processed so far. */
    private int $otherseq = 0;

    /** @var array Run state (shared): by => [piece => sequence number of the event that last took it]. */
    private array $othertook = [];

    /** @var array Run state (shared): "by|rule|piece|zone" => ['i' => sequence number, 't' => ?float] of the last delivery. */
    private array $otherdelivered = [];

    /** @var array Run state (shared): "by|rule position" => true once that rule fired for that other attempt. */
    private array $otherfired = [];

    /** @var array|null The graph's roles, role id => max (0: any number); null when the graph has none (stage 3). */
    private ?array $roles = null;

    /** @var string Who holds the roles when never in a live room: 'all' (every role) or 'one' (the one taken). */
    private string $rolesalone = 'all';

    /** @var bool Whether the run is alone: no shared option, or never witnessed in a live room (decided once). */
    private bool $alone = true;

    /** @var string|null Run state (roles): the role the student took last (an accepted claim), or null. */
    private ?string $claimed = null;

    /** @var array This attempt's applied claims, [t, role id] in order (stage 3): its role when others claimed. */
    private array $claimhistory = [];

    /** @var array Event index => ['verdict' => status, 'reason' => ''|unknown|held|contributed|full] of each role claim. */
    private array $claims = [];

    /** @var string Why the last claim_role() decided as it did ('' when applied). */
    private string $claimreason = '';

    /** @var bool Run state (roles): whether the student contributed to a task with roles (then the role is fixed). */
    private bool $rolecontributed = false;

    /** @var array Option (shared): objective position => true for each room collect task (collect into a zone). */
    private array $roomtasks = [];

    /** @var int[] Run state (shared): room collect position => the room's count while a session is open. */
    private array $roomcount = [];

    /** @var int[] Run state (shared): room collect position => the attempt's own count (from the room's when it left). */
    private array $owncount = [];

    /** @var array Together definitions (stage 4): key ('o:<pos>' a task, 'r:<rule pos>' a trigger) => definition. */
    private array $together = [];

    /** @var array Run state: together key => [[who ('' this attempt, else the other's by), t], ...] in its window. */
    private array $togetherlog = [];

    /** @var array Run state: together key => the second up to which its events were spent by a firing. */
    private array $togetherspent = [];

    /** @var array Things too heavy for one (stage 4, physics.needs): carryable id => people needed (2-4). */
    private array $heavy = [];

    /** @var array Run state: heavy piece => [who ('' this attempt, else by) => true] who took it since its last carry. */
    private array $heavyhands = [];

    /** @var string|null Run state: the heavy piece carried by the last event, its hands cleared before the next. */
    private ?string $heavyclear = null;

    /** @var bool The student "Can do group tasks alone" (the teacher's override, stage 4): they count as enough. */
    private bool $groupalone = false;

    /** @var array Run state (shared): room collect position => true once the attempt contributed to it while present. */
    private array $contributedtask = [];

    /** @var int Run state: how often the room has started, the first time included (a reset or start_again adds one). */
    private int $round = 1;

    /** @var array Run state: objective position => the most it earned in a round that start_again ended; done in one. */
    private array $banked = [];

    /** @var bool[] Run state: positions of the tasks whose place in an order earned what is banked, not they themselves. */
    private array $placed = [];

    /** @var shuffles What comes in a random order. */
    private readonly shuffles $cards;

    /** @var bool Whether the graph has shuffles. */
    private readonly bool $hasshuffles;

    /** @var array|null Run state: the start_again asked for in this moment (rule, target, keep), until the moment is over. */
    private ?array $again = null;

    /** @var array|null Run state: the last start_again: since (the first event after it) and target; null while none ran. */
    private ?array $startedagain = null;

    /** @var int Run state: the index the attempt's next own event has now. */
    private int $nextown = 0;

    /** @var int The highest round a rule's condition asks for, and one more; 0 when none does. */
    private int $roundcap = 0;

    /** @var bool Whether some meter waits while the student is away. */
    private bool $waiting = false;

    /** @var bool Run state: the student has left the page, and nothing of theirs came since. */
    private bool $gone = false;

    /** @var bool Run state: nothing has come from the student for AWAY_AFTER seconds. */
    private bool $quiet = false;

    /** @var float Run state: the second of the student's last event. */
    private float $lastown = 0.0;

    /**
     * Constructor.
     *
     * @param array $graph decoded, validated vrroom-graph/1 (assoc arrays). Pure: no DB, no globals.
     * @param array $options ['retry' => bool, 'retrypenalty' => float] from the activity's question mode
     *     (\mod_vrroom\local\questions\mode::evaluator_options()); none = one try per question. Also 'timepressure'
     *     (float 0..1: how fast meters decay; default 1) and 'now' (seconds into the attempt to evaluate up to). And
     *     'room' (room_options() of the activity's scenes, with 'activities' => the course module ids the student has
     *     completed): the room clock for time_reached and time conditions, dialogue starts by condition (an ending
     *     no start that held could reach is refused) and house rules' from; none (or []) = none of them. And 'shared'
     *     (room_timeline::shared_option(): room meters in a live room, DESIGN-shared-state §5); none (or [], or one
     *     naming no meter of the graph) = every meter is the student's own, as before. And 'seeds' (['own', 'shared'],
     *     attempt_manager::seeds_option()): what the orders of the graph's shuffles are worked out from.
     */
    public function __construct(array $graph, array $options = []) {
        $this->groupalone = !empty($options['groupalone']);
        $shuffles = shuffles::of($graph);
        $this->hasshuffles = $shuffles !== [];
        $this->cards = new shuffles($shuffles, is_array($options['seeds'] ?? null) ? $options['seeds'] : []);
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
        foreach (is_array($room['heavy'] ?? null) ? $room['heavy'] : [] as $thing => $needs) {
            if (is_int($needs) && $needs > 1) {
                $this->heavy[(string)$thing] = $needs;
            }
        }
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
                'max_rate' => self::num($raw['max_rate'] ?? 0, 0.0) > 0 ? self::num($raw['max_rate'], 0.0) : null,
                'waits' => ($raw['away'] ?? null) === 'wait' && !in_array($raw['scope'] ?? null, ['room', 'shared'], true)];
            $this->waiting = $this->waiting || $this->meters[self::str($raw['id'])]['waits'];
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
            if ($objective['type'] === 'together') {
                $this->together['o:' . $position] = self::together_def($raw);
            }
            $position++;
        }
        foreach (self::as_list($graph['rules'] ?? []) as $raw) {
            if (!is_array($raw)) {
                continue;
            }
            $on = is_array($raw['on'] ?? null) ? $raw['on'] : [];
            if (($on['on'] ?? null) === 'together') {
                // Its firing is this rule's own (trigger_matches() by key).
                $on['_key'] = 'r:' . count($this->rules);
                $this->together[$on['_key']] = self::together_def($on);
            }
            if (($on['on'] ?? null) === 'carried_into') {
                $this->goals[self::str($on['zone'] ?? '')][self::str($on['object'] ?? '')] = true;
            }
            $when = isset($raw['when']) ? conditions::of_rule($raw['when']) : null;
            $this->haswhen = $this->haswhen || $when !== null;
            foreach ($when === null ? [] : self::rounds_of($when) as $round) {
                $this->roundcap = max($this->roundcap, $round + 1);
            }
            $this->rules[] = [
                'id' => self::str($raw['id'] ?? ''),
                'on' => $on,
                'when' => $when,
                // A rule on every card reached runs at each of them, unless it says once.
                'once' => ($on['on'] ?? null) === 'card_done' && !array_key_exists('once', $raw)
                    ? isset($on['card']) || isset($on['place'])
                    : !array_key_exists('once', $raw) || $raw['once'] !== false,
                'actions' => array_values(array_filter(self::as_list($raw['actions'] ?? []), 'is_array')),
            ];
        }
        foreach ($this->objectives as $objective) {
            if ($objective['type'] === 'collect' && $objective['into'] !== '') {
                foreach ($objective['targets'] as $target) {
                    $this->goals[$objective['into']][$target] = true;
                }
            }
        }
        $actions = array_merge(...array_column($this->rules, 'actions'));
        if ($this->hasshuffles) {
            $actions = array_merge([], ...array_map(fn(array $action): array => shuffles::variants($action, $shuffles), $actions));
        }
        foreach ($actions as $action) {
            $waits = self::num($action['delay'] ?? 0, 0.0) > 0 || self::str($action['after'] ?? '') !== '';
            if ($waits && self::changed_by($action) !== '') {
                $this->delayed[self::changed_by($action)] = true;
            }
        }
        $this->ruleswhilelocked = ($graph['rules_while_locked'] ?? false) === true;
        foreach (self::as_list($graph['hidden'] ?? []) as $id) {
            $this->initialhidden[] = self::str($id);
        }
        $roles = [];
        foreach (self::as_list($graph['roles'] ?? []) as $role) {
            $rid = is_array($role) ? self::str($role['id'] ?? '') : '';
            if ($rid !== '' && !array_key_exists($rid, $roles)) {
                // Max defaults to 1; 0 means any number.
                $max = $role['max'] ?? 1;
                $roles[$rid] = is_int($max) && $max >= 0 ? $max : 1;
            }
        }
        $this->roles = $roles ? $roles : null;
        $this->rolesalone = ($graph['roles_alone'] ?? 'all') === 'one' ? 'one' : 'all';
        $this->shared = self::normalise_shared(
            $options['shared'] ?? null,
            $this->meters,
            $this->objectives,
            $this->roles !== null || $this->together !== [] || $this->heavy !== []
        );
        // Alone or not is decided once for the run: no shared option, or never present in a live room.
        $this->alone = $this->shared === null || $this->shared['present'] === [];
        foreach ($this->shared['meters'] ?? [] as $id) {
            $this->roomids[$id] = true;
        }
        foreach ($this->shared['objectives'] ?? [] as $id) {
            $this->roomtasks[$this->index[$id]] = true;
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
        if ($this->shared !== null) {
            $i = $this->replay_shared($events, $this->now);
            if ($this->now !== null) {
                $this->advance($this->now, $i);
            }
            return $this->build_result();
        }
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
     * The room as the last evaluate() left it (DESIGN-shared-state, "Reload"): the open session's room meters and room
     * counts at the end of the run, or null when no session is open then (or the run had no shared option).
     *
     * @return array|null ['meters' => [id => ['value' => float, 'rate' => float (a second, before time pressure)]],
     *     'counts' => [task id => int]]
     */
    public function room_state(): ?array {
        if ($this->shared === null || $this->session === null) {
            return null;
        }
        $meters = [];
        foreach ($this->roomstate as $id => $state) {
            $meters[(string)$id] = ['value' => self::round7($state['value']), 'rate' => self::round7($state['rate'])];
        }
        $counts = [];
        foreach (array_keys($this->roomtasks) as $pos) {
            if (isset($this->roomcount[$pos])) {
                $counts[$this->objectives[$pos]['id']] = (int)$this->roomcount[$pos];
            }
        }
        return ['meters' => $meters, 'counts' => $counts];
    }

    /**
     * The index of the first event of the round the attempt is in, by a start_again (a house rule's reset is an event itself).
     *
     * @param array[] $events §4.4.1 events in order
     * @param float|null $t the second to look at; null: that of the last event
     * @return int
     */
    public function round_start(array $events, ?float $t = null): int {
        if (!array_filter($this->rules, [graph_validator::class, 'restarts'])) {
            return 0;
        }
        $now = $this->now;
        $this->now = $t;
        $result = $this->evaluate($events);
        $this->now = $now;
        return $result->again['since'] ?? 0;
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
        if ($this->shared !== null) {
            $events[] = $candidate;
            $this->replay_shared(array_values($events), null);
            return $this->eventstatus[count($this->eventstatus) - 1];
        }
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
     * Whether a talk's ending is reached now by a way that asks questions, all of them answered (dialogue_paths()). Such a talk
     * keeps to the script, though a brain runs the person otherwise.
     *
     * @param array $events the attempt's events so far
     * @param string $ending "<character id>-<ending>"
     * @return bool
     */
    public function reached_by_questions(array $events, string $ending): bool {
        $ways = array_filter($this->starts[$ending] ?? [], fn($way) => is_array($way)
            && array_filter($way['all'] ?? [$way], fn($condition) => is_array($condition) && isset($condition['answered'])));
        if (!$ways) {
            return false;
        }
        $this->evaluate($events);
        return conditions::any_holds($ways, $this->facts($this->clock));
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
        $verdict = [];
        if (($record->verb ?? '') === 'took_role' && isset($record->resultjson) && $record->resultjson !== '') {
            // The server's verdict on a role claim, stored when it was made (event_store::store_claim_verdicts()).
            $result = json_decode((string)$record->resultjson, true);
            if (is_array($result) && is_string($result['verdict'] ?? null)) {
                $verdict = ['verdict' => $result['verdict']];
            }
        }
        return $verdict + [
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
     * - starts: "<charid>-<Ending>" => the conditions of every way to that ending (dialogue_paths(): the start entry's when
     *   and the when or show of each reply on the way; null for a way with none, which always holds), for each character
     *   whose start is a list or one of whose replies has a when or a show; an ending no way reaches has none;
     * - houserules: id => ['from' => conditions, 'until' => conditions] of every house rule;
     * - heavy (only when some thing has one): carryable id => physics.needs (2-4), the people it takes to carry it.
     *
     * Pure: the caller adds 'activities' (activity_gates::completed()) when it knows the student.
     *
     * @param array $scenes the activity's scene documents
     * @param array|null $graph the task graph, when the caller has it: a rule with a when needs the clock and the activities
     * @return array ['clock' => ?array, 'starts' => array, 'houserules' => array], or []
     */
    public static function room_options(array $scenes, ?array $graph = null): array {
        $heavy = [];
        $clock = null;
        $starts = [];
        $rules = [];
        $used = graph_validator::rule_conditions($graph ?? []) !== [];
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
                if (!isset($character['id']) || !is_array($character['dialogue'] ?? null)) {
                    continue;
                }
                $paths = self::dialogue_paths($character['dialogue']);
                if ($paths === null) {
                    continue;
                }
                $used = true;
                $prefix = self::str($character['id']) . '-';
                foreach ($paths['endings'] as $end => $conditions) {
                    $starts[$prefix . $end] = $conditions;
                }
            }
            foreach (array_merge(self::as_list($scene['props'] ?? []), self::as_list($scene['interactables'] ?? [])) as $thing) {
                $needs = is_array($thing) && is_array($thing['physics'] ?? null) ? ($thing['physics']['needs'] ?? null) : null;
                if (isset($thing['id']) && is_int($needs) && $needs > 1 && !isset($heavy[self::str($thing['id'])])) {
                    $heavy[self::str($thing['id'])] = $needs;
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
        if (!$used && $heavy === []) {
            return [];
        }
        return ['clock' => $clock, 'starts' => $starts, 'houserules' => $rules] + ($heavy ? ['heavy' => $heavy] : []);
    }

    /** @var int Most distinct ways (sets of conditions) to one line or ending of a dialogue (scene_validator refuses more). */
    public const MAX_PATHS = 32;

    /**
     * The ways a dialogue that uses conditions reaches each of its endings (DESIGN-carry-and-show §3).
     *
     * A way is the set of conditions met on it: its start entry's when (none for a start line, or for the last entry of a
     * start list) and each reply's when and show ({"shown": item}: shown since the last reset, a server-only fact, as a
     * rule on the showed may take the item back first) on the way. An ending is reached when the conditions of
     * one of its ways all hold. A way whose conditions include those of another way to the same line is left out (it can
     * only hold when the other does). At most MAX_PATHS ways to a line or an ending are kept; overflow says whether any
     * were dropped.
     *
     * @param array $dialogue the character's dialogue {start, lines}
     * @return array|null ['endings' => ending => list of conditions or null (a way with none), 'overflow' => bool], or
     *     null for a dialogue that uses no conditions (a start line, no question, and no reply with a when or a show)
     */
    public static function dialogue_paths(array $dialogue): ?array {
        $lines = is_array($dialogue['lines'] ?? null) ? $dialogue['lines'] : [];
        $start = $dialogue['start'] ?? null;
        $conditional = is_array($start) && $start !== [];
        foreach ($lines as $line) {
            foreach (is_array($line) ? self::as_list($line['replies'] ?? []) : [] as $reply) {
                if (
                    is_array($reply) && (isset($line['asks']) || array_key_exists('when', $reply)
                        || array_key_exists('show', $reply))
                ) {
                    $conditional = true;
                }
            }
        }
        if (!$conditional) {
            return null;
        }
        $endings = [];
        foreach (self::endings_from($lines, array_keys($lines)) as $end) {
            $endings[$end] = [];
        }
        // Each way: condition key (its JSON) => condition.
        $todo = [];
        if (is_string($start)) {
            $todo[] = [$start, []];
        } else if (is_array($start)) {
            $start = array_values($start);
            $last = count($start) - 1;
            foreach ($start as $k => $entry) {
                $way = [];
                if ($k !== $last && is_array($entry) && is_array($entry['when'] ?? null)) {
                    $way[json_encode($entry['when'])] = $entry['when'];
                }
                $todo[] = [is_array($entry) ? self::str($entry['line'] ?? '') : '', $way];
            }
        }
        $overflow = false;
        $reach = [];
        $ends = [];
        $add = function (array &$sets, array $way) use (&$overflow): bool {
            foreach ($sets as $other) {
                if (!array_diff_key($other, $way)) {
                    // A way with fewer or the same conditions is there already.
                    return false;
                }
            }
            foreach ($sets as $k => $other) {
                if (!array_diff_key($way, $other)) {
                    unset($sets[$k]);
                }
            }
            if (count($sets) >= self::MAX_PATHS) {
                $overflow = true;
                return false;
            }
            $sets[] = $way;
            return true;
        };
        while ($todo) {
            [$id, $way] = array_shift($todo);
            if (!is_array($lines[$id] ?? null)) {
                continue;
            }
            $reach[$id] = $reach[$id] ?? [];
            if (!$add($reach[$id], $way)) {
                continue;
            }
            if (isset($lines[$id]['asks'])) {
                // Both ways on need an answer; which one it was changes the marks, not what may be reached.
                $answered = ['answered' => self::slot_string($lines[$id]['asks'])];
                $way[json_encode($answered)] = $answered;
            }
            foreach (self::as_list($lines[$id]['replies'] ?? []) as $reply) {
                if (!is_array($reply)) {
                    continue;
                }
                $next = $way;
                if (is_array($reply['when'] ?? null)) {
                    $next[json_encode($reply['when'])] = $reply['when'];
                }
                if (is_string($reply['show'] ?? null)) {
                    // Shown, not held: a rule on "showed" may take the item back before the ending is recorded, and
                    // a showed is only accepted while the item is held (process()), so having shown it is the test.
                    $shown = ['shown' => $reply['show']];
                    $next[json_encode($shown)] = $shown;
                }
                if (is_string($reply['end'] ?? null) && $reply['end'] !== '') {
                    $ends[$reply['end']] = $ends[$reply['end']] ?? [];
                    $add($ends[$reply['end']], $next);
                } else if (is_string($reply['next'] ?? null)) {
                    $todo[] = [$reply['next'], $next];
                }
            }
        }
        foreach ($ends as $end => $ways) {
            $endings[(string)$end] = array_values(array_map(function (array $way) {
                ksort($way, SORT_STRING);
                $list = array_values($way);
                return match (count($list)) {
                    0 => null,
                    1 => $list[0],
                    default => ['all' => $list],
                };
            }, $ways));
        }
        return ['endings' => $endings, 'overflow' => $overflow];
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
            'scope' => ($raw['scope'] ?? null) === 'room' ? 'room' : 'personal',
            'credit' => ($raw['credit'] ?? null) === 'present' ? 'present' : 'contributed',
            'roles' => array_values(array_filter(
                array_map([self::class, 'str'], self::as_list($raw['roles'] ?? [])),
                fn($id) => $id !== ''
            )),
        ];
    }

    /**
     * Reset the run state and run the §4.4.1 initialisation.
     */
    private function initialise(): void {
        $this->heavyhands = [];
        $this->heavyclear = null;
        $this->togetherlog = [];
        $this->togetherspent = [];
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
        $this->withdrawn = [];
        $this->finished = false;
        $this->ended = false;
        $this->effects = [];
        $this->allreqfired = false;
        $this->fired = array_fill(0, count($this->rules), false);
        $this->queue = [];
        $this->eventstatus = [];
        $this->houserules = [];
        $this->clock = 0.0;
        $this->clocksteps = 0;
        $this->byclock = false;
        $this->begin_stretch();
        $this->reset_meters();
        $this->failed = null;
        $this->tookat = [];
        $this->delivered = [];
        $this->laidwrong = [];
        $this->used = [];
        $this->people = [];
        $this->countedon = [];
        $this->items = [];
        $this->weather = null;
        $this->dark = [];
        $this->shown = [];
        $this->timesfired = [];
        $this->claimed = null;
        $this->rolecontributed = false;
        $this->round = 1;
        $this->banked = [];
        $this->placed = [];
        $this->cards->reset();
        $this->again = null;
        $this->startedagain = null;
        $this->nextown = 0;
        $this->gone = false;
        $this->quiet = false;
        $this->lastown = 0.0;
        if ($this->shared !== null) {
            $this->owncount = array_fill_keys(array_keys($this->roomtasks), 0);
            $this->reset_shared();
        }

        $this->draw_cards();
        $this->unlock_pass(false);
        $this->queue[] = ['on' => 'start'];
        $this->process_queue(-1);
        if ($this->shared !== null) {
            // Present from the start: the room meters take the room's values now (a join at second 0).
            $this->queue = [];
            $this->sync_room();
            $this->process_queue(-1);
        }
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
        $this->heavy_after_carry();
        if ($event['verb'] === 'present') {
            // A witness's presence row (\mod_vrroom\local\live\presence): read by the room timeline, never a trigger.
            $this->eventstatus[] = self::STATUS_IGNORED;
            return;
        }
        if ($event['t'] !== null) {
            $this->advance($event['t'], $i);
        }
        $this->nextown = $i + 1;
        if ($this->waiting) {
            $this->seen_student($event);
        }
        // Room meter actions from here on are this attempt's own (credit, DESIGN-shared-state §5).
        $this->owncontext = $this->shared !== null;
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
        if ($event['verb'] === 'interacted' && $event['type'] === 'object' && $event['related'] !== '') {
            // A reply that counts (counted.php): once on each line.
            $key = $event['id'] . "\n" . $event['related'];
            if (isset($this->countedon[$key])) {
                $this->eventstatus[] = self::STATUS_IGNORED;
                return;
            }
            $this->countedon[$key] = true;
        }
        if ($this->roles !== null && $event['verb'] === 'took_role' && $event['type'] === 'role') {
            // A role claim (stage 3): applied, ignored (the role already claimed) or refused; then the usual queue.
            $this->eventstatus[] = $this->claim_role((string)$event['id'], $event['t'] ?? $this->clock);
            $this->claims[count($this->eventstatus) - 1] = ['verdict' => end($this->eventstatus), 'reason' => $this->claimreason];
            $this->queue = [];
            $this->queue[] = ['on' => 'event', 'event' => $event];
            $this->unlock_pass(true);
            if (!$this->allreqfired && $this->all_required_completed()) {
                $this->allreqfired = true;
                $this->queue[] = ['on' => 'all_required_completed'];
            }
            $this->process_queue($i);
            return;
        }
        if ($event['verb'] === 'showed' && $event['type'] === 'item' && !isset($this->items[$event['id']])) {
            // An item shown that the student does not hold (DESIGN-carry-and-show §3): stored, counted for nothing.
            $this->eventstatus[] = self::STATUS_REFUSED;
            return;
        }
        if ($event['verb'] === 'showed' && $event['type'] === 'item') {
            $this->shown[(string)$event['id']] = true;
        }
        if ($event['verb'] === 'interacted' && $event['type'] === 'object') {
            $this->used[$event['id']] = true;
        }
        if ($event['verb'] === 'answered' && $event['type'] === 'question') {
            $this->answered[(string)$event['id']] = true;
        }
        $matches = $this->matching($event);
        $status = $this->classify_matches($matches);
        if ($status === self::STATUS_LOCKED && $this->ruleswhilelocked && in_array($event['verb'], self::HEARD_LOCKED, true)) {
            // The rules hear it; as far as the tasks go it is ignored, not refused.
            $status = self::STATUS_IGNORED;
        }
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
            $this->heavy_took('', $event);
        }
        $this->heavy_carried($event);
        $delivery = $event['verb'] === 'carried' && $event['type'] === 'zone' && $event['related'] !== '';
        $this->deliverycounted = false;
        $this->deliveryrefused = false;
        $this->queue = [];
        $this->queue[] = ['on' => 'event', 'event' => $event];
        if ($delivery) {
            $this->queue[] = ['on' => 'carried_into', 'piece' => $event['related'], 'zone' => $event['id'],
                't' => $event['t'], 'i' => $i];
            if ($this->is_wrong_goal($event['related'], $event['id'])) {
                $this->queue[] = ['on' => 'laid_wrong'] + end($this->queue);
            }
        }
        // Together tasks and triggers (stage 4): this attempt's own part.
        $this->together_seen('', $event);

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
                            $this->role_contribution($pos);
                            if ($this->shared !== null && isset($this->roomtasks[$pos])) {
                                // A room collect: the delivery counts for the room while present, else for the own count.
                                $this->own_room_delivery($pos);
                                break;
                            }
                        } else {
                            $this->collected[$pos][$event['id']] = true;
                            $this->role_contribution($pos);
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
            && ($event['t'] === null || $last['t'] === null || $event['t'] - $last['t'] >= $interval - 1e-9)))
            && $this->heavy_enough('', $piece);
        if ($ok) {
            $this->delivered[$key] = ['i' => $i, 't' => $event['t']];
            $this->deliverycounted = true;
        } else {
            $this->deliveryrefused = true;
        }
        return $ok;
    }

    /**
     * Whether a zone is the wrong goal for a piece: it is the goal of other things, and the piece has one elsewhere. A
     * piece without a goal, and a zone that is nobody's, are never wrong.
     *
     * @param string $piece
     * @param string $zone
     * @return bool
     */
    private function is_wrong_goal(string $piece, string $zone): bool {
        $owns = fn(array $things): bool => isset($things[$piece]) || isset($things[self::group_of($piece)]);
        return isset($this->goals[$zone]) && !$owns($this->goals[$zone])
            && count(array_filter($this->goals, $owns)) > 0;
    }

    /**
     * Whether a laid_wrong rule's thing and zone, where it names them, are the ones of a thing laid wrong.
     *
     * @param array $on the rule's trigger
     * @param array $trigger the queued trigger (piece, zone)
     * @return bool
     */
    private static function names_wrong(array $on, array $trigger): bool {
        return (!isset($on['zone']) || self::str($on['zone']) === $trigger['zone'])
            && (!isset($on['object'])
                || in_array(self::str($on['object']), [$trigger['piece'], self::group_of($trigger['piece'])], true));
    }

    /**
     * Whether a thing laid wrong fires a laid_wrong rule: paced as a delivery is (taken since it last fired it there, and
     * min_interval seconds since), but kept apart from the deliveries: it neither counts nor refuses one.
     *
     * @param int $rpos the rule's position
     * @param array $on the rule's trigger
     * @param array $trigger the queued trigger (piece, zone, t, i)
     * @return bool
     */
    private function laid_wrong_again(int $rpos, array $on, array $trigger): bool {
        $interval = self::interval($on['min_interval'] ?? null) ?? self::DEFAULT_MIN_INTERVAL;
        $key = $rpos . '|' . $trigger['piece'] . '|' . $trigger['zone'];
        $took = $this->tookat[$trigger['piece']] ?? null;
        $last = $this->laidwrong[$key] ?? null;
        $ok = $took !== null && ($last === null || ($took > $last['i']
            && ($trigger['t'] === null || $last['t'] === null || $trigger['t'] - $last['t'] >= $interval - 1e-9)))
            && $this->heavy_enough('', $trigger['piece']);
        if ($ok) {
            $this->laidwrong[$key] = ['i' => $trigger['i'], 't' => $trigger['t']];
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
            $this->restart();
            $this->process_queue($i);
        }
    }

    /**
     * Whether the student is there, by an event of theirs: they left with a terminated and are back with anything else. What the
     * server itself notes says nothing of that.
     *
     * @param array $event normalised event
     */
    private function seen_student(array $event): void {
        if (in_array($event['verb'], ['completed', 'passed', 'failed'], true)) {
            return;
        }
        $this->gone = $event['verb'] === 'terminated' && $event['type'] === 'activity';
        $this->quiet = false;
        $this->lastown = max($this->lastown, $event['t'] ?? $this->clock);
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
            'items' => array_map('strval', array_keys($this->items)),
            'shown' => array_map('strval', array_keys($this->shown)),
            'answered' => array_map('strval', array_keys($this->answered)),
            'round' => $this->round,
            'shuffles' => $this->hasshuffles ? $this->cards->states() : [],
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
     * The facts a rule's when is held against at a trigger: those of the browser's evaluator too, so that both run the
     * same rules. House rules and what only the server knows (shown, answered) are no part of them.
     *
     * @param array $trigger the trigger
     * @return array
     */
    private function rule_facts(array $trigger): array {
        $completed = [];
        foreach ($this->objectives as $pos => $objective) {
            if ($this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                $completed[] = $objective['id'];
            }
        }
        return [
            'used' => array_map('strval', array_keys($this->used)),
            'objectives' => $completed,
            'activities' => $this->activities,
            'items' => array_map('strval', array_keys($this->items)),
            'times' => $this->times,
            'now' => $this->clock,
            'round' => $this->round,
            'shuffles' => $trigger['states'] ?? ($this->hasshuffles ? $this->cards->states() : []),
        ];
    }

    /**
     * The rounds a condition asks for.
     *
     * @param array $condition a condition
     * @return int[]
     */
    private static function rounds_of(array $condition): array {
        $rounds = [];
        scene_conditions::map_tree($condition, function (array $atom) use (&$rounds): array {
            if (is_int($atom['round'] ?? null)) {
                $rounds[] = $atom['round'];
            }
            return $atom;
        });
        return $rounds;
    }

    /**
     * Whether a condition asks for nothing but the room clock.
     *
     * @param array $condition a condition
     * @return bool
     */
    public static function only_times(array $condition): bool {
        $only = true;
        scene_conditions::map_tree($condition, function (array $atom) use (&$only): array {
            $only = $only && array_key_exists('time', $atom);
            return $atom;
        });
        return $only;
    }

    /**
     * The start_again asked for in the moment that is over now: said to the page, then done.
     *
     * @param int $i index of the event being processed
     */
    private function start_again(int $i): void {
        ['rule' => $rule, 'target' => $target, 'keep' => $keep] = $this->again;
        $this->again = null;
        $this->effects[] = ['event' => $i, 'rule' => $rule, 'do' => 'start_again', 'target' => $target];
        $this->startedagain = ['since' => $this->nextown, 'target' => $target];
        $this->restart($keep);
        foreach ($this->meterstate as $id => $state) {
            $this->note_value('m' . $id, (float)$state['value'], true);
        }
    }

    /**
     * Whether a list of what start_again keeps has an id.
     *
     * @param mixed $list 'all', a list of ids, or nothing
     * @param string $id
     * @return bool
     */
    private static function keeps(mixed $list, string $id): bool {
        return $list === 'all' || (is_array($list) && in_array($id, array_map([self::class, 'str'], $list), true));
    }

    /**
     * Whether a task is the live room's while the attempt is in it: its count or its meter is everybody's.
     *
     * @param int $pos objective position
     * @return bool
     */
    private function is_rooms_task(int $pos): bool {
        return $this->shared !== null && $this->active
            && (isset($this->roomtasks[$pos]) || isset($this->roomids[$this->objectives[$pos]['meter']]));
    }

    /**
     * How many of the steps a sequence had behind it are still done, from its first on.
     *
     * @param int $pos position of the sequence
     * @return int
     */
    private function steps_kept(int $pos): int {
        $steps = $this->objectives[$pos]['steps'];
        $kept = 0;
        while (
            $kept < $this->pointer[$pos] && $this->status[$this->index[$steps[$kept]]] === self::OBJECTIVE_COMPLETED
        ) {
            $kept++;
        }
        return $kept;
    }

    /**
     * A sequence goes on after those of its first steps that are still done, for they do not come again; one with all of them
     * still done is done itself.
     */
    private function keep_steps(): void {
        foreach ($this->objectives as $pos => $objective) {
            if ($objective['type'] !== 'sequence' || $this->status[$pos] === self::OBJECTIVE_COMPLETED) {
                continue;
            }
            $this->pointer[$pos] = $this->steps_kept($pos);
            if ($this->pointer[$pos] > 0 && $this->pointer[$pos] === count($objective['steps'])) {
                $this->status[$pos] = self::OBJECTIVE_COMPLETED;
                $this->earned[$pos] = $this->banked[$pos] ?? 0.0;
            }
        }
    }

    /**
     * The room starts again within the same attempt, as if just entered: a house rule's reset, or a start_again action. What the
     * start does waits in the queue afterwards.
     *
     * Kept: questions already answered (an answer_question objective completed keeps its answer and mark, so a reset can
     * never be used to answer again for a better mark), hints already taken and what they cost, and a finish. Everything
     * else starts again: objectives, things collected, sequences, what is shown and hidden, rules that fired, and every
     * house rule's strikes and clearance.
     *
     * A start_again also keeps what its author lists, and the marks of every task done: the best of all rounds counts, once.
     *
     * @param array|null $keep what a start_again keeps: 'items' and 'tasks', each 'all' or ids; null for a house rule's reset
     */
    private function restart(?array $keep = null): void {
        foreach ($this->objectives as $pos => $objective) {
            $done = $this->status[$pos] === self::OBJECTIVE_COMPLETED;
            $pooled = $this->cards->is_pooled($objective['id']);
            if ($pooled && $done && ($keep !== null || $objective['type'] === 'answer_question')) {
                $this->cards->bank($objective['id'], (float)$this->earned[$pos]);
            }
            if ($objective['type'] === 'answer_question' && $done) {
                continue;
            }
            if ($keep !== null) {
                if (($done && self::keeps($keep['tasks'] ?? null, $objective['id'])) || $this->is_rooms_task($pos)) {
                    continue;
                }
                if ($done && !$pooled) {
                    $this->banked[$pos] = max($this->banked[$pos] ?? 0.0, $this->earned[$pos]);
                }
            }
            $this->status[$pos] = self::OBJECTIVE_LOCKED;
            $this->earned[$pos] = 0.0;
            $this->collected[$pos] = [];
            if ($keep === null) {
                $this->pointer[$pos] = 0;
            }
            if (isset($this->owncount[$pos])) {
                $this->owncount[$pos] = 0;
            }
        }
        if ($keep !== null) {
            $this->keep_steps();
            // What was carried is back in its place: it counts as delivered once it is taken again.
            $this->tookat = [];
            $this->delivered = [];
            $this->laidwrong = [];
        }
        $this->round++;
        $this->hidden = [];
        foreach ($this->initialhidden as $hiddenid) {
            $this->hidden[$hiddenid] = true;
        }
        $this->withdrawn = [];
        $this->allreqfired = false;
        $this->fired = array_fill(0, count($this->rules), false);
        foreach ($this->houserules as $ruleid => $rule) {
            $this->houserules[$ruleid]['strikes'] = 0;
            $this->houserules[$ruleid]['cleared'] = false;
        }
        // Endings and things used count again only once reached again (the room clock's times are not undone).
        $this->used = [];
        $this->people = [];
        $this->countedon = [];
        // Items too: the room starts again as just entered, and a start rule gives its items again.
        $this->items = array_filter(
            $this->items,
            fn($id): bool => $keep !== null && self::keeps($keep['items'] ?? null, (string)$id),
            ARRAY_FILTER_USE_KEY
        );
        $this->shown = [];
        // The weather goes back to the activity's own, as just entered.
        $this->weather = null;
        $this->dark = [];
        $this->reset_meters();
        $this->queue = [];
        $this->draw_cards();
        $this->unlock_pass(false);
        $this->queue[] = ['on' => 'start'];
    }

    /**
     * Draw the round's orders. Where not every card is drawn, the places keep the marks of the rounds before: what the third
     * checkpoint earned stays, though another one is the third now.
     */
    private function draw_cards(): void {
        if (!$this->hasshuffles) {
            return;
        }
        $this->cards->draw($this->round, fn(string $id): bool => isset($this->index[$id])
            && $this->status[$this->index[$id]] === self::OBJECTIVE_COMPLETED);
        foreach ($this->objectives as $pos => $objective) {
            if ($this->cards->is_pooled($objective['id'])) {
                $earned = $this->cards->banked_at($objective['id']);
                unset($this->banked[$pos], $this->placed[$pos]);
                if ($earned !== null) {
                    $this->banked[$pos] = $earned;
                    $this->placed[$pos] = true;
                }
            }
        }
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
            if (!$this->mine($pos)) {
                // A task of another role: nothing matches it, hints included.
                continue;
            }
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
                case 'together':
                    $match = self::together_match($this->together['o:' . $pos], $event);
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
     * A together task's or trigger's definition (DESIGN-shared-state, "Stage 4 contract, part 1"), clamped as validated.
     *
     * @param array $raw the task or the trigger
     * @return array ['objects' => ids, 'zones' => ids, 'within' => seconds, 'people' => n (default: the objects, 2 to 8)]
     */
    private static function together_def(array $raw): array {
        $ids = function ($list): array {
            $all = array_map([self::class, 'str'], self::as_list($list ?? []));
            return array_values(array_filter($all, fn($id) => $id !== ''));
        };
        $within = $raw['within'] ?? null;
        $people = $raw['people'] ?? null;
        $objects = $ids($raw['objects'] ?? []);
        return [
            'objects' => $objects,
            'zones' => $ids($raw['zones'] ?? []),
            'within' => is_int($within) || is_float($within) ? max(1.0, min(30.0, (float)$within)) : 2.0,
            // None given: as many people as objects (two switches, two people), at least 2 (DESIGN-shared-state §7.2).
            'people' => is_int($people) ? max(1, min(8, $people)) : max(2, min(8, count($objects))),
        ];
    }

    /**
     * Whether an event is a part in a together: one of its objects used (interacted, or a piece of it taken: a helper's
     * take and every take after the first touch come only as took), or carried into one of its zones.
     *
     * @param array $def together_def()
     * @param array $event normalised event
     * @return bool
     */
    private static function together_match(array $def, array $event): bool {
        if (($event['verb'] === 'interacted' || $event['verb'] === 'took') && $event['type'] === 'object') {
            return in_array($event['id'], $def['objects'], true);
        }
        return $event['verb'] === 'carried' && $event['type'] === 'zone' && in_array($event['id'], $def['zones'], true);
    }

    /**
     * Note a part in each together it matches, by this attempt ('') or another (its by), and fire those that now hold:
     * at least `people` distinct people made a part in the last `within` seconds, this attempt one of them (a student
     * who "can do group tasks alone" counts as enough). Parts count only while this attempt is in the live room, or alone
     * with the override. A firing spends the parts up to then; a task completes, a trigger is queued.
     *
     * @param string $who '' this attempt, else the other's by
     * @param array $event normalised event (t: seconds into the attempt)
     * @return bool whether any fired
     */
    private function together_seen(string $who, array $event): bool {
        if (!$this->together) {
            return false;
        }
        $t = $event['t'] ?? $this->clock;
        $inroom = $this->shared !== null && !$this->alone && $this->present_at($t);
        if (!$inroom && !($who === '' && $this->groupalone)) {
            return false;
        }
        $fired = false;
        foreach ($this->together as $key => $def) {
            if (!self::together_match($def, $event)) {
                continue;
            }
            $pos = $key[0] === 'o' ? (int)substr($key, 2) : null;
            if ($pos !== null && ($this->status[$pos] !== self::OBJECTIVE_AVAILABLE || !$this->mine($pos))) {
                continue;
            }
            $from = max($t - $def['within'], $this->togetherspent[$key] ?? -INF);
            $log = array_values(array_filter($this->togetherlog[$key] ?? [], fn($part) => $part[1] >= $from - 1e-9
                && $part[1] > ($this->togetherspent[$key] ?? -INF)));
            $log[] = [$who, $t];
            $people = array_unique(array_column($log, 0));
            $enough = in_array('', $people, true)
                && (count($people) >= $def['people'] || $this->groupalone);
            if (!$enough) {
                $this->togetherlog[$key] = $log;
                continue;
            }
            $this->togetherspent[$key] = $t;
            $this->togetherlog[$key] = [];
            $fired = true;
            if ($pos !== null) {
                $this->complete($pos, $this->objectives[$pos]['points']);
            } else {
                $this->queue[] = ['on' => 'together', 'key' => $key];
            }
        }
        return $fired;
    }

    /**
     * A took of a heavy thing's piece (physics.needs, stage 4): one more pair of hands on it, by this attempt ('') or
     * another (its by). Others' hands count only while this attempt is in the live room; its own always (alone they
     * are never enough, unless it can do group tasks alone).
     *
     * @param string $who '' this attempt, else the other's by
     * @param array $event normalised took event
     */
    private function heavy_took(string $who, array $event): void {
        $piece = $event['related'] !== '' ? $event['related'] : $event['id'];
        if (!isset($this->heavy[self::group_of($piece)])) {
            return;
        }
        if ($who !== '' && ($this->shared === null || $this->alone || !$this->present_at($event['t'] ?? $this->clock))) {
            return;
        }
        $this->heavyhands[$piece][$who] = true;
    }

    /**
     * Note a carry of a heavy piece: its hands are cleared before the next event (they must take it again to carry it
     * again).
     *
     * @param array $event normalised event
     */
    private function heavy_carried(array $event): void {
        if ($event['verb'] === 'carried' && $event['type'] === 'zone' && isset($this->heavy[self::group_of($event['related'])])) {
            $this->heavyclear = $event['related'];
        }
    }

    /**
     * Clear the hands on the heavy piece the last event carried.
     */
    private function heavy_after_carry(): void {
        if ($this->heavyclear !== null) {
            unset($this->heavyhands[$this->heavyclear]);
            $this->heavyclear = null;
        }
    }

    /**
     * Whether a carry of a piece counts as far as its weight goes: not a heavy thing's, or the carrier and at least
     * physics.needs people in all took it since its last carry (DESIGN-shared-state §7.1). A student who can do group
     * tasks alone is enough on their own.
     *
     * @param string $who '' this attempt, else the other's by
     * @param string $piece the piece carried
     * @return bool
     */
    private function heavy_enough(string $who, string $piece): bool {
        $needs = $this->heavy[self::group_of($piece)] ?? null;
        if ($needs === null) {
            return true;
        }
        $hands = $this->heavyhands[$piece] ?? [];
        return isset($hands[$who]) && (count($hands) >= $needs || ($who === '' && $this->groupalone));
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
     * The roles the student holds now (stage 3): alone with roles_alone all, every role; otherwise the role claimed, if
     * any. Empty when the graph has no roles.
     *
     * @return string[] role ids
     */
    private function held_now(): array {
        if ($this->roles === null) {
            return [];
        }
        if ($this->alone && $this->rolesalone === 'all') {
            return array_map('strval', array_keys($this->roles));
        }
        return $this->claimed === null ? [] : [$this->claimed];
    }

    /**
     * Whether a task is the student's now: it names no roles, or one of them is held (stage 3). Always true without roles.
     *
     * @param int $pos objective position
     * @return bool
     */
    private function mine(int $pos): bool {
        if ($this->hasshuffles && !$this->cards->is_drawn($this->objectives[$pos]['id'])) {
            return false;
        }
        if ($this->roles === null || !$this->objectives[$pos]['roles']) {
            return true;
        }
        return (bool)array_intersect($this->objectives[$pos]['roles'], $this->held_now());
    }

    /**
     * Note a counted pick or delivery for a task: with roles named, the student's role is fixed from now (stage 3).
     *
     * @param int $pos objective position
     */
    private function role_contribution(int $pos): void {
        if ($this->roles !== null && $this->objectives[$pos]['roles']) {
            $this->rolecontributed = true;
        }
    }

    /**
     * The role each other attempt holds at a moment: its last claim at or before it that was accepted, in order (stage 3).
     * A claim carries the server's verdict on it when one was stored (handler, when the claim was made), and that stands.
     * A claim without one (stored before verdicts were) is judged by the rules: a claim of a role the graph lacks, or of
     * one full then (max above 0, and at least max others, counting this attempt by its own applied claims while
     * present, hold it), leaves the other its role; a claim refused only after a part in a role task cannot be told
     * from the events and is taken as accepted.
     *
     * @param float $t seconds into this attempt
     * @return array other ('by') => role id
     */
    private function others_roles(float $t): array {
        $last = [];
        foreach ($this->shared['others'] as $other) {
            if ($other['t'] > $t) {
                break;
            }
            if ($other['verb'] !== 'took_role' || $other['type'] !== 'role' || $other['by'] === '') {
                continue;
            }
            $by = $other['by'];
            $id = (string)$other['id'];
            if (isset($other['verdict'])) {
                // The server's own verdict on the claim, stored when it was made (handler): it stands.
                if ($other['verdict'] === self::STATUS_APPLIED) {
                    $last[$by] = $id;
                }
                continue;
            }
            if (!array_key_exists($id, $this->roles) || ($last[$by] ?? null) === $id) {
                continue;
            }
            $max = $this->roles[$id];
            if ($max > 0) {
                $holders = count(array_keys(array_diff_key($last, [$by => true]), $id, true));
                if ($this->own_role_at($other['t']) === $id && $this->present_at($other['t'])) {
                    $holders++;
                }
                if ($holders >= $max) {
                    continue;
                }
            }
            $last[$by] = $id;
        }
        return $last;
    }

    /**
     * This attempt's role at a moment, by its applied claims (null before the first).
     *
     * @param float $t seconds into the attempt
     * @return string|null
     */
    private function own_role_at(float $t): ?string {
        $role = null;
        foreach ($this->claimhistory as [$when, $id]) {
            if ($when > $t) {
                break;
            }
            $role = $id;
        }
        return $role;
    }

    /**
     * The roles full for this attempt now (the roles panel shows who has them, with no "Take this role"): in a live
     * room, present, a role it does not hold that at least max others hold (others_roles(), as a claim would be
     * refused for "full"). A holder is named (its by) only when it has an event in this attempt's current session, so
     * its name tag is in this student's room now; else '' (the panel says "Full", no name).
     *
     * @return array role id => the holders' by ids or '' (sorted)
     */
    private function full_roles(): array {
        if ($this->shared === null || $this->alone || !$this->present_at($this->clock)) {
            return [];
        }
        $others = $this->others_roles($this->clock);
        $k = $this->session_at($this->clock);
        $here = [];
        if ($k !== null) {
            ['from' => $from, 'to' => $to] = $this->shared['sessions'][$k];
            foreach ($this->shared['others'] as $other) {
                if ($other['t'] >= $from && $other['t'] < $to && ($other['by'] ?? '') !== '') {
                    $here[$other['by']] = true;
                }
            }
        }
        $full = [];
        foreach ($this->roles as $id => $max) {
            $id = (string)$id;
            if ($max <= 0 || $this->claimed === $id) {
                continue;
            }
            $by = array_map(fn($who) => isset($here[$who]) ? (string)$who : '', array_keys($others, $id, true));
            if ($by !== [] && count($by) >= $max) {
                sort($by, SORT_STRING);
                $full[$id] = $by;
            }
        }
        return $full;
    }

    /**
     * A role claim (stage 3, the contract's three refusals), and on acceptance the tasks of the role given up locked again.
     *
     * Refused: (1) not a role of the graph; (2) after a contribution to a role task; (3) present in a live room, max above
     * 0, and at least max others already hold it then (others_roles(): each other's last claim the rules accept).
     * shared.others carries the others' events made while they were present, not their presence itself, so an other
     * counts from their claim on (see "Server notes (stage 3)").
     *
     * @param string $id role id claimed
     * @param float $t seconds into the attempt
     * @return string applied, ignored or refused
     */
    private function claim_role(string $id, float $t): string {
        $this->claimreason = '';
        if (!array_key_exists($id, $this->roles)) {
            $this->claimreason = 'unknown';
            return self::STATUS_REFUSED;
        }
        if ($this->claimed === $id) {
            $this->claimreason = 'held';
            return self::STATUS_IGNORED;
        }
        if ($this->rolecontributed) {
            $this->claimreason = 'contributed';
            return self::STATUS_REFUSED;
        }
        $max = $this->roles[$id];
        if ($this->shared !== null && !$this->alone && $max > 0 && $this->present_at($t)) {
            if (count(array_keys($this->others_roles($t), $id, true)) >= $max) {
                $this->claimreason = 'full';
                return self::STATUS_REFUSED;
            }
        }
        $this->claimed = $id;
        $this->claimhistory[] = [$t, $id];
        foreach ($this->objectives as $pos => $objective) {
            // A task no longer the student's goes back to locked, no trigger: it has no progress (the role was not fixed).
            if ($this->status[$pos] === self::OBJECTIVE_AVAILABLE && !$this->mine($pos)) {
                $this->status[$pos] = self::OBJECTIVE_LOCKED;
            }
        }
        return self::STATUS_APPLIED;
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
        if ($this->roles !== null && $this->objectives[$pos]['roles']) {
            // A contribution to a role task: the student's role is fixed from now (stage 3).
            $this->rolecontributed = true;
        }
        $this->status[$pos] = self::OBJECTIVE_COMPLETED;
        $this->earned[$pos] = max(0.0, self::round7($base - $this->penalty[$pos]));
        $id = $this->objectives[$pos]['id'];
        $this->queue[] = ['on' => 'objective_completed', 'objective' => $id];
        $reached = $this->cards->reach($id);
        if ($reached !== null) {
            $this->queue[] = $reached;
        }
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
            if ($this->mine($pos)) {
                $sum += $this->earned_of($pos);
            }
        }
        return self::round7($sum);
    }

    /**
     * What a task has earned: now, or in a round that start_again ended when that was more.
     *
     * @param int $pos objective position
     * @return float
     */
    private function earned_of(int $pos): float {
        $now = $this->status[$pos] === self::OBJECTIVE_COMPLETED ? (float)$this->earned[$pos] : 0.0;
        return max($now, $this->banked[$pos] ?? 0.0);
    }

    /**
     * Whether an objective's unlock conditions are met (§4.4.1 Conditions met).
     *
     * @param array $objective normalised objective
     * @param float $earnedpoints current earned points
     * @return bool
     */
    private function conditions_met(array $objective, float $earnedpoints): bool {
        if (!$this->cards->is_open($objective['id'])) {
            return false;
        }
        foreach ($objective['after'] as $id) {
            if (!$this->cards->is_drawn($id)) {
                // Not in the game this round: nothing to wait for.
                continue;
            }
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
                if (
                    $this->status[$pos] !== self::OBJECTIVE_LOCKED || !$this->mine($pos)
                        || !$this->conditions_met($objective, $earnedpoints)
                ) {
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
     * @param bool $ever whether one done in a round that start_again ended counts too
     * @return int[]
     */
    private function required_counts(bool $ever = false): array {
        $done = 0;
        $total = 0;
        foreach ($this->objectives as $pos => $objective) {
            if ($objective['required'] && $this->mine($pos)) {
                $total++;
                if ($this->status[$pos] === self::OBJECTIVE_COMPLETED || ($ever && isset($this->banked[$pos]))) {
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
     * Process the trigger queue FIFO, at most TRIGGER_CAP triggers; the rest are dropped. Then the room starts again if one of
     * the rules asked for it (start_again), once in one moment, and what its start does runs.
     *
     * @param int $i index of the event being processed (-1 during initialisation)
     * @return int how many actions ran
     */
    private function process_queue(int $i): int {
        $processed = 0;
        $ran = 0;
        $restarted = false;
        while (!$this->stopped()) {
            if (!$this->queue || $processed >= self::TRIGGER_CAP) {
                if ($this->again === null || $restarted) {
                    break;
                }
                $restarted = true;
                $processed = 0;
                $this->start_again($i);
            }
            $trigger = array_shift($this->queue);
            $processed++;
            // Every rule of one trigger sees the moment it came, not what a rule before it has done since.
            $facts = $this->haswhen ? $this->rule_facts($trigger) : [];
            foreach ($this->rules as $rpos => $rule) {
                if (!$this->trigger_matches($trigger, $rule['on'])) {
                    continue;
                }
                if ($rule['once'] && $this->fired[$rpos]) {
                    continue;
                }
                if ($rule['when'] !== null && !conditions::holds($rule['when'], $facts)) {
                    // Not now: neither its once nor a delivery's interval is used up.
                    continue;
                }
                if ($trigger['on'] === 'carried_into') {
                    $interval = self::interval($rule['on']['min_interval'] ?? null) ?? self::DEFAULT_MIN_INTERVAL;
                    $event = ['id' => $trigger['zone'], 'related' => $trigger['piece'], 't' => $trigger['t']];
                    if (!$this->delivery_counts('r:' . $rpos, $event, $interval, $trigger['i'])) {
                        continue;
                    }
                }
                if ($trigger['on'] === 'laid_wrong' && !$this->laid_wrong_again($rpos, $rule['on'], $trigger)) {
                    continue;
                }
                $this->fired[$rpos] = true;
                $this->carriedpiece = in_array($trigger['on'], ['carried_into', 'laid_wrong'], true) ? $trigger['piece'] : null;
                foreach ($rule['actions'] as $action) {
                    $action = $this->stopped() ? null : $this->cards->fill($action, $trigger['states'] ?? null);
                    if ($action !== null) {
                        $this->run_timed($i, $rule['id'], $action);
                        $ran++;
                    }
                }
                $this->carriedpiece = null;
            }
        }
        $this->again = null;
        $this->queue = [];
        return $ran;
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
                return is_array($on['and'] ?? null) ? $this->all_done($trigger['objective'], $on)
                    : self::str($on['objective'] ?? '') === $trigger['objective'];
            case 'objective_unlocked':
                return self::str($on['objective'] ?? '') === $trigger['objective'];
            case 'meter':
                return self::str($on['meter'] ?? '') === $trigger['meter']
                    && self::str($on['threshold'] ?? '') === $trigger['threshold'];
            case 'carried_into':
                $object = self::str($on['object'] ?? '');
                return self::str($on['zone'] ?? '') === $trigger['zone']
                    && ($object === $trigger['piece'] || $object === self::group_of($trigger['piece']));
            case 'laid_wrong':
                // A rule that names the thing answers for it instead of the ones that name none.
                return self::names_wrong($on, $trigger) && (isset($on['object']) || !array_filter(
                    $this->rules,
                    fn(array $rule): bool => ($rule['on']['on'] ?? null) === 'laid_wrong' && isset($rule['on']['object'])
                        && self::names_wrong($rule['on'], $trigger)
                ));
            case 'time_reached':
                return self::str($on['time'] ?? '') === $trigger['time'];
            case 'together':
                return ($on['_key'] ?? '') === $trigger['key'];
            case 'card_done':
                $place = $on['place'] ?? null;
                return self::str($on['shuffle'] ?? '') === $trigger['shuffle']
                    && (!isset($on['card']) || self::str($on['card']) === $trigger['card'])
                    && ($place === null || ($place === 'last' ? $trigger['last'] : shuffles::whole($place) === $trigger['place']));
            case 'start':
            case 'all_required_completed':
                return true;
        }
        return false;
    }

    /**
     * Whether a task just done is the last of those a rule waits for. Of several done by one event it is the last in turn.
     *
     * @param string $id the task just done
     * @param array $on the rule's trigger: objective, and
     * @return bool
     */
    private function all_done(string $id, array $on): bool {
        $tasks = array_map(fn($task): string => self::str($task), array_merge([$on['objective'] ?? ''], array_values($on['and'])));
        $tasks = array_filter($tasks, fn(string $task): bool => $this->cards->is_drawn($task));
        if (!in_array($id, $tasks, true)) {
            return false;
        }
        foreach ($tasks as $task) {
            if (($this->status[$this->index[$task] ?? -1] ?? null) !== self::OBJECTIVE_COMPLETED) {
                return false;
            }
        }
        foreach ($this->queue as $next) {
            if ($next['on'] === 'objective_completed' && in_array($next['objective'], $tasks, true)) {
                return false;
            }
        }
        return true;
    }

    /**
     * What an action shows, hides, gives or takes.
     *
     * @param array $action action definition
     * @return string "see:<id>" or "have:<item>"; empty for any other action
     */
    private static function changed_by(array $action): string {
        return match (self::str($action['do'] ?? '')) {
            'show', 'hide' => 'see:' . self::str($action['target'] ?? ''),
            'give', 'take' => 'have:' . self::str($action['item'] ?? ''),
            default => '',
        };
    }

    /**
     * How slowly somebody walks: hesitating, or as everybody.
     *
     * @param array $action an action that sends somebody on a walk
     * @return array ['slow' => true] or []
     */
    private static function slow_of(array $action): array {
        return ($action['slow'] ?? null) === true ? ['slow' => true] : [];
    }

    /**
     * Run one rule action. Its delay is the page's alone: here it is done at once, and the effect tells the page how many
     * seconds to keep it back, or whose walk it waits for (after). Showing, hiding, giving and taking are effects only then,
     * when a person is to come or go slowly (over) or on foot (by), or when another action does it to the same thing after a
     * delay (the page then knows what to show until that one); else the page reads the state.
     *
     * @param int $i event index
     * @param string $ruleid rule id
     * @param array $action action definition
     */
    private function run_timed(int $i, string $ruleid, array $action): void {
        $before = count($this->effects);
        $this->run_action($i, $ruleid, $action);
        $delay = self::num($action['delay'] ?? 0, 0.0);
        $do = self::str($action['do'] ?? '');
        $changes = in_array($do, ['show', 'hide'], true);
        $over = $changes ? self::num($action['over'] ?? 0, 0.0) : 0.0;
        $by = $changes ? self::str($action['by'] ?? '') : '';
        $after = self::str($action['after'] ?? '');
        if ($delay <= 0 && $after === '' && $over <= 0 && $by === '' && !isset($this->delayed[self::changed_by($action)])) {
            return;
        }
        if ($do === 'hide' && !isset($this->hidden[self::str($action['target'] ?? '')])) {
            // It left a finished task in the list (keepdone): nothing for the page to do.
            return;
        }
        if ($changes) {
            $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['target'] ?? '')]
                + ($over > 0 ? ['over' => $over] : []) + ($by !== '' ? ['by' => $by] + self::slow_of($action) : []);
        } else if (in_array($do, ['give', 'take'], true)) {
            $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['item'] ?? '')];
        }
        for ($k = $before; $k < count($this->effects); $k++) {
            if (!in_array($this->effects[$k]['do'], graph_validator::DELAYED, true)) {
                continue;
            }
            if ($after !== '') {
                $this->effects[$k]['after'] = $after;
            } else if ($delay > 0) {
                $this->effects[$k]['delay'] = $delay;
            }
        }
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
                unset($this->hidden[self::str($action['target'] ?? '')], $this->withdrawn[self::str($action['target'] ?? '')]);
                break;
            case 'hide':
                $target = self::str($action['target'] ?? '');
                // With keepdone a finished task stays in the student's list; only one still open goes.
                $done = isset($this->index[$target]) && $this->status[$this->index[$target]] === self::OBJECTIVE_COMPLETED;
                if (!$done || ($action['keepdone'] ?? false) !== true) {
                    $this->hidden[$target] = true;
                }
                if (($action['withdraw'] ?? false) === true && isset($this->index[$target])) {
                    $this->withdrawn[$target] = true;
                }
                break;
            case 'unlock':
                $id = self::str($action['objective'] ?? '');
                if (
                    array_key_exists($id, $this->index) && $this->status[$this->index[$id]] === self::OBJECTIVE_LOCKED
                        && $this->mine($this->index[$id]) && $this->cards->is_open($id)
                ) {
                    $this->status[$this->index[$id]] = self::OBJECTIVE_AVAILABLE;
                    $this->queue[] = ['on' => 'objective_unlocked', 'objective' => $id];
                }
                break;
            case 'finish':
                $this->finished = true;
                break;
            case 'start_again':
                // Once the moment is over (process_queue()); the first asked for counts.
                $this->again ??= ['rule' => $ruleid, 'target' => self::str($action['target'] ?? ''),
                    'keep' => is_array($action['keep'] ?? null) ? $action['keep'] : []];
                break;
            case 'end_attempt':
                // Ended as complete: no later event, trigger, clock time or fail counts (a "missed" deadline after
                // boarding fails nothing).
                $this->ended = true;
                break;
            case 'teleport':
            case 'play_media':
                $effect = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['target'] ?? '')];
                $who = $do === 'teleport' ? self::str($action['character'] ?? '') : '';
                if ($who !== '') {
                    // A person of the room, not the student: they stand there from now on.
                    $this->people[$who] = $effect['target'];
                    $effect['character'] = $who;
                    if (($action['walk'] ?? null) === true) {
                        $effect += ['walk' => true] + self::slow_of($action);
                    }
                }
                $this->effects[] = $effect;
                break;
            case 'open_question':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::slot_string($action['slot'] ?? null)];
                break;
            case 'meter_add':
            case 'meter_set':
                $id = self::str($action['meter'] ?? '');
                if ($this->shared !== null && $this->active && isset($this->roomids[$id])) {
                    // Present in a live room: the room's meter (DESIGN-shared-state §5, own events while present).
                    $amount = self::num($action['amount'] ?? 0, 0.0);
                    $value = $do === 'meter_add'
                        ? $this->roomstate[$id]['value'] + $amount
                        : self::num($action['value'] ?? 0, 0.0);
                    $this->change_room_meter($id, $value, $this->owncontext && ($do === 'meter_set' || $amount > 0));
                } else if (array_key_exists($id, $this->meterstate)) {
                    $value = $do === 'meter_add'
                        ? $this->meterstate[$id]['value'] + self::num($action['amount'] ?? 0, 0.0)
                        : self::num($action['value'] ?? 0, 0.0);
                    $this->change_meter($id, $value);
                }
                break;
            case 'meter_decay':
                $id = self::str($action['meter'] ?? '');
                if ($this->shared !== null && $this->active && isset($this->roomids[$id])) {
                    $this->roomstate[$id]['rate'] = max(0.0, self::num($action['rate'] ?? 0, 0.0));
                } else if (array_key_exists($id, $this->meterstate)) {
                    $this->meterstate[$id]['rate'] = max(0.0, self::num($action['rate'] ?? 0, 0.0));
                }
                break;
            case 'fail_attempt':
                $this->failed = self::str($action['reason'] ?? '');
                break;
            case 'give':
                // An item the student now holds (held already: still once).
                $this->items[self::str($action['item'] ?? '')] = true;
                break;
            case 'take':
                // Taken back or used up (not held: nothing happens).
                unset($this->items[self::str($action['item'] ?? '')]);
                break;
            case 'show_item':
                // The page opens the bag at it; what the student does not hold cannot be shown.
                $item = self::str($action['item'] ?? '');
                if (isset($this->items[$item])) {
                    $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => $item];
                }
                break;
            case 'remove_object':
                $object = self::str($action['object'] ?? '');
                $piece = $object === 'carried' ? $this->carriedpiece : $object;
                if ($piece !== null && $piece !== '') {
                    $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => $piece];
                }
                break;
            case 'scale':
                $effect = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'meter' => self::str($action['meter'] ?? ''),
                    'value' => array_key_exists('meter', $action) ? null : self::num($action['value'] ?? 1, 1.0)];
                if (self::num($action['over'] ?? 0, 0.0) > 0) {
                    // Only the page takes the time.
                    $effect['over'] = self::num($action['over'], 0.0);
                }
                $this->effects[] = $effect;
                break;
            case 'light':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'meter' => self::str($action['meter'] ?? ''),
                    'color' => strtolower(self::str($action['color'] ?? graph_validator::DEFAULT_LIGHT_COLOR))];
                break;
            case 'move':
                $effect = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['object'] ?? '')];
                foreach (['position', 'rotation'] as $key) {
                    if (graph_validator::is_vector($action[$key] ?? null)) {
                        $effect[$key] = $action[$key];
                    }
                }
                foreach (['size', 'over'] as $key) {
                    if (self::num($action[$key] ?? 0, 0.0) > 0) {
                        $effect[$key] = self::num($action[$key], 0.0);
                    }
                }
                $this->effects[] = $effect;
                break;
            case 'ride':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'stop' => self::str($action['stop'] ?? '')];
                break;
            case 'strike':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['target'] ?? '')];
                break;
            case 'draw':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => self::str($action['target'] ?? ''),
                    'on' => ($action['on'] ?? true) !== false, 'next' => ($action['next'] ?? false) === true];
                break;
            case 'turn':
                $effect = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['object'] ?? ''), 'part' => self::str($action['part'] ?? ''),
                    'clip' => self::str($action['clip'] ?? ''), 'axis' => self::str($action['axis'] ?? 'z'),
                    'speed' => self::num($action['speed'] ?? 0, 0.0)];
                if (self::num($action['over'] ?? 0, 0.0) > 0) {
                    $effect['over'] = self::num($action['over'], 0.0);
                }
                if (($action['once'] ?? null) === true) {
                    $effect['once'] = true;
                }
                if (isset($action['still'])) {
                    $effect['still'] = self::num($action['still'], 0.0);
                }
                $this->effects[] = $effect;
                break;
            case 'say':
                $effect = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['character'] ?? ''), 'text' => self::str($action['text'] ?? ''),
                    'from' => self::str($action['from'] ?? '')];
                if (self::str($action['to'] ?? '') !== '') {
                    // Whom it is said to: another person of the room.
                    $effect['to'] = self::str($action['to']);
                }
                $this->effects[] = $effect;
                break;
            case 'sound':
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do,
                    'target' => self::str($action['media'] ?? ''), 'loop' => ($action['loop'] ?? false) === true];
                break;
            case 'weather':
                // Kept as state (the weather in effect, derived here, never taken from the browser) and passed on as
                // an effect so the change can fade in.
                $this->weather = self::str($action['to'] ?? 'clear');
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => $this->weather,
                    'fade' => max(0.0, min((float)graph_validator::MAX_WEATHER_FADE, self::num($action['fade'] ?? 0, 0.0)))];
                break;
            case 'dark':
                // The light of a room goes, or comes back; without a room, everywhere.
                $scene = self::str($action['scene'] ?? '');
                $level = max(0.0, min(1.0, self::num($action['level'] ?? 1, 1.0)));
                $this->dark = $scene === '' ? [] : $this->dark;
                $this->dark[$scene] = $level;
                $this->effects[] = ['event' => $i, 'rule' => $ruleid, 'do' => $do, 'target' => $scene, 'level' => $level,
                    'fade' => max(0.0, min((float)graph_validator::MAX_WEATHER_FADE, self::num($action['fade'] ?? 0, 0.0)))];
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
     * However long the stretch, it ends in a bounded number of steps: see look_for_repeat().
     *
     * A meter that waits for the student stands still from AWAY_AFTER seconds after their last event.
     *
     * @param float $to Seconds into the attempt.
     * @param int $i Index of the event about to be processed (the number of events, after them).
     */
    private function advance(float $to, int $i): void {
        $still = $this->lastown + self::AWAY_AFTER;
        if ($this->waiting && !$this->quiet && !$this->gone && $to > $still) {
            $this->advance_to(max($still, $this->clock), $i);
            $this->quiet = true;
        }
        $this->advance_to($to, $i);
    }

    /**
     * advance(), over a stretch in which the student is there or away all the time.
     *
     * @param float $to Seconds into the attempt.
     * @param int $i Index of the event about to be processed (the number of events, after them).
     */
    private function advance_to(float $to, int $i): void {
        $this->begin_stretch($to - $this->clock);
        if ($this->shared !== null) {
            $this->advance_shared($to, $i);
            return;
        }
        while (!$this->stopped()) {
            $time = $this->next_time($to);
            if ($time === null && $to <= $this->clock) {
                return;
            }
            $next = null;
            foreach ($this->meters as $id => $meter) {
                $rate = $this->own_rate($id);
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
                $this->sightings = [];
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
            $this->passed_by_clock((string)$next['meter'], $next['threshold']['id'], $i, $to);
        }
    }

    /**
     * Start a stretch of time (from one event to the next, or to now): it may take MAX_STRETCH_STEPS
     * (MAX_ABSENCE_STEPS when it is longer than LONG_STRETCH), or a quarter of the steps the evaluation has left. With none
     * left it settles from the start.
     *
     * @param float $seconds How long it is.
     */
    private function begin_stretch(float $seconds = 0): void {
        $left = max(0, self::MAX_CLOCK_STEPS - $this->clocksteps);
        $most = $seconds > self::LONG_STRETCH ? self::MAX_ABSENCE_STEPS : self::MAX_STRETCH_STEPS;
        $this->allowance = $this->clocksteps + min($most, intdiv($left, 4));
        $this->clockeffects = [];
        $this->looks = 0;
        $this->sightings = [];
        $this->ranges = [];
        $this->keptgoing = [];
        $this->settled = $this->clocksteps >= self::MAX_CLOCK_STEPS;
    }

    /**
     * A meter passed a threshold as time ran: its rules run, and count as the clock's steps.
     *
     * @param string $meter The meter.
     * @param string $threshold The threshold.
     * @param int $i Index of the event about to be processed.
     * @param float $horizon The second up to which nothing but the meters changes the room.
     */
    private function passed_by_clock(string $meter, string $threshold, int $i, float $horizon): void {
        $this->queue = [];
        $this->byclock = true;
        $this->crossed($meter, $threshold);
        $first = count($this->effects);
        $this->clocksteps += 1 + $this->process_queue($i);
        $this->share_effects($first);
        $this->byclock = false;
        if (!$this->stopped()) {
            $this->look_for_repeat($meter . '|' . $threshold, $horizon);
        }
    }

    /**
     * Keep equal effects of a stretch's clock as one array in memory: a timer's rule gives the same ones each time.
     *
     * @param int $first The first effect to look at.
     */
    private function share_effects(int $first): void {
        for ($k = $first; $k < count($this->effects); $k++) {
            $key = serialize($this->effects[$k]);
            $this->clockeffects[$key] ??= $this->effects[$k];
            $this->effects[$k] = $this->clockeffects[$key];
        }
    }

    /**
     * Once a stretch has had its share of steps: find the repeat the room is in (a timer that sets itself back up, several
     * of them, a meter others keep going), and let whole repeats go by at once. A repeat is the same thresholds in the same
     * order, twice in the same time, that leave everything as it was but for meters that moved on by the same amount; those
     * move on by that amount for each repeat, and never as far as a threshold, their minimum or their maximum: what
     * happens there is run step by step again. So a fail, an end or a task a meter leads to comes at its own second.
     *
     * What repeats says and shows nothing for the time that went by at once. When no repeat shows in MAX_LOOKS thresholds,
     * or the evaluation has no steps left, the stretch settles: the meters the clock's rules keep going stand still until
     * the next event, and all others run on, thresholds and all. A meter that nothing puts back up passes each of its
     * thresholds once, so that ends too.
     *
     * @param string $key The meter and threshold passed.
     * @param float $horizon The second up to which nothing but the meters changes the room.
     */
    private function look_for_repeat(string $key, float $horizon): void {
        if ($this->settled || $this->clocksteps < $this->allowance) {
            return;
        }
        if ($this->looks >= self::MAX_LOOKS || $this->clocksteps >= self::MAX_CLOCK_STEPS) {
            $this->settled = true;
            $this->sightings = [];
            return;
        }
        $this->looks++;
        [$values, $buckets] = $this->meter_values();
        $this->sightings[] = ['key' => $key, 't' => $this->clock, 'state' => $this->room_as_text(), 'values' => $values,
            'buckets' => $buckets, 'ranges' => $this->ranges, 'round' => $this->round];
        $this->ranges = array_map(fn(float $value): array => [$value, $value], $values);
        $last = count($this->sightings) - 1;
        for ($gap = 1; 2 * $gap <= $last; $gap++) {
            if ($this->is_repeat($last, $gap)) {
                $time = $this->next_time($horizon);
                $this->skip_repeats($last, $gap, $time === null ? $horizon : $time['when']);
                return;
            }
        }
    }

    /**
     * Whether the last thresholds passed are the same as those before them, and left the room the same.
     *
     * @param int $last The last sighting.
     * @param int $gap How many thresholds a repeat has.
     * @return bool
     */
    private function is_repeat(int $last, int $gap): bool {
        $now = $this->sightings[$last];
        $before = $this->sightings[$last - $gap];
        $first = $this->sightings[$last - 2 * $gap];
        if ($now['key'] !== $before['key'] || $before['key'] !== $first['key']) {
            return false;
        }
        $time = $now['t'] - $before['t'];
        if (
            $time < self::SAME_TIME || abs($time - ($before['t'] - $first['t'])) > self::SAME_TIME
                || $now['state'] !== $before['state'] || $before['state'] !== $first['state']
        ) {
            return false;
        }
        foreach ($now['values'] as $key => $value) {
            $moved = $value - $before['values'][$key];
            if (
                abs($moved - ($before['values'][$key] - $first['values'][$key])) > self::SAME_VALUE
                    || abs($now['buckets'][$key] - $before['buckets'][$key]) > self::SAME_VALUE
            ) {
                return false;
            }
        }
        for ($k = 1; $k < $gap; $k++) {
            if ($this->sightings[$last - $k]['key'] !== $this->sightings[$last - $gap - $k]['key']) {
                return false;
            }
        }
        return true;
    }

    /**
     * Let as many whole repeats go by at once as fit before the horizon and before a moving meter comes to a threshold, its
     * minimum or its maximum.
     *
     * @param int $last The last sighting.
     * @param int $gap How many thresholds the repeat has.
     * @param float $horizon The second up to which nothing but the meters changes the room.
     */
    private function skip_repeats(int $last, int $gap, float $horizon): void {
        $now = $this->sightings[$last];
        $before = $this->sightings[$last - $gap];
        $time = $now['t'] - $before['t'];
        $times = floor(($horizon - $this->clock) / $time);
        $moves = [];
        foreach ($now['values'] as $key => $value) {
            $move = self::round7($value - $before['values'][$key]);
            if (abs($move) <= self::SAME_VALUE) {
                continue;
            }
            $moves[$key] = $move;
            $ranges = array_map(fn(array $sighting): array => $sighting['ranges'][$key], array_slice($this->sightings, -$gap));
            $low = min(array_column($ranges, 0));
            $high = max(array_column($ranges, 1));
            $meter = $this->meters[substr((string)$key, 1)];
            foreach ([$meter['min'], $meter['max'], ...array_column($meter['thresholds'], 'at')] as $edge) {
                if ($edge >= $low && $edge <= $high) {
                    return;
                }
                if ($move < 0 && $edge < $low) {
                    $times = min($times, floor(($low - $edge) / -$move) - 1);
                } else if ($move > 0 && $edge > $high) {
                    $times = min($times, floor(($edge - $high) / $move) - 1);
                }
            }
        }
        if ($times < 1) {
            return;
        }
        $until = min($horizon, $this->clock + $times * $time);
        $this->round += ($now['round'] - $before['round']) * (int)$times;
        foreach (['m' => &$this->meterstate, 'r' => &$this->roomstate] as $whose => &$states) {
            foreach ($states as $id => &$state) {
                $state['value'] = self::round7($state['value'] + ($moves[$whose . $id] ?? 0.0) * $times);
                $state['filled'] += $until - $this->clock;
            }
            unset($state);
        }
        unset($states);
        $this->clock = $until;
        $this->sightings = [];
        $this->ranges = [];
    }

    /**
     * Every meter's value now, and what its max_rate bucket holds: 'm' and the id for the attempt's own, 'r' and the id for
     * the room's.
     *
     * @return array[] [key => value, key => bucket]
     */
    private function meter_values(): array {
        $values = [];
        $buckets = [];
        foreach (['m' => $this->meterstate, 'r' => $this->roomstate] as $whose => $states) {
            foreach ($states as $id => $state) {
                $rate = $this->meters[$id]['max_rate'];
                $values[$whose . $id] = (float)$state['value'];
                $buckets[$whose . $id] = $rate === null ? 0.0
                    : min($rate * self::METER_WINDOW, $state['bucket'] + $rate * max(0.0, $this->clock - $state['filled']));
            }
        }
        return [$values, $buckets];
    }

    /**
     * Everything the clock's rules can change but the meters' values, as text to compare. Of the round only what a rule asks
     * for: past the last one named, one round is like another.
     *
     * @return string
     */
    private function room_as_text(): string {
        $sets = [$this->hidden, $this->items, $this->people, $this->pending, $this->dark];
        foreach ($sets as &$set) {
            ksort($set, SORT_STRING);
        }
        unset($set);
        return serialize([$sets, $this->status, $this->pointer, $this->fired, $this->finished, $this->allreqfired,
            $this->weather, $this->session, $this->active, array_column($this->meterstate, 'rate'),
            array_column($this->roomstate, 'rate'), min($this->round, $this->roundcap),
            $this->hasshuffles ? $this->cards->states() : []]);
    }

    /**
     * Note a meter's value while a repeat is looked for, and that the clock's rules changed it.
     *
     * @param string $key The value's key (meter_values()).
     * @param float $value Its value.
     * @param bool $changed Whether an action changed it (not only time).
     */
    private function note_value(string $key, float $value, bool $changed = false): void {
        if (isset($this->ranges[$key])) {
            $this->ranges[$key] = [min($this->ranges[$key][0], $value), max($this->ranges[$key][1], $value)];
        }
        if ($changed && $this->byclock && $this->clocksteps >= $this->allowance) {
            $this->keptgoing[$key] = true;
        }
    }

    /**
     * What the attempt's own meter loses a second now, time pressure applied: nothing for one the clock's rules keep going,
     * once the stretch has settled, and nothing for one that waits while the student is away.
     *
     * @param string|int $id The meter.
     * @return float
     */
    private function own_rate(string|int $id): float {
        if ($this->meters[$id]['waits'] && ($this->gone || $this->quiet)) {
            return 0.0;
        }
        return $this->settled && isset($this->keptgoing['m' . $id]) ? 0.0
            : $this->meterstate[$id]['rate'] * $this->timepressure;
    }

    /**
     * What a room meter loses a second now, as own_rate().
     *
     * @param string|int $id The room meter.
     * @return float
     */
    private function room_rate(string|int $id): float {
        return $this->settled && isset($this->keptgoing['r' . $id]) ? 0.0
            : $this->roomstate[$id]['rate'] * $this->roompressure;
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
            $rate = $this->own_rate($id);
            if ($rate > 0 && $seconds > 0) {
                $this->meterstate[$id]['value'] = self::round7(max(
                    $meter['min'],
                    $this->meterstate[$id]['value'] - $rate * $seconds
                ));
                $this->note_value('m' . $id, $this->meterstate[$id]['value']);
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
        $this->note_value('m' . $id, $new, true);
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
                    && $this->mine($pos)
            ) {
                if (
                    $this->shared !== null && $this->active && $objective['scope'] === 'room'
                        && isset($this->roomids[$meter]) && $objective['credit'] !== 'present'
                        && empty($this->contributed[$meter])
                ) {
                    // Crossed while present, before this attempt contributed: it completes at its first contribution.
                    $this->pending[$pos] = true;
                    continue;
                }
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
     * The shared option, normalised (DESIGN-shared-state §5, "The rules engine's contract"), or null when it is absent,
     * empty or names no meter of the graph (today's behaviour exactly).
     *
     * - meters: the room meters, those of the graph only, each once;
     * - present: [from, to] in attempt seconds, from at least 0, sorted, overlaps merged;
     * - sessions: ['from', 'to', 'starts' => meter id => value], sorted by from;
     * - others: normalised events with by, those with t only, sorted by t (stable);
     * - pressure: [from, p] with p from 0 to 1, sorted by from;
     * - breaks: every session's and presence's from and to and every pressure's from, sorted, each once.
     *
     * @param mixed $raw the option as given
     * @param array $meters the graph's normalised meters
     * @param array $objectives the graph's normalised objectives (room collect tasks are those with into)
     * @param bool $roles whether the graph has roles (the option is kept then, even without room meters or counts)
     * @return array|null
     */
    private static function normalise_shared(mixed $raw, array $meters, array $objectives, bool $roles = false): ?array {
        if (!is_array($raw) || !$raw) {
            return null;
        }
        $ids = [];
        foreach (self::as_list($raw['meters'] ?? []) as $id) {
            $id = self::str($id);
            if ($id !== '' && array_key_exists($id, $meters) && !in_array($id, $ids, true)) {
                $ids[] = $id;
            }
        }
        // Room counts: the listed tasks that are collects into a zone (stage 2), each once.
        $tasks = [];
        foreach (self::as_list($raw['objectives'] ?? []) as $id) {
            $id = self::str($id);
            foreach ($objectives as $objective) {
                if (
                    $objective['id'] === $id && $objective['type'] === 'collect' && $objective['into'] !== ''
                        && !in_array($id, $tasks, true)
                ) {
                    $tasks[] = $id;
                }
            }
        }
        // A graph with roles keeps the option even without room meters or counts: presence decides who holds which role.
        if (!$ids && !$tasks && !$roles) {
            return null;
        }
        $present = [];
        foreach (self::as_list($raw['present'] ?? []) as $pair) {
            $pair = self::as_list($pair);
            $from = self::num($pair[0] ?? null, NAN);
            $to = self::num($pair[1] ?? null, NAN);
            if (!is_nan($from) && !is_nan($to) && $to > max(0.0, $from)) {
                // Presence counts from the attempt's second 0.
                $present[] = [max(0.0, $from), $to];
            }
        }
        usort($present, fn($a, $b) => $a[0] <=> $b[0]);
        $merged = [];
        foreach ($present as $pair) {
            $last = count($merged) - 1;
            if ($last >= 0 && $pair[0] <= $merged[$last][1]) {
                $merged[$last][1] = max($merged[$last][1], $pair[1]);
            } else {
                $merged[] = $pair;
            }
        }
        $sessions = [];
        foreach (self::as_list($raw['sessions'] ?? []) as $session) {
            $session = self::as_list($session);
            $from = self::num($session[0] ?? null, NAN);
            $to = self::num($session[1] ?? null, NAN);
            if (is_nan($from) || is_nan($to) || $to <= $from) {
                continue;
            }
            $starts = [];
            if (is_array($session[2] ?? null)) {
                foreach ($session[2] as $id => $value) {
                    if (in_array((string)$id, $ids, true) && (is_int($value) || is_float($value))) {
                        $starts[(string)$id] = (float)$value;
                    }
                }
            }
            $sessions[] = ['from' => $from, 'to' => $to, 'starts' => $starts];
        }
        usort($sessions, fn($a, $b) => $a['from'] <=> $b['from']);
        $pressure = [];
        foreach (self::as_list($raw['pressure'] ?? []) as $step) {
            $step = self::as_list($step);
            $from = self::num($step[0] ?? null, NAN);
            $p = self::num($step[1] ?? null, NAN);
            if (!is_nan($from) && !is_nan($p)) {
                $pressure[] = [$from, max(0.0, min(1.0, $p))];
            }
        }
        usort($pressure, fn($a, $b) => $a[0] <=> $b[0]);
        $others = [];
        foreach (self::as_list($raw['others'] ?? []) as $k => $event) {
            if (!is_array($event)) {
                continue;
            }
            $normal = self::normalise_event($event);
            if ($normal['t'] === null || $normal['verb'] === 'present') {
                continue;
            }
            $verdict = $event['verdict'] ?? null;
            $known = in_array($verdict, [self::STATUS_APPLIED, self::STATUS_IGNORED, self::STATUS_REFUSED], true);
            $others[] = $normal + ['by' => self::str($event['by'] ?? ''), 'k' => $k] + ($known ? ['verdict' => $verdict] : []);
        }
        usort($others, fn($a, $b) => [$a['t'], $a['k']] <=> [$b['t'], $b['k']]);
        $breaks = [];
        foreach ($sessions as $session) {
            $breaks[] = $session['from'];
            $breaks[] = $session['to'];
        }
        foreach ($merged as $pair) {
            $breaks[] = $pair[0];
            $breaks[] = $pair[1];
        }
        foreach ($pressure as $step) {
            $breaks[] = $step[0];
        }
        sort($breaks, SORT_NUMERIC);
        return [
            'meters' => $ids,
            'objectives' => $tasks,
            'present' => $merged,
            'sessions' => $sessions,
            'others' => $others,
            'pressure' => $pressure,
            'breaks' => array_values(array_unique($breaks, SORT_NUMERIC)),
        ];
    }

    /**
     * Process the attempt's own events with the others' events in time order (ties: the others' first), then the others'
     * events up to a moment.
     *
     * @param array $events the attempt's own events, in order
     * @param float|null $until process the others' events up to this second after the own ones; null: none after them
     * @return int the number of own events processed
     */
    private function replay_shared(array $events, ?float $until): int {
        $i = 0;
        foreach ($events as $event) {
            $event = self::normalise_event((array) $event);
            if ($event['t'] !== null) {
                $this->others_until($event['t'], $i);
            }
            $this->process($i, $event);
            $i++;
        }
        if ($until !== null) {
            $this->others_until($until, $i);
        }
        return $i;
    }

    /**
     * Process the others' events not processed yet whose t is at most a moment.
     *
     * @param float $t seconds into the attempt
     * @param int $i index of the own event about to be processed (for the effects of what they cause)
     */
    private function others_until(float $t, int $i): void {
        $others = $this->shared['others'];
        while ($this->otherpos < count($others) && $others[$this->otherpos]['t'] <= $t) {
            $other = $others[$this->otherpos];
            $this->otherpos++;
            $this->owncontext = false;
            $this->advance($other['t'], $i);
            if ($this->stopped()) {
                return;
            }
            $this->other_rules($i, $other);
        }
    }

    /**
     * Another attempt's event in the room (DESIGN-shared-state §5): inside a session, it runs the rules' event and
     * carried_into triggers (pace checks keyed per by, once per by), and of their actions only meter_add, meter_set and
     * meter_decay on room meters take effect, on the room's values. It completes no task, hides nothing, fires no
     * fail_attempt, changes no fired flag and adds no effect. What its change does to this attempt's own meter (while
     * present: a threshold crossed) runs as this attempt's own.
     *
     * @param int $i index of the own event about to be processed (-1 before the attempt's second 0)
     * @param array $event the normalised event with by; the clock stands at its t
     */
    private function other_rules(int $i, array $event): void {
        if ($this->session === null || $this->session_at($event['t']) === null) {
            return;
        }
        $this->heavy_after_carry();
        if ($event['verb'] === 'took' && $event['type'] === 'object') {
            $this->heavy_took($event['by'], $event);
        }
        $this->heavy_carried($event);
        $by = $event['by'];
        // Together (stage 4): the other's part; a group it completes with this attempt in it is this attempt's own.
        $this->queue = [];
        $this->owncontext = true;
        if ($this->together_seen($by, $event)) {
            $this->unlock_pass(true);
            if (!$this->allreqfired && $this->all_required_completed()) {
                $this->allreqfired = true;
                $this->queue[] = ['on' => 'all_required_completed'];
            }
            $this->process_queue($i);
            if ($this->stopped()) {
                return;
            }
        }
        $this->owncontext = false;
        $seq = ++$this->otherseq;
        if ($event['verb'] === 'took' && $event['type'] === 'object') {
            $this->othertook[$by][$event['related'] !== '' ? $event['related'] : $event['id']] = $seq;
        }
        $triggers = [['on' => 'event', 'event' => $event]];
        $this->queue = [];
        if ($event['verb'] === 'carried' && $event['type'] === 'zone' && $event['related'] !== '') {
            $triggers[] = ['on' => 'carried_into', 'piece' => $event['related'], 'zone' => $event['id'],
                't' => $event['t'], 'i' => $seq];
            if ($this->is_wrong_goal($event['related'], $event['id'])) {
                $triggers[] = ['on' => 'laid_wrong'] + end($triggers);
            }
            $this->other_task_deliveries($by, $event, $seq);
        }
        foreach ($triggers as $trigger) {
            foreach ($this->rules as $rpos => $rule) {
                if ($this->stopped() || !$this->trigger_matches($trigger, $rule['on'])) {
                    continue;
                }
                $firedkey = $by . '|' . $rpos;
                if ($rule['once'] && isset($this->otherfired[$firedkey])) {
                    continue;
                }
                if (
                    $rule['when'] !== null && (!self::only_times($rule['when'])
                        || !conditions::holds($rule['when'], ['times' => $this->times, 'now' => $event['t']]))
                ) {
                    // What the other student has done or holds is not known here: only the room clock is.
                    continue;
                }
                if (in_array($trigger['on'], ['carried_into', 'laid_wrong'], true)) {
                    $interval = self::interval($rule['on']['min_interval'] ?? null) ?? self::DEFAULT_MIN_INTERVAL;
                    if (!$this->other_delivery_counts($by, $rpos, $trigger, $interval)) {
                        continue;
                    }
                }
                $this->otherfired[$firedkey] = true;
                foreach ($rule['actions'] as $action) {
                    $this->other_action($action);
                }
            }
        }
        if ($this->queue) {
            $this->process_queue($i);
        }
        $this->queue = [];
    }

    /**
     * One action of a rule run by another attempt's event: only a room meter's meter_add, meter_set or meter_decay,
     * on the room's value.
     *
     * @param array $action the action
     */
    private function other_action(array $action): void {
        $do = self::str($action['do'] ?? '');
        $id = self::str($action['meter'] ?? '');
        if (
            !in_array($do, ['meter_add', 'meter_set', 'meter_decay'], true) || !isset($this->roomids[$id])
                || !isset($this->roomstate[$id])
        ) {
            return;
        }
        if ($do === 'meter_decay') {
            $this->roomstate[$id]['rate'] = max(0.0, self::num($action['rate'] ?? 0, 0.0));
            return;
        }
        $value = $do === 'meter_add'
            ? $this->roomstate[$id]['value'] + self::num($action['amount'] ?? 0, 0.0)
            : self::num($action['value'] ?? 0, 0.0);
        $this->change_room_meter($id, $value, false);
    }

    /**
     * Whether another attempt's delivery counts for one rule (as delivery_counts(), keyed per by): the piece was taken
     * by that attempt after its last counted delivery into that zone for that rule, and min_interval seconds have passed.
     *
     * @param string $by the other attempt's key
     * @param int $rpos the rule's position
     * @param array $trigger the carried_into trigger (piece, zone, t, i: the event's sequence number)
     * @param float $interval min_interval in seconds
     * @return bool
     */
    private function other_delivery_counts(string $by, int $rpos, array $trigger, float $interval): bool {
        $piece = $trigger['piece'];
        $key = $by . '|' . $rpos . '|' . $piece . '|' . $trigger['zone'];
        $took = $this->othertook[$by][$piece] ?? null;
        $last = $this->otherdelivered[$key] ?? null;
        $ok = $took !== null && ($last === null || ($took > $last['i']
            && ($trigger['t'] === null || $last['t'] === null || $trigger['t'] - $last['t'] >= $interval - 1e-9)))
            && $this->heavy_enough($by, $piece);
        if ($ok) {
            $this->otherdelivered[$key] = ['i' => $trigger['i'], 't' => $trigger['t']];
        }
        return $ok;
    }

    /**
     * Reset the shared run state, then run the room from the first session that opened before the attempt's second 0 up
     * to it: its decay and the others' events before 0 (the attempt is not present then, so nothing of its own fires).
     */
    private function reset_shared(): void {
        $this->roomstate = [];
        $this->session = null;
        $this->active = false;
        $this->roompressure = $this->timepressure;
        $this->contributed = [];
        $this->pending = [];
        $this->owncontext = false;
        $this->otherpos = 0;
        $this->otherseq = 0;
        $this->othertook = [];
        $this->otherdelivered = [];
        $this->otherfired = [];
        $this->roomcount = [];
        $this->contributedtask = [];
        $first = 0.0;
        foreach ($this->shared['sessions'] as $session) {
            $first = min($first, $session['from']);
        }
        if ($first >= 0) {
            return;
        }
        $this->clock = $first;
        $this->sync_room();
        $breaks = array_values(array_filter($this->shared['breaks'], fn($b) => $b > $first && $b < 0));
        $others = $this->shared['others'];
        $b = 0;
        while (true) {
            $break = $breaks[$b] ?? null;
            $other = $this->otherpos < count($others) && $others[$this->otherpos]['t'] < 0 ? $others[$this->otherpos] : null;
            if ($break === null && $other === null) {
                break;
            }
            // A session that opens or closes at an event's second does so first: [from, to).
            if ($break !== null && ($other === null || $break <= $other['t'])) {
                $this->room_decay($break - $this->clock);
                $this->clock = $break;
                $this->sync_room();
                $b++;
                continue;
            }
            $this->room_decay($other['t'] - $this->clock);
            $this->clock = max($this->clock, $other['t']);
            $this->other_rules(-1, $other);
            $this->otherpos++;
        }
        $this->room_decay(0.0 - $this->clock);
        $this->clock = 0.0;
        $this->queue = [];
    }

    /**
     * Bring the room to the clock: the session open now (a new one starts at its starts, or each meter's start), the
     * room's time pressure now, and whether the attempt is present (joining or leaving).
     */
    private function sync_room(): void {
        $k = $this->session_at($this->clock);
        if ($k !== $this->session) {
            if ($this->active) {
                $this->leave();
            }
            $this->session = $k;
            $this->roomstate = [];
            // A room count starts at 0 with every session (nothing carries over, no starts for counts).
            $this->roomcount = $k === null ? [] : array_fill_keys(array_keys($this->roomtasks), 0);
            if ($k !== null) {
                $starts = $this->shared['sessions'][$k]['starts'];
                foreach ($this->shared['meters'] as $id) {
                    $meter = $this->meters[$id];
                    $this->roomstate[$id] = [
                        'value' => array_key_exists($id, $starts)
                            ? self::round7(max($meter['min'], min($meter['max'], $starts[$id]))) : $meter['start'],
                        'rate' => $meter['decay'],
                        'bucket' => $meter['max_rate'] === null ? 0.0 : $meter['max_rate'] * self::METER_WINDOW,
                        'filled' => $this->clock,
                    ];
                }
            }
        }
        $this->roompressure = $this->pressure_at($this->clock);
        $present = $k !== null && $this->present_at($this->clock);
        if ($present && !$this->active) {
            $this->join();
        } else if (!$present && $this->active) {
            $this->leave();
        }
    }

    /**
     * Joining: the room meters read the room's values from now; each threshold the switch passes fires in its direction.
     */
    private function join(): void {
        $this->active = true;
        foreach ($this->shared['meters'] as $id) {
            $this->cross_between($id, $this->meterstate[$id]['value'], $this->roomstate[$id]['value']);
        }
        // The room counts are this attempt's from now: one may already be reached (under the credit rule).
        $done = false;
        foreach (array_keys($this->roomtasks) as $pos) {
            $done = $this->room_task_check($pos) || $done;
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
     * Leaving: each room meter goes on as the attempt's own copy, from the room's value and rate.
     */
    private function leave(): void {
        foreach ($this->shared['meters'] as $id) {
            $this->meterstate[$id]['value'] = $this->roomstate[$id]['value'];
            $this->meterstate[$id]['rate'] = $this->roomstate[$id]['rate'];
        }
        foreach (array_keys($this->roomtasks) as $pos) {
            $this->owncount[$pos] = $this->roomcount[$pos] ?? $this->owncount[$pos];
        }
        $this->active = false;
        $this->pending = [];
    }

    /**
     * The room's meters down by their decay over some seconds (the room's time pressure), never below their minimum.
     *
     * @param float $seconds How long.
     */
    private function room_decay(float $seconds): void {
        if ($seconds <= 0) {
            return;
        }
        foreach ($this->roomstate as $id => $state) {
            $rate = $this->room_rate($id);
            if ($rate > 0) {
                $this->roomstate[$id]['value'] = self::round7(max($this->meters[$id]['min'], $state['value'] - $rate * $seconds));
                $this->note_value('r' . $id, $this->roomstate[$id]['value']);
            }
        }
    }

    /**
     * A meter's effective value and decay a second (time pressure applied): the room's while present, else its own.
     *
     * @param string|int $id The meter.
     * @return float[] [value, rate]
     */
    private function effective(string|int $id): array {
        if ($this->active && isset($this->roomids[$id])) {
            return [$this->roomstate[$id]['value'], $this->room_rate($id)];
        }
        return [$this->meterstate[$id]['value'], $this->own_rate($id)];
    }

    /**
     * advance() with room meters: as advance(), and it also stops at every second the room changes (a session opens or
     * closes, the attempt joins or leaves, the room's time pressure changes), so rates are steady between stops.
     *
     * @param float $to Seconds into the attempt.
     * @param int $i Index of the event about to be processed (the number of events, after them).
     */
    private function advance_shared(float $to, int $i): void {
        $this->owncontext = false;
        while (!$this->stopped()) {
            $this->queue = [];
            $this->sync_room();
            if ($this->queue) {
                $this->process_queue($i);
                if ($this->stopped()) {
                    return;
                }
            }
            $horizon = $to;
            foreach ($this->shared['breaks'] as $break) {
                if ($break > $this->clock) {
                    $horizon = min($to, $break);
                    break;
                }
            }
            $time = $this->next_time($horizon);
            if ($time === null && $horizon <= $this->clock) {
                return;
            }
            $next = null;
            foreach ($this->meters as $id => $meter) {
                [$value, $rate] = $this->effective($id);
                if ($rate <= 0) {
                    continue;
                }
                foreach ($meter['thresholds'] as $threshold) {
                    if ($threshold['up'] || $threshold['at'] >= $value || $threshold['at'] < $meter['min']) {
                        continue;
                    }
                    $when = $this->clock + ($value - $threshold['at']) / $rate;
                    if ($when <= $horizon && ($next === null || $when < $next['when'] - 1e-9)) {
                        $next = ['when' => $when, 'meter' => $id, 'threshold' => $threshold];
                    }
                }
            }
            if ($time !== null && ($next === null || $time['when'] <= $next['when'] + 1e-9)) {
                $this->decay_meters($time['when'] - $this->clock);
                $this->room_decay($time['when'] - $this->clock);
                $this->clock = max($this->clock, $time['when']);
                $this->timesfired[$time['name']] = true;
                $this->sightings = [];
                $this->queue = [];
                $this->queue[] = ['on' => 'time_reached', 'time' => $time['name']];
                $this->process_queue($i);
                continue;
            }
            $until = $next === null ? $horizon : $next['when'];
            $this->decay_meters($until - $this->clock);
            $this->room_decay($until - $this->clock);
            $this->clock = $until;
            if ($next === null) {
                // At a stop or at the end: the next round brings the room to it, then returns when nothing is left.
                $this->sightings = [];
                continue;
            }
            if ($this->active && isset($this->roomids[$next['meter']])) {
                $this->roomstate[$next['meter']]['value'] = $next['threshold']['at'];
            } else {
                $this->meterstate[$next['meter']]['value'] = $next['threshold']['at'];
            }
            $this->passed_by_clock((string)$next['meter'], $next['threshold']['id'], $i, $horizon);
        }
    }

    /**
     * The session open at a second ([from, to)), or null.
     *
     * @param float $t seconds into the attempt
     * @return int|null its index
     */
    private function session_at(float $t): ?int {
        foreach ($this->shared['sessions'] as $k => $session) {
            if ($session['from'] <= $t && $t < $session['to']) {
                return $k;
            }
        }
        return null;
    }

    /**
     * Whether the attempt's witnessed presence covers a second ([from, to)).
     *
     * @param float $t seconds into the attempt
     * @return bool
     */
    private function present_at(float $t): bool {
        foreach ($this->shared['present'] as [$from, $to]) {
            if ($from <= $t && $t < $to) {
                return true;
            }
        }
        return false;
    }

    /**
     * The room's time pressure at a second: the last step from at or before it; before any (or with none), the
     * attempt's own.
     *
     * @param float $t seconds into the attempt
     * @return float
     */
    private function pressure_at(float $t): float {
        $p = $this->timepressure;
        foreach ($this->shared['pressure'] as [$from, $value]) {
            if ($from > $t) {
                break;
            }
            $p = $value;
        }
        return $p;
    }

    /**
     * Set a room meter's room value (within its range, under its max_rate bucket, as change_meter()). A positive
     * meter_add or a meter_set by the attempt's own event while present that changes it is a contribution (credit).
     * While present, each threshold it passes fires, in the order passed.
     *
     * @param string|int $id The room meter.
     * @param float $value Its new value.
     * @param bool $credit Whether the change, if it changes the value, is the attempt's own contribution.
     */
    private function change_room_meter(string|int $id, float $value, bool $credit): void {
        $meter = $this->meters[$id];
        $old = $this->roomstate[$id]['value'];
        $new = self::round7(max($meter['min'], min($meter['max'], $value)));
        if ($new > $old && $meter['max_rate'] !== null) {
            $state = &$this->roomstate[$id];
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
        $this->roomstate[$id]['value'] = $new;
        $this->note_value('r' . $id, $new, true);
        $contributes = $credit && $this->active && $new !== $old;
        if ($contributes) {
            $this->contributed[$id] = true;
        }
        if ($this->active) {
            $this->cross_between($id, $old, $new);
        }
        if ($contributes) {
            $this->complete_pending($id);
        }
    }

    /**
     * Each threshold of a meter passed between two values fires, in the order passed (as change_meter()).
     *
     * @param string|int $id The meter.
     * @param float $old The value before.
     * @param float $new The value after.
     */
    private function cross_between(string|int $id, float $old, float $new): void {
        $passed = array_values(array_filter($this->meters[$id]['thresholds'], fn($t) => $t['up']
            ? $old < $t['at'] && $new >= $t['at'] : $old > $t['at'] && $new <= $t['at']));
        usort($passed, fn($a, $b) => $new >= $old ? $a['at'] <=> $b['at'] : $b['at'] <=> $a['at']);
        foreach ($passed as $threshold) {
            $this->crossed((string)$id, $threshold['id']);
        }
    }

    /**
     * The attempt contributed to a room meter while present: each room meter_reached on it that was crossed before (and
     * so waits) completes if the meter is still past its threshold in its direction.
     *
     * @param string|int $id The room meter.
     */
    private function complete_pending(string|int $id): void {
        $done = false;
        foreach (array_keys($this->pending) as $pos) {
            $objective = $this->objectives[$pos];
            if ($objective['meter'] !== (string)$id) {
                continue;
            }
            unset($this->pending[$pos]);
            if ($this->status[$pos] !== self::OBJECTIVE_AVAILABLE) {
                continue;
            }
            foreach ($this->meters[$id]['thresholds'] as $threshold) {
                if ($threshold['id'] !== $objective['threshold']) {
                    continue;
                }
                $value = $this->roomstate[$id]['value'];
                if ($threshold['up'] ? $value >= $threshold['at'] : $value <= $threshold['at']) {
                    $this->complete($pos, $objective['points']);
                    $done = true;
                }
                break;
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
     * The attempt's own counted delivery for a room collect (stage 2): while present it adds 1 to the room's count and is
     * a contribution, else 1 to the own count; then the task completes if its effective count is reached (credit rule).
     *
     * @param int $pos the room collect's position
     */
    private function own_room_delivery(int $pos): void {
        if ($this->active) {
            $this->roomcount[$pos]++;
            $this->contributedtask[$pos] = true;
            $this->room_task_check($pos);
            return;
        }
        $this->owncount[$pos]++;
        if ($this->owncount[$pos] >= $this->objectives[$pos]['count']) {
            $this->complete($pos, $this->objectives[$pos]['points']);
        }
    }

    /**
     * Complete a room collect if it is available and its count is reached: while present the room's count, with a
     * contribution of this attempt's (or credit present); else (alone) its own count. A reached count without a
     * contribution waits: a count never falls, so the next own counted delivery while present completes it.
     *
     * @param int $pos the room collect's position
     * @return bool whether it completed now
     */
    private function room_task_check(int $pos): bool {
        $objective = $this->objectives[$pos];
        if ($this->status[$pos] !== self::OBJECTIVE_AVAILABLE || !$this->mine($pos)) {
            return false;
        }
        if ($this->active) {
            if (
                ($this->roomcount[$pos] ?? 0) < $objective['count']
                    || ($objective['credit'] !== 'present' && empty($this->contributedtask[$pos]))
            ) {
                return false;
            }
        } else if ($this->owncount[$pos] < $objective['count']) {
            return false;
        }
        $this->complete($pos, $objective['points']);
        return true;
    }

    /**
     * Another attempt's delivery for the room collects (stage 2): into a task's zone, of a piece matching its targets
     * (or their group), taken by that attempt after its last counted delivery for that task and min_interval since (all
     * keyed per by and task), it adds 1 to the room's count. It completes nothing itself; while present, the room's count
     * is this attempt's, so a count it reaches may complete the task for this attempt (credit rule).
     *
     * @param string $by the other attempt's key
     * @param array $event the carried event (id: the zone, related: the piece, t)
     * @param int $seq the event's sequence number
     */
    private function other_task_deliveries(string $by, array $event, int $seq): void {
        $done = false;
        foreach (array_keys($this->roomtasks) as $pos) {
            $objective = $this->objectives[$pos];
            $piece = $event['related'];
            if (
                $event['id'] !== $objective['into'] || !isset($this->roomcount[$pos])
                    || (!in_array($piece, $objective['targets'], true)
                        && !in_array(self::group_of($piece), $objective['targets'], true))
            ) {
                continue;
            }
            $key = $by . '|o:' . $objective['id'] . '|' . $piece . '|' . $event['id'];
            $interval = $objective['min_interval'] ?? self::DEFAULT_MIN_INTERVAL;
            $took = $this->othertook[$by][$piece] ?? null;
            $last = $this->otherdelivered[$key] ?? null;
            $ok = $took !== null && ($last === null || ($took > $last['i']
                && ($event['t'] === null || $last['t'] === null || $event['t'] - $last['t'] >= $interval - 1e-9)));
            if (!$ok) {
                continue;
            }
            $this->otherdelivered[$key] = ['i' => $seq, 't' => $event['t']];
            $this->roomcount[$pos]++;
            if ($this->active && $this->room_task_check($pos)) {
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
     * Whether a task is withdrawn now: a required one never is, nor one that has earned its points.
     *
     * @param int $pos objective position
     * @return bool
     */
    private function is_withdrawn(int $pos): bool {
        $objective = $this->objectives[$pos];
        return isset($this->withdrawn[$objective['id']]) && !$objective['required']
            && $this->status[$pos] !== self::OBJECTIVE_COMPLETED && !isset($this->banked[$pos]);
    }

    /**
     * Build the result from the current run state (§4.4.1 Outputs).
     *
     * @return evaluation_result
     */
    private function build_result(): evaluation_result {
        $objectives = [];
        $maxpoints = 0.0;
        $notyours = [];
        $notdrawn = [];
        $withdrawn = [];
        foreach ($this->objectives as $pos => $objective) {
            if (!$this->mine($pos)) {
                // Another role's task, or on a card not drawn: reported locked, out of the points and the required counts.
                if ($this->cards->is_drawn($objective['id'])) {
                    $notyours[] = (string)$objective['id'];
                } else {
                    $notdrawn[] = (string)$objective['id'];
                }
                $objectives[$objective['id']] = [
                    'status' => self::OBJECTIVE_LOCKED,
                    'earned' => 0.0,
                    'points' => $objective['points'],
                    'required' => $objective['required'],
                    'hintsused' => count($this->hintsused[$pos]),
                ];
                continue;
            }
            if ($this->is_withdrawn($pos)) {
                $withdrawn[] = (string)$objective['id'];
            } else {
                $maxpoints += $objective['points'];
            }
            $objectives[$objective['id']] = [
                'status' => $this->status[$pos],
                'earned' => $this->earned_of($pos),
                'points' => $objective['points'],
                'required' => $objective['required'],
                'hintsused' => count($this->hintsused[$pos]),
            ] + (isset($this->banked[$pos]) ? ['before' => true] : []) + (isset($this->placed[$pos]) ? ['placed' => true] : []);
        }
        sort($withdrawn, SORT_STRING);
        sort($notdrawn, SORT_STRING);
        $maxpoints = self::round7($maxpoints);
        $earnedpoints = $this->earned_points();
        [$done, $total] = $this->required_counts(true);
        if ($maxpoints > 0) {
            $score = self::round5($earnedpoints / $maxpoints);
        } else if ($total > 0) {
            $score = self::round5($done / $total);
        } else {
            $score = 0.0;
        }
        $hidden = array_map('strval', array_keys($this->hidden + array_fill_keys($this->cards->held_back(), true)));
        sort($hidden, SORT_STRING);
        $items = array_map('strval', array_keys($this->items));
        sort($items, SORT_STRING);
        $meters = [];
        foreach ($this->meterstate as $id => $state) {
            $meters[(string)$id] = self::round7($this->shared !== null && $this->active && isset($this->roomids[$id])
                ? $this->roomstate[$id]['value'] : $state['value']);
        }
        $shared = null;
        if ($this->shared !== null) {
            $room = [];
            foreach ($this->roomstate as $id => $state) {
                $room[(string)$id] = self::round7($state['value']);
            }
            $contributed = [];
            foreach ($this->shared['meters'] as $id) {
                if (!empty($this->contributed[$id])) {
                    $contributed[] = (string)$id;
                }
            }
            $collect = [];
            foreach (array_keys($this->roomtasks) as $pos) {
                if (!empty($this->contributedtask[$pos])) {
                    $contributed[] = $this->objectives[$pos]['id'];
                }
                if (isset($this->roomcount[$pos])) {
                    $collect[$this->objectives[$pos]['id']] = $this->roomcount[$pos];
                }
            }
            $shared = ['contributed' => $contributed, 'room' => $room, 'collect' => $collect];
        }
        $roles = null;
        if ($this->roles !== null) {
            $held = $this->held_now();
            sort($held, SORT_STRING);
            sort($notyours, SORT_STRING);
            // The role taken (null before a claim) and whether the run is alone (never in a live room): the browser
            // offers every role not taken, and knows the server's 'alone' may only be that it has not yet seen the page.
            $roles = ['held' => $held, 'notyours' => $notyours, 'claimed' => $this->claimed, 'alone' => $this->alone];
            // The roles full for this attempt now, only when there are some (the browser's twin has no word of the
            // others' claims, and the shared fixtures keep the shape both give).
            $full = $this->full_roles();
            if ($full !== []) {
                $roles['full'] = $full;
            }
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
            shared: $shared,
            items: $items,
            roles: $roles,
            weather: $this->weather,
            dark: $this->dark,
            people: $this->people,
            claims: $this->claims,
            again: $this->startedagain === null ? null : ['round' => $this->round] + $this->startedagain,
            withdrawn: $withdrawn,
            shuffles: $this->hasshuffles ? $this->cards->states() : null,
            notdrawn: $notdrawn,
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
