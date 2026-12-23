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

namespace vrroomsim_numbers;

use mod_vrroom\local\sim\builtin_exhibit;
use mod_vrroom\local\sim\module;

/**
 * One machine for numbers. Its parameters and outputs stand in machines.json, the same as in its own file (amd/src/machines).
 *
 * @package    vrroomsim_numbers
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class machine implements builtin_exhibit, module {
    /** @var string[] The outputs that are only 0 or 1: no or yes. */
    private const YESNO = ['fits', 'same'];

    /**
     * A machine.
     *
     * @param string $name Its name.
     * @param array $data Its entry of machines.json.
     */
    public function __construct(
        /** @var string Its name. */
        private readonly string $name,
        /** @var array Its entry of machines.json: params, outputs, size. */
        private readonly array $data
    ) {
    }

    /**
     * All machines, as machines.json has them.
     *
     * @return array Name to {params, outputs, size}
     */
    public static function all(): array {
        static $all = null;
        $all ??= json_decode((string)file_get_contents(__DIR__ . '/../machines.json'), true) ?: [];
        return $all;
    }

    /**
     * The module's major version.
     *
     * @return int
     */
    public function version(): int {
        return (new sim())->version();
    }

    /**
     * Its parameters, in the live record's order; string: which of the module's titles.
     *
     * @return array
     */
    public function params(): array {
        $strings = get_string_manager();
        return array_map(function (array $p) use ($strings): array {
            foreach (array_keys($p['names'] ?? []) as $i) {
                // A step that has a word, not a figure: in the reader's language.
                $key = "step_{$this->name}_{$p['id']}_{$i}";
                if ($strings->string_exists($key, 'vrroomsim_numbers')) {
                    $p['names'][$i] = get_string($key, 'vrroomsim_numbers');
                }
            }
            return $p + ['unit' => '', 'string' => "{$this->name}_{$p['id']}"];
        }, $this->data['params']);
    }

    /**
     * Its outputs.
     *
     * @return array
     */
    public function outputs(): array {
        return array_map(
            fn($id) => ['id' => $id, 'unit' => '', 'string' => "{$this->name}_{$id}"]
                + (in_array($id, self::YESNO, true) ? ['names' => [get_string('no'), get_string('yes')]] : []),
            $this->data['outputs']
        );
    }

    /**
     * Nothing beyond the shared limits.
     *
     * @param array $sim The package's sim block.
     * @return string[]
     */
    public function validate(array $sim): array {
        return [];
    }

    /**
     * The most it draws.
     *
     * @return array
     */
    public function budget(): array {
        return (new sim())->budget();
    }

    /**
     * Its readouts are formulas of the parameters.
     *
     * @return string
     */
    public function kind(): string {
        return 'ideal';
    }

    /**
     * The machine as an exhibit: all drawn by its own file, its foot's middle at the exhibit's place, its front to +z.
     *
     * @return array {size, box, readouts, clock, drives (whether it can set other things in the room going), title, summary}
     */
    public function exhibit(): array {
        [$w, $h, $d] = $this->data['size'];
        return [
            'size' => [$w, $h, $d],
            'box' => ['centre' => [0.0, $h / 2, 0.0], 'size' => [$w, $h, $d]],
            'readouts' => array_map(
                fn($id) => ['id' => $id, 'unit' => '', 'output' => $id, 'range' => null, 'show' => ['card']],
                $this->data['outputs']
            ),
            'clock' => false,
            'drives' => !empty($this->data['drives']),
            'title' => get_string("machine_{$this->name}", 'vrroomsim_numbers'),
            'summary' => get_string("summary_{$this->name}", 'vrroomsim_numbers'),
        ];
    }
}
