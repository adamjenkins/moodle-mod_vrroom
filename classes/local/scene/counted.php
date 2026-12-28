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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\scene;

use mod_vrroom\local\graph\evaluator;

/**
 * Replies that count (a reply's "counts"): the talk goes on, and "interacted" is recorded on '<character id>-<name>' with
 * the line it was said on as its related id, so a rule can move a meter. The same one on the same line counts once
 * (evaluator::process()). A line's glitch counts ASK_AGAIN when the student asks for the line again.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class counted {
    /** @var string What asking for a line again counts as. */
    public const ASK_AGAIN = 'ask-again';

    /** @var string[] What a character brain listens for in what a student says, whatever its scripted lines count. */
    public const HEARD = [self::ASK_AGAIN, 'slower', 'not-understood'];

    /** @var string[] What the editor offers, and what a brain may record (host::record_strategy()); a reply may name others. */
    public const STRATEGIES = [...self::HEARD, 'check-understanding', 'ask-for-help', 'recast', 'encourage', 'persuade'];

    /** @var string A name a reply may count as. */
    public const PATTERN = '/^[A-Za-z0-9_-]{1,40}$/D';

    /**
     * What a character's own conversation counts, and on which of its lines.
     *
     * @param array $character the character as stored
     * @return array name => string[] line ids
     */
    public static function lines(array $character): array {
        $found = [];
        $lines = $character['dialogue']['lines'] ?? null;
        foreach (is_array($lines) ? $lines : [] as $id => $line) {
            if (!is_array($line)) {
                continue;
            }
            if (is_array($line['glitch'] ?? null)) {
                $found[self::ASK_AGAIN][(string)$id] = true;
            }
            foreach (is_array($line['replies'] ?? null) ? $line['replies'] : [] as $reply) {
                $name = is_array($reply) ? ($reply['counts'] ?? null) : null;
                if (is_string($name) && preg_match(self::PATTERN, $name) && is_string($reply['next'] ?? null)) {
                    $found[$name][(string)$id] = true;
                }
            }
        }
        return array_map(fn($ids) => array_map('strval', array_keys($ids)), $found);
    }

    /**
     * Every name that can be counted with a character: its conversation's, and a character brain's.
     *
     * @param array $character the character as stored
     * @return string[]
     */
    public static function names(array $character): array {
        $names = array_map('strval', array_keys(self::lines($character)));
        $free = is_array($character['ai'] ?? null) && !empty($character['ai']['enabled']);
        return array_values(array_unique(array_merge($names, $free ? self::HEARD : [])));
    }

    /**
     * Whether an event was counted already, on the same line, since the room last started again.
     *
     * The attempt is only replayed when it seems a repeat.
     *
     * @param array $events the attempt's events in order
     * @param array $event the new one, with its related id
     * @param evaluator $evaluator the attempt's evaluator, which knows when a rule started the room again
     * @param float $t the second of the attempt now
     * @return bool
     */
    public static function is_repeat(array $events, array $event, evaluator $evaluator, float $t): bool {
        return self::is_among($events, $event)
            && self::is_among(array_slice($events, $evaluator->round_start($events, $t)), $event);
    }

    /**
     * Whether some events hold one on the same line, since the last reset among them.
     *
     * @param array $events in order
     * @param array $event the new one, with its related id
     * @return bool
     */
    private static function is_among(array $events, array $event): bool {
        foreach (array_reverse($events) as $had) {
            if ($had['type'] === 'rule' && $had['verb'] === 'reset') {
                return false;
            }
            if (
                $had['verb'] === 'interacted' && $had['type'] === 'object' && (string)$had['id'] === (string)$event['id']
                    && (string)($had['related'] ?? '') === (string)$event['related']
            ) {
                return true;
            }
        }
        return false;
    }
}
