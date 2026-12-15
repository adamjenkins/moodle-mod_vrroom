<?php
// This file is part of Moodle - http://moodle.org/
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

namespace mod_vrroom\local\packages;

/**
 * What the package and world readers and importers tell a teacher is translatable (story library loose ends, MAVR
 * Overseer, 2026-12-15): every message given to fail() or advise() comes from get_string(), never an English literal,
 * and every mod_vrroom string they ask for exists.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversNothing]
final class messages_test extends \basic_testcase {
    /**
     * The PHP files whose messages reach a teacher: the readers and importers of packages and worlds.
     *
     * @return string[] Absolute paths.
     */
    private static function files(): array {
        global $CFG;
        return glob($CFG->dirroot . '/mod/vrroom/classes/local/packages/*.php');
    }

    /**
     * The calls to fail() or advise() whose message (the third argument) starts with a string literal.
     *
     * @param string $path A PHP file.
     * @return string[] "file:line" of each.
     */
    private static function literal_messages(string $path): array {
        $skip = [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT];
        $all = token_get_all(file_get_contents($path));
        $tokens = array_values(array_filter($all, fn($t) => !is_array($t) || !in_array($t[0], $skip, true)));
        $found = [];
        foreach ($tokens as $i => $token) {
            $call = is_array($token) && $token[0] === T_STRING && in_array($token[1], ['fail', 'advise'], true);
            $method = ($tokens[$i - 1][0] ?? null) === T_OBJECT_OPERATOR && ($tokens[$i + 1] ?? null) === '(';
            if (!$call || !$method) {
                continue;
            }
            // Walk to the third argument at depth 1.
            $depth = 0;
            $commas = 0;
            for ($j = $i + 1; $j < count($tokens); $j++) {
                $t = $tokens[$j];
                if ($t === '(' || $t === '[') {
                    $depth++;
                } else if ($t === ')' || $t === ']') {
                    $depth--;
                    if ($depth === 0) {
                        break;
                    }
                } else if ($t === ',' && $depth === 1) {
                    $commas++;
                    if ($commas === 2) {
                        $next = $tokens[$j + 1];
                        if (is_array($next) && $next[0] === T_CONSTANT_ENCAPSED_STRING) {
                            $found[] = basename($path) . ':' . $token[2];
                        }
                        break;
                    }
                }
            }
        }
        return $found;
    }

    /**
     * No reader or importer gives a teacher an English literal.
     */
    public function test_messages_are_lang_strings(): void {
        $literals = [];
        foreach (self::files() as $path) {
            $literals = array_merge($literals, self::literal_messages($path));
        }
        $this->assertSame([], $literals, 'messages written in English in the code, not lang strings');
    }

    /**
     * Every mod_vrroom string the readers and importers ask for is in lang/en.
     */
    public function test_every_string_they_use_exists(): void {
        $manager = get_string_manager();
        $missing = [];
        foreach (self::files() as $path) {
            preg_match_all("/get_string\\(\\s*'([a-z0-9_]+)'\\s*,\\s*'mod_vrroom'/", file_get_contents($path), $m);
            foreach ($m[1] as $key) {
                if (!$manager->string_exists($key, 'mod_vrroom')) {
                    $missing[] = basename($path) . ': ' . $key;
                }
            }
        }
        $this->assertNotEmpty(self::files());
        $this->assertSame([], array_values(array_unique($missing)));
    }
}
