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
 * Tests for the in-memory table sort (the room library, the reports about people).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(table_sort::class)]
final class table_sort_test extends \basic_testcase {
    /**
     * Numbers sort as numbers, text naturally, descending reverses, ties keep their order, unknown columns are skipped.
     */
    public function test_rows(): void {
        $rows = [
            (object)['name' => 'Room 10', 'size' => 9, 'id' => 1],
            (object)['name' => 'Room 2', 'size' => 10, 'id' => 2],
            (object)['name' => 'café', 'size' => 9, 'id' => 3],
        ];
        $values = ['name' => fn($row) => $row->name, 'size' => fn($row) => $row->size];
        $ids = fn(array $sorted) => array_map(fn($row) => $row->id, $sorted);

        $this->assertSame([3, 2, 1], $ids(table_sort::rows($rows, ['name' => SORT_ASC], $values)));
        $this->assertSame([1, 2, 3], $ids(table_sort::rows($rows, ['name' => SORT_DESC], $values)));
        $this->assertSame([1, 3, 2], $ids(table_sort::rows($rows, ['size' => SORT_ASC], $values)));
        $this->assertSame([2, 3, 1], $ids(table_sort::rows($rows, ['size' => SORT_DESC, 'name' => SORT_ASC], $values)));
        $this->assertSame([1, 2, 3], $ids(table_sort::rows($rows, ['unknown' => SORT_ASC], $values)));
        $this->assertSame([1, 2, 3], $ids(table_sort::rows($rows, [], $values)));
    }
}
