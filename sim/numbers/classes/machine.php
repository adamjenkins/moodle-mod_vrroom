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

    /** @var array The results that are parts of a whole, on the machines that teach fractions: said in words. */
    private const FRACTIONS = [
        'pizza' => ['first', 'second', 'sum', 'missing'],
        'ribbons' => ['across', 'up', 'product', 'length', 'piece', 'turns', 'rest'],
        'crank' => ['turns'],
    ];

    /** @var int[] The parts of a whole that have a word of their own. */
    private const PARTS = [2, 3, 4, 5, 6, 8, 10, 12, 20, 24];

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
            return $p + ['unit' => '', 'string' => "{$this->name}_{$p['id']}", 'said' => $this->said($p)];
        }, $this->data['params']);
    }

    /**
     * What a screen reader says for each step of a parameter whose figures read badly: parts of a whole ("3 quarters", not
     * 0.75), and signs.
     *
     * @param array $p The parameter, its steps' names in the reader's language.
     * @return string[] One for each step, from its min on; empty where the figure itself says it.
     */
    private function said(array $p): array {
        $names = $p['names'] ?? null;
        if ($names === null) {
            if (empty($p['parts'])) {
                return [];
            }
            $steps = (int)round(($p['max'] - $p['min']) / $p['step']);
            return array_map(fn($i) => self::part($p['min'] + $i * $p['step']), range(0, $steps));
        }
        $strings = get_string_manager();
        $said = [];
        foreach ($names as $i => $name) {
            $key = "said_{$this->name}_{$p['id']}_{$i}";
            if ($strings->string_exists($key, 'vrroomsim_numbers')) {
                $said[$i] = get_string($key, 'vrroomsim_numbers');
            } else if (preg_match('~^(\\d+)/(\\d+)$~', $name, $m)) {
                $said[$i] = self::part((int)$m[1] / (int)$m[2]);
            } else {
                $said[$i] = $name;
            }
        }
        return $said === $names ? [] : $said;
    }

    /**
     * An amount as a whole number and parts of one, in words a screen reader reads well: "1 and 3 quarters".
     *
     * @param float $amount The amount, not below 0.
     * @return string
     */
    private static function part(float $amount): string {
        foreach ([1, ...self::PARTS] as $in) {
            $count = (int)round($amount * $in);
            if (abs($count / $in - $amount) > 0.0001) {
                continue;
            }
            $whole = intdiv($count, $in);
            $rest = $count % $in;
            if (!$rest) {
                return (string)$whole;
            }
            $part = get_string($rest === 1 ? "part_{$in}_one" : "part_{$in}_more", 'vrroomsim_numbers', $rest);
            return $whole ? get_string('part_and', 'vrroomsim_numbers', ['whole' => $whole, 'part' => $part]) : $part;
        }
        return (string)round($amount, 3);
    }

    /**
     * The words for a result that is a part of a whole, for the viewer to put together: {n} parts, {whole}, {part}, {in}.
     *
     * @return array {and, over, parts: how many make a whole to [one, more]}
     */
    private static function words(): array {
        $parts = [];
        foreach (self::PARTS as $in) {
            $parts[$in] = [
                get_string("part_{$in}_one", 'vrroomsim_numbers', '{n}'),
                get_string("part_{$in}_more", 'vrroomsim_numbers', '{n}'),
            ];
        }
        return [
            'and' => get_string('part_and', 'vrroomsim_numbers', ['whole' => '{whole}', 'part' => '{part}']),
            'over' => get_string('part_over', 'vrroomsim_numbers', ['count' => '{n}', 'in' => '{in}']),
            'parts' => $parts,
        ];
    }

    /**
     * Its outputs.
     *
     * @return array
     */
    public function outputs(): array {
        return array_map(
            fn($id) => ['id' => $id, 'unit' => '', 'string' => "{$this->name}_{$id}"]
                + (in_array($id, self::YESNO, true) ? ['names' => [get_string('no'), get_string('yes')]] : [])
                + (in_array($id, self::FRACTIONS[$this->name] ?? [], true) ? ['words' => self::words()] : []),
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
