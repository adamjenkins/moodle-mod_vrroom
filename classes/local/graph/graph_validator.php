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
 * Structural validator for vrroom-graph/1 task graphs.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

namespace mod_vrroom\local\graph;

use mod_vrroom\local\scene\conditions;
use mod_vrroom\local\scene\scene_validator;

/**
 * Structural validator for vrroom-graph/1 task graphs (contract §4.4).
 *
 * The client validator validate() in vrroomruntime_builtin/graph (runtime/builtin/amd/src/graph.js)
 * applies the same checks in the same order and returns the same messages (in English).
 *
 * Messages are mod_vrroom lang strings (graphcheck_*), in English word for word what the client
 * validator returns; callers wrap the first one in the 'invalidgraph' string.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class graph_validator {
    /** @var string The only supported schema identifier. */
    public const SCHEMA = 'vrroom-graph/1';

    /** @var string Pattern for every id (objective, rule, zone, interactable, spawn, scene). */
    public const ID_PATTERN = '/^[A-Za-z0-9_-]{1,64}$/D';

    /** @var string A thing that can be carried: an id, or one piece of a set, <id>#<n> (physics.set). */
    public const PIECE_PATTERN = '/^[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,4})?$/D';

    /** @var float Longest min_interval of a delivery, in seconds. */
    public const MAX_MIN_INTERVAL = 3600;

    /** @var string[] Objective types. */
    public const OBJECTIVE_TYPES = ['visit_zone', 'interact', 'answer_question', 'collect', 'sequence', 'meter_reached',
        'together'];

    /** @var string[] Rule trigger kinds. */
    public const TRIGGERS = ['start', 'event', 'objective_completed', 'objective_unlocked', 'all_required_completed',
        'meter', 'carried_into', 'laid_wrong', 'time_reached', 'together', 'card_done'];

    /** @var string Where a teleport sends a person who walks with the visitor from then on, from room to room. */
    public const WITH = '@visitor';

    /** @var string Where a teleport sends a person who goes back to their own place. */
    public const HOME = '@home';

    /** @var string[] Rule action kinds. */
    public const ACTIONS = ['show', 'hide', 'unlock', 'finish', 'teleport', 'play_media', 'open_question', 'meter_add',
        'meter_set', 'meter_decay', 'fail_attempt', 'remove_object', 'scale', 'light', 'say', 'sound', 'end_attempt', 'give',
        'take', 'weather', 'turn', 'move', 'ride', 'show_item', 'strike', 'draw', 'dark',
        'start_again'];

    /** @var string[] What a start_again may keep: each 'all' or a list of ids. */
    public const KEEPS = ['items', 'tasks'];

    /** @var string[] What a weather action may turn the room's weather to: clear, or a weather of contract C5. */
    public const WEATHER_TO = ['clear', 'rain', 'snow', 'autumn', 'winter', 'spring', 'summer', 'storm', 'mist',
        'sand', 'ash'];

    /** @var int Longest fade of a weather action, in seconds. */
    public const MAX_WEATHER_FADE = 120;

    /** @var int Longest the page keeps an action back (its delay), in seconds. */
    public const MAX_DELAY = 30;

    /** @var bool A hide action knows keepdone: a task that is completed stays in the student's list. */
    public const KEEPS_DONE = true;

    /** @var bool Rules can hear a locked touch, a hide can withdraw a task, a meter or a zone can be hidden. */
    public const HIDES_MORE = true;

    /** @var int Longest a person takes to come or go (over, on show and hide; a thing does so at once), in seconds. */
    public const MAX_FADE = 10;

    /**
     * @var bool A person moved by a rule can walk there (walk, on teleport), come and go on foot (by, on show and hide: a place,
     *      or for show the person they were until now), and an action can wait for the end of somebody's walk (after).
     */
    public const WALKS = true;

    /** @var bool Such a walk can be a hesitating one, at half the pace (slow). */
    public const WALKS_SLOWLY = true;

    /** @var bool An action that waits for somebody (after) waits for what they say as well, not only for their walk. */
    public const WAITS_FOR_WORDS = true;

    /** @var string[] The actions the page can keep back for some seconds: what a student sees, hears or is told. */
    public const DELAYED = ['show', 'hide', 'give', 'take', 'teleport', 'play_media', 'open_question', 'say', 'sound', 'light',
        'scale', 'turn', 'move', 'ride', 'show_item', 'strike', 'draw', 'dark'];

    /** @var int Fastest a turn action turns a thing, in turns a minute: one bright mark never flickers. */
    public const MAX_TURN_SPEED = 120;

    /** @var int Fastest a turn action plays a model's own animation, times its own pace. */
    public const MAX_CLIP_SPEED = 10;

    /** @var int Longest a turning thing takes to reach its speed, in seconds. */
    public const MAX_TURN_TIME = 10;

    /** @var int Most other tasks a rule waits for besides its own (and, on objective_completed). */
    public const MAX_AND = 7;

    /** @var int Latest moment of an animation at which it stands for whoever wants less movement (still), in seconds. */
    public const MAX_STILL = 600;

    /** @var int Longest name of a model's part or animation, in characters. */
    public const MAX_PART = 100;

    /** @var string[] The axes a thing turns about: the part's own. */
    public const TURN_AXES = ['x', 'y', 'z'];

    /** @var int Longest a scale action takes to reach its size, in seconds. */
    public const MAX_SCALE_TIME = 10;

    /** @var int longest a thing takes to its place, in seconds (move) */
    public const MAX_MOVE_TIME = 60;

    /** @var int Most meters in a graph. */
    public const MAX_METERS = 8;

    /** @var int Most thresholds on one meter. */
    public const MAX_THRESHOLDS = 8;

    /** @var int Most a meter may lose a second: the most the meter panel of the editor takes. */
    public const MAX_DECAY = 1000;

    /** @var int Fewest seconds a rule that sets its own meter back up must take to come round (fast_repeats()). */
    public const MIN_REPEAT = 1;

    /** @var string[] How a meter is shown to the student. */
    public const METER_SHOWN = ['none', 'bar', 'number'];

    /**
     * @var string[] Whose a meter is in a live room: each student's own, or one for the room ('shared' is read as
     *     'room', DESIGN-shared-state §3).
     */
    public const METER_SCOPES = ['personal', 'room', 'shared'];

    /** @var string[] What a meter does while its student is away: it runs on (the default), or waits for them. */
    public const METER_AWAY = ['run', 'wait'];

    /** @var string[] Whose a collect or meter_reached task is in a live room: each student's own, or the room's. */
    public const OBJECTIVE_SCOPES = ['personal', 'room'];

    /** @var string[] Who earns a room task: those present who contributed to it (default), or everyone present. */
    public const OBJECTIVE_CREDITS = ['contributed', 'present'];

    /** @var int Longest reason a fail_attempt gives, in Unicode code points. */
    public const MAX_FAIL_REASON = 255;

    /** @var int Longest label of a carried_into rule's list-view button, in Unicode code points. */
    public const MAX_CARRY_LABEL = 100;

    /** @var int Longest text a say effect speaks, in Unicode code points. */
    public const MAX_SAY = 500;

    /** @var float Largest fixed size a scale effect gives (times the object's own). */
    public const MAX_SCALE = 100;

    /** @var string A light effect's colour when it names none: firelight. */
    public const DEFAULT_LIGHT_COLOR = '#ffa040';

    /** @var string[] Short verbs of the vrroom-vocab/1 statement vocabulary (contract §4.3, Phase 2 §3.3). */
    public const VERBS = ['launched', 'initialized', 'terminated', 'entered', 'exited', 'interacted', 'answered',
        'completed', 'passed', 'failed', 'requested', 'reset', 'took', 'carried', 'showed', 'took_role'];

    /** @var string[] Object types of the vrroom-vocab/1 statement vocabulary (contract §4.3, Phase 2 §3.3). */
    public const OBJECT_TYPES = ['activity', 'scene', 'zone', 'object', 'question', 'objective', 'hint', 'rule', 'item',
        'role'];

    /** @var string[] Who holds the roles when the student is never in a live room: every role, or the one they took. */
    public const ROLES_ALONE = ['all', 'one'];

    /** @var string Pattern of a role's spot: a role-play place's name and its side, a or b. */
    public const ROLE_SPOT_PATTERN = '/^[^#]+#[ab]$/D';

    /**
     * @var string[] What a rule may hold. Anything else does nothing: the story check tells the maker, and the room is still
     *     saved and opened. So is a when that is no condition (conditions::check()): it never holds.
     */
    public const RULE_KEYS = ['id', 'on', 'when', 'once', 'actions'];

    /** @var int Longest time limit in seconds (seven days). */
    public const MAX_TIMELIMIT = 604800;

    /** @var int Most hints on one objective. */
    public const MAX_HINTS = 5;

    /** @var int Longest hint text, in Unicode code points. */
    public const MAX_HINT_TEXT = 1000;

    /**
     * Validate a decoded graph.
     *
     * @param array $graph decoded vrroom-graph/1 document (assoc arrays)
     * @param array|null $scenes the activity's scene documents, when known: a time_reached trigger must then name a time
     *     of one of their room clocks (DESIGN-airport-round §3); null: only the shape of the name is checked
     * @param bool $edited true for tasks a teacher saves in the editor: they are also checked for timers that are too fast
     *     (MAX_DECAY, MIN_REPEAT). Tasks that come from elsewhere (a restored or copied course, an imported world, a
     *     template) may be older than that check and come in as they are: the evaluator bounds what they cost.
     * @return string[] errors (graphcheck_* lang strings); [] = valid.
     */
    public static function validate(array $graph, ?array $scenes = null, bool $edited = false): array {
        $errors = [];
        if (!$edited) {
            array_walk_recursive($graph, function (&$value, $key): void {
                if (($key === 'decay' || $key === 'rate') && self::is_number($value)) {
                    $value = min($value, self::MAX_DECAY);
                }
            });
        }
        $times = null;
        if ($scenes !== null) {
            $times = [];
            foreach ($scenes as $scene) {
                $clock = is_array($scene) ? conditions::clean_clock($scene['clock'] ?? null) : null;
                $times += $clock === null ? [] : array_fill_keys(array_keys($clock['times']), true);
            }
        }

        if (($graph['schema'] ?? null) !== self::SCHEMA) {
            $errors[] = get_string('graphcheck_schema', 'mod_vrroom', self::SCHEMA);
        }

        if (array_key_exists('hidden', $graph)) {
            if (!self::is_list($graph['hidden'])) {
                $errors[] = get_string('graphcheck_hidden', 'mod_vrroom');
            } else {
                foreach ($graph['hidden'] as $k => $id) {
                    if (!self::is_id($id)) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "hidden[{$k}]");
                    }
                }
            }
        }

        if (array_key_exists('timelimit', $graph)) {
            $timelimit = $graph['timelimit'];
            if (!self::is_integer($timelimit) || $timelimit < 0 || $timelimit > self::MAX_TIMELIMIT) {
                $errors[] = get_string('graphcheck_timelimit', 'mod_vrroom', self::MAX_TIMELIMIT);
            }
        }

        // Locked tasks stay out of the student's list until they open (only the page does it: panels.js).
        // The rules hear a touch whose task is still locked; what a rule takes back is not said (announcer.js).
        foreach (['hide_locked', 'rules_while_locked', 'quiet_take'] as $key) {
            if (array_key_exists($key, $graph) && !is_bool($graph[$key])) {
                $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', $key);
            }
        }

        // Roles (DESIGN-shared-state, stage 3): role id => true, the first of a repeated id kept.
        $roleids = self::validate_roles($graph, $errors);

        $objectives = [];
        if (!array_key_exists('objectives', $graph) || !self::is_list($graph['objectives'])) {
            $errors[] = get_string('graphcheck_objectives', 'mod_vrroom');
        } else {
            $objectives = $graph['objectives'];
        }

        $rules = [];
        if (array_key_exists('rules', $graph)) {
            if (!self::is_list($graph['rules'])) {
                $errors[] = get_string('graphcheck_rules', 'mod_vrroom');
            } else {
                $rules = $graph['rules'];
            }
        }

        // Meters: meter id => [threshold id => true], the first of a repeated id kept.
        $meters = array_key_exists('meters', $graph) ? self::validate_meters($graph['meters'], $errors) : [];
        $roommeters = array_fill_keys(self::room_meters($graph), true);

        // Pass 1: objective ids, types and fields.
        $types = [];
        $slots = [];
        $hintids = [];
        foreach ($objectives as $k => $objective) {
            $where = "objectives[{$k}]";
            if (!self::is_object($objective)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
                continue;
            }
            $id = $objective['id'] ?? null;
            if (!self::is_id($id)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
            } else if (preg_match('/^[0-9]+$/D', $id) === 1) {
                // An all-digit id would turn the objectives map into a JSON list.
                $errors[] = get_string('graphcheck_alldigits', 'mod_vrroom', "{$where}.id");
            } else if (array_key_exists($id, $types)) {
                $errors[] = get_string('graphcheck_dupobjective', 'mod_vrroom', $id);
            } else {
                $types[$id] = is_string($objective['type'] ?? null) ? $objective['type'] : '';
            }
            $type = $objective['type'] ?? null;
            if (!is_string($type) || !in_array($type, self::OBJECTIVE_TYPES, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.type");
            }
            if (!is_string($objective['title'] ?? null)) {
                $errors[] = get_string('graphcheck_notstring', 'mod_vrroom', "{$where}.title");
            }
            if (
                array_key_exists('points', $objective)
                    && (!self::is_number($objective['points']) || $objective['points'] < 0)
            ) {
                $errors[] = get_string('graphcheck_notnegative', 'mod_vrroom', "{$where}.points");
            }
            if (array_key_exists('required', $objective) && !is_bool($objective['required'])) {
                $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.required");
            }
            if (array_key_exists('unlock', $objective)) {
                $unlock = $objective['unlock'];
                if (!self::is_object($unlock)) {
                    $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', "{$where}.unlock");
                } else {
                    if (array_key_exists('after', $unlock) && !self::is_id_list($unlock['after'], true)) {
                        $errors[] = get_string('graphcheck_idarray', 'mod_vrroom', "{$where}.unlock.after");
                    }
                    if (
                        array_key_exists('score_at_least', $unlock) && $unlock['score_at_least'] !== null
                            && !self::is_number($unlock['score_at_least'])
                    ) {
                        $errors[] = get_string('graphcheck_numberornull', 'mod_vrroom', "{$where}.unlock.score_at_least");
                    }
                }
            }
            if (array_key_exists('hints', $objective)) {
                self::validate_hints($objective['hints'], $type, $where, $hintids, $errors);
            }
            if (array_key_exists('pass_fraction', $objective) && $objective['pass_fraction'] !== null) {
                $passfraction = $objective['pass_fraction'];
                if ($type !== 'answer_question') {
                    $errors[] = get_string('graphcheck_passfractiononly', 'mod_vrroom', "{$where}.pass_fraction");
                } else if (!self::is_number($passfraction) || $passfraction <= 0 || $passfraction > 1) {
                    $errors[] = get_string('graphcheck_passfraction', 'mod_vrroom', "{$where}.pass_fraction");
                }
            }
            switch ($type) {
                case 'visit_zone':
                    if (!self::is_id($objective['zone'] ?? null)) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.zone");
                    }
                    if (
                        array_key_exists('scene', $objective) && $objective['scene'] !== null
                            && !self::is_id($objective['scene'])
                    ) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.scene");
                    }
                    break;
                case 'interact':
                    if (!self::is_id($objective['target'] ?? null)) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.target");
                    }
                    break;
                case 'answer_question':
                    $slot = $objective['slot'] ?? null;
                    if (!self::is_integer($slot) || $slot < 1) {
                        $errors[] = get_string('graphcheck_integerpositive', 'mod_vrroom', "{$where}.slot");
                    } else if (array_key_exists((int) $slot, $slots)) {
                        $errors[] = get_string('graphcheck_dupslot', 'mod_vrroom', (int) $slot);
                    } else {
                        $slots[(int) $slot] = true;
                    }
                    break;
                case 'collect':
                    $targets = $objective['targets'] ?? null;
                    if (!self::is_id_list($targets, false)) {
                        $errors[] = get_string('graphcheck_distinctids', 'mod_vrroom', "{$where}.targets");
                        break;
                    }
                    // Delivered into a zone (into), each delivery counts: the count may exceed the targets.
                    $into = array_key_exists('into', $objective) && $objective['into'] !== null;
                    $count = $objective['count'] ?? null;
                    if (!self::is_integer($count) || $count < 1 || (!$into && $count > count($targets))) {
                        $errors[] = $into ? get_string('graphcheck_integerpositive', 'mod_vrroom', "{$where}.count")
                            : get_string('graphcheck_counttargets', 'mod_vrroom', "{$where}.count");
                    }
                    if ($into && !self::is_id($objective['into'])) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.into");
                    }
                    self::validate_min_interval($objective, $where, $errors);
                    break;
                case 'together':
                    self::validate_together($objective, $where, $errors);
                    break;
                case 'sequence':
                    if (!self::is_id_list($objective['steps'] ?? null, false)) {
                        $errors[] = get_string('graphcheck_distinctids', 'mod_vrroom', "{$where}.steps");
                    }
                    break;
                case 'meter_reached':
                    self::validate_meter_ref($objective, $where, $meters, true, $errors);
                    if (
                        ($objective['scope'] ?? null) === 'room' && self::is_id($objective['meter'] ?? null)
                            && array_key_exists($objective['meter'], $meters)
                            && !array_key_exists($objective['meter'], $roommeters)
                    ) {
                        $errors[] = get_string('graphcheck_meterroom', 'mod_vrroom', "{$where}.meter");
                    }
                    break;
            }
            // Scope and credit (DESIGN-shared-state §3) are read on collect and meter_reached only (ignored elsewhere).
            if ($type === 'collect' || $type === 'meter_reached') {
                if (array_key_exists('scope', $objective) && !in_array($objective['scope'], self::OBJECTIVE_SCOPES, true)) {
                    $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.scope");
                } else if (
                    ($objective['scope'] ?? null) === 'room' && $type === 'collect'
                        && (!array_key_exists('into', $objective) || $objective['into'] === null)
                ) {
                    // A room counts deliveries into a zone (DESIGN-shared-state, stage 2).
                    $errors[] = get_string('graphcheck_roomneedsinto', 'mod_vrroom', "{$where}.scope");
                }
                if (
                    array_key_exists('credit', $objective)
                        && !in_array($objective['credit'], self::OBJECTIVE_CREDITS, true)
                ) {
                    $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.credit");
                }
            }
            if (array_key_exists('roles', $objective)) {
                $list = $objective['roles'];
                $known = self::is_id_list($list, false);
                foreach ($known ? $list : [] as $roleid) {
                    $known = $known && array_key_exists($roleid, $roleids);
                }
                if (!$known) {
                    $errors[] = get_string('graphcheck_taskroles', 'mod_vrroom', "{$where}.roles");
                }
            }
        }

        // Pass 2: objective references.
        $after = [];
        foreach ($objectives as $k => $objective) {
            if (!self::is_object($objective) || !self::is_id($objective['id'] ?? null)) {
                continue;
            }
            $where = "objectives[{$k}]";
            $id = $objective['id'];
            $edges = [];
            $unlock = $objective['unlock'] ?? null;
            if (self::is_object($unlock) && self::is_id_list($unlock['after'] ?? [], true)) {
                foreach ($unlock['after'] ?? [] as $ref) {
                    if (!array_key_exists($ref, $types)) {
                        $errors[] = get_string(
                            'graphcheck_unknownobjective',
                            'mod_vrroom',
                            (object)['where' => "{$where}.unlock.after", 'ref' => $ref]
                        );
                    } else {
                        $edges[] = $ref;
                    }
                }
            }
            if (!array_key_exists($id, $after)) {
                $after[$id] = $edges;
            }
            if (($objective['type'] ?? null) === 'sequence' && self::is_id_list($objective['steps'] ?? null, false)) {
                foreach ($objective['steps'] as $ref) {
                    if ($ref === $id) {
                        $errors[] = get_string('graphcheck_stepsself', 'mod_vrroom', "{$where}.steps");
                    } else if (!array_key_exists($ref, $types)) {
                        $errors[] = get_string(
                            'graphcheck_unknownobjective',
                            'mod_vrroom',
                            (object)['where' => "{$where}.steps", 'ref' => $ref]
                        );
                    } else if ($types[$ref] === 'sequence') {
                        $errors[] = get_string(
                            'graphcheck_stepssequence',
                            'mod_vrroom',
                            (object)['where' => "{$where}.steps", 'ref' => $ref]
                        );
                    }
                }
            }
        }

        // Pass 3: no cycle in the unlock.after graph (depth-first search in graph order).
        $state = [];
        foreach (array_keys($after) as $start) {
            self::find_cycles((string) $start, $after, $state, $errors);
        }

        // Things in a random order: shuffle id => its cards' ids.
        $shuffles = self::validate_shuffles($graph, $objectives, $types, $errors);
        $defs = shuffles::of($graph);

        // Rules.
        $ruleids = [];
        $again = self::starts_again($graph);
        $shared = $again ? self::room_meters($graph) : [];
        foreach ($rules as $k => $rule) {
            $where = "rules[{$k}]";
            if (!self::is_object($rule)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
                continue;
            }
            $id = $rule['id'] ?? null;
            if (!self::is_id($id)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
            } else if (array_key_exists($id, $ruleids)) {
                $errors[] = get_string('graphcheck_duprule', 'mod_vrroom', $id);
            } else {
                $ruleids[$id] = true;
            }
            if (array_key_exists('once', $rule) && !is_bool($rule['once'])) {
                $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.once");
            }
            self::validate_trigger($rule['on'] ?? null, "{$where}.on", $types, $meters, $errors, $times, $shuffles);
            $actions = $rule['actions'] ?? null;
            if (!self::is_list($actions) || !$actions) {
                $errors[] = get_string('graphcheck_nonemptyarray', 'mod_vrroom', "{$where}.actions");
                continue;
            }
            $carried = self::is_object($rule['on'] ?? null)
                && in_array($rule['on']['on'] ?? null, ['carried_into', 'laid_wrong'], true);
            foreach ($actions as $a => $whole) {
                if (!self::validate_card_refs($whole, "{$where}.actions[{$a}]", $defs, $errors)) {
                    continue;
                }
                // One that asks for a card is checked with what each card would put into it; the same problem is told once.
                $found = [];
                foreach (shuffles::variants($whole, $defs) as $action) {
                    self::validate_action($action, "{$where}.actions[{$a}]", $types, $slots, $meters, $found);
                    if (self::is_object($action) && ($action['do'] ?? null) === 'remove_object') {
                        $object = $action['object'] ?? null;
                        if ($object === 'carried' && !$carried) {
                            $found[] = get_string('graphcheck_carriedtrigger', 'mod_vrroom', "{$where}.actions[{$a}].object");
                        } else if ($object !== 'carried' && (!is_string($object) || !preg_match(self::PIECE_PATTERN, $object))) {
                            $found[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.actions[{$a}].object");
                        }
                    }
                    if (
                        self::is_object($action) && in_array($action['do'] ?? null, ['meter_add', 'meter_set', 'meter_decay'], true)
                            && in_array($action['meter'] ?? null, $shared, true)
                            && (self::restarts($rule) || ($rule['on']['on'] ?? null) === 'start')
                    ) {
                        $found[] = get_string('graphcheck_againshared', 'mod_vrroom', "{$where}.actions[{$a}].meter");
                    }
                    if (self::is_object($action) && ($action['do'] ?? null) === 'start_again') {
                        if (($rule['on']['on'] ?? null) === 'start') {
                            $found[] = get_string('graphcheck_againstart', 'mod_vrroom', "{$where}.actions[{$a}]");
                        }
                        self::validate_start_again($action, "{$where}.actions[{$a}]", $types, $found);
                    }
                }
                array_push($errors, ...array_values(array_unique($found)));
            }
        }
        foreach ($edited ? self::fast_repeats($graph['meters'] ?? null, $rules) : [] as $k) {
            $errors[] = get_string(
                'graphcheck_repeat',
                'mod_vrroom',
                (object)['where' => "rules[{$k}]", 'min' => self::MIN_REPEAT]
            );
        }

        return $errors;
    }

    /**
     * Whether a rule starts the room again.
     *
     * @param mixed $rule decoded rule
     * @return bool
     */
    public static function restarts(mixed $rule): bool {
        $actions = is_array($rule) && is_array($rule['actions'] ?? null) ? $rule['actions'] : [];
        return (bool)array_filter($actions, fn($action) => is_array($action) && ($action['do'] ?? null) === 'start_again');
    }

    /**
     * Whether some rule of a graph starts the room again.
     *
     * @param array $graph decoded graph
     * @return bool
     */
    public static function starts_again(array $graph): bool {
        return (bool)array_filter(is_array($graph['rules'] ?? null) ? $graph['rules'] : [], [self::class, 'restarts']);
    }

    /**
     * Validate a start_again: where the student begins, and what is kept.
     *
     * @param array $action the action
     * @param string $where path for messages
     * @param array $types objective id => type
     * @param string[] $errors errors, appended to
     */
    private static function validate_start_again(array $action, string $where, array $types, array &$errors): void {
        if (!self::is_id($action['target'] ?? null)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.target");
        }
        if (!array_key_exists('keep', $action)) {
            return;
        }
        $keep = $action['keep'];
        if (!self::is_object($keep)) {
            $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', "{$where}.keep");
            return;
        }
        foreach ($keep as $what => $list) {
            if (!in_array($what, self::KEEPS, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.keep.{$what}");
            } else if ($list !== 'all' && !self::is_id_list($list, true)) {
                $errors[] = get_string('graphcheck_keep', 'mod_vrroom', "{$where}.keep.{$what}");
            } else if ($what === 'tasks' && is_array($list)) {
                foreach ($list as $ref) {
                    if (!array_key_exists($ref, $types)) {
                        $errors[] = get_string(
                            'graphcheck_unknownobjective',
                            'mod_vrroom',
                            (object)['where' => "{$where}.keep.tasks", 'ref' => $ref]
                        );
                    }
                }
            }
        }
    }

    /**
     * The conditions of a graph's rules (their when), in graph order.
     *
     * @param array $graph decoded graph
     * @return array[] rule position => condition
     */
    public static function rule_conditions(array $graph): array {
        $rules = is_array($graph['rules'] ?? null) ? $graph['rules'] : [];
        return array_filter(array_map(fn($rule) => is_array($rule) ? ($rule['when'] ?? null) : null, $rules), 'is_array');
    }

    /**
     * The rules that come round too fast: run every time their meter runs down to a threshold, they put it back up to where
     * it is down again in under MIN_REPEAT seconds, at the fastest it ever runs down. One that starts the room again puts it at
     * its start, and runs every time.
     *
     * @param mixed $list the graph's meters
     * @param array $rules the graph's rules
     * @return int[] their positions
     */
    private static function fast_repeats(mixed $list, array $rules): array {
        $meters = [];
        $rates = [];
        foreach (is_array($list) ? $list : [] as $meter) {
            if (is_array($meter) && self::is_id($meter['id'] ?? null) && !array_key_exists($meter['id'], $meters)) {
                $meters[$meter['id']] = $meter;
                $rates[$meter['id']] = self::is_number($meter['decay'] ?? null) ? $meter['decay'] : 0;
            }
        }
        $actionsof = fn(mixed $rule): array => is_array($rule) && is_array($rule['actions'] ?? null)
            ? array_filter($rule['actions'], fn($action) => is_array($action) && self::is_id($action['meter'] ?? null)) : [];
        foreach ($rules as $rule) {
            foreach ($actionsof($rule) as $action) {
                $id = $action['meter'];
                if (($action['do'] ?? null) === 'meter_decay' && isset($rates[$id]) && self::is_number($action['rate'] ?? null)) {
                    $rates[$id] = max($rates[$id], $action['rate']);
                }
            }
        }
        $fast = [];
        foreach ($rules as $k => $rule) {
            $again = self::restarts($rule);
            $on = is_array($rule) && ($again || ($rule['once'] ?? null) === false) && is_array($rule['on'] ?? null)
                ? $rule['on'] : [];
            $id = $on['meter'] ?? null;
            if (($on['on'] ?? null) !== 'meter' || !self::is_id($id) || !isset($meters[$id]) || $rates[$id] <= 0) {
                continue;
            }
            $thresholds = is_array($meters[$id]['thresholds'] ?? null) ? $meters[$id]['thresholds'] : [];
            $named = array_filter($thresholds, fn($t) => is_array($t) && ($t['id'] ?? null) === ($on['threshold'] ?? ''));
            $threshold = reset($named);
            if (!$threshold || ($threshold['direction'] ?? null) !== 'down' || !self::is_number($threshold['at'] ?? null)) {
                continue;
            }
            $max = self::is_number($meters[$id]['max'] ?? null) ? $meters[$id]['max'] : 100;
            $value = $threshold['at'];
            foreach ($actionsof($rule) as $action) {
                if ($action['meter'] !== $id) {
                    continue;
                }
                if (($action['do'] ?? null) === 'meter_set' && self::is_number($action['value'] ?? null)) {
                    $value = min($max, $action['value']);
                } else if (($action['do'] ?? null) === 'meter_add' && self::is_number($action['amount'] ?? null)) {
                    $value = min($max, $value + $action['amount']);
                }
            }
            if ($again) {
                $value = self::is_number($meters[$id]['start'] ?? null) ? $meters[$id]['start'] : $threshold['at'];
            }
            if ($value > $threshold['at'] && ($value - $threshold['at']) / $rates[$id] < self::MIN_REPEAT) {
                $fast[] = $k;
            }
        }
        return $fast;
    }

    /**
     * Validate an objective's hints list.
     *
     * @param mixed $hints the objective's hints value
     * @param mixed $type the objective's type value
     * @param string $where path for messages
     * @param array $hintids hint id => true over all objectives seen so far, appended to
     * @param string[] $errors errors, appended to
     */
    private static function validate_hints(
        mixed $hints,
        mixed $type,
        string $where,
        array &$hintids,
        array &$errors
    ): void {
        if (!self::is_list($hints) || count($hints) > self::MAX_HINTS) {
            $errors[] = get_string(
                'graphcheck_hints',
                'mod_vrroom',
                (object)['where' => "{$where}.hints", 'max' => self::MAX_HINTS]
            );
            return;
        }
        if ($type === 'sequence' && $hints) {
            $errors[] = get_string('graphcheck_hintssequence', 'mod_vrroom', "{$where}.hints");
            return;
        }
        foreach ($hints as $j => $hint) {
            if (!self::is_object($hint)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', "{$where}.hints[{$j}]");
                continue;
            }
            $hintid = $hint['id'] ?? null;
            if (!self::is_id($hintid)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.hints[{$j}].id");
            } else if (array_key_exists($hintid, $hintids)) {
                $errors[] = get_string('graphcheck_duphint', 'mod_vrroom', $hintid);
            } else {
                $hintids[$hintid] = true;
            }
            $text = $hint['text'] ?? null;
            if (!is_string($text) || $text === '' || mb_strlen($text, 'UTF-8') > self::MAX_HINT_TEXT) {
                $errors[] = get_string(
                    'graphcheck_textlength',
                    'mod_vrroom',
                    (object)['where' => "{$where}.hints[{$j}].text", 'max' => self::MAX_HINT_TEXT]
                );
            }
            if (
                array_key_exists('penalty', $hint)
                    && (!self::is_number($hint['penalty']) || $hint['penalty'] < 0)
            ) {
                $errors[] = get_string('graphcheck_notnegative', 'mod_vrroom', "{$where}.hints[{$j}].penalty");
            }
        }
    }

    /**
     * Validate a rule trigger.
     *
     * @param mixed $on trigger definition
     * @param string $where path for messages
     * @param array $types objective id => type
     * @param array $meters meter id => [threshold id => true]
     * @param string[] $errors errors, appended to
     * @param array|null $times the rooms' clock time names => true; null when the rooms are not known here
     * @param array $shuffles shuffle id => [card id => true]
     */
    private static function validate_trigger(
        mixed $on,
        string $where,
        array $types,
        array $meters,
        array &$errors,
        ?array $times = null,
        array $shuffles = []
    ): void {
        if (!self::is_object($on)) {
            $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
            return;
        }
        $kind = $on['on'] ?? null;
        if (!is_string($kind) || !in_array($kind, self::TRIGGERS, true)) {
            $errors[] = get_string('graphcheck_unknowntrigger', 'mod_vrroom', "{$where}.on");
            return;
        }
        switch ($kind) {
            case 'event':
                if (
                    array_key_exists('verb', $on) && $on['verb'] !== null
                        && (!is_string($on['verb']) || !in_array($on['verb'], self::VERBS, true))
                ) {
                    $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.verb");
                }
                if (
                    array_key_exists('type', $on) && $on['type'] !== null
                        && (!is_string($on['type']) || !in_array($on['type'], self::OBJECT_TYPES, true))
                ) {
                    $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.type");
                }
                if (array_key_exists('id', $on) && $on['id'] !== null && !self::is_id($on['id'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
                }
                break;
            case 'objective_completed':
            case 'objective_unlocked':
                $ref = $on['objective'] ?? null;
                if (!self::is_id($ref)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.objective");
                } else if (!array_key_exists($ref, $types)) {
                    $errors[] = get_string(
                        'graphcheck_unknownobjective',
                        'mod_vrroom',
                        (object)['where' => "{$where}.objective", 'ref' => $ref]
                    );
                }
                if ($kind === 'objective_completed' && array_key_exists('and', $on)) {
                    self::validate_and($on, "{$where}.and", $types, $errors);
                }
                break;
            case 'meter':
                self::validate_meter_ref($on, $where, $meters, true, $errors);
                break;
            case 'carried_into':
                if (!is_string($on['object'] ?? null) || !preg_match(self::PIECE_PATTERN, $on['object'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.object");
                }
                if (!self::is_id($on['zone'] ?? null)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.zone");
                }
                self::validate_min_interval($on, $where, $errors);
                // What the list view's button says (else "Carry <thing> to <zone>").
                if (
                    array_key_exists('label', $on) && (!is_string($on['label']) || trim($on['label']) === ''
                        || mb_strlen($on['label'], 'UTF-8') > self::MAX_CARRY_LABEL)
                ) {
                    $errors[] = get_string(
                        'graphcheck_textlength',
                        'mod_vrroom',
                        (object)['where' => "{$where}.label", 'max' => self::MAX_CARRY_LABEL]
                    );
                }
                break;
            case 'laid_wrong':
                // A thing let go in the goal of another: one thing or any, in one zone or in any.
                if (isset($on['object']) && (!is_string($on['object']) || !preg_match(self::PIECE_PATTERN, $on['object']))) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.object");
                }
                if (isset($on['zone']) && !self::is_id($on['zone'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.zone");
                }
                self::validate_min_interval($on, $where, $errors);
                break;
            case 'together':
                self::validate_together($on, $where, $errors);
                break;
            case 'card_done':
                $cards = is_string($on['shuffle'] ?? null) ? $shuffles[$on['shuffle']] ?? null : null;
                if ($cards === null) {
                    $errors[] = get_string('graphcheck_unknownshuffle', 'mod_vrroom', (object)['where' => "{$where}.shuffle",
                        'ref' => is_scalar($on['shuffle'] ?? null) ? (string)$on['shuffle'] : '']);
                    break;
                }
                if (isset($on['card']) && (!is_string($on['card']) || !isset($cards[$on['card']]))) {
                    $errors[] = get_string('graphcheck_shufflecard', 'mod_vrroom', "{$where}.card");
                }
                $place = $on['place'] ?? null;
                if (
                    $place !== null && $place !== 'last'
                        && (!self::is_integer($place) || $place < 1 || $place > count($cards))
                ) {
                    $errors[] = get_string('graphcheck_shuffleplace', 'mod_vrroom', "{$where}.place");
                }
                break;
            case 'time_reached':
                // A time of the room clock comes (DESIGN-airport-round §3): once an attempt, never for one that never
                // comes.
                $time = $on['time'] ?? null;
                if (!is_string($time) || !preg_match(conditions::TIME_PATTERN, $time)) {
                    $errors[] = get_string('graphcheck_timename', 'mod_vrroom', "{$where}.time");
                } else if ($times !== null && !isset($times[$time])) {
                    $errors[] = get_string(
                        'graphcheck_timeunknown',
                        'mod_vrroom',
                        (object)['where' => "{$where}.time", 'time' => $time]
                    );
                }
                break;
        }
    }

    /**
     * Validate the graph's shuffles.
     *
     * @param array $graph the graph
     * @param array $objectives its objectives
     * @param array $types objective id => type
     * @param string[] $errors errors, appended to
     * @return array shuffle id => [card id => true]
     */
    private static function validate_shuffles(array $graph, array $objectives, array $types, array &$errors): array {
        $known = [];
        if (!array_key_exists('shuffles', $graph)) {
            return $known;
        }
        if (!self::is_list($graph['shuffles']) || count($graph['shuffles']) > shuffles::MAX_SHUFFLES) {
            $errors[] = get_string('graphcheck_shuffles', 'mod_vrroom', shuffles::MAX_SHUFFLES);
            return $known;
        }
        $tasks = [];
        foreach ($graph['shuffles'] as $k => $shuffle) {
            $where = "shuffles[{$k}]";
            if (!self::is_object($shuffle)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
                continue;
            }
            $id = $shuffle['id'] ?? null;
            if (!self::is_id($id)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
            } else if (preg_match('/^[0-9]+$/D', $id) === 1) {
                $errors[] = get_string('graphcheck_alldigits', 'mod_vrroom', "{$where}.id");
            } else if (isset($known[$id])) {
                $errors[] = get_string('graphcheck_notunique', 'mod_vrroom', "{$where}.id");
            }
            if (isset($shuffle['name']) && !is_string($shuffle['name'])) {
                $errors[] = get_string('graphcheck_notstring', 'mod_vrroom', "{$where}.name");
            }
            $ids = [];
            $cards = $shuffle['cards'] ?? null;
            if (!self::is_list($cards) || !$cards || count($cards) > shuffles::MAX_CARDS) {
                $errors[] = get_string(
                    'graphcheck_shufflecards',
                    'mod_vrroom',
                    (object)['where' => "{$where}.cards", 'max' => shuffles::MAX_CARDS]
                );
            } else {
                foreach ($cards as $c => $card) {
                    self::validate_card($card, "{$where}.cards[{$c}]", $types, $ids, $tasks, $errors);
                }
                self::validate_draw($shuffle, $where, $objectives, $ids, $errors);
            }
            if (self::is_id($id) && preg_match('/^[0-9]+$/D', $id) !== 1) {
                $known[$id] ??= $ids;
            }
        }
        foreach ($objectives as $k => $objective) {
            $steps = self::is_object($objective) && ($objective['type'] ?? null) === 'sequence' ? $objective['steps'] ?? [] : [];
            if (is_array($steps) && array_filter($steps, fn($ref): bool => is_string($ref) && isset($tasks[$ref]))) {
                $errors[] = get_string('graphcheck_shufflestep', 'mod_vrroom', "objectives[{$k}].steps");
            }
        }
        return $known;
    }

    /**
     * Validate one card of a shuffle.
     *
     * @param mixed $card the card
     * @param string $where path of the card
     * @param array $types objective id => type
     * @param array $ids the shuffle's cards so far (id => true), filled here
     * @param array $tasks every shuffle's tasks so far (id => true), filled here
     * @param string[] $errors errors, appended to
     */
    private static function validate_card(
        mixed $card,
        string $where,
        array $types,
        array &$ids,
        array &$tasks,
        array &$errors
    ): void {
        if (!self::is_object($card)) {
            $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
            return;
        }
        $id = $card['id'] ?? null;
        if (!self::is_id($id)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
        } else if (isset($ids[$id])) {
            $errors[] = get_string('graphcheck_notunique', 'mod_vrroom', "{$where}.id");
        } else {
            $ids[$id] = true;
        }
        $task = $card['task'] ?? null;
        if ($task !== null) {
            if (!self::is_id($task)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.task");
            } else if (!array_key_exists($task, $types)) {
                $errors[] = get_string(
                    'graphcheck_unknownobjective',
                    'mod_vrroom',
                    (object)['where' => "{$where}.task", 'ref' => $task]
                );
            } else if (isset($tasks[$task])) {
                $errors[] = get_string('graphcheck_shuffletask', 'mod_vrroom', "{$where}.task");
            }
            if (self::is_id($task)) {
                $tasks[$task] = true;
            }
        }
        if (isset($card['shows']) && !self::is_id_list($card['shows'], true)) {
            $errors[] = get_string('graphcheck_idarray', 'mod_vrroom', "{$where}.shows");
        }
        // What the card holds: its things (ids and numbers) and its words.
        $seen = [];
        foreach (['things', 'words'] as $list) {
            if (!isset($card[$list])) {
                continue;
            }
            if (!self::is_object($card[$list])) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', "{$where}.{$list}");
                continue;
            }
            foreach ($card[$list] as $key => $value) {
                $right = $list === 'words'
                    ? is_string($value) && mb_strlen($value, 'UTF-8') <= shuffles::MAX_WORDS
                    : self::is_number($value) || (is_string($value) && preg_match(shuffles::THING_PATTERN, $value) === 1);
                if (
                    preg_match(shuffles::KEY_PATTERN, (string)$key) !== 1 || !$right || isset($seen[$key])
                        || count($seen) >= shuffles::MAX_KEYS
                ) {
                    $errors[] = get_string('graphcheck_shufflekey', 'mod_vrroom', "{$where}.{$list}.{$key}");
                }
                $seen[$key] = true;
            }
        }
    }

    /**
     * Validate how a shuffle is drawn: how many cards, the first and the last, and whether what the draw may swap is worth the
     * same.
     *
     * @param array $shuffle the shuffle, its cards checked
     * @param string $where path of the shuffle
     * @param array $objectives the graph's objectives
     * @param array $ids its cards (id => true)
     * @param string[] $errors errors, appended to
     */
    private static function validate_draw(array $shuffle, string $where, array $objectives, array $ids, array &$errors): void {
        $ends = array_filter(['first', 'last'], fn(string $end): bool => isset($shuffle[$end]));
        foreach ($ends as $end) {
            if (
                !is_string($shuffle[$end]) || !isset($ids[$shuffle[$end]])
                    || ($end === 'last' && $shuffle['last'] === ($shuffle['first'] ?? null))
            ) {
                $errors[] = get_string('graphcheck_shufflecard', 'mod_vrroom', "{$where}.{$end}");
            }
        }
        $least = max(1, count($ends));
        $cards = array_filter($shuffle['cards'], [self::class, 'is_object']);
        $take = $shuffle['take'] ?? null;
        if ($take !== null && (!self::is_integer($take) || $take < $least || $take > count($cards))) {
            $errors[] = get_string(
                'graphcheck_shuffletake',
                'mod_vrroom',
                (object)['where' => "{$where}.take", 'min' => $least, 'max' => count($cards)]
            );
        }
        if (isset($shuffle['reveal']) && !in_array($shuffle['reveal'], ['next', 'all'], true)) {
            $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.reveal");
        }
        foreach (['clears', 'same'] as $key) {
            if (isset($shuffle[$key]) && !is_bool($shuffle[$key])) {
                $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.{$key}");
            }
        }
        if (($shuffle['reveal'] ?? null) !== 'all' && array_filter($cards, fn(array $card): bool => !isset($card['task']))) {
            $errors[] = get_string('graphcheck_shuffleeach', 'mod_vrroom', $where);
        }
        if ($take !== null && self::is_integer($take) && $take < count($cards)) {
            $worth = [];
            foreach ($cards as $card) {
                $id = $card['id'] ?? null;
                if ($id === ($shuffle['first'] ?? false) || $id === ($shuffle['last'] ?? false)) {
                    continue;
                }
                $worth[''] = $worth[''] ?? false;
                $key = '';
                foreach (isset($card['task']) ? $objectives : [] as $objective) {
                    if (self::is_object($objective) && ($objective['id'] ?? null) === $card['task']) {
                        $points = $objective['points'] ?? 0;
                        $key = (self::is_number($points) ? (float)$points : 0.0) . ' '
                            . (int)(($objective['required'] ?? 0) === true);
                        break;
                    }
                }
                $worth[$key] = true;
            }
            if (count(array_filter($worth)) > 1) {
                $errors[] = get_string('graphcheck_shufflesame', 'mod_vrroom', $where);
            }
        }
    }

    /**
     * Validate the card references of an action. It is worked out whenever its rule fires, so it may ask for no more than
     * shuffles::MAX_REFS; and one that no card fits could not be checked at all.
     *
     * @param mixed $action the action
     * @param string $where path of the action
     * @param array $defs shuffles::of() the graph
     * @param string[] $errors errors, appended to
     * @return bool whether the action itself can be checked
     */
    private static function validate_card_refs(mixed $action, string $where, array $defs, array &$errors): bool {
        $refs = shuffles::refs($action);
        if (count($refs) > shuffles::MAX_REFS) {
            $errors[] = get_string(
                'graphcheck_shufflerefs',
                'mod_vrroom',
                (object)['where' => $where, 'max' => shuffles::MAX_REFS]
            );
            return false;
        }
        $before = count($errors);
        foreach ($refs as [$ref, $parts]) {
            $def = $parts === null ? null : $defs[$parts[0]] ?? null;
            if ($parts !== null && $def === null) {
                $errors[] = get_string(
                    'graphcheck_unknownshuffle',
                    'mod_vrroom',
                    (object)['where' => $where, 'ref' => $parts[0]]
                );
            } else if (
                $parts === null || ($parts[1] === ''
                    && !array_filter($def['cards'], fn(array $card): bool => isset($card['fields'][$parts[3]])))
            ) {
                $errors[] = get_string('graphcheck_shuffleref', 'mod_vrroom', (object)['where' => $where, 'ref' => $ref]);
            }
        }
        if (!$refs || shuffles::variants($action, $defs)) {
            return true;
        }
        if (count($errors) === $before) {
            // Each is on a card, but no card has them all.
            $all = implode(' ', array_unique(array_column($refs, 0)));
            $errors[] = get_string('graphcheck_shuffleref', 'mod_vrroom', (object)['where' => $where, 'ref' => $all]);
        }
        return false;
    }

    /**
     * Validate the other tasks a rule waits for: it starts when all are done.
     *
     * @param array $on trigger definition
     * @param string $where path of the list, for messages
     * @param array $types objective id => type
     * @param string[] $errors errors, appended to
     */
    private static function validate_and(array $on, string $where, array $types, array &$errors): void {
        $others = $on['and'];
        if (
            !is_array($others) || !array_is_list($others) || !$others || count($others) > self::MAX_AND
                || in_array($on['objective'] ?? null, $others, true)
                || count(array_unique($others, SORT_REGULAR)) !== count($others)
        ) {
            $errors[] = get_string('graphcheck_andtasks', 'mod_vrroom', (object)['where' => $where, 'max' => self::MAX_AND]);
            return;
        }
        foreach ($others as $i => $ref) {
            if (!self::is_id($ref)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}[{$i}]");
            } else if (!array_key_exists($ref, $types)) {
                $errors[] = get_string(
                    'graphcheck_unknownobjective',
                    'mod_vrroom',
                    (object)['where' => "{$where}[{$i}]", 'ref' => $ref]
                );
            }
        }
    }

    /**
     * Validate a together task or trigger (DESIGN-shared-state, "Stage 4 contract, part 1"): objects and/or zones (at
     * least one, each a list of distinct ids), within (1-30 s), people (an integer 2-8).
     *
     * @param array $node the task or trigger
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     */
    private static function validate_together(array $node, string $where, array &$errors): void {
        $any = false;
        foreach (['objects', 'zones'] as $field) {
            if (!array_key_exists($field, $node)) {
                continue;
            }
            if (!self::is_id_list($node[$field], false)) {
                $errors[] = get_string('graphcheck_distinctids', 'mod_vrroom', "{$where}.{$field}");
            }
            $any = true;
        }
        if (!$any) {
            $errors[] = get_string('graphcheck_togetherwhat', 'mod_vrroom', $where);
        }
        if (
            array_key_exists('within', $node)
                && (!self::is_number($node['within']) || $node['within'] < 1 || $node['within'] > 30)
        ) {
            $errors[] = get_string('graphcheck_togetherwithin', 'mod_vrroom', "{$where}.within");
        }
        if (
            array_key_exists('people', $node)
                && (!self::is_integer($node['people']) || $node['people'] < 2 || $node['people'] > 8)
        ) {
            $errors[] = get_string('graphcheck_togetherpeople', 'mod_vrroom', "{$where}.people");
        }
    }

    /**
     * Whether a graph has a together task or trigger (stage 4: the room timeline is then needed).
     *
     * @param array $graph decoded graph
     * @return bool
     */
    public static function has_together(array $graph): bool {
        foreach (['objectives' => 'type', 'rules' => null] as $list => $field) {
            foreach (is_array($graph[$list] ?? null) ? $graph[$list] : [] as $node) {
                if (!is_array($node)) {
                    continue;
                }
                $kind = $field ? ($node[$field] ?? null) : (is_array($node['on'] ?? null) ? ($node['on']['on'] ?? null) : null);
                if ($kind === 'together') {
                    return true;
                }
            }
        }
        return false;
    }

    /**
     * Validate an optional min_interval: seconds before the same piece's next delivery into the same zone counts.
     *
     * @param array $node the trigger or objective
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     */
    private static function validate_min_interval(array $node, string $where, array &$errors): void {
        if (!array_key_exists('min_interval', $node) || $node['min_interval'] === null) {
            return;
        }
        $value = $node['min_interval'];
        if (!self::is_number($value) || $value < 0 || $value > self::MAX_MIN_INTERVAL) {
            $errors[] = get_string(
                'graphcheck_numberfromzero',
                'mod_vrroom',
                (object)['where' => "{$where}.min_interval", 'max' => self::MAX_MIN_INTERVAL]
            );
        }
    }

    /**
     * Validate the graph's meters.
     *
     * @param mixed $list the meters value
     * @param string[] $errors errors, appended to
     * @return array meter id => [threshold id => true], the first of a repeated meter or threshold id kept
     */
    private static function validate_meters(mixed $list, array &$errors): array {
        $meters = [];
        if (!self::is_list($list) || count($list) > self::MAX_METERS) {
            $errors[] = get_string('graphcheck_meters', 'mod_vrroom', self::MAX_METERS);
            return $meters;
        }
        foreach ($list as $k => $meter) {
            $where = "meters[{$k}]";
            if (!self::is_object($meter)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
                continue;
            }
            $id = $meter['id'] ?? null;
            $thresholds = [];
            $first = false;
            if (!self::is_id($id)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
            } else if (array_key_exists($id, $meters)) {
                $errors[] = get_string('graphcheck_dupmeter', 'mod_vrroom', $id);
            } else {
                $first = true;
            }
            if (!is_string($meter['name'] ?? null)) {
                $errors[] = get_string('graphcheck_notstring', 'mod_vrroom', "{$where}.name");
            }
            $min = $meter['min'] ?? 0;
            $max = $meter['max'] ?? 100;
            $range = self::is_number($min) && self::is_number($max) && $min < $max;
            if (!$range) {
                $errors[] = get_string('graphcheck_minmax', 'mod_vrroom', "{$where}.min");
            } else if (!self::is_number($meter['start'] ?? null) || $meter['start'] < $min || $meter['start'] > $max) {
                $errors[] = get_string('graphcheck_frommintomax', 'mod_vrroom', "{$where}.start");
            }
            if (array_key_exists('decay', $meter) && (!self::is_number($meter['decay']) || $meter['decay'] < 0)) {
                $errors[] = get_string('graphcheck_notnegative', 'mod_vrroom', "{$where}.decay");
            } else if (array_key_exists('decay', $meter) && $meter['decay'] > self::MAX_DECAY) {
                $errors[] = get_string(
                    'graphcheck_numberfromzero',
                    'mod_vrroom',
                    (object)['where' => "{$where}.decay", 'max' => self::MAX_DECAY]
                );
            }
            if (
                array_key_exists('max_rate', $meter) && $meter['max_rate'] !== null
                    && (!self::is_number($meter['max_rate']) || $meter['max_rate'] <= 0)
            ) {
                $errors[] = get_string('graphcheck_numberpositive', 'mod_vrroom', "{$where}.max_rate");
            }
            if (array_key_exists('shown', $meter) && !in_array($meter['shown'], self::METER_SHOWN, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.shown");
            }
            if (array_key_exists('scope', $meter) && !in_array($meter['scope'], self::METER_SCOPES, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.scope");
            }
            if (array_key_exists('common', $meter) && !in_array($meter['common'], common_meters::KINDS, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.common");
            }
            if (array_key_exists('away', $meter) && !in_array($meter['away'], self::METER_AWAY, true)) {
                $errors[] = get_string('graphcheck_unknown', 'mod_vrroom', "{$where}.away");
            } else if (($meter['away'] ?? null) === 'wait' && in_array($meter['scope'] ?? null, ['room', 'shared'], true)) {
                $errors[] = get_string('graphcheck_awayown', 'mod_vrroom', "{$where}.away");
            }
            $list = $meter['thresholds'] ?? [];
            if (!self::is_list($list) || count($list) > self::MAX_THRESHOLDS) {
                $errors[] = get_string(
                    'graphcheck_thresholds',
                    'mod_vrroom',
                    (object)['where' => "{$where}.thresholds", 'max' => self::MAX_THRESHOLDS]
                );
                $list = [];
            }
            foreach ($list as $j => $threshold) {
                $at = "{$where}.thresholds[{$j}]";
                if (!self::is_object($threshold)) {
                    $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $at);
                    continue;
                }
                $tid = $threshold['id'] ?? null;
                if (!self::is_id($tid)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$at}.id");
                } else if (array_key_exists($tid, $thresholds)) {
                    $errors[] = get_string('graphcheck_dupthreshold', 'mod_vrroom', (object)['id' => $tid, 'where' => $where]);
                } else {
                    $thresholds[$tid] = true;
                }
                $value = $threshold['at'] ?? null;
                if (!self::is_number($value) || ($range && ($value < $min || $value > $max))) {
                    $errors[] = get_string('graphcheck_frommintomax', 'mod_vrroom', "{$at}.at");
                }
                if (!in_array($threshold['direction'] ?? null, ['up', 'down'], true)) {
                    $errors[] = get_string('graphcheck_updown', 'mod_vrroom', "{$at}.direction");
                }
            }
            if ($first) {
                $meters[$id] = $thresholds;
            }
        }
        return $meters;
    }

    /**
     * Validate a graph's roles and roles_alone (DESIGN-shared-state, stage 3).
     *
     * @param array $graph decoded graph
     * @param string[] $errors errors, appended to
     * @return array role id => true, the first of a repeated id kept
     */
    private static function validate_roles(array $graph, array &$errors): array {
        $roleids = [];
        if (array_key_exists('roles_alone', $graph) && !in_array($graph['roles_alone'], self::ROLES_ALONE, true)) {
            $errors[] = get_string('graphcheck_rolesalone', 'mod_vrroom');
        }
        if (!array_key_exists('roles', $graph)) {
            return $roleids;
        }
        if (!self::is_list($graph['roles'])) {
            $errors[] = get_string('graphcheck_roles', 'mod_vrroom');
            return $roleids;
        }
        foreach ($graph['roles'] as $k => $role) {
            $where = "roles[{$k}]";
            if (!self::is_object($role)) {
                $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
                continue;
            }
            $id = $role['id'] ?? null;
            if (!self::is_id($id)) {
                $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.id");
            } else if (array_key_exists($id, $roleids)) {
                $errors[] = get_string('graphcheck_notunique', 'mod_vrroom', "{$where}.id");
            } else {
                $roleids[$id] = true;
            }
            if (!is_string($role['name'] ?? null) || trim($role['name']) === '') {
                $errors[] = get_string('graphcheck_text', 'mod_vrroom', "{$where}.name");
            }
            if (array_key_exists('prompt', $role) && !is_string($role['prompt'])) {
                $errors[] = get_string('graphcheck_text', 'mod_vrroom', "{$where}.prompt");
            }
            if (array_key_exists('max', $role) && (!self::is_integer($role['max']) || $role['max'] < 0)) {
                $errors[] = get_string('graphcheck_integernonneg', 'mod_vrroom', "{$where}.max");
            }
            if (
                array_key_exists('spot', $role)
                    && (!is_string($role['spot']) || !preg_match(self::ROLE_SPOT_PATTERN, $role['spot']))
            ) {
                $errors[] = get_string('graphcheck_rolespot', 'mod_vrroom', "{$where}.spot");
            }
            // The clothes worn while holding the role (a costume of the avatar wardrobe, as a character's look).
            if (
                array_key_exists('costume', $role)
                    && (!is_string($role['costume']) || !preg_match(scene_validator::COSTUME_PATTERN, $role['costume']))
            ) {
                $errors[] = get_string('graphcheck_rolecostume', 'mod_vrroom', "{$where}.costume");
            }
        }
        return $roleids;
    }

    /**
     * The ids of a graph's room-scoped meters (scope room, or its synonym shared), in graph order, each once.
     * Read from the raw graph, so it can be called on any decoded graph (valid or not).
     *
     * @param array $graph decoded graph
     * @return string[]
     */
    public static function room_meters(array $graph): array {
        $ids = [];
        $list = $graph['meters'] ?? [];
        if (!is_array($list)) {
            return [];
        }
        foreach ($list as $meter) {
            if (
                is_array($meter) && self::is_id($meter['id'] ?? null)
                    && in_array($meter['scope'] ?? null, ['room', 'shared'], true) && !in_array($meter['id'], $ids, true)
            ) {
                $ids[] = $meter['id'];
            }
        }
        return $ids;
    }

    /**
     * The ids of a graph's room-scoped tasks (collect or meter_reached with scope room), in graph order, each once.
     *
     * @param array $graph decoded graph
     * @return string[]
     */
    public static function room_objectives(array $graph): array {
        $ids = [];
        $list = $graph['objectives'] ?? [];
        if (!is_array($list)) {
            return [];
        }
        foreach ($list as $objective) {
            if (
                is_array($objective) && self::is_id($objective['id'] ?? null)
                    && in_array($objective['type'] ?? null, ['collect', 'meter_reached'], true)
                    && ($objective['scope'] ?? null) === 'room' && !in_array($objective['id'], $ids, true)
            ) {
                $ids[] = $objective['id'];
            }
        }
        return $ids;
    }

    /**
     * Validate a reference to a meter (and to one of its thresholds).
     *
     * @param array $node the objective, trigger or action holding meter (and threshold)
     * @param string $where path for messages
     * @param array $meters meter id => [threshold id => true]
     * @param bool $threshold whether a threshold is named too
     * @param string[] $errors errors, appended to
     */
    private static function validate_meter_ref(
        array $node,
        string $where,
        array $meters,
        bool $threshold,
        array &$errors
    ): void {
        $ref = $node['meter'] ?? null;
        if (!self::is_id($ref)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.meter");
            return;
        }
        if (!array_key_exists($ref, $meters)) {
            $errors[] = get_string('graphcheck_unknownmeter', 'mod_vrroom', (object)['where' => "{$where}.meter", 'ref' => $ref]);
            return;
        }
        if (!$threshold) {
            return;
        }
        $tid = $node['threshold'] ?? null;
        if (!self::is_id($tid)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.threshold");
        } else if (!array_key_exists($tid, $meters[$ref])) {
            $errors[] = get_string(
                'graphcheck_unknownthreshold',
                'mod_vrroom',
                (object)['where' => "{$where}.threshold", 'threshold' => $tid, 'meter' => $ref]
            );
        }
    }

    /**
     * Validate a rule action.
     *
     * @param mixed $action action definition
     * @param string $where path for messages
     * @param array $types objective id => type
     * @param array $slots question slot => true
     * @param array $meters meter id => [threshold id => true]
     * @param string[] $errors errors, appended to
     */
    private static function validate_action(
        mixed $action,
        string $where,
        array $types,
        array $slots,
        array $meters,
        array &$errors
    ): void {
        if (!self::is_object($action)) {
            $errors[] = get_string('graphcheck_notobject', 'mod_vrroom', $where);
            return;
        }
        $do = $action['do'] ?? null;
        if (!is_string($do) || !in_array($do, self::ACTIONS, true)) {
            $errors[] = get_string('graphcheck_unknownaction', 'mod_vrroom', "{$where}.do");
            return;
        }
        if (
            in_array($do, self::DELAYED, true) && array_key_exists('delay', $action) && (!self::is_number($action['delay'])
                || $action['delay'] < 0 || $action['delay'] > self::MAX_DELAY)
        ) {
            $errors[] = get_string(
                'graphcheck_weatherfade',
                'mod_vrroom',
                (object)['where' => "{$where}.delay", 'max' => self::MAX_DELAY]
            );
        }
        if (in_array($do, self::DELAYED, true) && array_key_exists('after', $action) && !self::is_id($action['after'])) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.after");
        }
        if ($do === 'hide' && array_key_exists('keepdone', $action) && !is_bool($action['keepdone'])) {
            $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.keepdone");
        }
        if ($do === 'hide' && array_key_exists('withdraw', $action) && !is_bool($action['withdraw'])) {
            $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.withdraw");
        }
        switch ($do) {
            case 'show':
            case 'hide':
            case 'teleport':
            case 'play_media':
                $along = $do === 'teleport' && array_key_exists('character', $action)
                    && in_array($action['target'] ?? null, [self::WITH, self::HOME], true);
                if (!$along && !self::is_id($action['target'] ?? null)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.target");
                }
                if ($do === 'teleport' && array_key_exists('character', $action) && !self::is_id($action['character'])) {
                    // A person of the room to move, not the student; where to: a start point or a zone of that room.
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.character");
                }
                if ($do === 'teleport' && array_key_exists('walk', $action) && !is_bool($action['walk'])) {
                    $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.walk");
                }
                if ($do !== 'play_media' && array_key_exists('slow', $action) && !is_bool($action['slow'])) {
                    $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.slow");
                }
                if (in_array($do, ['show', 'hide'], true) && array_key_exists('by', $action) && !self::is_id($action['by'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.by");
                }
                if (
                    in_array($do, ['show', 'hide'], true) && array_key_exists('over', $action)
                        && (!self::is_number($action['over']) || $action['over'] < 0 || $action['over'] > self::MAX_FADE)
                ) {
                    $errors[] = get_string(
                        'graphcheck_weatherfade',
                        'mod_vrroom',
                        (object)['where' => "{$where}.over", 'max' => self::MAX_FADE]
                    );
                }
                break;
            case 'unlock':
                $ref = $action['objective'] ?? null;
                if (!self::is_id($ref)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.objective");
                } else if (!array_key_exists($ref, $types)) {
                    $errors[] = get_string(
                        'graphcheck_unknownobjective',
                        'mod_vrroom',
                        (object)['where' => "{$where}.objective", 'ref' => $ref]
                    );
                }
                break;
            case 'open_question':
                $slot = $action['slot'] ?? null;
                if (!self::is_integer($slot) || $slot < 1) {
                    $errors[] = get_string('graphcheck_integerpositive', 'mod_vrroom', "{$where}.slot");
                } else if (!array_key_exists((int) $slot, $slots)) {
                    $errors[] = get_string(
                        'graphcheck_slotnoquestion',
                        'mod_vrroom',
                        (object)['where' => "{$where}.slot", 'slot' => (int) $slot]
                    );
                }
                break;
            case 'meter_add':
            case 'meter_set':
            case 'meter_decay':
                self::validate_meter_ref($action, $where, $meters, false, $errors);
                $field = ['meter_add' => 'amount', 'meter_set' => 'value', 'meter_decay' => 'rate'][$do];
                if (!self::is_number($action[$field] ?? null)) {
                    $errors[] = $do === 'meter_decay' ? get_string('graphcheck_notnegative', 'mod_vrroom', "{$where}.{$field}")
                        : get_string('graphcheck_number', 'mod_vrroom', "{$where}.{$field}");
                } else if ($do === 'meter_decay' && $action[$field] < 0) {
                    $errors[] = get_string('graphcheck_notnegative', 'mod_vrroom', "{$where}.{$field}");
                } else if ($do === 'meter_decay' && $action[$field] > self::MAX_DECAY) {
                    $errors[] = get_string(
                        'graphcheck_numberfromzero',
                        'mod_vrroom',
                        (object)['where' => "{$where}.{$field}", 'max' => self::MAX_DECAY]
                    );
                }
                break;
            case 'give':
            case 'take':
            case 'show_item':
                // An item the student holds (DESIGN-carry-and-show §2); which items a room has is checked with its scenes
                // (editor_manager::cross_check()).
                $item = $action['item'] ?? null;
                if (!is_string($item) || preg_match(\mod_vrroom\local\scene\conditions::ITEM_PATTERN, $item) !== 1) {
                    $errors[] = get_string('graphcheck_itemid', 'mod_vrroom', "{$where}.item");
                }
                break;
            case 'fail_attempt':
                $reason = $action['reason'] ?? null;
                if (!is_string($reason) || trim($reason) === '' || mb_strlen($reason, 'UTF-8') > self::MAX_FAIL_REASON) {
                    $errors[] = get_string(
                        'graphcheck_textlength',
                        'mod_vrroom',
                        (object)['where' => "{$where}.reason", 'max' => self::MAX_FAIL_REASON]
                    );
                }
                break;
            default:
                self::validate_presentation_action($action, $do, $where, $meters, $errors);
        }
    }

    /**
     * Validate a move action: an object, and where to: a place, a turn, a size, or more than one of them.
     *
     * @param array $action action definition
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     */
    private static function validate_move(array $action, string $where, array &$errors): void {
        if (!self::is_id($action['object'] ?? null)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.object");
            return;
        }
        if (!array_intersect(['position', 'rotation', 'size'], array_keys($action))) {
            $errors[] = get_string('graphcheck_movewhere', 'mod_vrroom', $where);
        }
        foreach (['position', 'rotation'] as $key) {
            if (array_key_exists($key, $action) && !self::is_vector($action[$key])) {
                $errors[] = get_string('graphcheck_vector', 'mod_vrroom', "{$where}.{$key}");
            }
        }
        $size = $action['size'] ?? null;
        if (array_key_exists('size', $action) && (!self::is_number($size) || $size <= 0 || $size > self::MAX_SCALE)) {
            $errors[] = get_string(
                'graphcheck_scalevalue',
                'mod_vrroom',
                (object)['where' => "{$where}.size", 'max' => self::MAX_SCALE]
            );
        }
        $over = $action['over'] ?? null;
        if (array_key_exists('over', $action) && (!self::is_number($over) || $over < 0 || $over > self::MAX_MOVE_TIME)) {
            $errors[] = get_string(
                'graphcheck_weatherfade',
                'mod_vrroom',
                (object)['where' => "{$where}.over", 'max' => self::MAX_MOVE_TIME]
            );
        }
    }

    /**
     * Whether a value is three numbers in a list: a place, or a turn.
     *
     * @param mixed $value the value
     * @return bool
     */
    public static function is_vector(mixed $value): bool {
        return is_array($value) && array_is_list($value) && count($value) === 3
            && count(array_filter($value, [self::class, 'is_number'])) === 3;
    }

    /**
     * Validate a turn action: an object, one of its model's parts or animations (neither: the whole object), an axis, a
     * speed.
     *
     * @param array $action action definition
     * @param string $where path for messages
     * @param string[] $errors errors, appended to
     */
    private static function validate_turn(array $action, string $where, array &$errors): void {
        if (!self::is_id($action['object'] ?? null)) {
            $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.object");
            return;
        }
        $clip = array_key_exists('clip', $action);
        if ($clip && array_key_exists('part', $action)) {
            $errors[] = get_string('graphcheck_partorclip', 'mod_vrroom', $where);
        }
        foreach (['part', 'clip'] as $key) {
            $name = $action[$key] ?? null;
            if (
                array_key_exists($key, $action)
                    && (!is_string($name) || trim($name) === '' || mb_strlen($name, 'UTF-8') > self::MAX_PART)
            ) {
                $errors[] = get_string(
                    'graphcheck_textlength',
                    'mod_vrroom',
                    (object)['where' => "{$where}.{$key}", 'max' => self::MAX_PART]
                );
            }
        }
        if (array_key_exists('axis', $action) && !in_array($action['axis'], self::TURN_AXES, true)) {
            $errors[] = get_string('graphcheck_axis', 'mod_vrroom', "{$where}.axis");
        }
        $max = $clip ? self::MAX_CLIP_SPEED : self::MAX_TURN_SPEED;
        if (!self::is_number($action['speed'] ?? null) || abs($action['speed']) > $max) {
            $errors[] = get_string('graphcheck_turnspeed', 'mod_vrroom', (object)['where' => "{$where}.speed", 'max' => $max]);
        }
        if (
            array_key_exists('over', $action)
                && (!self::is_number($action['over']) || $action['over'] < 0 || $action['over'] > self::MAX_TURN_TIME)
        ) {
            $errors[] = get_string(
                'graphcheck_weatherfade',
                'mod_vrroom',
                (object)['where' => "{$where}.over", 'max' => self::MAX_TURN_TIME]
            );
        }
        // An animation plays once and then stands, or says where it stands for whoever wants less movement.
        foreach (['once', 'still'] as $key) {
            if (array_key_exists($key, $action) && !$clip) {
                $errors[] = get_string('graphcheck_needsclip', 'mod_vrroom', "{$where}.{$key}");
            } else if ($key === 'once' && array_key_exists($key, $action) && !is_bool($action[$key])) {
                $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.once");
            } else if (
                $key === 'still' && array_key_exists($key, $action)
                    && (!self::is_number($action[$key]) || $action[$key] < 0 || $action[$key] > self::MAX_STILL)
            ) {
                $errors[] = get_string(
                    'graphcheck_weatherfade',
                    'mod_vrroom',
                    (object)['where' => "{$where}.still", 'max' => self::MAX_STILL]
                );
            }
        }
    }

    /**
     * Validate an action that changes only what the student sees or hears: scale and light (from a meter, or a fixed
     * size), say, sound and weather. Only weather is kept by the server (the weather in effect, evaluation_result).
     *
     * @param array $action action definition
     * @param string $do its action
     * @param string $where path for messages
     * @param array $meters meter id => [threshold id => true]
     * @param string[] $errors errors, appended to
     */
    private static function validate_presentation_action(
        array $action,
        string $do,
        string $where,
        array $meters,
        array &$errors
    ): void {
        switch ($do) {
            case 'scale':
            case 'light':
                if (!self::is_id($action['object'] ?? null)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.object");
                    break;
                }
                if (
                    $do === 'scale' && array_key_exists('over', $action) && (!self::is_number($action['over'])
                        || $action['over'] < 0 || $action['over'] > self::MAX_SCALE_TIME)
                ) {
                    $errors[] = get_string(
                        'graphcheck_weatherfade',
                        'mod_vrroom',
                        (object)['where' => "{$where}.over", 'max' => self::MAX_SCALE_TIME]
                    );
                }
                if ($do === 'scale' && array_key_exists('meter', $action) === array_key_exists('value', $action)) {
                    $errors[] = get_string('graphcheck_meterorvalue', 'mod_vrroom', $where);
                } else if ($do === 'scale' && array_key_exists('value', $action)) {
                    $value = $action['value'];
                    if (!self::is_number($value) || $value <= 0 || $value > self::MAX_SCALE) {
                        $errors[] = get_string(
                            'graphcheck_scalevalue',
                            'mod_vrroom',
                            (object)['where' => "{$where}.value", 'max' => self::MAX_SCALE]
                        );
                    }
                } else {
                    self::validate_meter_ref($action, $where, $meters, false, $errors);
                }
                if (
                    $do === 'light' && array_key_exists('color', $action)
                        && (!is_string($action['color']) || !preg_match('/^#[0-9a-fA-F]{6}$/D', $action['color']))
                ) {
                    $errors[] = get_string('graphcheck_colour', 'mod_vrroom', "{$where}.color");
                }
                break;
            case 'move':
                self::validate_move($action, $where, $errors);
                break;
            case 'turn':
                self::validate_turn($action, $where, $errors);
                break;
            case 'ride':
                // A ride along a line sent to one of its stops (room_lines); which it has is checked with its scenes.
                foreach (['object', 'stop'] as $key) {
                    if (!self::is_id($action[$key] ?? null)) {
                        $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.{$key}");
                    }
                }
                break;
            case 'strike':
            case 'draw':
                // Lightning on a place of the room, now; or a place that draws it from now on, or no longer (room_strikes).
                if (!self::is_id($action['target'] ?? null)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.target");
                }
                foreach ($do === 'draw' ? ['on', 'next'] : [] as $key) {
                    if (array_key_exists($key, $action) && !is_bool($action[$key])) {
                        $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.{$key}");
                    }
                }
                break;
            case 'say':
                if (array_key_exists('character', $action) && !self::is_id($action['character'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.character");
                }
                // Whom it is said to: both look at each other while it is said.
                if (
                    array_key_exists('to', $action) && (!self::is_id($action['to']) || !self::is_id($action['character'] ?? null)
                        || $action['to'] === $action['character'])
                ) {
                    $errors[] = get_string('graphcheck_saidto', 'mod_vrroom', "{$where}.to");
                }
                // An announcement from a named spot of the room (an airport's "pa"): a banner, read once, and a chime there.
                if (array_key_exists('from', $action) && !self::is_id($action['from'])) {
                    $errors[] = get_string('graphcheck_notspot', 'mod_vrroom', "{$where}.from");
                }
                $text = $action['text'] ?? null;
                if (!is_string($text) || trim($text) === '' || mb_strlen($text, 'UTF-8') > self::MAX_SAY) {
                    $errors[] = get_string(
                        'graphcheck_textlength',
                        'mod_vrroom',
                        (object)['where' => "{$where}.text", 'max' => self::MAX_SAY]
                    );
                }
                break;
            case 'dark':
                // How dark a room is from now on: this one, or all of them.
                if (!self::is_number($action['level'] ?? null) || $action['level'] < 0 || $action['level'] > 1) {
                    $errors[] = get_string(
                        'graphcheck_numberfromzero',
                        'mod_vrroom',
                        (object)['where' => "{$where}.level", 'max' => 1]
                    );
                }
                if (array_key_exists('scene', $action) && !self::is_id($action['scene'])) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.scene");
                }
                if (
                    array_key_exists('fade', $action) && (!self::is_number($action['fade']) || $action['fade'] < 0
                        || $action['fade'] > self::MAX_WEATHER_FADE)
                ) {
                    $errors[] = get_string(
                        'graphcheck_weatherfade',
                        'mod_vrroom',
                        (object)['where' => "{$where}.fade", 'max' => self::MAX_WEATHER_FADE]
                    );
                }
                break;
            case 'weather':
                // The room's weather from now on (DESIGN-weather-moods, stage 4); whether the room declares it is the
                // story checker's warning, not an error here (a room may gain it later).
                if (!in_array($action['to'] ?? null, self::WEATHER_TO, true)) {
                    $errors[] = get_string(
                        'graphcheck_weatherto',
                        'mod_vrroom',
                        (object)['where' => "{$where}.to", 'list' => implode(', ', self::WEATHER_TO)]
                    );
                }
                if (
                    array_key_exists('fade', $action) && (!self::is_number($action['fade']) || $action['fade'] < 0
                        || $action['fade'] > self::MAX_WEATHER_FADE)
                ) {
                    $errors[] = get_string(
                        'graphcheck_weatherfade',
                        'mod_vrroom',
                        (object)['where' => "{$where}.fade", 'max' => self::MAX_WEATHER_FADE]
                    );
                }
                break;
            case 'sound':
                if (!self::is_id($action['media'] ?? null)) {
                    $errors[] = get_string('graphcheck_notid', 'mod_vrroom', "{$where}.media");
                }
                if (array_key_exists('loop', $action) && !is_bool($action['loop'])) {
                    $errors[] = get_string('graphcheck_notbool', 'mod_vrroom', "{$where}.loop");
                }
                break;
        }
    }

    /**
     * Depth-first search for cycles in the unlock.after graph; one error per back edge.
     *
     * @param string $node objective id
     * @param array $after objective id => string[] ids it waits for
     * @param array $state objective id => 1 (on the stack) or 2 (done)
     * @param string[] $errors errors, appended to
     */
    private static function find_cycles(string $node, array $after, array &$state, array &$errors): void {
        if (isset($state[$node])) {
            return;
        }
        $state[$node] = 1;
        foreach ($after[$node] ?? [] as $next) {
            $next = (string) $next;
            $seen = $state[$next] ?? 0;
            if ($seen === 1) {
                $errors[] = get_string('graphcheck_cycle', 'mod_vrroom', (object)['node' => $node, 'next' => $next]);
            } else if ($seen === 0) {
                self::find_cycles($next, $after, $state, $errors);
            }
        }
        $state[$node] = 2;
    }

    /**
     * Whether a value is a valid id string.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_id(mixed $value): bool {
        return is_string($value) && preg_match(self::ID_PATTERN, $value) === 1;
    }

    /**
     * Whether a value is a list of distinct valid ids.
     *
     * @param mixed $value
     * @param bool $allowempty whether an empty list is accepted
     * @return bool
     */
    private static function is_id_list(mixed $value, bool $allowempty): bool {
        if (!self::is_list($value) || (!$allowempty && !$value)) {
            return false;
        }
        $seen = [];
        foreach ($value as $id) {
            if (!self::is_id($id) || array_key_exists($id, $seen)) {
                return false;
            }
            $seen[$id] = true;
        }
        return true;
    }

    /**
     * Whether a decoded JSON value is an array (list). An empty JSON object decodes to [] too.
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_list(mixed $value): bool {
        return is_array($value) && array_is_list($value);
    }

    /**
     * Whether a decoded JSON value is an object (a non-list array, or an empty one).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_object(mixed $value): bool {
        return is_array($value) && (!array_is_list($value) || $value === []);
    }

    /**
     * Whether a value is a finite JSON number (not a boolean).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_number(mixed $value): bool {
        return (is_int($value) || is_float($value)) && is_finite((float) $value);
    }

    /**
     * Whether a value is an integral JSON number (2 and 2.0 both count, as in JavaScript).
     *
     * @param mixed $value
     * @return bool
     */
    private static function is_integer(mixed $value): bool {
        return is_int($value) || (is_float($value) && is_finite($value) && floor($value) === $value);
    }
}
