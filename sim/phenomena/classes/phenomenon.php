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

namespace vrroomsim_phenomena;

use mod_vrroom\local\sim\builtin_exhibit;
use mod_vrroom\local\sim\module;
use mod_vrroom\local\sim\registry;

/**
 * One phenomenon, as phenomena/<name>.json describes it. Its numbers are in amd/src/<name>/model.js, its picture in scene.js.
 *
 * @package    vrroomsim_phenomena
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class phenomenon implements builtin_exhibit, module {
    /** @var string The module's component. */
    private const COMPONENT = 'vrroomsim_phenomena';

    /** @var string[] Outputs every phenomenon may have, worked out in amd/src/sim.js: how much slower or faster than in truth. */
    private const SHARED = ['slower', 'faster'];

    /**
     * A phenomenon.
     *
     * @param string $name Its name.
     * @param array $data Its description.
     */
    public function __construct(
        /** @var string Its name. */
        private readonly string $name,
        /** @var array Its description: size, params, outputs, moments, parts, layers, cut. */
        private readonly array $data
    ) {
    }

    /**
     * All phenomena, by their files' names.
     *
     * @return array Name to description
     */
    public static function all(): array {
        static $all = null;
        if ($all === null) {
            $all = [];
            foreach (glob(__DIR__ . '/../phenomena/*.json') ?: [] as $file) {
                $name = basename($file, '.json');
                $data = json_decode((string)file_get_contents($file), true);
                if (preg_match(registry::NAME_PATTERN, $name) === 1 && is_array($data)) {
                    $all[$name] = $data;
                }
            }
        }
        return $all;
    }

    /**
     * A string of this phenomenon.
     *
     * @param string $what param, output, group, moment, part, parttext, layer or word.
     * @param string $id Which one.
     * @return string
     */
    private function text(string $what, string $id): string {
        return get_string("{$what}_{$this->name}_{$id}", self::COMPONENT);
    }

    /**
     * What the steps of a value are called.
     *
     * @param array $one A parameter or an output.
     * @return array {names} or nothing
     */
    private function names(array $one): array {
        $count = (int)($one['names'] ?? 0);
        return $count ? ['names' => array_map(fn($i) => $this->text('value', "{$one['id']}_{$i}"), range(0, $count - 1))] : [];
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
     * Its parameters, in the live record's order; last, for one with parts, whether this person sees their names.
     *
     * @return array
     */
    public function params(): array {
        $params = array_map(
            fn($p) => $this->names($p) + $p + ['unit' => '', 'string' => "{$this->name}_{$p['id']}"],
            $this->data['params'] ?? []
        );
        if (!empty($this->data['parts'])) {
            // With many parts, those that matter most at first.
            $some = (bool)array_filter($this->data['parts'], fn($p) => !empty($p['minor']));
            $params[] = ['id' => $some ? 'names' : 'labels', 'unit' => '', 'min' => 0, 'max' => $some ? 2 : 1, 'default' => 1,
                'step' => 1, 'choices' => $some ? [1, 2, 0] : [1, 0], 'local' => true, 'section' => 'show',
                'icons' => [1 => $some ? 'pin' : 'eye', 2 => 'eye', 0 => 'eyeoff']];
        }
        return $params;
    }

    /**
     * Its outputs.
     *
     * @return array
     */
    public function outputs(): array {
        return array_map(
            fn($o) => (empty($o['group']) ? [] : ['group' => $this->text('group', $o['group'])]) + $this->names($o) + $o
                + ['unit' => '', 'string' => in_array($o['id'], self::SHARED, true) ? $o['id'] : "{$this->name}_{$o['id']}"],
            $this->data['outputs'] ?? []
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
     * Its readouts are formulas of the parameters and the moment.
     *
     * @return string
     */
    public function kind(): string {
        return 'ideal';
    }

    /**
     * The phenomenon as an exhibit: all drawn by its own files, its foot's middle at the exhibit's place, its front to +z.
     *
     * @return array {size, box, readouts, title, summary, about, layers, parts, words, fastest, cut, moments}
     */
    public function exhibit(): array {
        [$w, $h, $d] = $this->data['size'];
        $cut = $this->data['cut'] ?? null;
        $words = $this->data['words'] ?? [];
        return [
            'size' => [$w, $h, $d],
            'box' => ['centre' => [0.0, $h / 2, 0.0], 'size' => [$w, $h, $d]],
            'readouts' => array_map(
                fn($o) => ['id' => $o['id'], 'unit' => $o['unit'] ?? '', 'output' => $o['id'], 'range' => null, 'show' => ['card']],
                $this->data['outputs'] ?? []
            ),
            'title' => get_string("phenomenon_{$this->name}", self::COMPONENT),
            'summary' => get_string("summary_{$this->name}", self::COMPONENT),
            'about' => get_string("about_{$this->name}", self::COMPONENT),
            'layers' => array_map(fn($l) => ['id' => $l['id'], 'title' => $this->text('layer', $l['id']),
                'xray' => !empty($l['xray']), 'default' => $l['default'] ?? true], $this->data['layers'] ?? []),
            'parts' => array_map(fn($p) => ['node' => $p['id'], 'title' => $this->text('part', $p['id']),
                'text' => $this->text('parttext', $p['id']), 'layer' => $p['layer'] ?? null]
                + (empty($p['minor']) ? [] : ['minor' => true]), $this->data['parts'] ?? []),
            // What the picture itself has written on it (a diagram's axes).
            'words' => array_combine($words, array_map(fn($id) => $this->text('word', $id), $words)),
            'fastest' => $this->data['fastest'] ?? null,
            // Nobody walks through it.
            'solid' => $this->data['solid'] ?? true,
            'cut' => $cut ? ['planes' => [['axis' => $cut['axis'], 'min' => (float)$cut['min'], 'max' => (float)$cut['max']]],
                'keep' => $cut['keep'] ?? [], 'cap' => $cut['cap'] ?? '#c0392b',
                // Whether its moments are seen inside only: it is opened for them.
                'moments' => !empty($cut['moments'])] : null,
            'moments' => array_map(
                // One that begins a stage keeps its title until the next; any other is a point in time.
                fn($id) => ['id' => $id, 'title' => $this->text('moment', $id)]
                    + (in_array($id, $this->data['stages'] ?? [], true) ? ['stage' => true] : []),
                $this->data['moments'] ?? []
            ),
        ];
    }
}
