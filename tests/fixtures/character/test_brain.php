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

namespace vrroomcharacter_test;

/**
 * A character brain for tests (host::set_brains_for_testing()): it owns the key `test` on a character and does what
 * its static settings say.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class brain extends \mod_vrroom\local\character\brain {
    /** @var string[] What validate() returns. */
    public static array $errors = [];

    /** @var \Closure|null Given the character, what validate() returns; null = $errors. */
    public static ?\Closure $check = null;

    /** @var array|null What launch_config() returns for a character whose key says enabled; null = scripted. */
    public static ?array $config = ['opening' => 'Next, please.', 'speech' => false];

    /** @var bool Whether every call throws. */
    public static bool $throws = false;

    /** @var string What amd_module() returns. */
    public static string $module = 'vrroomcharacter_test/source';

    /** @var array[] What editor_fields() returns. */
    public static array $fields = [];

    /** @var array[] What navigation_nodes() returns. */
    public static array $nodes = [];

    /** @var string What activity_notice() returns. */
    public static string $notice = '';

    /** @var array|null What reader() returns. */
    public static ?array $reader = null;

    /** @var bool What script_stands_in() returns. */
    public static bool $standsin = false;

    /** @var array[] The calls to launch_config(): [character id, attempt id or null]. */
    public static array $calls = [];

    /**
     * Back to the defaults.
     *
     * @return void
     */
    public static function reset(): void {
        self::$errors = [];
        self::$check = null;
        self::$config = ['opening' => 'Next, please.', 'speech' => false];
        self::$throws = false;
        self::$module = 'vrroomcharacter_test/source';
        self::$calls = [];
        self::$fields = [];
        self::$nodes = [];
        self::$notice = '';
        self::$standsin = false;
        self::$reader = null;
    }

    /**
     * What $reader says.
     *
     * @param \cm_info $cm the activity
     * @return array|null
     */
    public function reader(\cm_info $cm): ?array {
        return self::$reader;
    }

    /**
     * What $standsin says.
     *
     * @param \cm_info $cm the activity
     * @param array $character the character
     * @param \stdClass $attempt the attempt
     * @return bool
     */
    public function script_stands_in(\cm_info $cm, array $character, \stdClass $attempt): bool {
        return self::$standsin;
    }

    /**
     * What $check says, or the errors set in $errors.
     *
     * @param array $character the character
     * @return string[]
     */
    public function validate(array $character): array {
        if (self::$throws) {
            throw new \coding_exception('test brain fails');
        }
        return self::$check ? (self::$check)($character) : self::$errors;
    }

    /**
     * The config set in $config when the character's `test` key says enabled, else null.
     *
     * @param \cm_info $cm the activity
     * @param array $character the character
     * @param \stdClass|null $attempt the attempt
     * @return array|null
     */
    public function launch_config(\cm_info $cm, array $character, ?\stdClass $attempt): ?array {
        self::$calls[] = [(string)($character['id'] ?? ''), $attempt ? (int)$attempt->id : null];
        if (self::$throws) {
            throw new \coding_exception('test brain fails');
        }
        return empty($character['test']['enabled']) ? null : self::$config;
    }

    /**
     * The module set in $module.
     *
     * @return string
     */
    public function amd_module(): string {
        return self::$module;
    }

    /**
     * The fields set in $fields.
     *
     * @return array[]
     */
    public function editor_fields(): array {
        return self::$fields;
    }

    /**
     * The links set in $nodes.
     *
     * @param \cm_info $cm the activity
     * @return array[]
     */
    public function navigation_nodes(\cm_info $cm): array {
        if (self::$throws) {
            throw new \coding_exception('test brain fails');
        }
        return self::$nodes;
    }

    /**
     * The message set in $notice.
     *
     * @param \cm_info $cm the activity
     * @return string
     */
    public function activity_notice(\cm_info $cm): string {
        if (self::$throws) {
            throw new \coding_exception('test brain fails');
        }
        return self::$notice;
    }
}
