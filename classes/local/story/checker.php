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

namespace mod_vrroom\local\story;

use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\graph\shuffles;
use mod_vrroom\local\packages\glb_inspector;
use mod_vrroom\local\scene\conditions;
use mod_vrroom\local\scene\counted;
use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\room_characters;
use mod_vrroom\local\scene\room_houserules;
use mod_vrroom\local\scene\room_labels;
use mod_vrroom\local\scene\room_actions;
use mod_vrroom\local\scene\room_lines;
use mod_vrroom\local\scene\room_strikes;
use mod_vrroom\local\scene\room_tools;
use mod_vrroom\local\scene\scene_validator;
use mod_vrroom\local\scene\tours;

/**
 * The story checker: finds the dead ends of an activity's story before a student does (dev-docs mavr
 * moodle-mod_vrroom/DESIGN-story-checker.md).
 *
 * It follows one student alone through every order of story steps (conversation endings, things used, tasks, clock
 * times), with the house rules in force as the grader reads them (evaluator::house_rule()), and reports in plain
 * words: required tasks that can't be done, states from which one can no longer be done, places a student can be
 * boxed in, a deadline before every way to finish, conversation starts that never hold, and endings that can't be
 * reached or that nothing uses. It reads the documents only: nothing is stored or changed.
 *
 * Not modelled, so never the reason for an alarm: the walk itself (only whether a place lies inside a zone closed by
 * a house rule in force), role-play clearances (they need a partner), meters, questions and other course activities
 * (assumed not done). A room that a rule starts again is walked once more with all that may be kept by then, until that brings
 * nothing new; nothing is claimed there about what one round alone can no longer do. What comes in a random order is walked as if
 * every card lay open, and once more for each card without its task: whatever may come before it must be possible then. What an
 * action does to a card's thing only ever helps in the walk, and a condition on the order may hold or not. Each problem:
 * ['code', 'severity' (error|warning|notice), 'message', 'refs' => [[kind, id]]].
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class checker {
    /** @var string The ending an AI character's conversation records when its goal is met (host::SERVER_ENDINGS). */
    private const AI_GOAL = 'goal';

    /** @var string The ending an AI character's conversation records for a good effort. */
    private const AI_EFFORT = 'effort';

    /** @var string The checker's version: a change of what it reports changes this (cached results are keyed by it). */
    const VERSION = '2026123101';

    /** @var int Most story states walked before the checker stops and says so. */
    const MAX_STATES = 20000;

    /** @var int Two things a hand can be held out to are so many degrees apart, or it is not told which is meant. */
    const AIMS_APART = 15;

    /** @var float How far (metres) a student reaches to talk to someone or use a thing, from outside a zone. */
    const REACH = 1.5;

    /** @var string[] Graph actions after which a fact is not only enabling (it closes or ends something). */
    const CLOSING = ['hide', 'remove_object', 'finish', 'end_attempt', 'fail_attempt', 'teleport', 'start_again'];

    /** @var int Most rounds walked after the first, of a room that a rule starts again. */
    const MAX_ROUNDS = 5;

    /** @var array[] Problems found so far. */
    private array $problems = [];
    /** @var array[] The graph's objectives by id. */
    private array $objectives = [];
    /** @var string[] Required objective ids. */
    private array $required = [];
    /** @var array[] The graph's rules. */
    private array $rules = [];
    /** @var array[] What comes in a random order (shuffles::of()). */
    private array $shuffles = [];
    /** @var array[] The tasks on cards: task => [shuffle, card]. */
    private array $cards = [];
    /** @var string|null The task that is not done in this walk (check_shuffles()). */
    private ?string $without = null;
    /** @var array<string,bool> Every task that could be done at some point of the last walk. */
    private array $could = [];
    /** @var array[] House rules by id: rule + scene index. */
    private array $houserules = [];
    /** @var array[] Zones by id: [scene, center, size, name]. */
    private array $zones = [];
    /** @var array[] Spawns by id: [scene, position, name]. */
    private array $spawns = [];
    /** @var array[] Characters by id: [scene, position, name, start, lines]. */
    private array $characters = [];
    /** @var string[] Characters who walk with the visitor at some time: they can wait in any room. */
    private array $companions = [];
    /** @var array[] Things (interactables) by id: [scene, position, name, kind, target]. */
    private array $things = [];
    /** @var array[] Rides along a line by id: [scene, line, name, bounds (where one can walk, or null)]. */
    private array $rides = [];
    /** @var array[] What is wrong with the things one steers oneself: [id, name, keys]. */
    private array $steered = [];
    /** @var array[] Endings by id ('<charid>-<End>'): [character, end]. */
    private array $endings = [];
    /** @var array[] What replies count as, by id ('<charid>-<name>'): [character, counts]. */
    private array $counted = [];
    /** @var array[] The conditions the rooms' screens change by. */
    private array $screenconditions = [];
    /** @var float[] Clock times in seconds, in the order they come (as written: time pressure 100). */
    private array $times = [];
    /** @var string[] The clock's deadlines. */
    private array $deadlines = [];
    /** @var array<string,bool> Facts whose making can close something (stepped through, not applied at once). */
    private array $risky = [];
    /** @var array People a rule shows whose trigger the walk does not play (a zone entered, a group's doing): id => true. */
    private array $maybeshown = [];

    /** @var array Where such a rule may send people: id => start point and zone ids. */
    private array $maybeat = [];

    /** @var string[] The things hidden at the start (graph `hidden`). */
    private array $hidden = [];
    /** @var int Most story states to walk. */
    private int $maxstates = self::MAX_STATES;
    /** @var bool Whether a rule starts the room again (start_again). */
    private bool $startsagain = false;
    /** @var bool Whether the room may start again at all: by such a rule, or by a house rule. */
    private bool $loops = false;
    /** @var array What a later round begins with: ['facts' => [...], 'items' => [...]]; empty in the first. */
    private array $carried = [];
    /** @var array What may be held or done in some state of the last walk, and the starts that held: facts, items, starts. */
    private array $met = ['facts' => [], 'items' => [], 'starts' => []];
    /** @var bool Whether the action "finish" ends the visit (in an escape room; elsewhere it opens Finish and one may go on). */
    private bool $finishends = false;
    /** @var bool Whether a clock time that fails or ends the attempt is ignored (to tell a deadline from a dead end). */
    private bool $nodeadline = false;
    /** @var float When the walk stops (microtime), 0 without a limit. */
    private float $until = 0.0;
    /** @var int The memory in use at which the walk stops (bytes). */
    private int $mostmemory = PHP_INT_MAX;
    /** @var bool Whether the last walk stopped before every order was walked: nothing is claimed about the rest. */
    private bool $cut = false;
    /** @var string[] Required tasks done in some order of the last walk. */
    private array $ever = [];
    /** @var array<string,bool> Every ending id something refers to. */
    private array $usedendings = [];

    /** @var string[] The ids of the rooms' labels that have no text (DESIGN-room-labels). */
    private array $emptylabels = [];
    /** @var string[] The places that draw lightning, are part of the story and have no name. */
    private array $unnamedstrikes = [];
    /** @var array[] Where the room itself sets a student down (pads, poles, seats): kind, scene, name, position. */
    private array $arrivals = [];

    /**
     * Check an activity's story.
     *
     * @param array $scenes the activity's scene documents, start room first (instance_manager::get_scenes())
     * @param array $graph the activity's graph (instance_manager::get_graph())
     * @param int $maxstates most story states to walk (tests use fewer)
     * @param float $seconds the time after which the walk of the orders stops, 0 without a limit (what needs no walk is
     *     always found)
     * @param string $template the activity's template: only in an escape room does "finish" end the visit
     * @return array[] the problems, errors first
     */
    public static function check(
        array $scenes,
        array $graph,
        int $maxstates = self::MAX_STATES,
        float $seconds = 0.0,
        string $template = ''
    ): array {
        $checker = new self();
        $checker->finishends = $template === 'escape';
        $checker->maxstates = max(1, $maxstates);
        $checker->until = $seconds > 0 ? microtime(true) + $seconds : 0.0;
        $checker->mostmemory = self::memory_to_use(memory_get_usage(), (string)ini_get('memory_limit'));
        $checker->read(array_values(array_filter($scenes, 'is_array')), $graph);
        $checker->startsagain = graph_validator::starts_again($graph);
        $checker->loops = $checker->startsagain || $checker->houserules;
        $checker->check_places();
        $checker->check_labels();
        $checker->check_endings();
        $checker->check_weathers($scenes);
        $checker->check_rides();
        $checker->check_strikes($scenes);
        $checker->check_gestures(array_values(array_filter($scenes, 'is_array')));
        $checker->check_groups();
        $checker->check_tours();
        $checker->check_hidden_tasks();
        $checker->check_silent();
        $checker->check_rule_keys($graph);
        $checker->check_moves();
        $checker->walk();
        $checker->check_shuffles($scenes);
        $order = ['error' => 0, 'warning' => 1, 'notice' => 2];
        $problems = $checker->problems;
        usort($problems, fn($a, $b) => $order[$a['severity']] <=> $order[$b['severity']]);
        return $problems;
    }

    /**
     * The memory in use at which a walk stops: half of what PHP still allows, as the page around it needs some too.
     *
     * @param int $used bytes in use now
     * @param string $limit PHP's memory_limit ('256M', '-1')
     * @return int bytes
     */
    public static function memory_to_use(int $used, string $limit): int {
        $most = (int)get_real_size($limit);
        return $most > 0 ? $used + intdiv(max(0, $most - $used), 2) : PHP_INT_MAX;
    }

    /**
     * Whether the time or the memory for walking the story's orders is used up.
     *
     * @return bool
     */
    private function used_up(): bool {
        return ($this->until > 0 && microtime(true) >= $this->until) || memory_get_usage() >= $this->mostmemory;
    }

    /**
     * The context of the story_problems template for a list of problems.
     *
     * @param array[] $problems from check()
     * @return array
     */
    public static function template_context(array $problems): array {
        $groups = [];
        foreach (['error', 'warning', 'notice'] as $severity) {
            $items = array_values(array_filter($problems, fn($p) => $p['severity'] === $severity));
            if ($items) {
                $groups[] = ['heading' => get_string('story_' . $severity . 's', 'mod_vrroom', count($items)),
                    'severity' => $severity,
                    'alert' => ['error' => 'danger', 'warning' => 'warning', 'notice' => 'info'][$severity],
                    'items' => array_map(fn($p) => ['message' => $p['message'], 'code' => $p['code']], $items)];
            }
        }
        $serious = count(array_filter($problems, fn($p) => $p['severity'] !== 'notice'));
        return ['hasproblems' => (bool)$groups, 'serious' => $serious > 0, 'groups' => $groups,
            'open' => $serious > 0];
    }

    // Reading the documents.

    /**
     * Read the documents into the checker's tables.
     *
     * @param array $scenes the scene documents
     * @param array $graph the graph
     */
    private function read(array $scenes, array $graph): void {
        foreach (self::listof($graph['objectives'] ?? []) as $objective) {
            if (is_array($objective) && is_string($objective['id'] ?? null)) {
                $this->objectives[$objective['id']] = $objective;
                if (!empty($objective['required'])) {
                    $this->required[] = $objective['id'];
                }
            }
        }
        $this->rules = array_values(array_filter(self::listof($graph['rules'] ?? []), 'is_array'));
        $this->read_shuffles($graph);
        $this->companions = room_characters::companions($scenes, $this->rules);
        $this->hidden = array_values(array_filter(self::listof($graph['hidden'] ?? []), 'is_string'));
        $clock = null;
        foreach ($scenes as $index => $scene) {
            $this->read_arrivals($index, $scene['environment'] ?? null);
            foreach (is_array($scene['screens'] ?? null) ? $scene['screens'] : [] as $entries) {
                foreach (self::listof($entries) as $entry) {
                    if (is_array($entry) && is_array($entry['when'] ?? null)) {
                        $this->screenconditions[] = $entry['when'];
                    }
                }
            }
            foreach (room_labels::of($scene) as $label) {
                if (trim($label['text']) === '') {
                    $this->emptylabels[] = $label['id'];
                }
            }
            foreach (self::listof($scene['zones'] ?? []) as $zone) {
                if (
                    is_array($zone) && is_string($zone['id'] ?? null) && self::vector($zone['center'] ?? null)
                        && self::vector($zone['size'] ?? null)
                ) {
                    $this->zones[$zone['id']] = ['scene' => $index, 'center' => $zone['center'], 'size' => $zone['size'],
                        'name' => self::text($zone['name'] ?? $zone['id'])];
                }
            }
            foreach (self::listof($scene['spawn'] ?? []) as $spawn) {
                if (is_array($spawn) && is_string($spawn['id'] ?? null) && self::vector($spawn['position'] ?? null)) {
                    $this->spawns[$spawn['id']] = ['scene' => $index, 'position' => $spawn['position'],
                        'name' => self::text($spawn['name'] ?? $spawn['id'])];
                }
            }
            foreach (room_characters::of($scene) as $character) {
                if (!is_string($character['id'] ?? null)) {
                    continue;
                }
                $lines = is_array($character['dialogue']['lines'] ?? null) ? $character['dialogue']['lines'] : [];
                $this->characters[$character['id']] = ['scene' => $index,
                    'position' => self::vector($character['place']['position'] ?? null)
                        ? $character['place']['position'] : null,
                    'name' => self::text($character['name'] ?? $character['id']),
                    'start' => $character['dialogue']['start'] ?? null, 'lines' => $lines,
                    'silent' => room_characters::is_silent($character),
                    'tour' => is_array($character['tour'] ?? null) ? $character['tour'] : null,
                    // A seat is the place's spot; the routine of a seated person may say stand (characters.js placeOf()).
                    'stands' => ($character['routine']['kind'] ?? 'stand') === 'stand'
                        && !str_starts_with((string)($character['place']['spot'] ?? ''), 'seat:'),
                    'companion' => ($character['routine']['kind'] ?? '') === 'companion',
                    // Has a round, leads the way or gives a tour: in a live room one browser walks them for all.
                    'walks' => ($character['routine']['kind'] ?? 'stand') === 'patrol' || !empty($character['leads'])
                        || is_array($character['tour'] ?? null),
                    // Talks with a character brain (vrroomcharacter_ai): the server records its goal and effort endings.
                    'ai' => is_array($character['ai'] ?? null) && !empty($character['ai']['enabled']),
                    // The ways the scripted dialogue reaches each ending (null: it uses no conditions), which the
                    // evaluator holds the AI's endings to as well (evaluator::refused_ending()).
                    'paths' => is_array($character['dialogue'] ?? null)
                        ? evaluator::dialogue_paths($character['dialogue']) : null];
                foreach (counted::names($character) as $name) {
                    $this->counted[$character['id'] . '-' . $name] = ['character' => $character['id'], 'counts' => $name];
                }
                foreach ($lines as $lineid => $line) {
                    foreach (self::listof(is_array($line) ? ($line['replies'] ?? []) : []) as $reply) {
                        if (is_array($reply) && is_string($reply['end'] ?? null) && $reply['end'] !== '') {
                            $this->endings[$character['id'] . '-' . $reply['end']] = ['character' => $character['id'],
                                'end' => $reply['end'], 'line' => (string)$lineid];
                        }
                    }
                }
            }
            foreach (self::listof($scene['interactables'] ?? []) as $thing) {
                if (is_array($thing) && is_string($thing['id'] ?? null)) {
                    $this->things[$thing['id']] = ['scene' => $index,
                        'position' => self::vector($thing['position'] ?? null) ? $thing['position'] : null,
                        'name' => self::text($thing['name'] ?? $thing['label'] ?? $thing['id']),
                        'kind' => (string)($thing['kind'] ?? ''), 'target' => $thing['target'] ?? null,
                        // A set of carried things counts each piece; a thing too heavy for one takes needs people.
                        'pieces' => max(1, (int)($thing['physics']['set']['count'] ?? 1)),
                        'needs' => is_int($thing['physics']['needs'] ?? null) ? $thing['physics']['needs'] : 1];
                    $this->read_ride($index, $thing, $scene['environment'] ?? null);
                    $this->read_actions($thing);
                }
            }
            $this->read_gestures($index, $scene);
            $this->read_shadow($index, $scene);
            $this->read_lanes($index, $scene);
            foreach (array_merge(self::listof($scene['interactables'] ?? []), self::listof($scene['props'] ?? [])) as $thing) {
                $physics = is_array($thing) && is_array($thing['physics'] ?? null) ? $thing['physics'] : [];
                if ($wrong = room_lines::steered_faults($physics)) {
                    $id = self::text($thing['id'] ?? '');
                    $this->steered[] = ['id' => $id, 'name' => self::text($thing['name'] ?? $id), 'keys' => $wrong];
                }
            }
            $this->read_strikes($index, $scene);
            foreach (room_houserules::of($scene) as $rule) {
                if (is_string($rule['id'] ?? null)) {
                    $rule['scene'] = $index;
                    $this->houserules[$rule['id']] = $rule;
                }
            }
            $clock = $clock ?? conditions::clean_clock($scene['clock'] ?? null);
        }
        if ($clock !== null) {
            $seconds = conditions::clock_seconds($clock, 100);
            asort($seconds);
            $this->times = $seconds;
            $this->deadlines = $clock['deadlines'];
        }
        $this->find_risky();
    }

    /**
     * Read what comes in a random order, and write out the actions that ask for a card with what each card has. Such an action
     * is about one card at a time, so one that closes something is left out: it never is the reason for an alarm.
     *
     * @param array $graph the graph
     */
    private function read_shuffles(array $graph): void {
        $this->shuffles = shuffles::of($graph);
        foreach ($this->shuffles as $id => $shuffle) {
            foreach ($shuffle['cards'] as $card => $def) {
                if (isset($this->objectives[$def['task']])) {
                    $this->cards[$def['task']] = [(string)$id, (string)$card];
                }
            }
        }
        foreach ($this->shuffles ? $this->rules : [] as $k => $rule) {
            $actions = [];
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                if (!shuffles::asks_for_card($action)) {
                    $actions[] = $action;
                    continue;
                }
                foreach (shuffles::variants($action, $this->shuffles) as $one) {
                    $do = $one['do'] ?? '';
                    if ($do === 'teleport' && is_string($one['character'] ?? null) && is_string($one['target'] ?? null)) {
                        $this->maybeat[$one['character']][] = $one['target'];
                    } else if ($do !== 'take' && !in_array($do, self::CLOSING, true)) {
                        $actions[] = $one;
                    }
                }
            }
            $this->rules[$k]['actions'] = $actions;
        }
    }

    /**
     * Note where a scene's room sets a student down by itself: the far end of each teleport pad ('links'), the foot of
     * each pole ('slides') and the standing point of each seat a visitor can take (where the viewer asks: seats.js).
     * Rooms that are not installed pack rooms (presets, a missing pack) have none.
     *
     * @param int $index the scene
     * @param mixed $environment the scene's environment block
     */
    private function read_arrivals(int $index, $environment): void {
        if (
            !is_array($environment) || ($environment['type'] ?? null) !== 'pack' || !is_string($environment['pack'] ?? null)
                || !is_string($environment['room'] ?? null)
        ) {
            return;
        }
        $def = environment_registry::get_pack_room($environment['pack'], $environment['room']);
        if ($def === null) {
            return;
        }
        foreach ($def['links'] ?? [] as $link) {
            $this->arrivals[] = ['kind' => 'pad', 'scene' => $index, 'name' => '', 'position' => $link['to']];
        }
        foreach ($def['slides'] ?? [] as $slide) {
            $this->arrivals[] = ['kind' => 'pole', 'scene' => $index, 'name' => str_replace('_', ' ', $slide['name']),
                'position' => $slide['bottom']];
        }
        foreach ($def['seats'] ?? [] as $seat) {
            if (empty($seat['staff'])) {
                $this->arrivals[] = ['kind' => 'seat', 'scene' => $index, 'name' => str_replace('_', ' ', $seat['name']),
                    'position' => $seat['approach']];
            }
        }
    }

    /**
     * Mark the facts whose making can close something, so the walk steps through every order of them; every other
     * fact only ever enables and is applied as soon as it can be made.
     */
    private function find_risky(): void {
        $named = [];
        foreach ($this->houserules as $rule) {
            $this->atoms($rule['from'] ?? [], true);
            $this->collect_rule_atoms($rule['from'] ?? [], $named);
        }
        foreach ($this->houserules as $id => $rule) {
            $this->atoms($rule['until'] ?? [], isset($named[$id]));
        }
        $items = [];
        foreach ($this->characters as $character) {
            if (is_array($character['start'])) {
                foreach ($character['start'] as $entry) {
                    if (is_array($entry) && isset($entry['when'])) {
                        $this->atoms($entry['when'], true);
                        self::collect_items($entry['when'], $items);
                    }
                }
            }
        }
        foreach ($this->rules as $rule) {
            $closing = false;
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                $do = is_array($action) ? $action['do'] ?? '' : '';
                $closing = $closing || in_array($do, self::CLOSING, true)
                    || (in_array($do, ['give', 'take'], true) && isset($items[(string)($action['item'] ?? '')]));
            }
            $fact = $this->trigger_fact($rule['on'] ?? null);
            // What a rule waits for besides its trigger: the order matters when the rule closes something.
            $this->atoms($rule['when'] ?? [], $closing);
            if ($fact !== null && $closing) {
                $this->risky[$fact] = true;
                // Any of the tasks a rule waits for may be the last.
                foreach (str_starts_with($fact, 'o:') ? self::listof($rule['on']['and'] ?? []) : [] as $task) {
                    $this->risky['o:' . $task] = true;
                }
            }
            if ($closing && ($rule['on']['on'] ?? '') === 'card_done') {
                foreach ($this->cards as $task => [$shuffle]) {
                    if ($shuffle === ($rule['on']['shuffle'] ?? null)) {
                        $this->risky['o:' . $task] = true;
                    }
                }
            }
        }
        $this->find_losable();
        $this->find_unplayed();
        // Such a task is done with its target: the student may wait with that, and talk to somebody before.
        foreach ($this->objectives as $id => $objective) {
            if (isset($this->risky['o:' . $id]) && $this->derived('o:' . $id) && is_string($objective['target'] ?? null)) {
                $this->risky['u:' . $objective['target']] = true;
            }
        }
    }

    /**
     * Mark the facts whose chance can be lost, so the walk also tries making them late: endings offered by a start
     * list (the opening can change), things a rule hides or removes, and anything placed in the zone of a house rule
     * that comes into force later (its from), which can close round it.
     */
    private function find_losable(): void {
        $closing = [];
        foreach ($this->houserules as $rule) {
            $zone = $this->zones[$rule['zone'] ?? ''] ?? null;
            if ($zone && self::listof($rule['from'] ?? [])) {
                $closing[] = $zone;
            }
        }
        $inside = function (int $scene, ?array $position) use ($closing): bool {
            foreach ($closing as $zone) {
                if ($position !== null && $zone['scene'] === $scene && self::depth($position, $zone) > self::REACH) {
                    return true;
                }
            }
            return false;
        };
        foreach ($this->endings as $id => $ending) {
            $character = $this->characters[$ending['character']];
            if (is_array($character['start']) || $inside($character['scene'], $character['position'])) {
                $this->risky['u:' . $id] = true;
            }
        }
        foreach ($this->counted as $id => $counted) {
            $character = $this->characters[$counted['character']];
            if (is_array($character['start']) || $inside($character['scene'], $character['position'])) {
                $this->risky['u:' . $id] = true;
            }
        }
        foreach ($this->characters as $id => $character) {
            if ($character['ai'] && $inside($character['scene'], $character['position'])) {
                $this->risky['u:' . $id . '-' . self::AI_GOAL] = true;
                $this->risky['u:' . $id . '-' . self::AI_EFFORT] = true;
            }
        }
        foreach ($this->things as $id => $thing) {
            if ($inside($thing['scene'], $thing['position'])) {
                $this->risky['u:' . $id] = true;
            }
        }
        // A talk with somebody a rule hides, or sends elsewhere while a zone can close.
        $leaving = [];
        foreach ($this->rules as $rule) {
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                $do = is_array($action) ? $action['do'] ?? '' : '';
                $who = $do === 'hide' ? $action['target'] ?? null : null;
                if ($do === 'teleport' && $closing) {
                    $who = $action['character'] ?? null;
                }
                if (is_string($who) && isset($this->characters[$who])) {
                    $leaving[$who] = true;
                }
                if (
                    is_array($action) && in_array($action['do'] ?? '', ['hide', 'remove_object'], true)
                        && is_string($action['object'] ?? null)
                ) {
                    $this->risky['u:' . $action['object']] = true;
                }
            }
        }
        foreach ($this->endings + $this->counted as $id => $said) {
            if (isset($leaving[$said['character']])) {
                $this->risky['u:' . $id] = true;
            }
        }
        foreach (array_keys($leaving) as $id) {
            if ($this->characters[$id]['ai']) {
                $this->risky['u:' . $id . '-' . self::AI_GOAL] = true;
                $this->risky['u:' . $id . '-' . self::AI_EFFORT] = true;
            }
        }
        foreach ($this->objectives as $id => $objective) {
            $zone = $this->zones[$objective['zone'] ?? ''] ?? null;
            foreach ($closing as $other) {
                if ($zone && $other['scene'] === $zone['scene'] && self::box_within($zone, $other)) {
                    $this->risky['o:' . $id] = true;
                }
            }
        }
    }

    /**
     * Note every atom of a condition as referred to, and as risky when asked (or when under a not, or a time).
     *
     * @param mixed $condition a condition or a list of them
     * @param bool $risky whether making its facts can close something
     */
    private function atoms($condition, bool $risky): void {
        if (!is_array($condition)) {
            return;
        }
        if (array_is_list($condition)) {
            foreach ($condition as $child) {
                $this->atoms($child, $risky);
            }
            return;
        }
        foreach ($condition as $key => $value) {
            if ($key === 'not') {
                $this->atoms($value, true);
            } else if ($key === 'all' || $key === 'any') {
                $this->atoms($value, $risky);
            } else if (($key === 'ending' || $key === 'object') && is_string($value)) {
                $this->usedendings[$value] = true;
                if ($risky) {
                    $this->risky['u:' . $value] = true;
                }
            } else if ($key === 'objective' && is_string($value) && $risky) {
                $this->risky['o:' . $value] = true;
            }
        }
    }

    /**
     * The house rule ids that `rule` atoms of a condition name.
     *
     * @param mixed $condition
     * @param array $named collected ids (out)
     */
    private function collect_rule_atoms($condition, array &$named): void {
        if (!is_array($condition)) {
            return;
        }
        foreach ($condition as $key => $value) {
            if ($key === 'rule' && is_string($value)) {
                $named[$value] = true;
            } else if (is_array($value)) {
                $this->collect_rule_atoms($value, $named);
            }
        }
    }

    /**
     * The items a condition asks for.
     *
     * @param mixed $condition a condition or a list of them
     * @param array $items the items by id (out)
     */
    private static function collect_items($condition, array &$items): void {
        foreach (is_array($condition) ? $condition : [] as $key => $value) {
            if ($key === 'has' && is_string($value)) {
                $items[$value] = true;
            } else {
                self::collect_items($value, $items);
            }
        }
    }

    /**
     * Read a ride along a line. Arriving at a stop, and setting off from it, are steps of their own where a task or rule waits
     * for them (else they would only add orders to walk), unless nothing ever sends the ride.
     *
     * @param int $index The room's index.
     * @param array $thing The thing.
     * @param mixed $environment The room's surroundings.
     */
    private function read_ride(int $index, array $thing, $environment): void {
        $ids = room_lines::event_ids($thing);
        if (!$ids) {
            return;
        }
        $id = $thing['id'];
        $this->rides[$id] = ['scene' => $index, 'line' => $thing['line'], 'name' => $this->things[$id]['name'],
            'bounds' => scene_validator::walkable_bounds($environment)];
        $sent = $this->sent_to($id);
        $asked = json_encode([$this->objectives, $this->rules]);
        foreach ($thing['line']['stops'] as $i => $stop) {
            foreach (['at', 'left'] as $j => $what) {
                $event = $ids[2 * $i + $j] ?? '';
                $goes = ($thing['line']['starts'] ?? 'on') !== 'rule'
                    || ($what === 'at' ? in_array($stop['id'], $sent, true) : $sent);
                if ($goes && str_contains($asked, json_encode($event))) {
                    $name = get_string('logicride' . $what, 'mod_vrroom', ['thing' => $this->rides[$id]['name'],
                        'stop' => self::text(($stop['name'] ?? '') ?: $stop['id'])]);
                    $this->things[$event] = ['ride' => $id, 'name' => $name, 'kind' => 'linestop'] + $this->things[$id];
                }
            }
        }
    }

    /**
     * What hands do with a thing, with its handle or carrying it: a step of its own where a task or rule waits for it, done
     * where the thing is.
     *
     * @param array $thing The thing.
     */
    private function read_actions(array $thing): void {
        $events = room_actions::item_events($thing);
        if (!$events) {
            return;
        }
        $asked = json_encode([$this->objectives, $this->rules]);
        foreach ($events as $event => $name) {
            if (str_contains($asked, json_encode((string)$event))) {
                $this->things[$event] = ['name' => self::text($name), 'kind' => 'handle', 'pieces' => 1, 'needs' => 1]
                    + $this->things[$thing['id']];
            }
        }
    }

    /**
     * What the body does: a step of its own where a task or rule waits for it, done in its zone, or anywhere in the room.
     *
     * @param int $index The room's index.
     * @param array $scene The room.
     */
    private function read_gestures(int $index, array $scene): void {
        $gestures = room_actions::gestures_of($scene);
        if (!$gestures) {
            return;
        }
        $asked = json_encode([$this->objectives, $this->rules]);
        $places = array_column(array_filter(self::listof($scene['zones'] ?? []), 'is_array'), 'center', 'id');
        foreach ($gestures as $gesture) {
            $place = $places[(string)($gesture['zone'] ?? '')] ?? null;
            foreach (room_actions::gesture_events($gesture) as $event => $name) {
                if (str_contains($asked, json_encode((string)$event))) {
                    $this->things[$event] = ['scene' => $index, 'position' => self::vector($place) ? $place : null,
                        'name' => self::text($name), 'kind' => 'gesture', 'target' => null, 'pieces' => 1, 'needs' => 1];
                }
            }
        }
    }

    /**
     * What is held into the light of the room's lamp: a step of its own where a task or rule waits for it, done where the thing is,
     * or, with bare hands, anywhere in the room. (Its button shows near the lamp; the way there is no part of the story.)
     *
     * @param int $index The room's index.
     * @param array $scene The room.
     */
    private function read_shadow(int $index, array $scene): void {
        $asked = json_encode([$this->objectives, $this->rules]);
        foreach (room_actions::casters($scene) as $caster => $one) {
            foreach (room_actions::shadow_events($scene, (string)$caster) as $event => $name) {
                if (str_contains($asked, json_encode((string)$event))) {
                    $this->things[$event] = ['scene' => $index, 'position' => $this->things[$caster]['position'] ?? null,
                        'name' => self::text($name), 'kind' => 'gesture', 'target' => null, 'pieces' => 1, 'needs' => 1];
                }
            }
        }
    }

    /**
     * What happens in a lane: a step of its own where a task or rule waits for it, done where the visitor stands for it.
     *
     * @param int $index The room's index.
     * @param array $scene The room.
     */
    private function read_lanes(int $index, array $scene): void {
        $lanes = room_tools::lanes_of($scene);
        $asked = $lanes ? json_encode([$this->objectives, $this->rules]) : '';
        foreach ($lanes as $lane) {
            foreach (room_tools::lane_events($lane) as $event => $name) {
                if (str_contains($asked, json_encode((string)$event))) {
                    $this->things[$event] = ['scene' => $index,
                        'position' => self::vector($lane['at'] ?? null) ? $lane['at'] : null,
                        'name' => self::text($name), 'kind' => 'gesture', 'target' => null, 'pieces' => 1, 'needs' => 1];
                }
            }
        }
    }

    /**
     * Hands held out: two things so close to each other, seen from where one stands, that nobody could tell which is meant.
     *
     * @param array $scenes the activity's scene documents
     */
    private function check_gestures(array $scenes): void {
        foreach ($scenes as $scene) {
            $aims = array_values(array_filter(
                room_actions::gestures_of($scene),
                fn($gesture) => ($gesture['is'] ?? null) === 'toward' && is_string($gesture['at'] ?? null)
            ));
            if (count($aims) < 2) {
                continue;
            }
            $places = [];
            foreach (['interactables', 'zones', 'characters'] as $list) {
                foreach (self::listof($scene[$list] ?? []) as $one) {
                    if (is_array($one) && is_string($one['id'] ?? null)) {
                        $places[$one['id']] = $one['position'] ?? $one['center'] ?? $one['place']['position'] ?? null;
                    }
                }
            }
            $start = self::listof($scene['spawn'] ?? [])[0]['position'] ?? null;
            foreach ($aims as $i => $a) {
                foreach (array_slice($aims, $i + 1) as $b) {
                    $zones = [(string)($a['zone'] ?? ''), (string)($b['zone'] ?? '')];
                    if ($a['at'] === $b['at'] || ($zones[0] !== '' && $zones[1] !== '' && $zones[0] !== $zones[1])) {
                        // Told apart by where one stands, or not to be told apart at all.
                        continue;
                    }
                    $from = $places[$zones[0] ?: $zones[1]] ?? $start;
                    [$one, $other] = [$places[$a['at']] ?? null, $places[$b['at']] ?? null];
                    if (!self::vector($from) || !self::vector($one) || !self::vector($other)) {
                        continue;
                    }
                    $between = rad2deg(atan2($one[0] - $from[0], $one[2] - $from[2])
                        - atan2($other[0] - $from[0], $other[2] - $from[2]));
                    if (abs(fmod($between + 540, 360) - 180) < self::AIMS_APART) {
                        $this->problem(
                            'gesture_close',
                            'notice',
                            ['one' => self::text($a['name'] ?? $a['id']), 'other' => self::text($b['name'] ?? $b['id'])],
                            [['thing', $a['at']], ['thing', $b['at']]]
                        );
                    }
                }
            }
        }
    }

    /**
     * The places that draw lightning: a strike a task or rule waits for is something that happens, unless the place draws none
     * and no rule calls one there.
     *
     * @param int $index The room's index.
     * @param array $scene The room.
     */
    private function read_strikes(int $index, array $scene): void {
        $called = [];
        foreach ($this->rules as $rule) {
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                $do = is_array($action) ? ($action['do'] ?? '') : '';
                if ($do === 'strike' || ($do === 'draw' && ($action['on'] ?? true) !== false)) {
                    $called[(string)($action['target'] ?? '')] = true;
                }
            }
        }
        $asked = json_encode([$this->objectives, $this->rules]);
        foreach (room_strikes::places($scene) as $id => $place) {
            $event = room_strikes::event_id((string)$id);
            $story = isset($called[$id]) || str_contains($asked, json_encode($event));
            $name = trim(self::text($place['name'] ?? ''));
            if ($story && $name === '') {
                $this->unnamedstrikes[] = (string)$id;
            }
            if ((($place['draws'] ?? true) !== false || isset($called[$id])) && str_contains($asked, json_encode($event))) {
                $this->things[$event] = ['scene' => $index, 'position' => null, 'name' => $name !== '' ? $name : (string)$id,
                    'kind' => 'strike', 'target' => null, 'pieces' => 1, 'needs' => 1];
            }
        }
    }

    /**
     * The stops the rules send a ride to.
     *
     * @param string $id The thing's id.
     * @return string[] stop ids
     */
    private function sent_to(string $id): array {
        $stops = [];
        foreach ($this->rules as $rule) {
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                if (is_array($action) && ($action['do'] ?? '') === 'ride' && ($action['object'] ?? '') === $id) {
                    $stops[] = (string)($action['stop'] ?? '');
                }
            }
        }
        return $stops;
    }

    // The checks that need no walk.

    /**
     * Rides along a line: a stop where one would get off outside the room, one with no barrier while the ride is away, and a ride
     * that waits for a rule no rule sends. And what is wrong with the things one steers oneself.
     */
    private function check_rides(): void {
        foreach ($this->steered as $thing) {
            $this->problem(
                'ride_limits',
                'warning',
                ['ride' => $thing['name'], 'keys' => implode(', ', $thing['keys'])],
                [['thing', $thing['id']]]
            );
        }
        foreach ($this->rides as $id => $ride) {
            foreach ($ride['line']['stops'] as $stop) {
                $a = ['ride' => $ride['name'], 'stop' => self::text(($stop['name'] ?? '') ?: $stop['id'])];
                $off = self::vector($stop['off'] ?? null) ? $stop['off'] : ($ride['line']['points'][$stop['at'] ?? 0] ?? null);
                $bounds = $ride['bounds'];
                if (
                    $bounds !== null && $off !== null
                        && array_filter([0, 2], fn($i) => $off[$i] < $bounds['min'][$i] || $off[$i] > $bounds['max'][$i])
                ) {
                    $this->problem('ride_outside', 'warning', $a, [['thing', $id]]);
                }
                if (empty($stop['gate'])) {
                    $this->problem('ride_open', 'notice', $a, [['thing', $id]]);
                }
            }
            if (($ride['line']['starts'] ?? 'on') === 'rule' && !$this->sent_to((string)$id)) {
                $this->problem('ride_unsent', 'warning', ['ride' => $ride['name']], [['thing', $id]]);
            }
        }
    }

    /**
     * Lightning: a place of the story without a name (the list view says it by name), and one that names a part of the room's
     * model that is not there, or that is more than one thing. Only rooms known on this site are read.
     *
     * @param array $scenes the activity's scene documents
     */
    private function check_strikes(array $scenes): void {
        foreach ($this->unnamedstrikes as $id) {
            $this->problem('strike_unnamed', 'notice', ['place' => $id], [['thing', $id]]);
        }
        foreach ($scenes as $scene) {
            $env = is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
            $places = room_strikes::places($scene);
            if (
                !array_filter($places, fn($place) => isset($place['node'])) || ($env['type'] ?? '') !== 'pack'
                    || !is_string($env['pack'] ?? null) || !is_string($env['room'] ?? null)
            ) {
                continue;
            }
            $file = environment_registry::get_file($env['pack'], $env['room'], environment_registry::MODEL_NAME);
            $gltf = $file === null ? [] : glb_inspector::document($file['path']);
            foreach ($gltf ? room_strikes::node_faults($scene, $gltf) : [] as $id => $fault) {
                $name = self::text($places[$id]['name'] ?? '') ?: (string)$id;
                $this->problem('strike_node' . $fault, 'warning', ['place' => $name], [['thing', (string)$id]]);
            }
        }
    }

    /**
     * Places: a zone lying wholly inside another house rule's zone (its way back out is that zone), and a start
     * point inside a zone closed from the start.
     */
    private function check_places(): void {
        foreach ($this->houserules as $innerid => $inner) {
            foreach ($this->houserules as $outerid => $outer) {
                $a = $this->zones[$inner['zone'] ?? ''] ?? null;
                $b = $this->zones[$outer['zone'] ?? ''] ?? null;
                if (
                    $innerid === $outerid || !$a || !$b || $a['scene'] !== $b['scene'] || $inner['zone'] === $outer['zone']
                        || !self::box_within($a, $b)
                ) {
                    continue;
                }
                $this->problem(
                    'zone_nested',
                    'warning',
                    ['inner' => $a['name'], 'outer' => $b['name'],
                        'innerlabel' => self::labelled($a['name'], $this->rule_name($innerid)),
                        'outerlabel' => self::labelled($b['name'], $this->rule_name($outerid))],
                    [['houserule', $innerid], ['houserule', $outerid], ['zone', $inner['zone']], ['zone', $outer['zone']]]
                );
            }
        }
    }

    /**
     * Labels: one with no text is not shown in the room.
     */
    private function check_labels(): void {
        foreach ($this->emptylabels as $id) {
            $this->problem('label_empty', 'warning', ['id' => $id], [['label', $id]]);
        }
    }

    /**
     * Group tasks (DESIGN-shared-state stage 4), named with the people they need: a together task or rule (N people at
     * once), and a carry task whose things are too heavy for one (physics.needs). Only a live room with them, or a
     * student a teacher lets do group tasks alone, completes them; the walk takes them to be possible.
     */
    private function check_groups(): void {
        foreach ($this->objectives as $id => $objective) {
            if (($objective['type'] ?? '') === 'together') {
                $this->problem('group_together', 'notice', ['task' => $this->task_name((string)$id),
                    'people' => self::together_people($objective)], [['objective', $id]]);
            } else if (($objective['type'] ?? '') === 'collect') {
                $heaviest = null;
                foreach (self::listof($objective['targets'] ?? []) as $target) {
                    $thing = $this->things[is_string($target) ? explode('#', $target)[0] : ''] ?? null;
                    if ($thing && $thing['needs'] > 1 && (!$heaviest || $thing['needs'] > $heaviest['needs'])) {
                        $heaviest = $thing;
                    }
                }
                if ($heaviest) {
                    $this->problem('group_heavy', 'notice', ['task' => $this->task_name((string)$id),
                        'thing' => $heaviest['name'], 'people' => $heaviest['needs']], [['objective', $id]]);
                }
            }
        }
        foreach ($this->rules as $rule) {
            $on = is_array($rule['on'] ?? null) ? $rule['on'] : [];
            if (($on['on'] ?? '') === 'together' && is_string($rule['id'] ?? null)) {
                $this->problem('group_together_rule', 'notice', ['rule' => self::text($rule['id']),
                    'people' => self::together_people($on)], [['rule', $rule['id']]]);
            }
        }
    }

    /**
     * How many people a together task or trigger needs: its people, else as many as its objects, at least 2
     * (DESIGN-shared-state, stage 4 contract).
     *
     * @param array $node
     * @return int
     */
    private static function together_people(array $node): int {
        if (is_int($node['people'] ?? null)) {
            return $node['people'];
        }
        return max(2, count(self::listof($node['objects'] ?? [])));
    }

    /**
     * Weather actions that turn to a weather none of the activity's rooms declares (DESIGN-weather-moods, stage 4): in
     * the room nothing would change. Only rooms known on this site are read; a room not installed here says nothing.
     *
     * @param array $scenes the activity's scene documents
     */
    private function check_weathers(array $scenes): void {
        $declared = [];
        $known = false;
        foreach ($scenes as $scene) {
            $env = is_array($scene) && is_array($scene['environment'] ?? null) ? $scene['environment'] : [];
            if (($env['type'] ?? '') !== 'pack' || !is_string($env['pack'] ?? null) || !is_string($env['room'] ?? null)) {
                continue;
            }
            $room = environment_registry::get($env['pack'] . '/' . $env['room']);
            if ($room === null) {
                continue;
            }
            $known = true;
            foreach ($room['weathers'] ?? [] as $weather) {
                $declared[(string)$weather['name']] = true;
            }
        }
        if (!$known) {
            return;
        }
        foreach ($this->rules as $rule) {
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                $to = is_array($action) && ($action['do'] ?? null) === 'weather' ? $action['to'] ?? null : null;
                if (!is_string($to) || $to === 'clear' || isset($declared[$to])) {
                    continue;
                }
                $id = is_string($rule['id'] ?? null) ? $rule['id'] : '';
                $this->problem(
                    'weather_undeclared',
                    'warning',
                    ['rule' => $this->rule_name($id), 'weather' => get_string('weather_' . $to, 'mod_vrroom')],
                    [['rule', $id]]
                );
            }
        }
    }

    /**
     * Guided tours (DESIGN-guided-tour-2026-12-22): a guide who has a seat or a round of their own, and a stop that waits for
     * a question that is gone, for a task that is no question, or for a question that may still be locked when the guide
     * gets there: by another task (anything but a question an earlier stop waited for) or by a score.
     */
    private function check_tours(): void {
        foreach ($this->characters as $id => $character) {
            if ($character['tour'] === null) {
                continue;
            }
            if (!$character['stands']) {
                $this->problem('tour_guide_busy', 'warning', ['person' => $character['name']], [['person', $id]]);
            }
            foreach (tours::ways($character['tour']) as $stops) {
                $this->check_tour_stops((string)$id, $character, $stops);
            }
        }
    }

    /**
     * What the stops of one way of a tour wait for.
     *
     * @param string $id The guide.
     * @param array $character The guide, as index_characters() has them.
     * @param array $stops The stops.
     */
    private function check_tour_stops(string $id, array $character, array $stops): void {
        $asked = [];
        foreach ($stops as $n => $stop) {
            $line = is_array($stop) && is_string($stop['line'] ?? null) ? $stop['line'] : '';
            $condition = $character['lines'][$line]['replies'][0]['when'] ?? null;
            if (!is_array($condition)) {
                continue;
            }
            $a = ['person' => $character['name'], 'stop' => $n + 1];
            $refs = [['line', $id . '/' . $line], ['person', $id]];
            $task = is_string($condition['objective'] ?? null) ? $condition['objective'] : null;
            if ($task !== null && !isset($this->objectives[$task])) {
                $this->problem('tour_wait_gone', 'warning', $a, $refs);
                continue;
            }
            if ($task === null || ($this->objectives[$task]['type'] ?? '') !== 'answer_question') {
                $this->problem('tour_wait_other', 'warning', $a, $refs);
                continue;
            }
            $before = array_diff(self::listof($this->objectives[$task]['unlock']['after'] ?? []), $asked);
            if ($before) {
                $names = array_map(fn($other) => $this->task_name((string)$other), $before);
                $this->problem(
                    'tour_wait_locked',
                    'warning',
                    $a + ['task' => $this->task_name($task), 'before' => implode(', ', $names)],
                    array_merge([['objective', $task]], $refs)
                );
            }
            $score = $this->objectives[$task]['unlock']['score_at_least'] ?? 0;
            if (is_numeric($score) && $score > 0) {
                $this->problem(
                    'tour_wait_score',
                    'warning',
                    $a + ['task' => $this->task_name($task), 'score' => format_float((float)$score, -1)],
                    array_merge([['objective', $task]], $refs)
                );
            }
            $asked[] = $task;
        }
    }

    /**
     * Endings no start can reach, and endings nothing uses.
     */
    private function check_endings(): void {
        foreach ($this->objectives as $objective) {
            foreach (['target', 'zone'] as $key) {
                if (is_string($objective[$key] ?? null)) {
                    $this->usedendings[$objective[$key]] = true;
                }
            }
            foreach (self::listof($objective['targets'] ?? []) as $target) {
                if (is_string($target)) {
                    $this->usedendings[$target] = true;
                }
            }
        }
        foreach ($this->rules as $rule) {
            $fact = $this->trigger_fact($rule['on'] ?? null);
            if ($fact !== null && str_starts_with($fact, 'u:')) {
                $this->usedendings[substr($fact, 2)] = true;
            }
            $this->atoms($rule['when'] ?? [], false);
        }
        foreach ($this->houserules as $rule) {
            $this->atoms($rule['until'] ?? [], false);
        }
        foreach ($this->characters as $character) {
            $starts = is_array($character['start']) ? $character['start'] : [['line' => $character['start']]];
            foreach ($starts as $entry) {
                if (is_array($entry)) {
                    $this->atoms($entry['when'] ?? [], false);
                }
            }
            foreach ($character['lines'] as $line) {
                foreach (self::listof(is_array($line) ? ($line['replies'] ?? []) : []) as $reply) {
                    $this->atoms(is_array($reply) ? ($reply['when'] ?? []) : [], false);
                }
            }
        }
        foreach ($this->screenconditions as $condition) {
            $this->atoms($condition, false);
        }
        foreach ($this->characters as $id => $character) {
            // An AI character's scripted conversation runs whenever the AI cannot: without a goal ending there, a task
            // on its goal can only be met through the AI.
            if ($character['ai'] && !isset($this->endings[$id . '-' . self::AI_GOAL])) {
                $this->problem('ai_no_goal', 'warning', ['person' => $character['name']], [['person', $id]]);
            }
        }
        foreach ($this->endings as $id => $ending) {
            $character = $this->characters[$ending['character']];
            $lines = [];
            foreach (is_array($character['start']) ? $character['start'] : [['line' => $character['start']]] as $entry) {
                if (is_array($entry) && is_string($entry['line'] ?? null)) {
                    $lines[] = $entry['line'];
                }
            }
            $refs = [['ending', $id], ['person', $ending['character']], ['line', $ending['character'] . '/' . $ending['line']]];
            $a = ['ending' => self::words($ending['end']), 'person' => $character['name']];
            if (!in_array($ending['end'], self::endings_from($character['lines'], $lines), true)) {
                $this->problem('ending_unreachable', 'warning', $a, $refs);
            } else if (!isset($this->usedendings[$id])) {
                $this->problem('ending_unused', 'notice', $a, $refs);
            }
        }
        foreach ($this->characters as $id => $character) {
            foreach (array_keys(counted::lines(['dialogue' => ['lines' => $character['lines']]])) as $name) {
                // Only marked replies: a glitch that nothing counts is a glitch all the same.
                $marked = array_filter($character['lines'], fn($line) => is_array($line)
                    && in_array($name, array_column(self::listof($line['replies'] ?? []), 'counts'), true));
                if ($marked && !isset($this->usedendings[$id . '-' . $name])) {
                    $this->problem('counted_unused', 'notice', ['counts' => str_replace(['_', '-'], ' ', $name),
                        'person' => $character['name']], [['person', $id], ['line', $id . '/' . array_key_first($marked)]]);
                }
            }
        }
    }

    // The walk.

    /**
     * Walk every order of story steps, breadth first, and report what goes wrong on the way. It stops at the most states, or
     * when its time or memory is used up, and says so.
     */
    private function walk(): void {
        $start = $this->settle(['facts' => $this->carried['facts'] ?? [], 'hidden' => $this->initial_hidden(), 'people' => [],
            'items' => $this->carried['items'] ?? [], 'clock' => 0, 'end' => null], null);
        // The states by number, in the order they are found, which is the order they are walked in.
        $states = [$start];
        $numbers = [self::key($start) => 0];
        $parent = [null];
        $children = [];
        $starts = [];
        $boxed = [];
        $this->check_boxed($start, null, null, $boxed);
        $this->cut = false;
        $this->could = [];
        for ($key = 0; $key < count($states); $key++) {
            $state = $states[$key];
            $children[$key] = [];
            if ($state['end'] !== null) {
                continue;
            }
            $this->note_starts($state, $starts);
            foreach ($this->steps($state) as $step) {
                $next = $this->settle($this->apply($state, $step), $step);
                $nextkey = self::key($next);
                if (isset($numbers[$nextkey])) {
                    $children[$key][] = $numbers[$nextkey];
                    continue;
                }
                if (count($states) >= $this->maxstates || $this->used_up()) {
                    // Nothing more is claimed from here on, so going on would only cost.
                    $this->cut = true;
                    break 2;
                }
                $number = count($states);
                $states[] = $next;
                $numbers[$nextkey] = $number;
                $children[$key][] = $number;
                $parent[] = [$key, $step];
                $this->check_boxed($next, $state, $step, $boxed);
            }
        }
        if ($this->cut) {
            $this->too_big(count($states), count($states) - $key);
        }
        unset($numbers);
        if ($this->without !== null) {
            // Only what could be done without that task was asked.
            return;
        }
        if ($this->startsagain) {
            $this->met = ['facts' => [], 'items' => [], 'starts' => $starts];
            foreach ($states as $state) {
                $this->met['facts'] += $state['facts'];
                $this->met['items'] += $state['items'];
            }
            if ($this->carried) {
                // A later round: what it found is for the first one to say.
                return;
            }
            $cut = $this->cut;
            $this->walk_rounds();
            if ($this->cut && !$cut) {
                $this->too_big(count($states), 1);
            }
            $starts += $this->met['starts'];
        }
        $this->report_starts($starts, $this->cut);
        $this->report_ends($states, $parent, $children, $this->cut);
    }

    /**
     * Walk the later rounds of a room that a rule starts again: each begins with all that may be kept from those before it.
     */
    private function walk_rounds(): void {
        $keepitems = [];
        $keeptasks = [];
        foreach ($this->rules as $rule) {
            foreach (graph_validator::restarts($rule) ? $rule['actions'] : [] as $action) {
                if (($action['do'] ?? null) === 'start_again') {
                    $keepitems[] = $action['keep']['items'] ?? [];
                    $keeptasks[] = $action['keep']['tasks'] ?? [];
                }
            }
        }
        $kept = fn(string $id, array $lists): bool => (bool)array_filter(
            $lists,
            fn($list) => $list === 'all' || (is_array($list) && in_array($id, $list, true))
        );
        $carried = null;
        for ($round = 0; $round < self::MAX_ROUNDS && !$this->cut; $round++) {
            $next = [
                'facts' => array_filter(
                    $this->met['facts'],
                    fn($fact) => str_starts_with($fact, 'o:') && $kept(substr($fact, 2), $keeptasks),
                    ARRAY_FILTER_USE_KEY
                ),
                'items' => array_filter($this->met['items'], fn($id) => $kept((string)$id, $keepitems), ARRAY_FILTER_USE_KEY),
            ];
            ksort($next['facts']);
            ksort($next['items']);
            if ($next === ($carried ?? ['facts' => [], 'items' => []])) {
                // No round begins otherwise than one already walked.
                return;
            }
            $carried = $next;
            $again = clone $this;
            $again->problems = [];
            $again->carried = $carried;
            $again->walk();
            $this->cut = $again->cut;
            $this->could += $again->could;
            foreach (array_keys($this->met) as $what) {
                $this->met[$what] += $again->met[$what];
            }
        }
    }

    /**
     * Say that not every order was checked.
     *
     * @param int $states the states checked
     * @param int $left the states whose further orders were not (at least)
     */
    private function too_big(int $states, int $left): void {
        $this->problem('too_big', 'notice', ['states' => $states, 'left' => $left], []);
    }

    /**
     * The things hidden at the start.
     *
     * @return array<string,bool>
     */
    private function initial_hidden(): array {
        return array_diff_key(array_fill_keys($this->hidden, true), $this->maybeshown);
    }

    /**
     * The steps a student can take next from a state: one risky fact, or the next clock time.
     *
     * @param array $state
     * @return string[] facts ('u:<id>' used, 'o:<id>' task, 't:<n>' clock)
     */
    private function steps(array $state): array {
        $steps = [];
        $asked = [];
        foreach ($this->makeable($state) as $fact) {
            if (isset($this->risky[$fact])) {
                // Of a random order's tasks one stands for all: their orders among each other come to the same.
                $shuffle = str_starts_with($fact, 'o:') ? ($this->cards[substr($fact, 2)][0] ?? null) : null;
                if ($shuffle === null || !isset($asked[$shuffle])) {
                    $steps[] = $fact;
                }
                if ($shuffle !== null) {
                    $asked[$shuffle] = true;
                }
            }
        }
        if ($state['clock'] < count($this->times)) {
            $steps[] = 't:' . ($state['clock'] + 1);
        }
        return $steps;
    }

    /**
     * Make one fact (or let the clock reach its next time).
     *
     * @param array $state
     * @param string $fact
     * @return array the new state
     */
    private function apply(array $state, string $fact): array {
        if (str_starts_with($fact, 't:')) {
            $state['clock'] = (int)substr($fact, 2);
            $name = array_keys($this->times)[$state['clock'] - 1];
            $state = $this->fire($state, ['on' => 'time_reached', 'time' => $name]);
        } else {
            $state['facts'][$fact] = true;
            $state = $this->fire_fact($state, $fact);
        }
        return $state;
    }

    /**
     * Bring a state to rest: tasks whose target is made complete, rules fire, and facts that only enable are made.
     *
     * @param array $state
     * @param string|null $step the step that led here
     * @return array
     */
    private function settle(array $state, ?string $step): array {
        if ($step === null) {
            $state = $this->fire($state, ['on' => 'start']);
        }
        for ($round = 0; $round < 200 && $state['end'] === null; $round++) {
            $made = false;
            foreach ($this->makeable($state) as $fact) {
                if (!isset($this->risky[$fact]) || (str_starts_with($fact, 'o:') && $this->derived($fact))) {
                    $state['facts'][$fact] = true;
                    $state = $this->fire_fact($state, $fact);
                    $made = true;
                    if ($state['end'] !== null) {
                        break;
                    }
                }
            }
            $state = $this->fire_later($state, $made);
            if (!$made) {
                break;
            }
        }
        ksort($state['facts']);
        ksort($state['hidden']);
        ksort($state['people']);
        ksort($state['items']);
        return $state;
    }

    /**
     * Whether a task fact completes by itself once its target is made (an interact task). To collect things or to do them in
     * order is a deed of its own: the student may do something else first.
     *
     * @param string $fact 'o:<id>'
     * @return bool
     */
    private function derived(string $fact): bool {
        $objective = $this->objectives[substr($fact, 2)] ?? [];
        return ($objective['type'] ?? '') === 'interact';
    }

    /**
     * Fire the graph rules a made fact triggers.
     *
     * @param array $state
     * @param string $fact
     * @return array
     */
    private function fire_fact(array $state, string $fact): array {
        if (str_starts_with($fact, 'o:')) {
            $state = $this->fire($state, ['on' => 'objective_completed', 'objective' => substr($fact, 2)]);
            if (isset($this->cards[substr($fact, 2)])) {
                [$shuffle, $card] = $this->cards[substr($fact, 2)];
                $state = $this->fire($state, ['on' => 'card_done', 'shuffle' => $shuffle, 'card' => $card,
                    'place' => $this->cards_done($shuffle, $state)]);
            }
            $done = $this->required && $this->all_done($state);
            if ($done) {
                $state = $this->fire($state, ['on' => 'all_required_completed']);
            }
            return $state;
        }
        return $this->fire($state, ['on' => 'event', 'id' => substr($fact, 2)]);
    }

    /**
     * Fire the graph rules whose trigger matches.
     *
     * @param array $state
     * @param array $trigger
     * @return array
     */
    private function fire(array $state, array $trigger): array {
        // Every rule of one trigger sees the moment it came (evaluator::process_queue()).
        $facts = null;
        foreach ($this->rules as $index => $rule) {
            $on = is_array($rule['on'] ?? null) ? $rule['on'] : [];
            if (($on['on'] ?? '') !== $trigger['on']) {
                continue;
            }
            if ($trigger['on'] === 'time_reached' && (($on['time'] ?? null) !== $trigger['time'] || $this->nodeadline)) {
                continue;
            }
            if (
                $trigger['on'] === 'card_done' && (($on['shuffle'] ?? null) !== $trigger['shuffle']
                    || (isset($on['card']) && $on['card'] !== $trigger['card'])
                    || (isset($on['place']) && $trigger['place'] !== ($on['place'] === 'last'
                        ? $this->to_do($trigger['shuffle']) : $on['place'])))
            ) {
                continue;
            }
            if ($trigger['on'] === 'objective_completed') {
                // One that waits for several tasks starts with the last of them.
                $tasks = array_merge([$on['objective'] ?? null], array_values(self::listof($on['and'] ?? [])));
                if (!in_array($trigger['objective'], $tasks, true) || array_diff(array_slice($tasks, 1), $this->done($state))) {
                    continue;
                }
                if (count($tasks) > 1 && !in_array($tasks[0], $this->done($state), true)) {
                    continue;
                }
            }
            if (
                $trigger['on'] === 'event' && (($on['verb'] ?? 'interacted') !== 'interacted'
                    || ($on['id'] ?? null) !== $trigger['id'])
            ) {
                continue;
            }
            if (is_array($rule['when'] ?? null)) {
                $facts = $facts ?? $this->facts($state);
                if (!self::may_be($rule['when'], $facts)[0]) {
                    // Somebody can be talked to and a thing used again, once the condition holds; a task is done once.
                    if ($trigger['on'] === 'event') {
                        $state['later'][$index] = true;
                    }
                    continue;
                }
                unset($state['later'][$index]);
            }
            $state = $this->run_rule($state, $rule);
        }
        return $state;
    }

    /**
     * Fire the rules whose thing was used when their condition did not hold yet, and does now: it can be used again.
     *
     * @param array $state
     * @param bool $made set to true when one ran
     * @return array
     */
    private function fire_later(array $state, bool &$made): array {
        foreach (array_keys($state['later'] ?? []) as $index) {
            $on = $this->rules[$index]['on'] ?? [];
            if (in_array($on['type'] ?? null, ['object', 'zone'], true) && isset($state['hidden'][$on['id'] ?? ''])) {
                // Hidden by now: not before it is shown again.
                continue;
            }
            if ($state['end'] === null && self::may_be($this->rules[$index]['when'], $this->facts($state))[0]) {
                unset($state['later'][$index]);
                $state = $this->run_rule($state, $this->rules[$index]);
                $made = true;
            }
        }
        return $state;
    }

    /**
     * What a rule's actions change in a state.
     *
     * @param array $state
     * @param array $rule
     * @return array
     */
    private function run_rule(array $state, array $rule): array {
        foreach (self::listof($rule['actions'] ?? []) as $action) {
            if (!is_array($action)) {
                continue;
            }
            $do = $action['do'] ?? '';
            // Show and hide name their thing in "target", remove_object in "object" (evaluator::run_action()).
            $target = is_string($action['target'] ?? null) ? $action['target'] : null;
            $object = is_string($action['object'] ?? null) ? $action['object'] : null;
            $item = is_string($action['item'] ?? null) ? $action['item'] : null;
            if ($do === 'hide' && $target !== null) {
                if (!isset($this->maybeshown[$target])) {
                    $state['hidden'][$target] = true;
                }
            } else if ($do === 'show' && $target !== null) {
                unset($state['hidden'][$target]);
            } else if ($do === 'teleport' && $target !== null && is_string($action['character'] ?? null)) {
                $state['people'][$action['character']] = $target;
            } else if ($do === 'give' && $item !== null) {
                $state['items'][$item] = true;
            } else if ($do === 'take' && $item !== null) {
                unset($state['items'][$item]);
            } else if ($do === 'remove_object' && $object !== null && $object !== 'carried') {
                $state['hidden'][$object] = true;
            } else if ($do === 'unlock' && is_string($action['objective'] ?? null)) {
                $state['facts']['k:' . $action['objective']] = true;
            } else if ($do === 'fail_attempt') {
                $state['end'] = $state['end'] ?? 'failed';
            } else if ($do === 'end_attempt' || ($do === 'finish' && $this->finishends)) {
                $state['end'] = $state['end'] ?? 'ended';
            } else if ($do === 'start_again') {
                // This round is over; the ones after it are walked by themselves (walk_rounds()).
                $state['end'] = $state['end'] ?? 'again';
            }
        }
        return $state;
    }

    /**
     * The facts a student can make now that are not made yet: conversation endings, things used, tasks.
     *
     * @param array $state
     * @return string[]
     */
    private function makeable(array $state): array {
        $facts = $this->facts($state);
        $closed = $this->closed_zones($facts);
        $made = [];
        foreach ($this->characters as $id => $character) {
            // Hidden by a rule or at the start, or where the student may not go (a rule may have moved them there).
            if (
                !empty($state['hidden'][$id])
                    || !array_filter(
                        $this->may_stand_at($id, $state),
                        fn($place) => $this->reachable($place[0], $place[1], $closed)
                    )
            ) {
                continue;
            }
            foreach (self::endings_from($character['lines'], $this->opening_lines($character, $facts)) as $end) {
                $made[] = 'u:' . $id . '-' . $end;
            }
            if ($character['ai']) {
                // The AI conversation reaches its goal or a good effort whatever the scripted one offers, but the
                // evaluator counts that ending only when a way of the scripted dialogue to it holds (a start by
                // condition: the airport officer talks only after check-in).
                foreach ([self::AI_GOAL, self::AI_EFFORT] as $end) {
                    if ($this->ai_can_end($character, $end, $facts)) {
                        $made[] = 'u:' . $id . '-' . $end;
                    }
                }
            }
            // What a reply counts as, where something waits for it (else it would only add orders to walk).
            $within = self::lines_from($character['lines'], $this->opening_lines($character, $facts));
            foreach (counted::names(['ai' => ['enabled' => $character['ai']], 'dialogue' => ['lines' => $within]]) as $name) {
                if (isset($this->usedendings[$id . '-' . $name])) {
                    $made[] = 'u:' . $id . '-' . $name;
                }
            }
        }
        foreach ($this->things as $id => $thing) {
            if (empty($state['hidden'][$thing['ride'] ?? $id]) && $this->reachable($thing['scene'], $thing['position'], $closed)) {
                $made[] = 'u:' . $id;
            }
        }
        foreach ($this->objectives as $id => $objective) {
            if ((string)$id !== $this->without && $this->can_complete($objective, $state, $closed)) {
                $made[] = 'o:' . $id;
                $this->could[$id] = true;
            }
        }
        return array_values(array_filter(array_unique($made), fn($fact) => empty($state['facts'][$fact])));
    }

    /**
     * Where a person stands in a state: where a rule moved them, else their own place.
     *
     * @param string $id
     * @param array $state
     * @return array [room, [x, y, z] (or null: no place, or at the visitor's side)]
     */
    private function stands_at(string $id, array $state): array {
        $character = $this->characters[$id];
        $to = $state['people'][$id] ?? ($character['companion'] ? graph_validator::WITH : null);
        if ($to === graph_validator::WITH) {
            // At the visitor's side: wherever that is.
            return [$character['scene'], null];
        }
        $place = $to === null ? null : ($this->spawns[$to] ?? $this->zones[$to] ?? null);
        return $place !== null && ($place['scene'] === $character['scene'] || in_array($id, $this->companions, true))
            ? [$place['scene'], $place['position'] ?? $place['center']] : [$character['scene'], $character['position']];
    }

    /**
     * Everywhere a person may stand in a state: also where a rule may have sent them that the walk does not play.
     *
     * @param string $id
     * @param array $state
     * @return array[] places [room, [x, y, z] (or null, for one without a place)]
     */
    private function may_stand_at(string $id, array $state): array {
        $places = [$this->stands_at($id, $state)];
        foreach ($this->maybeat[$id] ?? [] as $to) {
            $places[] = $this->stands_at($id, ['people' => [$id => $to]]);
        }
        return $places;
    }

    /**
     * Note whom the rules show or move that the walk does not play: whether they come is not known, so they may.
     */
    private function find_unplayed(): void {
        foreach ($this->rules as $rule) {
            $on = is_array($rule['on'] ?? null) ? $rule['on'] : [];
            $played = in_array(
                $on['on'] ?? '',
                ['start', 'time_reached', 'objective_completed', 'all_required_completed', 'card_done'],
                true
            )
                || (($on['on'] ?? '') === 'event' && ($on['verb'] ?? 'interacted') === 'interacted');
            foreach ($played ? [] : self::listof($rule['actions'] ?? []) as $action) {
                $do = is_array($action) ? $action['do'] ?? '' : '';
                $target = is_array($action) && is_string($action['target'] ?? null) ? $action['target'] : null;
                if ($do === 'show' && $target !== null && isset($this->characters[$target])) {
                    $this->maybeshown[$target] = true;
                } else if ($do === 'teleport' && $target !== null && is_string($action['character'] ?? null)) {
                    $this->maybeat[$action['character']][] = $target;
                }
            }
        }
    }

    /**
     * Whether a task can be completed now: unlocked, and its target made or reachable.
     *
     * @param array $objective
     * @param array $state
     * @param array $closed the zones closed now
     * @return bool
     */
    private function can_complete(array $objective, array $state, array $closed): bool {
        foreach (self::listof($objective['unlock']['after'] ?? []) as $after) {
            if (empty($state['facts']['o:' . $after]) && empty($state['facts']['k:' . ($objective['id'] ?? '')])) {
                return false;
            }
        }
        switch ($objective['type'] ?? '') {
            case 'interact':
                return is_string($objective['target'] ?? null) && !empty($state['facts']['u:' . $objective['target']]);
            case 'visit_zone':
                $zone = $this->zones[$objective['zone'] ?? ''] ?? null;
                return $zone !== null && empty($state['hidden'][$objective['zone']]) && $this->zone_open($zone, $closed);
            case 'collect':
                $have = 0;
                foreach (self::listof($objective['targets'] ?? []) as $target) {
                    // A set by its id counts each of its pieces; one piece (logs#3) counts one.
                    $base = is_string($target) ? explode('#', $target)[0] : '';
                    $thing = $this->things[$base] ?? null;
                    if (
                        $thing && (empty($state['hidden'][$base]) || !empty($state['facts']['u:' . $base]))
                            && $this->reachable($thing['scene'], $thing['position'], $closed)
                    ) {
                        $have += $base === $target ? $thing['pieces'] : 1;
                    }
                }
                $into = $this->zones[$objective['into'] ?? ''] ?? null;
                return $have >= (int)($objective['count'] ?? 1) && ($into === null
                    || (empty($state['hidden'][$objective['into']]) && $this->zone_open($into, $closed)));
            default:
                // Questions, meters and sequences are taken to be possible once unlocked.
                return true;
        }
    }

    /**
     * Whether an AI character's conversation can end in an ending now, as the evaluator decides
     * (evaluator::refused_ending()): always when the scripted dialogue uses no conditions or has no way to that ending;
     * else when the conditions of one of its ways to it (its start entry's when, its replies' when and show) hold.
     *
     * @param array $character
     * @param string $end goal or effort
     * @param array $facts
     * @return bool
     */
    private function ai_can_end(array $character, string $end, array $facts): bool {
        $paths = $character['paths'];
        if ($paths === null || !array_key_exists($end, $paths['endings'])) {
            return true;
        }
        foreach ($paths['endings'][$end] as $way) {
            if ($way === null || self::may_be($way, $facts)[0]) {
                return true;
            }
        }
        return false;
    }

    /**
     * The lines a conversation may open with now: that of the first start entry whose condition holds, and those of the entries
     * before it whose condition would hold if something the check does not follow were otherwise (may_be()).
     *
     * @param array $character
     * @param array $facts
     * @return string[]
     */
    private function opening_lines(array $character, array $facts): array {
        $start = $character['start'];
        if (!is_array($start)) {
            return [(string)$start];
        }
        $start = array_values($start);
        $lines = [];
        foreach ($start as $k => $entry) {
            if (!is_array($entry)) {
                continue;
            }
            [$yes, $no] = $k === count($start) - 1 ? [true, false] : self::may_be($entry['when'] ?? [], $facts);
            if ($yes) {
                $lines[] = (string)($entry['line'] ?? '');
            }
            if (!$no) {
                break;
            }
        }
        return $lines;
    }

    /**
     * Whether a condition may hold and whether it may fail, as other course activities and role-play clearances, which the
     * check does not follow, may be done or not.
     *
     * @param mixed $condition a condition or a list of them (all of which must hold)
     * @param array $facts
     * @return bool[] [may hold, may fail]
     */
    private static function may_be($condition, array $facts): array {
        if (!is_array($condition) || $condition === []) {
            $holds = conditions::holds($condition, $facts);
            return [$holds, !$holds];
        }
        if (array_is_list($condition)) {
            $each = array_map(fn($child) => self::may_be($child, $facts), $condition);
            return [!in_array(false, array_column($each, 0), true), in_array(true, array_column($each, 1), true)];
        }
        if (isset($condition['activity']) || isset($condition['cleared']) || isset($condition['shuffle'])) {
            return [true, true];
        }
        if (isset($condition['round']) && !empty($facts['loops'])) {
            // Any round may be the one; the first and all after it are every round.
            return [true, $condition['round'] !== 1 || ($condition['is'] ?? null) !== 'from'];
        }
        if (isset($condition['not'])) {
            return array_reverse(self::may_be($condition['not'], $facts));
        }
        if (isset($condition['all'])) {
            return self::may_be($condition['all'], $facts);
        }
        if (isset($condition['any']) && is_array($condition['any'])) {
            $each = array_map(fn($child) => self::may_be($child, $facts), $condition['any']);
            return [in_array(true, array_column($each, 0), true), !in_array(false, array_column($each, 1), true)];
        }
        $holds = conditions::holds($condition, $facts);
        return [$holds, !$holds];
    }

    /**
     * The facts of a state in the form conditions::holds() reads.
     *
     * @param array $state
     * @return array
     */
    private function facts(array $state): array {
        $facts = ['used' => [], 'objectives' => [], 'activities' => [], 'cleared' => [], 'rules' => [], 'loops' => $this->loops,
            'items' => array_keys($state['items'] ?? []),
            'times' => $this->times + array_fill_keys($this->deadlines, null), 'now' => 0.0];
        foreach (array_keys($state['facts']) as $fact) {
            if (str_starts_with($fact, 'u:')) {
                $facts['used'][] = substr($fact, 2);
            } else if (str_starts_with($fact, 'o:')) {
                $facts['objectives'][] = substr($fact, 2);
                $task = $this->objectives[substr($fact, 2)] ?? [];
                if (($task['type'] ?? '') === 'answer_question') {
                    $facts['answered'][] = (string)($task['slot'] ?? '');
                }
            }
        }
        if ($state['clock'] > 0) {
            $facts['now'] = (float)array_values($this->times)[$state['clock'] - 1];
        }
        foreach ($this->houserules as $id => $rule) {
            if (conditions::any_holds($rule['until'] ?? [], $facts) || $this->in_some_round($rule['until'] ?? [], $facts)[0]) {
                $facts['rules'][] = (string)$id;
            }
        }
        return $facts;
    }

    /**
     * What a house rule's conditions may come to in some round, where the room may start again and one of them asks for it; or
     * with some random order, where one asks for that.
     *
     * @param mixed $conditions the rule's from or until
     * @param array $facts
     * @return bool[] [whether one that asks for the round may hold, whether each that holds now asks for it and may fail]
     */
    private function in_some_round($conditions, array $facts): array {
        $asks = fn($condition): bool => (bool)array_filter([$condition], function ($one) {
            $found = false;
            array_walk_recursive($one, function ($value, $key) use (&$found) {
                $found = $found || $key === 'round' || $key === 'shuffle';
            });
            return $found;
        });
        $list = $this->loops || $this->shuffles ? array_filter(self::listof($conditions), 'is_array') : [];
        $asking = array_filter($list, $asks);
        $now = array_filter($list, fn($condition) => conditions::holds($condition, $facts));
        return [
            (bool)array_filter($asking, fn($condition) => self::may_be($condition, $facts)[0]),
            $now && !array_filter($now, fn($condition) => !$asks($condition) || !self::may_be($condition, $facts)[1]),
        ];
    }

    /**
     * The house rules in force: from holds (or none) and not cleared.
     *
     * @param array $facts
     * @return string[] rule ids
     */
    private function in_force(array $facts): array {
        $ids = [];
        foreach ($this->houserules as $id => $rule) {
            $from = self::listof($rule['from'] ?? []);
            if (in_array((string)$id, $facts['rules'], true) || $this->in_some_round($from, $facts)[1]) {
                continue;
            }
            if (!$from || conditions::any_holds($from, $facts)) {
                $ids[] = (string)$id;
            }
        }
        return $ids;
    }

    /**
     * The zones closed now (the zones of the house rules in force), by house rule id.
     *
     * @param array $facts
     * @return array[] rule id => zone
     */
    private function closed_zones(array $facts): array {
        $closed = [];
        foreach ($this->in_force($facts) as $id) {
            $zone = $this->zones[$this->houserules[$id]['zone'] ?? ''] ?? null;
            if ($zone) {
                $closed[$id] = $zone;
            }
        }
        return $closed;
    }

    /**
     * Whether a student can reach a place (to talk or use): it is within REACH of somewhere outside every closed zone.
     *
     * @param int $scene
     * @param array|null $position
     * @param array $closed
     * @return bool
     */
    private function reachable(int $scene, ?array $position, array $closed): bool {
        if ($position === null) {
            return true;
        }
        foreach ($closed as $zone) {
            if ($zone['scene'] === $scene && self::depth($position, $zone) > self::REACH) {
                return false;
            }
        }
        return true;
    }

    /**
     * Whether some of a zone lies outside every closed zone.
     *
     * @param array $zone
     * @param array $closed
     * @return bool
     */
    private function zone_open(array $zone, array $closed): bool {
        foreach ($closed as $other) {
            if ($other['scene'] === $zone['scene'] && self::box_within($zone, $other)) {
                return false;
            }
        }
        return true;
    }

    /**
     * Boxed in: a start or landing inside a closed zone, a rule closing round the student as they make the fact that
     * closes it, or two closed zones nested (stepped back out of the inner one, the student stands in the outer one).
     *
     * @param array $state the new state
     * @param array|null $before the state it came from
     * @param string|null $step the step
     * @param array $seen problems already reported (out)
     */
    private function check_boxed(array $state, ?array $before, ?string $step, array &$seen): void {
        if ($state['end'] !== null) {
            return;
        }
        $facts = $this->facts($state);
        $closed = $this->closed_zones($facts);
        if ($before === null) {
            $spawn = reset($this->spawns);
            foreach ($closed as $id => $zone) {
                if ($spawn && $spawn['scene'] === $zone['scene'] && self::depth($spawn['position'], $zone) > 0) {
                    $this->boxed(
                        $seen,
                        'boxed_start',
                        ['zone' => $zone['name'], 'rule' => $this->rule_name($id)],
                        [['houserule', $id], ['spot', key($this->spawns)]]
                    );
                }
            }
            $this->check_landings($state, $seen);
        }
        $this->check_arrivals($closed, $seen);
        if ($before !== null) {
            $was = array_keys($this->closed_zones($this->facts($before)));
            $place = $this->place_of((string)$step);
            foreach ($closed as $id => $zone) {
                if (
                    !in_array($id, $was, true) && $place && $place[0] === $zone['scene']
                        && self::depth($place[1], $zone) > self::REACH
                ) {
                    $this->boxed($seen, 'boxed_closing', ['zone' => $zone['name'], 'rule' => $this->rule_name($id),
                        'step' => $this->step_words((string)$step)], [['houserule', $id]]);
                }
            }
        }
        foreach ($closed as $innerid => $inner) {
            foreach ($closed as $outerid => $outer) {
                if (
                    $innerid !== $outerid && $inner['scene'] === $outer['scene'] && $inner !== $outer
                        && self::box_within($inner, $outer)
                ) {
                    $this->boxed(
                        $seen,
                        'boxed_nested',
                        ['inner' => $inner['name'], 'innerrule' => $this->rule_name($innerid),
                        'outer' => $outer['name'], 'outerrule' => $this->rule_name($outerid)],
                        [['houserule', $innerid], ['houserule', $outerid]]
                    );
                }
            }
        }
    }

    /**
     * A house rule's reset lands the student inside a zone that is closed straight after the reset (the room starts
     * again: endings, things and tasks are undone, the clock's times are not).
     *
     * @param array $state the start state
     * @param array $seen
     */
    private function check_landings(array $state, array &$seen): void {
        foreach ($this->houserules as $ruleid => $rule) {
            $landing = $this->spawns[$rule['reset']['landing'] ?? ''] ?? null;
            if (!$landing) {
                continue;
            }
            foreach ($this->closed_zones($this->facts($state)) as $id => $zone) {
                if ($landing['scene'] === $zone['scene'] && self::depth($landing['position'], $zone) > 0) {
                    $key = 'landing' . $rule['reset']['landing'] . '/' . $id;
                    if (!isset($seen[$key])) {
                        $seen[$key] = true;
                        $this->problem(
                            'boxed_landing',
                            'error',
                            ['zone' => $zone['name'], 'rule' => $this->rule_name($id),
                            'landing' => $landing['name'], 'resetrule' => $this->rule_name($ruleid)],
                            [['houserule', $ruleid], ['houserule', $id], ['spot', $rule['reset']['landing']]]
                        );
                    }
                }
            }
        }
    }

    /**
     * A teleport pad, a pole or a seat lands in a zone closed by a house rule in force. The viewer refuses it then,
     * with the rule's warning (houserules.js refuses(), MAVR Overseer 2026-12-15), so it is no trap, only out of use
     * until the rule lets the student in: a notice. One per kind of place and house rule; a seat's names up to three
     * of its seats.
     *
     * @param array $closed rule id => zone, the zones closed now
     * @param array $seen problems already reported (out)
     */
    private function check_arrivals(array $closed, array &$seen): void {
        foreach ($closed as $id => $zone) {
            $inside = ['pad' => [], 'pole' => [], 'seat' => []];
            foreach ($this->arrivals as $arrival) {
                if ($arrival['scene'] === $zone['scene'] && self::depth($arrival['position'], $zone) > 0) {
                    $inside[$arrival['kind']][] = $arrival['name'];
                }
            }
            foreach ($inside as $kind => $names) {
                $key = 'arrival/' . $kind . '/' . $id;
                if (!$names || isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $count = count($names);
                if ($kind === 'seat') {
                    $list = implode(', ', array_slice($names, 0, 3)) . ($count > 3 ? ', …' : '');
                    $what = $count === 1 ? get_string('story_arrival_seat', 'mod_vrroom', $names[0])
                        : get_string('story_arrival_seats', 'mod_vrroom', (object)['count' => $count, 'names' => $list]);
                } else if ($kind === 'pole') {
                    $what = get_string('story_arrival_pole', 'mod_vrroom', implode(', ', $names));
                } else {
                    $what = $count === 1 ? get_string('story_arrival_pad', 'mod_vrroom')
                        : get_string('story_arrival_pads', 'mod_vrroom', $count);
                }
                $this->problem('arrival_closed', 'notice', ['what' => $what, 'zone' => $zone['name'],
                    'rule' => $this->rule_name($id)], [['houserule', $id], ['zone', $this->houserules[$id]['zone']]]);
            }
        }
    }

    /**
     * Report a boxed-in problem once.
     *
     * @param array $seen
     * @param string $code
     * @param array $a
     * @param array $refs
     */
    private function boxed(array &$seen, string $code, array $a, array $refs): void {
        $key = $code . json_encode($refs);
        if (!isset($seen[$key])) {
            $seen[$key] = true;
            $this->problem($code, 'error', $a, $refs);
        }
    }

    /**
     * Note which conversation start entries hold in a state.
     *
     * @param array $state
     * @param array $starts "<charid>/<n>" => true (out)
     */
    private function note_starts(array $state, array &$starts): void {
        $facts = $this->facts($state);
        foreach ($this->characters as $id => $character) {
            if (!is_array($character['start'])) {
                continue;
            }
            foreach (array_values($character['start']) as $n => $entry) {
                if (is_array($entry) && isset($entry['when']) && conditions::holds($entry['when'], $facts)) {
                    $starts[$id . '/' . $n] = true;
                }
            }
        }
    }

    /**
     * People a rule moves who walk about: while a live room is joined they stay where they are for everybody.
     */
    private function check_moves(): void {
        $told = [];
        foreach ($this->rules as $rule) {
            foreach (self::listof($rule['actions'] ?? []) as $action) {
                $id = is_array($action) && ($action['do'] ?? '') === 'teleport' ? ($action['character'] ?? null) : null;
                $character = is_string($id) ? ($this->characters[$id] ?? null) : null;
                if ($character !== null && $character['walks'] && !isset($told[$id])) {
                    $told[$id] = true;
                    $this->problem('move_alone', 'notice', ['person' => $character['name']], [['person', $id]]);
                }
            }
        }
    }

    /**
     * Required tasks a student is not told of: hidden at the start (graph hidden).
     */
    private function check_hidden_tasks(): void {
        foreach (array_intersect($this->required, $this->hidden) as $id) {
            $this->problem('task_hidden', 'warning', ['task' => $this->task_name($id)], [['objective', $id]]);
        }
    }

    /**
     * What a rule holds that no rule knows (a slip of the pen would do nothing, silently), a condition that cannot be used as
     * written, and one that asks what only the student themselves did while the rule changes a meter of the whole room. Only
     * told, never refused: a room stored before may hold any of them.
     *
     * @param array $graph
     */
    private function check_rule_keys(array $graph): void {
        $meters = graph_validator::room_meters($graph);
        foreach ($this->rules as $rule) {
            $id = is_string($rule['id'] ?? null) ? $rule['id'] : '';
            foreach (array_diff(array_map('strval', array_keys($rule)), graph_validator::RULE_KEYS) as $key) {
                $this->problem('rule_key', 'warning', ['rule' => $id, 'key' => self::text($key)], [['rule', $id]]);
            }
            if (!array_key_exists('when', $rule)) {
                continue;
            }
            $errors = [];
            $names = ['times' => array_fill_keys(array_keys($this->times), true),
                'shuffles' => array_map(fn($one): array => array_fill_keys(array_keys($one['cards']), true), $this->shuffles)];
            if (!conditions::check($rule['when'], 'when', $errors, $names)) {
                $this->problem('rule_when', 'warning', ['rule' => $id, 'why' => implode(' ', $errors)], [['rule', $id]]);
                continue;
            }
            $changed = array_column(array_filter(self::listof($rule['actions'] ?? []), 'is_array'), 'meter');
            if (array_intersect($changed, $meters) && !evaluator::only_times($rule['when'])) {
                $this->problem('rule_when_room', 'warning', ['rule' => $id], [['rule', $id]]);
            }
        }
    }

    /**
     * Tasks to talk to somebody who has no conversation, and rules that start with such a talk: nobody can do the ones or
     * set off the others.
     */
    private function check_silent(): void {
        foreach ($this->objectives as $id => $objective) {
            $target = ($objective['type'] ?? '') === 'interact' ? ($objective['target'] ?? null) : null;
            $character = is_string($target) ? ($this->characters[$target] ?? null) : null;
            if ($character !== null && $character['silent']) {
                $a = ['task' => $this->task_name((string)$id), 'person' => $character['name']];
                $this->problem('task_silent', 'error', $a, [['objective', $id], ['person', $target]]);
            }
        }
        foreach ($this->rules as $rule) {
            $fact = (string)$this->trigger_fact($rule['on'] ?? null);
            $target = str_starts_with($fact, 'u:') ? substr($fact, 2) : '';
            if (!empty($this->characters[$target]['silent'])) {
                $id = is_string($rule['id'] ?? null) ? $rule['id'] : '';
                $a = ['rule' => $this->rule_name($id), 'person' => $this->characters[$target]['name']];
                $this->problem('rule_silent', 'warning', $a, [['rule', $id], ['person', $target]]);
            }
        }
    }

    /**
     * Whether a condition waits for something the walk does not follow: another activity, a role-play clearance, or a task
     * done by a number or a question. Such a condition is never the reason for an alarm.
     *
     * @param mixed $condition a condition or a list of them
     * @return bool
     */
    private function not_followed($condition): bool {
        foreach (is_array($condition) ? $condition : [] as $key => $value) {
            if (in_array($key, ['activity', 'cleared', 'shuffle'], true) || ($key === 'round' && $this->loops)) {
                return true;
            }
            if ($key === 'objective' && is_string($value)) {
                if (in_array($this->objectives[$value]['type'] ?? '', ['meter_reached', 'answer_question'], true)) {
                    return true;
                }
            } else if (is_array($value) && $this->not_followed($value)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Report the conversation starts whose condition never held.
     *
     * @param array $starts
     * @param bool $capped whether the walk stopped early (then nothing is claimed)
     */
    private function report_starts(array $starts, bool $capped): void {
        if ($capped) {
            return;
        }
        foreach ($this->characters as $id => $character) {
            if (!is_array($character['start'])) {
                continue;
            }
            foreach (array_values($character['start']) as $n => $entry) {
                if (
                    is_array($entry) && isset($entry['when']) && empty($starts[$id . '/' . $n])
                        && !$this->not_followed($entry['when'])
                ) {
                    $line = (string)($entry['line'] ?? '');
                    $this->problem(
                        'start_never',
                        'warning',
                        ['person' => $character['name'], 'n' => $n + 1],
                        [['person', $id], ['line', $id . '/' . $line]]
                    );
                }
            }
        }
    }

    /**
     * Report what the walk found about the end of the story: tasks never done, dead ends, a deadline first.
     *
     * @param array[] $states by number
     * @param array $parent state => [the state it came from, the step], null for the first
     * @param array[] $children state => the states that follow it
     * @param bool $capped
     */
    private function report_ends(array $states, array $parent, array $children, bool $capped): void {
        if (!$this->required) {
            return;
        }
        $ever = [];
        foreach ($states as $state) {
            foreach ($this->done($state) as $id) {
                $ever[$id] = true;
            }
        }
        foreach (array_keys($this->startsagain ? $this->met['facts'] : []) as $fact) {
            // Done in one round or another.
            if (str_starts_with($fact, 'o:')) {
                $ever[substr($fact, 2)] = true;
            }
        }
        // Any card may be drawn, though the story ends once enough of them are done.
        $ever += array_intersect_key($this->could, $this->cards);
        $this->ever = array_keys($ever);
        $missing = array_values(array_filter($this->required, fn($id) => empty($ever[$id])));
        if ($missing && !$capped) {
            $late = [];
            $cut = false;
            if (!$this->nodeadline && $this->times) {
                // Walk again with the clock's endings ignored: a task done then is one the deadline cuts off.
                $again = clone $this;
                $again->problems = [];
                $again->nodeadline = true;
                // As with time pressure off: the deadlines never come.
                $again->times = array_diff_key($this->times, array_flip($this->deadlines));
                $again->walk();
                $late = array_values(array_intersect($missing, $again->ever));
                $cut = $again->cut;
            }
            if ($late) {
                $this->problem(
                    'deadline_first',
                    'error',
                    ['tasks' => implode('; ', array_map([$this, 'task_name'], $late))],
                    array_map(fn($id) => ['objective', $id], $late)
                );
            }
            if ($cut) {
                // Whether the deadline or something else keeps the other tasks from being done was not found out.
                $this->too_big(count($states), 1);
                return;
            }
            foreach (array_diff($missing, $late) as $id) {
                $this->problem('task_unreachable', 'error', ['task' => $this->task_name($id)], [['objective', $id]]);
            }
            return;
        }
        if ($capped || $this->startsagain) {
            // What one round can no longer do, the next one can.
            return;
        }
        // Good: all required tasks done, or a state from which such a state can be reached.
        $good = [];
        foreach ($states as $key => $state) {
            if ($this->all_done($state)) {
                $good[$key] = true;
            }
        }
        $before = [];
        foreach ($children as $key => $next) {
            foreach ($next as $k) {
                $before[$k][] = $key;
            }
        }
        $todo = array_keys($good);
        while ($todo) {
            foreach ($before[array_pop($todo)] ?? [] as $k) {
                if (empty($good[$k])) {
                    $good[$k] = true;
                    $todo[] = $k;
                }
            }
        }
        unset($before);
        if (empty($good[0])) {
            $deadline = false;
            foreach ($states as $state) {
                $deadline = $deadline || $state['end'] === 'failed';
            }
            $this->problem($deadline && $this->times ? 'deadline_first' : 'no_finish', 'error', ['tasks' => implode(
                '; ',
                array_map([$this, 'task_name'], $this->required)
            )], array_map(fn($id) => ['objective', $id], $this->required));
            return;
        }
        $reported = [];
        foreach ($states as $key => $state) {
            if (!empty($good[$key]) || $state['end'] !== null || !$parent[$key] || empty($good[$parent[$key][0]])) {
                continue;
            }
            if ($this->used_up()) {
                $this->too_big(count($states), count($states) - $key);
                return;
            }
            $lost = $this->lost_tasks($key, $states, $children);
            $group = implode(',', $lost);
            if (!$lost || isset($reported[$group])) {
                continue;
            }
            $reported[$group] = true;
            $path = [];
            for ($k = $key; $parent[$k]; $k = $parent[$k][0]) {
                array_unshift($path, $this->step_words($parent[$k][1]));
            }
            $this->problem(
                'dead_end',
                'error',
                ['path' => implode('; ', $path),
                'tasks' => implode('; ', array_map([$this, 'task_name'], $lost))],
                array_map(fn($id) => ['objective', $id], $lost)
            );
        }
    }

    /**
     * The required tasks that no state after this one ever completes.
     *
     * @param int $key
     * @param array[] $states
     * @param array[] $children
     * @return string[]
     */
    private function lost_tasks(int $key, array $states, array $children): array {
        $seen = [$key => true];
        $todo = [$key];
        $done = [];
        while ($todo) {
            $k = array_pop($todo);
            foreach ($this->done($states[$k]) as $id) {
                $done[$id] = true;
            }
            foreach ($children[$k] ?? [] as $next) {
                if (!isset($seen[$next]) && isset($states[$next])) {
                    $seen[$next] = true;
                    $todo[] = $next;
                }
            }
        }
        return array_values(array_filter($this->required, fn($id) => empty($done[$id])));
    }

    /**
     * What keeps a random order from being finished: a task on a card that nobody can do, one that waits for another card which
     * may come later or not at all, and conditions and texts of the rooms that ask for an order there is not.
     *
     * @param array $scenes the scene documents
     */
    private function check_shuffles(array $scenes): void {
        foreach (array_diff(shuffles::named($scenes), array_map('strval', array_keys($this->shuffles))) as $name) {
            $this->problem('shuffle_unknown', 'warning', ['shuffle' => $name], []);
        }
        if ($this->cut) {
            return;
        }
        $could = $this->could;
        foreach ($this->cards as $task => [$shuffle]) {
            if (!isset($could[$task]) && !in_array((string)$task, $this->required, true)) {
                $this->problem('shuffle_stuck', 'error', ['task' => $this->task_name((string)$task),
                    'shuffle' => $shuffle], [['objective', (string)$task]]);
            }
        }
        foreach ($this->cards as $other => [$shuffle, $card]) {
            $def = $this->shuffles[$shuffle];
            // The first is done before all others; and with all of them open at once, one can do whichever comes first.
            if ($card === $def['first'] || (!$def['next'] && !$def['pooled']) || !isset($could[$other])) {
                continue;
            }
            $again = clone $this;
            $again->problems = [];
            $again->without = (string)$other;
            $again->walk();
            if ($again->cut) {
                $this->too_big($this->maxstates, 1);
                return;
            }
            foreach ($this->cards as $task => [$in, $one]) {
                // The last one comes after every other that was drawn.
                if (
                    $in !== $shuffle || $task === $other || !isset($could[$task]) || isset($again->could[$task])
                        || ($one === $def['last'] && !$def['pooled'])
                ) {
                    continue;
                }
                $this->problem('shuffle_waits', 'error', ['task' => $this->task_name((string)$task),
                    'other' => $this->task_name((string)$other)], [['objective', (string)$task], ['objective', (string)$other]]);
            }
        }
    }

    // Small helpers.

    /**
     * How many tasks of a random order a round has.
     *
     * @param string $shuffle
     * @return int
     */
    private function to_do(string $shuffle): int {
        return min($this->shuffles[$shuffle]['take'], count(array_filter($this->cards, fn($at): bool => $at[0] === $shuffle)));
    }

    /**
     * How many tasks of a random order are done in a state.
     *
     * @param string $shuffle
     * @param array $state
     * @return int
     */
    private function cards_done(string $shuffle, array $state): int {
        return count(array_filter($this->done($state), fn($id): bool => ($this->cards[$id][0] ?? null) === $shuffle));
    }

    /**
     * Whether every required task is done: of a random order that draws some of its cards, as many as it draws.
     *
     * @param array $state
     * @return bool
     */
    private function all_done(array $state): bool {
        foreach (array_diff($this->required, $this->done($state)) as $id) {
            $shuffle = $this->cards[$id][0] ?? null;
            if (
                $shuffle === null || !$this->shuffles[$shuffle]['pooled']
                    || $this->cards_done($shuffle, $state) < $this->to_do($shuffle)
            ) {
                return false;
            }
        }
        return true;
    }

    /**
     * The tasks done in a state.
     *
     * @param array $state
     * @return string[]
     */
    private function done(array $state): array {
        $ids = [];
        foreach (array_keys($state['facts']) as $fact) {
            if (str_starts_with($fact, 'o:')) {
                $ids[] = substr($fact, 2);
            }
        }
        return $ids;
    }

    /**
     * The fact a graph rule's trigger waits for, if it is one a student makes.
     *
     * @param mixed $on
     * @return string|null
     */
    private function trigger_fact($on): ?string {
        if (!is_array($on)) {
            return null;
        }
        if (($on['on'] ?? '') === 'event' && is_string($on['id'] ?? null) && ($on['verb'] ?? 'interacted') === 'interacted') {
            return 'u:' . $on['id'];
        }
        if (($on['on'] ?? '') === 'objective_completed' && is_string($on['objective'] ?? null)) {
            return 'o:' . $on['objective'];
        }
        return null;
    }

    /**
     * Where a step happens: [scene, position], or null.
     *
     * @param string $step
     * @return array|null
     */
    private function place_of(string $step): ?array {
        $id = substr($step, 2);
        if (str_starts_with($step, 'u:')) {
            if (isset($this->endings[$id]) || isset($this->counted[$id])) {
                $character = $this->characters[($this->endings[$id] ?? $this->counted[$id])['character']];
                return $character['position'] ? [$character['scene'], $character['position']] : null;
            }
            $thing = $this->things[$id] ?? null;
            return $thing && $thing['position'] ? [$thing['scene'], $thing['position']] : null;
        }
        if (str_starts_with($step, 'o:')) {
            $zone = $this->zones[$this->objectives[$id]['zone'] ?? ''] ?? null;
            return $zone ? [$zone['scene'], $zone['center']] : null;
        }
        return null;
    }

    /**
     * A step in plain words.
     *
     * @param string $step
     * @return string
     */
    private function step_words(string $step): string {
        $id = substr($step, 2);
        if (str_starts_with($step, 't:')) {
            return get_string('story_step_time', 'mod_vrroom', array_keys($this->times)[(int)$id - 1]);
        }
        if (str_starts_with($step, 'o:')) {
            return $this->task_name($id);
        }
        if (isset($this->endings[$id])) {
            return get_string('story_step_ending', 'mod_vrroom', ['person' =>
                $this->characters[$this->endings[$id]['character']]['name'], 'ending' => self::words($this->endings[$id]['end'])]);
        }
        if (isset($this->counted[$id])) {
            $counts = str_replace(['_', '-'], ' ', $this->counted[$id]['counts']);
            $person = $this->characters[$this->counted[$id]['character']]['name'];
            return get_string('story_step_counted', 'mod_vrroom', ['counts' => $counts, 'person' => $person]);
        }
        return get_string('story_step_thing', 'mod_vrroom', $this->things[$id]['name'] ?? $id);
    }

    /**
     * A task's title.
     *
     * @param string $id
     * @return string
     */
    private function task_name(string $id): string {
        return self::text($this->objectives[$id]['title'] ?? $id);
    }

    /**
     * A house rule's name (a lang key of the room's examples, or the teacher's own words).
     *
     * @param string $id
     * @return string
     */
    private function rule_name(string $id): string {
        $name = (string)($this->houserules[$id]['name'] ?? $id);
        if (preg_match('/^[a-z][a-z0-9_]*$/', $name) && get_string_manager()->string_exists($name, 'mod_vrroom')) {
            return get_string($name, 'mod_vrroom');
        }
        return self::text($name);
    }

    /**
     * Add a problem.
     *
     * @param string $code
     * @param string $severity
     * @param array $a values for the lang string
     * @param array $refs [[kind, id], ...]
     */
    private function problem(string $code, string $severity, array $a, array $refs): void {
        $this->problems[] = ['code' => $code, 'severity' => $severity,
            'message' => get_string('story_' . $code, 'mod_vrroom', (object)$a),
            'refs' => array_map(fn($ref) => ['kind' => $ref[0], 'id' => (string)$ref[1]], $refs)];
    }

    /**
     * The lines a dialogue reaches from some of its lines.
     *
     * @param array $lines
     * @param array $from
     * @return array line id => line
     */
    private static function lines_from(array $lines, array $from): array {
        $seen = [];
        $todo = array_map('strval', $from);
        while ($todo) {
            $id = array_pop($todo);
            if (isset($seen[$id]) || !is_array($lines[$id] ?? null)) {
                continue;
            }
            $seen[$id] = $lines[$id];
            foreach (self::listof($lines[$id]['replies'] ?? []) as $reply) {
                if (is_array($reply) && is_string($reply['next'] ?? null)) {
                    $todo[] = $reply['next'];
                }
            }
        }
        return $seen;
    }

    /**
     * The endings a dialogue reaches from some of its lines (as evaluator::endings_from()).
     *
     * @param array $lines
     * @param array $from
     * @return string[]
     */
    private static function endings_from(array $lines, array $from): array {
        $seen = [];
        $ends = [];
        $todo = array_map('strval', $from);
        while ($todo) {
            $id = array_pop($todo);
            if (isset($seen[$id]) || !is_array($lines[$id] ?? null)) {
                continue;
            }
            $seen[$id] = true;
            foreach (self::listof($lines[$id]['replies'] ?? []) as $reply) {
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
     * How far a point lies inside a zone's box, across the floor (x and z), in metres; 0 or less: outside. Height
     * counts only as being within the box (with half a metre of slack).
     *
     * @param array $point
     * @param array $zone
     * @return float
     */
    private static function depth(array $point, array $zone): float {
        $dy = abs((float)$point[1] - (float)$zone['center'][1]) - (float)$zone['size'][1] / 2;
        if ($dy > 0.5) {
            return -1.0;
        }
        $dx = (float)$zone['size'][0] / 2 - abs((float)$point[0] - (float)$zone['center'][0]);
        $dz = (float)$zone['size'][2] / 2 - abs((float)$point[2] - (float)$zone['center'][2]);
        return min($dx, $dz);
    }

    /**
     * Whether a zone's box lies wholly within another's across the floor (x and z), to the centimetre.
     *
     * @param array $inner
     * @param array $outer
     * @return bool
     */
    private static function box_within(array $inner, array $outer): bool {
        foreach ([0, 2] as $axis) {
            $imin = (float)$inner['center'][$axis] - (float)$inner['size'][$axis] / 2;
            $imax = (float)$inner['center'][$axis] + (float)$inner['size'][$axis] / 2;
            $omin = (float)$outer['center'][$axis] - (float)$outer['size'][$axis] / 2;
            $omax = (float)$outer['center'][$axis] + (float)$outer['size'][$axis] / 2;
            if ($imin < $omin - 0.01 || $imax > $omax + 0.01) {
                return false;
            }
        }
        return true;
    }

    /**
     * A state's key: its facts, what is hidden, the clock and how it ended.
     *
     * @param array $state
     * @return string
     */
    private static function key(array $state): string {
        return implode(',', array_keys($state['facts'])) . '|' . implode(',', array_keys($state['hidden'])) . '|'
            . implode(',', array_map(fn($id, $to) => "{$id}>{$to}", array_keys($state['people'] ?? []), $state['people'] ?? []))
            . '|'
            . implode(',', array_keys($state['items'])) . '|' . $state['clock'] . '|' . ($state['end'] ?? '');
    }

    /**
     * A zone's name with its house rule's in brackets, when they differ.
     *
     * @param string $zone
     * @param string $rule
     * @return string
     */
    private static function labelled(string $zone, string $rule): string {
        return $zone === $rule || $rule === '' ? $zone : $zone . ' (' . $rule . ')';
    }

    /**
     * An ending's words (underscores as spaces).
     *
     * @param string $end
     * @return string
     */
    private static function words(string $end): string {
        return str_replace('_', ' ', $end);
    }

    /**
     * Plain text of a name.
     *
     * @param mixed $value
     * @return string
     */
    private static function text($value): string {
        return is_string($value) ? trim(strip_tags($value)) : '';
    }

    /**
     * Whether a value is three numbers.
     *
     * @param mixed $value
     * @return bool
     */
    private static function vector($value): bool {
        return is_array($value) && count($value) === 3 && array_is_list($value)
            && count(array_filter($value, fn($n) => is_int($n) || is_float($n))) === 3;
    }

    /**
     * A list (an object's values, or nothing).
     *
     * @param mixed $value
     * @return array
     */
    private static function listof($value): array {
        return is_array($value) ? array_values($value) : [];
    }
}
