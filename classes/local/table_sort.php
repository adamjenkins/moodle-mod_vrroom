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

namespace mod_vrroom\local;

/**
 * Sorting a small table held in memory (the room library, the reports about people) by the columns a flexible_table
 * says were clicked, so its headers sort as core's do, with the sort kept the core way.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class table_sort {
    /**
     * The rows in the order of the clicked columns.
     *
     * Numbers compare as numbers, text with the user's collation. Rows equal in every sort column keep their order.
     *
     * @param array $rows The rows (any values).
     * @param array $sortcolumns flexible_table::get_sort_columns(): column name => SORT_ASC or SORT_DESC.
     * @param array $values Column name => callable($row) giving the value to sort by; columns without one are skipped.
     * @return array The rows, re-indexed.
     */
    public static function rows(array $rows, array $sortcolumns, array $values): array {
        $columns = [];
        foreach ($sortcolumns as $column => $direction) {
            if (isset($values[$column])) {
                $columns[] = [$values[$column], (int)$direction === SORT_DESC ? -1 : 1];
            }
        }
        $rows = array_values($rows);
        if (!$columns) {
            return $rows;
        }
        $keyed = [];
        foreach ($rows as $i => $row) {
            $keyed[] = [$i, $row];
        }
        usort($keyed, function (array $a, array $b) use ($columns): int {
            foreach ($columns as [$value, $sign]) {
                $order = self::compare($value($a[1]), $value($b[1]));
                if ($order !== 0) {
                    return $sign * $order;
                }
            }
            return $a[0] <=> $b[0];
        });
        return array_column($keyed, 1);
    }

    /**
     * Compare two values: numbers as numbers, anything else as text with the user's collation.
     *
     * @param mixed $a One value.
     * @param mixed $b The other.
     * @return int Below, equal to or above 0.
     */
    private static function compare($a, $b): int {
        if (is_numeric($a) && is_numeric($b)) {
            return (float)$a <=> (float)$b;
        }
        $a = (string)$a;
        $b = (string)$b;
        if ($a === $b) {
            return 0;
        }
        // Core's collator sorts but does not compare: the pair's first key says which comes first.
        $pair = [$a, $b];
        \core_collator::asort($pair, \core_collator::SORT_NATURAL);
        return array_key_first($pair) === 0 ? -1 : 1;
    }
}
