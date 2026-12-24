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
 * Meters that several worlds of one activity have in common: a world added to an activity fills the activity's meter
 * instead of bringing its own, when both say so ("common" on a meter).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class common_meters {
    /** @var string One meter with the same range for all: how far somebody has come with a level from 0 to 100. */
    public const SAME = 'same';

    /** @var string One meter for what all give together: the tops are added up. */
    public const SUM = 'sum';

    /** @var string[] What a meter's "common" may be. */
    public const KINDS = [self::SAME, self::SUM];

    /**
     * Whether two meters with one id are meant to be one.
     *
     * @param array $mine The activity's meter.
     * @param array $theirs The added world's.
     * @return bool
     */
    public static function meant(array $mine, array $theirs): bool {
        return in_array($mine['common'] ?? null, self::KINDS, true) && in_array($theirs['common'] ?? null, self::KINDS, true);
    }

    /**
     * The one meter two become: the activity's, with what the world's adds to it.
     *
     * A sum has no thresholds on either side and the world never sets it: what waits for 100 points of one world's would
     * be reached with another's, and a world that starts its points at 0 would take away those already earned.
     *
     * @param array $mine The activity's meter.
     * @param array $theirs The added world's.
     * @param array $rules The added world's rules.
     * @return array|null null when they do not fit together
     */
    public static function join(array $mine, array $theirs, array $rules): ?array {
        $room = fn(array $meter): bool => in_array($meter['scope'] ?? null, ['room', 'shared'], true);
        $min = fn(array $meter): float => (float)($meter['min'] ?? 0);
        $max = fn(array $meter): float => (float)($meter['max'] ?? 100);
        $list = fn(array $meter): array => is_array($meter['thresholds'] ?? null) ? $meter['thresholds'] : [];
        if (
            !self::meant($mine, $theirs) || $mine['common'] !== $theirs['common'] || $room($mine) !== $room($theirs)
                || $min($mine) !== $min($theirs)
        ) {
            return null;
        }
        if ($mine['common'] === self::SUM) {
            if ($list($mine) || $list($theirs) || self::is_set((string)$theirs['id'], $rules)) {
                return null;
            }
            $mine['max'] = ($mine['max'] ?? 100) + ($theirs['max'] ?? 100);
            return $mine;
        }
        if ($max($mine) !== $max($theirs)) {
            return null;
        }
        $thresholds = $list($mine);
        $known = array_column($thresholds, null, 'id');
        foreach ($list($theirs) as $threshold) {
            $has = $known[$threshold['id']] ?? null;
            if ($has === null) {
                $thresholds[] = $threshold;
            } else if ((float)$has['at'] !== (float)$threshold['at'] || $has['direction'] !== $threshold['direction']) {
                return null;
            }
        }
        if (count($thresholds) > graph_validator::MAX_THRESHOLDS) {
            return null;
        }
        if ($thresholds) {
            $mine['thresholds'] = $thresholds;
        }
        return $mine;
    }

    /**
     * Whether a rule sets a meter to a value.
     *
     * @param string $id The meter.
     * @param array $rules
     * @return bool
     */
    private static function is_set(string $id, array $rules): bool {
        foreach ($rules as $rule) {
            foreach (is_array($rule['actions'] ?? null) ? $rule['actions'] : [] as $action) {
                if (($action['do'] ?? null) === 'meter_set' && ($action['meter'] ?? null) === $id) {
                    return true;
                }
            }
        }
        return false;
    }
}
