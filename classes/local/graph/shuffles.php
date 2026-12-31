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

namespace mod_vrroom\local\graph;

/**
 * Things that come in a random order (a graph's shuffles; dev-docs mavr random-order/DESIGN.md).
 *
 * A shuffle is a deck of cards. A card holds everything that belongs to one checkpoint (one gift, one suspect): its task,
 * what is there only while it is its turn (shows), ids and numbers (things) and texts (words). Each time the room starts, some
 * or all of the cards are drawn in an order. An action or a text asks for what the order brought by {card:<shuffle>.<which>.<key>}:
 * which is next, here (the card reached last) or a place (1, 2 ...); {card:<shuffle>.done} and {card:<shuffle>.all} are how many
 * are reached and drawn.
 *
 * The order is worked out from a seed kept with the attempt, the shuffle's id and the round, so nothing a page sends can change
 * it. Twin of runtime/builtin/amd/src/shuffles.js: the same orders for the same seed (tests/fixtures/shuffles/orders.json).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class shuffles {
    /** @var int Most shuffles in a graph. */
    public const MAX_SHUFFLES = 8;

    /** @var int Most cards in one shuffle. */
    public const MAX_CARDS = 24;

    /** @var int Most keys on one card (things and words together). */
    public const MAX_KEYS = 12;

    /** @var int Longest text on a card, in Unicode code points. */
    public const MAX_WORDS = 500;

    /** @var int How many things of the cards one action may ask for. */
    public const MAX_REFS = 20;

    /** @var string The key of a thing or a text on a card. */
    public const KEY_PATTERN = '/^[a-z][a-z0-9_]{0,31}$/D';

    /** @var string An id on a card: a thing, a piece of a set, or somebody's side or home. */
    public const THING_PATTERN = '/^@?[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,4})?$/D';

    /** @var string A reference: the shuffle, the count asked for, which card, its key. */
    private const TOKEN = '/\{card:([A-Za-z0-9_-]{1,64})\.(?:(done|all)|(next|here|[1-9][0-9]?)\.([a-z][a-z0-9_]{0,31}))\}/';

    /** @var int So many times another order is looked for when a round's would be that of the round before. */
    private const TRIES = 8;

    /** @var string[] What of an action is never filled in: what it does, and a question's number. */
    private const PLAIN = ['do', 'slot'];

    /** @var array[] shuffle => its cards in the order drawn */
    private array $order = [];

    /** @var array[] shuffle => the cards reached, in the order they were */
    private array $done = [];

    /** @var array[] task => [shuffle, card] */
    private array $cardof = [];

    /** @var array[] shuffle => place => the most it earned in a round that is over */
    private array $places = [];

    /**
     * The orders of one evaluation.
     *
     * @param array $defs of()
     * @param array $seeds ['own' => the attempt's, 'shared' => everybody's of the day]
     */
    public function __construct(
        /** @var array of() */
        private readonly array $defs,
        /** @var array the seeds */
        private readonly array $seeds = []
    ) {
        foreach ($defs as $id => $def) {
            foreach ($def['cards'] as $cid => $card) {
                if ($card['task'] !== '' && !isset($this->cardof[$card['task']])) {
                    $this->cardof[$card['task']] = [(string)$id, (string)$cid];
                }
            }
        }
    }

    /**
     * A graph's shuffles as the evaluator uses them; what is no shuffle or no card is left out.
     *
     * @param array $graph
     * @return array id => ['id', 'cards' => id => ['task', 'shows', 'fields'], 'take', 'first', 'last', 'next' (one at a time),
     *     'clears', 'same', 'pooled' (not every card is drawn)]
     */
    public static function of(array $graph): array {
        $isname = fn($value): bool => is_string($value) && $value !== '';
        $listof = fn($value): array => is_array($value) && array_is_list($value) ? $value : [];
        $defs = [];
        foreach (array_slice($listof($graph['shuffles'] ?? null), 0, self::MAX_SHUFFLES) as $raw) {
            if (!is_array($raw) || !$isname($raw['id'] ?? null) || isset($defs[$raw['id']])) {
                continue;
            }
            $cards = [];
            foreach (array_slice($listof($raw['cards'] ?? null), 0, self::MAX_CARDS) as $card) {
                if (!is_array($card) || !$isname($card['id'] ?? null) || isset($cards[$card['id']])) {
                    continue;
                }
                $fields = [];
                foreach ([$card['things'] ?? null, $card['words'] ?? null] as $list) {
                    foreach (is_array($list) && !array_is_list($list) ? $list : [] as $key => $value) {
                        if (is_string($value) || is_int($value) || is_float($value)) {
                            $fields[$key] = $value;
                        }
                    }
                }
                $cards[$card['id']] = ['task' => $isname($card['task'] ?? null) ? $card['task'] : '',
                    'shows' => array_values(array_filter($listof($card['shows'] ?? null), $isname)), 'fields' => $fields];
            }
            if (!$cards) {
                continue;
            }
            $known = fn($id): bool => is_string($id) && isset($cards[$id]);
            $first = $known($raw['first'] ?? null) ? $raw['first'] : null;
            $last = $known($raw['last'] ?? null) && $raw['last'] !== $first ? $raw['last'] : null;
            $fixed = ($first === null ? 0 : 1) + ($last === null ? 0 : 1);
            $take = max(1, $fixed, min(count($cards), self::whole($raw['take'] ?? null) ?? count($cards)));
            $defs[$raw['id']] = ['id' => $raw['id'], 'cards' => $cards, 'take' => $take, 'first' => $first, 'last' => $last,
                'next' => ($raw['reveal'] ?? null) !== 'all', 'clears' => ($raw['clears'] ?? null) === true,
                'same' => ($raw['same'] ?? null) === true, 'pooled' => $take < count($cards)];
        }
        return $defs;
    }

    /**
     * A whole number, written with a point or without.
     *
     * @param mixed $value
     * @return int|null null for anything else
     */
    public static function whole(mixed $value): ?int {
        return is_int($value) || (is_float($value) && is_finite($value) && floor($value) === $value) ? (int)$value : null;
    }

    /**
     * The low 32 bits of a product.
     *
     * @param int $a 0 to 2^32 - 1
     * @param int $b 0 to 2^32 - 1
     * @return int
     */
    private static function times(int $a, int $b): int {
        return (($a & 0xffff) * $b + (((($a >> 16) * $b) & 0xffff) << 16)) & 0xffffffff;
    }

    /**
     * Random numbers from a text: mulberry32 (Tommy Ettinger, public domain) on the text's FNV-1a hash.
     *
     * @param string $text ASCII
     * @return callable the next whole number from 0 to 2^32 - 1
     */
    private static function numbers_from(string $text): callable {
        $hash = 0x811c9dc5;
        foreach (str_split($text) as $char) {
            $hash = self::times($hash ^ ord($char), 0x01000193);
        }
        return function () use (&$hash): int {
            $hash = ($hash + 0x6d2b79f5) & 0xffffffff;
            $t = self::times($hash ^ ($hash >> 15), $hash | 1);
            $t ^= ($t + self::times($t ^ ($t >> 7), $t | 61)) & 0xffffffff;
            return $t ^ ($t >> 14);
        };
    }

    /**
     * The order of a round: never that of the round before while there is another.
     *
     * @param array $def the shuffle (of())
     * @param int $seed
     * @param int $round
     * @param string[] $before the order of the round before; [] for none
     * @return string[] the ids of the cards drawn
     */
    public static function deal(array $def, int $seed, int $round, array $before = []): array {
        $pool = array_values(array_diff(
            array_map('strval', array_keys($def['cards'])),
            array_filter([$def['first'], $def['last']], fn($id): bool => $id !== null)
        ));
        $count = $def['take'] - ($def['first'] === null ? 0 : 1) - ($def['last'] === null ? 0 : 1);
        $order = [];
        for ($attempt = 0; $attempt < self::TRIES; $attempt++) {
            $number = self::numbers_from("{$seed}:{$def['id']}:{$round}:{$attempt}");
            $cards = $pool;
            for ($i = count($cards) - 1; $i > 0; $i--) {
                $j = $number() % ($i + 1);
                [$cards[$i], $cards[$j]] = [$cards[$j], $cards[$i]];
            }
            $order = array_values(array_filter(
                [$def['first'], ...array_slice($cards, 0, $count), $def['last']],
                fn($id): bool => $id !== null
            ));
            if ($order !== $before) {
                break;
            }
        }
        return $order;
    }

    /**
     * Draw the orders of a round.
     *
     * @param int $round
     * @param callable $isdone (task id) => whether the task is done already (an answered question stays answered)
     */
    public function draw(int $round, callable $isdone): void {
        foreach ($this->defs as $id => $def) {
            $order = self::deal($def, (int)($this->seeds[$def['same'] ? 'shared' : 'own'] ?? 0), $round, $this->order[$id] ?? []);
            $this->order[$id] = $order;
            $this->done[$id] = array_values(array_filter($order, function (string $cid) use ($def, $isdone): bool {
                $task = $def['cards'][$cid]['task'];
                return $task !== '' && $isdone($task);
            }));
        }
    }

    /**
     * Forget every order and what the places earned: an evaluation begins.
     */
    public function reset(): void {
        $this->order = [];
        $this->done = [];
        $this->places = [];
    }

    /**
     * The next card of a shuffle: the first in its order that is not reached.
     *
     * @param string $id the shuffle
     * @return string|null
     */
    private function next(string $id): ?string {
        return array_values(array_diff($this->order[$id], $this->done[$id]))[0] ?? null;
    }

    /**
     * Whether a task is in the game this round: on no card, or on one that was drawn.
     *
     * @param string $task
     * @return bool
     */
    public function is_drawn(string $task): bool {
        $at = $this->cardof[$task] ?? null;
        return $at === null || in_array($at[1], $this->order[$at[0]], true);
    }

    /**
     * Whether a task's card has been turned over: it is reached, next, or lies open with all the others.
     *
     * @param string $task
     * @return bool
     */
    public function is_open(string $task): bool {
        $at = $this->cardof[$task] ?? null;
        return $at === null || ($this->is_drawn($task) && (!$this->defs[$at[0]]['next']
            || in_array($at[1], $this->done[$at[0]], true) || $this->next($at[0]) === $at[1]));
    }

    /**
     * Whether a task's marks belong to its place in the order: not all cards are drawn each round.
     *
     * @param string $task
     * @return bool
     */
    public function is_pooled(string $task): bool {
        return isset($this->cardof[$task]) && $this->defs[$this->cardof[$task][0]]['pooled'];
    }

    /**
     * A task is done: its card is reached.
     *
     * @param string $task
     * @return array|null the trigger, with the states as they are now
     */
    public function reach(string $task): ?array {
        $at = $this->cardof[$task] ?? null;
        if ($at === null || !$this->is_drawn($task) || in_array($at[1], $this->done[$at[0]], true)) {
            return null;
        }
        $this->done[$at[0]][] = $at[1];
        return ['on' => 'card_done', 'shuffle' => $at[0], 'card' => $at[1], 'place' => count($this->done[$at[0]]),
            'last' => $this->is_over($at[0]), 'states' => $this->states()];
    }

    /**
     * Whether every card drawn that has a task is reached.
     *
     * @param string $id the shuffle
     * @return bool
     */
    private function is_over(string $id): bool {
        $tasks = array_filter($this->order[$id], fn(string $cid): bool => $this->defs[$id]['cards'][$cid]['task'] !== '');
        return $tasks && count($tasks) === count($this->done[$id]);
    }

    /**
     * What is not there now: the things of the cards that are not turned over, or that have been cleared, and their tasks.
     *
     * @return string[] ids
     */
    public function held_back(): array {
        $there = [];
        $all = [];
        foreach ($this->defs as $id => $def) {
            $id = (string)$id;
            $next = $this->next($id);
            $done = $this->done[$id];
            $gone = $def['clears'] ? ($next === null ? array_slice($done, 0, -1) : $done) : [];
            $open = $def['next'] ? ($next === null ? $done : [...$done, $next]) : $this->order[$id];
            foreach ($def['cards'] as $cid => $card) {
                $cid = (string)$cid;
                $task = $card['task'] === '' ? [] : [$card['task']];
                $all += array_fill_keys([...$card['shows'], ...$task], true);
                if (in_array($cid, $open, true)) {
                    $there += array_fill_keys([...(in_array($cid, $gone, true) ? [] : $card['shows']), ...$task], true);
                }
            }
        }
        return array_map('strval', array_keys(array_diff_key($all, $there)));
    }

    /**
     * Keep what a place has earned, now that its round is over.
     *
     * @param string $task
     * @param float $earned
     */
    public function bank(string $task, float $earned): void {
        [$id, $cid] = $this->cardof[$task];
        $place = array_search($cid, $this->order[$id], true);
        if ($place !== false) {
            $this->places[$id][$place] = max($this->places[$id][$place] ?? 0.0, $earned);
        }
    }

    /**
     * What the place a task has now earned in the rounds before.
     *
     * @param string $task
     * @return float|null null when that place was never reached
     */
    public function banked_at(string $task): ?float {
        [$id, $cid] = $this->cardof[$task];
        $place = array_search($cid, $this->order[$id], true);
        return $place === false ? null : ($this->places[$id][$place] ?? null);
    }

    /**
     * Every order and how far it is: what conditions and texts are held against, and what the result says.
     *
     * @return array shuffle id => ['order' => ids, 'done' => ids, 'next' => ?id, 'over' => bool]
     */
    public function states(): array {
        $out = [];
        foreach (array_keys($this->defs) as $id) {
            $id = (string)$id;
            $out[$id] = ['order' => $this->order[$id], 'done' => $this->done[$id], 'next' => $this->next($id),
                'over' => $this->is_over($id)];
        }
        return $out;
    }

    /**
     * An action with its card references filled in.
     *
     * @param array $action
     * @param array|null $states the states when its trigger came (reach()); null: now
     * @return array|null null when it asks for a card that is not there: it is not done
     */
    public function fill(array $action, ?array $states = null): ?array {
        if (!self::asks_for_card($action)) {
            return $action;
        }
        $states ??= $this->states();
        return self::fill_in($action, fn(array $parts) => self::look_up($this->defs, $states, $parts));
    }

    /**
     * Whether a text, or anything in an action, asks for a card.
     *
     * @param mixed $value
     * @return bool
     */
    public static function asks_for_card(mixed $value): bool {
        if (is_string($value)) {
            return str_contains($value, '{card:');
        }
        return is_array($value) && (bool)array_filter($value, [self::class, 'asks_for_card']);
    }

    /**
     * What a card reference stands for.
     *
     * @param array $defs of()
     * @param array $states states()
     * @param array $parts the shuffle, the count asked for, which card, its key
     * @return string|int|float|null null when there is no such card or it lacks the key
     */
    private static function look_up(array $defs, array $states, array $parts): string|int|float|null {
        [$shuffle, $count, $which, $key] = $parts;
        $state = $states[$shuffle] ?? null;
        if (!isset($defs[$shuffle]) || $state === null) {
            return null;
        }
        if ($count !== '') {
            return count($state[$count === 'done' ? 'done' : 'order']);
        }
        $card = match ($which) {
            'next' => $state['next'],
            'here' => $state['done'] ? $state['done'][count($state['done']) - 1] : null,
            default => $state['order'][(int)$which - 1] ?? null,
        };
        return $card === null ? null : ($defs[$shuffle]['cards'][$card]['fields'][$key] ?? null);
    }

    /**
     * The four parts of a match of TOKEN.
     *
     * @param array $match
     * @return string[]
     */
    private static function parts(array $match): array {
        return [$match[1], $match[2] ?? '', $match[3] ?? '', $match[4] ?? ''];
    }

    /**
     * A part of an action with its card references filled in. A value that is a reference and nothing else becomes what the card
     * has: a number stays a number.
     *
     * @param mixed $value
     * @param callable $find (parts) => string, number or null
     * @return mixed null when something it asks for is not there
     */
    private static function fill_in(mixed $value, callable $find): mixed {
        if (is_string($value)) {
            if (preg_match(self::TOKEN, $value, $match) === 1 && $match[0] === $value) {
                return $find(self::parts($match));
            }
            $missing = false;
            $filled = preg_replace_callback(self::TOKEN, function (array $match) use ($find, &$missing): string {
                $found = $find(self::parts($match));
                $missing = $missing || $found === null;
                return (string)$found;
            }, $value);
            return $missing ? null : $filled;
        }
        if (!is_array($value)) {
            return $value;
        }
        foreach ($value as $key => $one) {
            if ($one === null || in_array($key, self::PLAIN, true)) {
                continue;
            }
            $value[$key] = self::fill_in($one, $find);
            if ($value[$key] === null) {
                return null;
            }
        }
        return $value;
    }

    /**
     * Every card reference in an action.
     *
     * @param mixed $value
     * @return array[] [reference, parts]; parts null for one that is not written right
     */
    public static function refs(mixed $value): array {
        if (is_string($value)) {
            preg_match_all(self::TOKEN, $value, $matches, PREG_SET_ORDER);
            $refs = array_map(fn(array $match): array => [$match[0], self::parts($match)], $matches);
            if (str_contains((string)preg_replace(self::TOKEN, '', $value), '{card:')) {
                $refs[] = [$value, null];
            }
            return $refs;
        }
        return is_array($value) ? array_merge([], ...array_map([self::class, 'refs'], array_values($value))) : [];
    }

    /**
     * An action once for each card it could be about, as checks need it: with what every card in turn would put into it.
     *
     * @param mixed $action
     * @param array $defs of()
     * @return array [the action itself] when it asks for no card
     */
    public static function variants(mixed $action, array $defs): array {
        $refs = self::refs($action);
        if (!$refs) {
            return [$action];
        }
        $sizes = array_map(fn(array $ref): int => count($defs[$ref[1][0] ?? '']['cards'] ?? []), $refs);
        $out = [];
        for ($k = 0; $k < max($sizes); $k++) {
            $filled = self::fill_in($action, function (array $parts) use ($defs, $k) {
                $cards = array_values($defs[$parts[0]]['cards'] ?? []);
                if (!$cards) {
                    return null;
                }
                return $parts[1] !== '' ? 1 : ($cards[$k % count($cards)]['fields'][$parts[3]] ?? null);
            });
            if ($filled !== null) {
                $out[] = $filled;
            }
        }
        return $out;
    }

    /**
     * A graph whose rules name everything outright: each action that asks for a card once for every card (variants()). For what
     * reads a graph without running it (the story check, what a world needs).
     *
     * @param array $graph
     * @return array
     */
    public static function spelled_out(array $graph): array {
        $defs = self::of($graph);
        if (!$defs) {
            return $graph;
        }
        foreach (is_array($graph['rules'] ?? null) ? $graph['rules'] : [] as $k => $rule) {
            if (is_array($rule) && is_array($rule['actions'] ?? null)) {
                $graph['rules'][$k]['actions'] = array_merge([], ...array_map(
                    fn($action): array => self::variants($action, $defs),
                    array_values($rule['actions'])
                ));
            }
        }
        return $graph;
    }

    /**
     * A document (a graph or a room) with shuffles named otherwise: in the list of them, triggers, conditions and references.
     *
     * @param array $doc
     * @param array $ids old id => new id
     * @return array
     */
    public static function renamed(array $doc, array $ids): array {
        $ids = array_filter($ids, fn($new, $old): bool => (string)$old !== $new, ARRAY_FILTER_USE_BOTH);
        if (!$ids) {
            return $doc;
        }
        foreach (is_array($doc['shuffles'] ?? null) ? $doc['shuffles'] : [] as $k => $shuffle) {
            if (is_array($shuffle) && is_string($shuffle['id'] ?? null)) {
                $doc['shuffles'][$k]['id'] = $ids[$shuffle['id']] ?? $shuffle['id'];
            }
        }
        array_walk_recursive($doc, function (&$value, $key) use ($ids): void {
            if (!is_string($value)) {
                return;
            }
            if ($key === 'shuffle') {
                $value = $ids[$value] ?? $value;
            } else if (str_contains($value, '{card:')) {
                $value = preg_replace_callback(
                    '/(?<=\{card:)[A-Za-z0-9_-]{1,64}(?=\.)/',
                    fn(array $match): string => $ids[$match[0]] ?? $match[0],
                    $value
                );
            }
        });
        return $doc;
    }

    /**
     * The shuffles a document asks for, in conditions and in references.
     *
     * @param mixed $doc
     * @return string[] ids, each once
     */
    public static function named(mixed $doc): array {
        $found = [];
        $doc = [$doc];
        array_walk_recursive($doc, function ($value, $key) use (&$found): void {
            if (is_string($value) && $key === 'shuffle') {
                $found[$value] = true;
            } else if (is_string($value) && str_contains($value, '{card:')) {
                foreach (self::refs($value) as [$ref, $parts]) {
                    $found[$parts[0] ?? $ref] = true;
                }
            }
        });
        return array_map('strval', array_keys($found));
    }

    /**
     * A new seed for an attempt.
     *
     * @return int
     */
    public static function new_seed(): int {
        return random_int(1, 2147483647);
    }

    /**
     * The seed of a day in an activity: that of everybody who starts then, for the shuffles that are the same for all.
     *
     * @param int $vrroomid the activity
     * @param int $time
     * @return int
     */
    public static function day_seed(int $vrroomid, int $time): int {
        $day = usergetmidnight($time, \core_date::get_server_timezone());
        return crc32("{$vrroomid}:{$day}") & 0x7fffffff;
    }
}
