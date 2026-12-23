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

use mod_vrroom\local\scene\environment_registry;
use mod_vrroom\local\scene\scene_validator;

/**
 * An exhibit package as the room editor and the viewer use it (DESIGN-exhibit-framework-BUILD sections 2.2 and 3):
 * its texts in the user's language (else English), the address of its model and preview (packagefile.php), its size,
 * layers, parts and time; and the event ids a placed exhibit can send (section 1, correction 6).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class exhibit_view {
    /** @var int Longest event id (scene_validator and graph_validator ID_PATTERN). */
    public const ID_LENGTH = 64;

    /** @var float The clock's loop (s) of an exhibit with a simulation and no clip: an hour (the live record's phase cap). */
    public const SIM_LOOP = 3600.0;

    /** @var float[] A simulation's speeds: a quarter to four times. */
    public const SIM_SPEEDS = [0.25, 0.5, 1, 2, 4];

    /** @var float[] A simulation's speeds when its module runs backwards too (exhibit()['reverse']): each way. */
    public const SIM_SPEEDS_BOTH_WAYS = [-4, -2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2, 4];

    /**
     * The exhibit package an item names, when the activity may use it: its own copy, or (until the room is saved,
     * which pins it) one of the site library.
     *
     * @param mixed $package The item's package (pkg<id>).
     * @param int $vrroomid The activity.
     * @param bool $lost Also one the activity has without its files (lost_files): for what its rooms may name, never to show.
     * @return \stdClass|null The row, with data (the decoded manifest).
     */
    public static function package_of($package, int $vrroomid, bool $lost = false): ?\stdClass {
        if (!is_string($package) || preg_match(scene_validator::PACKAGE_PATTERN, $package) !== 1) {
            return null;
        }
        $id = (int)substr($package, strlen(environment_registry::PACKAGE_PREFIX));
        $row = package_store::get($id) ?? ($lost ? package_store::get_lost($id) : null);
        if (!$row || !$row->readable || $row->kind !== 'exhibit' || !in_array((int)$row->vrroomid, [$vrroomid, 0], true)) {
            return null;
        }
        return $row;
    }

    /**
     * What the editor and the viewer need of an exhibit package.
     *
     * @param \stdClass $row The package (package_store::get()).
     * @return array {key, id, version, title, summary, size, url, previewurl, layers, parts, time, cut, explode, open, readouts}
     */
    public static function describe(\stdClass $row): array {
        $data = $row->data ?? package_store::decode($row->manifest, 'exhibit') ?? [];
        $exhibit = $data['exhibit'] ?? [];
        $text = fn($key) => self::text($data, $key);
        $url = fn($path) => \moodle_url::make_file_url(
            '/mod/vrroom/packagefile.php',
            '/' . $row->id . '/' . substr($row->sha256, 0, 16) . '/' . $path
        )->out(false);
        // Packages stored before 0.2.5 all have preview.jpg; since then it may be a PNG, or none.
        $preview = array_key_exists('preview', $data) ? $data['preview'] : 'preview.jpg';
        $time = $exhibit['time'] ?? null;
        $sim = !empty($exhibit['sim']) ? \mod_vrroom\local\sim\registry::describe($exhibit['sim']) : null;
        if ($sim && !$time) {
            // A simulation runs on the exhibit's clock even with no clip: an hour's loop, played, paused and sped up as
            // a clip is (the time controls and the shared record are the same).
            $time = ['clips' => [], 'loop' => self::SIM_LOOP, 'unit' => '', 'speeds' => self::SIM_SPEEDS,
                'markers' => []];
        }
        return [
            'key' => environment_registry::PACKAGE_PREFIX . $row->id,
            'id' => $row->packageid,
            'version' => $row->version,
            'title' => $text($data['package']['title'] ?? '') ?: $row->title,
            'summary' => $text($data['package']['summary'] ?? ''),
            'size' => array_map('floatval', $exhibit['size'] ?? [1, 1, 1]),
            'url' => $url($exhibit['model'] ?? 'models/model.glb'),
            'previewurl' => $preview !== null ? $url($preview) : null,
            'library' => (int)$row->vrroomid === 0,
            'layers' => array_map(fn($l) => ['id' => $l['id'], 'title' => $text($l['title']), 'xray' => !empty($l['xray']),
                'default' => !empty($l['default'])], $exhibit['layers'] ?? []),
            'parts' => array_map(fn($p) => ['node' => $p['node'], 'title' => $text($p['title']),
                'text' => $text($p['text'] ?? ''), 'layer' => $p['layer'] ?? null], $exhibit['parts'] ?? []),
            'time' => $time ? ['clips' => $time['clips'], 'loop' => (float)$time['loop'], 'unit' => $text($time['unit'] ?? ''),
                'speeds' => $time['speeds'], 'markers' => array_map(fn($m) => ['id' => $m['id'], 't' => (float)$m['t'],
                'title' => $text($m['title'])], $time['markers'] ?? [])] : null,
            // Slice 3: the cutaway (planes along its axes, kept parts, cap colour), explode, and the parts that are not
            // closed (a cut shows gaps in them).
            'cut' => $exhibit['cut'] ?? null,
            'explode' => $exhibit['explode'] ?? null,
            'open' => array_keys($exhibit['open'] ?? []),
            // Slice 4: readouts, each a value over the clip's time (table), shown as a gauge, a graph or a line.
            'readouts' => array_map(fn($r) => ['id' => $r['id'], 'title' => $text($r['title']), 'unit' => (string)$r['unit'],
                'source' => $r['source'] ?? 'clip',
                'table' => array_map(fn($row) => [(float)$row[0], (float)$row[1]], $r['table'] ?? []),
                'output' => $r['output'] ?? null, 'range' => $r['range'] ?? null,
                'show' => array_values($r['show'])], $exhibit['readouts'] ?? []),
            // Slice 7: the simulation (registry::describe(): the module, whether this site has it, its parameters within
            // the package's limits, its outputs).
            'sim' => $sim,
            // Slice 5: the inside, its own small room at walking scale (model and walk mesh addresses, where one
            // arrives, the rides and the still view).
            'inside' => !empty($exhibit['inside']) ? [
                'url' => $url($exhibit['inside']['model']),
                'walk' => $exhibit['inside']['walk'] ? $url($exhibit['inside']['walk']) : null,
                'scale' => (float)$exhibit['inside']['scale'],
                'entry' => $exhibit['inside']['entry'],
                'rides' => array_map(fn($r) => ['id' => $r['id'], 'title' => $text($r['title']), 'path' => $r['path'],
                    'speed' => (float)$r['speed']], $exhibit['inside']['rides']),
                'still' => $exhibit['inside']['still'],
            ] : null,
        ];
    }

    /**
     * What the editor and the viewer need of an exhibit a simulation module brings itself (a room's "exhibits", contract
     * C1): the same shape as describe(), with no model (the module draws everything) and builtin naming the module.
     *
     * @param string $name The module's name (vrroomsim_<name>).
     * @param mixed $variant Which of its variants (sim\variants), or null for a module without any.
     * @return array|null null when no installed module of that name brings an exhibit
     */
    public static function describe_builtin(string $name, $variant = null): ?array {
        $module = \mod_vrroom\local\sim\registry::get_variant($name, $variant);
        if (!$module instanceof \mod_vrroom\local\sim\builtin_exhibit) {
            return null;
        }
        $exhibit = $module->exhibit();
        $component = "vrroomsim_{$name}";
        $sm = get_string_manager();
        $title = $sm->string_exists('exhibit_title', $component) ? get_string('exhibit_title', $component)
            : ($exhibit['title'] ?? get_string('pluginname', $component));
        $summary = $sm->string_exists('exhibit_summary', $component) ? get_string('exhibit_summary', $component)
            : ($exhibit['summary'] ?? '');
        $sim = \mod_vrroom\local\sim\registry::describe(['module' => $name, 'version' => $module->version(),
            'box' => $exhibit['box'], 'params' => null] + ($variant !== null ? ['variant' => $variant] : []));
        $titles = array_column($sim['outputs'], 'title', 'id');
        $names = array_column($sim['outputs'], 'names', 'id');
        $none = array_column($sim['outputs'], 'none', 'id');
        $groups = array_column($sim['outputs'], 'group', 'id');
        $words = array_column($sim['outputs'], 'words', 'id');
        return [
            'key' => 'builtin:' . $name . ($variant !== null ? '/' . $variant : ''),
            'id' => 'vrroom.' . $name . ($variant !== null ? '.' . $variant : ''),
            'version' => (string)$module->version(),
            'title' => $title,
            'summary' => $summary,
            'size' => array_map('floatval', $exhibit['size']),
            // Whether it stands in the way of whoever walks, as the room's things do (left out: one walks through it).
            'solid' => !empty($exhibit['solid']),
            'url' => null,
            'builtin' => $name,
            'variant' => $variant,
            'previewurl' => null,
            'library' => false,
            // What the module says of itself beyond its summary (how it is simplified): behind the panel's "?" and in the list.
            'about' => (string)($exhibit['about'] ?? ''),
            // A module that names its parts once it has drawn them (exhibit.js adopt()) has layers, cards and a cutaway too.
            'layers' => $exhibit['layers'] ?? [],
            'parts' => $exhibit['parts'] ?? [],
            'words' => (object)($exhibit['words'] ?? []),
            // A module that runs backwards offers the speeds each way; one whose clock's seconds mean nothing to a
            // learner (the orrery shows its date instead) hides them.
            'time' => ['clips' => [], 'loop' => self::SIM_LOOP, 'unit' => '',
                // One that would seem to run backwards when it is faster says how fast it may go.
                'speeds' => array_values(array_filter(
                    !empty($exhibit['reverse']) ? self::SIM_SPEEDS_BOTH_WAYS : self::SIM_SPEEDS,
                    fn($s) => abs($s) <= ($exhibit['fastest'] ?? INF)
                )),
                // The module knows when its moments are (its sim.js moments()): bysim.
                'markers' => array_map(fn($m) => $m + ['t' => 0.0], $exhibit['moments'] ?? []),
                'bysim' => !empty($exhibit['moments']),
                'clock' => ($exhibit['clock'] ?? true) !== false],
            'cut' => $exhibit['cut'] ?? null,
            'explode' => null,
            'open' => [],
            'readouts' => array_map(fn($r) => ['id' => $r['id'], 'title' => $titles[$r['output']] ?? $r['id'],
                'unit' => (string)$r['unit'], 'source' => 'sim', 'table' => [], 'output' => $r['output'],
                'range' => $r['range'], 'show' => array_values($r['show'])]
                + (isset($names[$r['output']]) ? ['names' => $names[$r['output']]] : [])
                + (isset($none[$r['output']]) ? ['none' => $none[$r['output']]] : [])
                + (isset($groups[$r['output']]) ? ['group' => $groups[$r['output']]] : [])
                + (isset($words[$r['output']]) ? ['words' => $words[$r['output']]] : []), $exhibit['readouts']),
            'sim' => $sim,
            // Whether the placed exhibit may set other things in the room going (scene_validator validate_drives()).
            'drives' => !empty($exhibit['drives']),
            'inside' => null,
        ];
    }

    /**
     * The event ids a placed exhibit sends (as 'interacted' with an object): the exhibit itself, each part, each
     * marker reached, each readout read (its gauge or line opened), going inside (<exhibit>-inside) and each ride
     * ridden to its end.
     *
     * @param string $itemid The placed exhibit's id.
     * @param array $data The package's decoded manifest.
     * @return string[]
     */
    public static function event_ids(string $itemid, array $data): array {
        $ids = [$itemid];
        foreach ($data['exhibit']['parts'] ?? [] as $part) {
            $ids[] = self::event_id($itemid, 'part', $part['node']);
        }
        foreach ($data['exhibit']['time']['markers'] ?? [] as $marker) {
            $ids[] = self::event_id($itemid, 'marker', $marker['id']);
        }
        foreach ($data['exhibit']['readouts'] ?? [] as $readout) {
            $ids[] = self::event_id($itemid, 'readout', $readout['id']);
        }
        if (!empty($data['exhibit']['inside'])) {
            $ids[] = self::inside_id($itemid);
            foreach ($data['exhibit']['inside']['rides'] as $ride) {
                $ids[] = self::event_id($itemid, 'ride', $ride['id']);
            }
        }
        return $ids;
    }

    /**
     * Every event id an exhibit placed in a room can send: its package's or its simulation module's (event_ids()), and one
     * for each goal set for it there (scene_validator validate_goals()).
     *
     * @param array $item The placed exhibit (an interactable of kind exhibit).
     * @param int $vrroomid The activity, whose packages may be used.
     * @return string[]
     */
    public static function placed_event_ids(array $item, int $vrroomid): array {
        $itemid = (string)($item['id'] ?? '');
        if (is_string($item['builtin'] ?? null)) {
            $described = self::describe_builtin($item['builtin'], $item['variant'] ?? null);
            $ids = $described ? self::event_ids($itemid, ['exhibit' => $described]) : [];
        } else {
            $row = self::package_of($item['package'] ?? null, $vrroomid, true);
            $ids = $row ? self::event_ids($itemid, $row->data) : [];
        }
        if (!$ids) {
            return [];
        }
        foreach (is_array($item['goals'] ?? null) ? $item['goals'] : [] as $goal) {
            if (is_string($goal['id'] ?? null)) {
                $ids[] = self::event_id($itemid, 'goal', $goal['id']);
            }
        }
        return $ids;
    }

    /**
     * The first thing a placed exhibit's goals name that its simulation does not have, or set outside its limits.
     *
     * @param array $item The placed exhibit, checked by scene_validator.
     * @param array $described describe() or describe_builtin() of it.
     * @return string|null e.g. "g2: slices"; null when all is well (or this site cannot tell: the simulation is missing).
     */
    public static function goal_fault(array $item, array $described): ?string {
        $sim = $described['sim'] ?? null;
        if (empty($item['goals']) || ($sim && !$sim['available'])) {
            return null;
        }
        $params = array_column($sim['params'] ?? [], null, 'id');
        $known = array_merge(array_keys($params), array_column($sim['outputs'] ?? [], 'id'));
        foreach ($item['goals'] as $goal) {
            foreach (array_merge($goal['when'], ...($goal['or'] ?? [])) as $want) {
                if (!in_array($want['of'], $known, true)) {
                    return "{$goal['id']}: {$want['of']}";
                }
            }
            foreach ($goal['set'] ?? [] as $id => $value) {
                if (!isset($params[$id]) || $value < $params[$id]['min'] || $value > $params[$id]['max']) {
                    return "{$goal['id']}: {$id}";
                }
            }
        }
        return null;
    }

    /**
     * The id of going inside an exhibit: <exhibit>-inside (an exhibit id is at most 64 - 7 characters long: the scene
     * validator's item ids are x- and a UUID).
     *
     * @param string $itemid The placed exhibit's id.
     * @return string
     */
    public static function inside_id(string $itemid): string {
        return substr($itemid, 0, self::ID_LENGTH - 7) . '-inside';
    }

    /**
     * The id of a part's or a marker's event: <exhibit>-part-<node> or <exhibit>-marker-<id>, the name as lower-case
     * letters, digits and dashes, cut so that the whole id is at most ID_LENGTH characters (the scene and task ids'
     * limit). mod_vrroom's viewer (vrroomruntime_builtin/exhibit) makes the same ids.
     *
     * @param string $itemid The placed exhibit's id.
     * @param string $what part, marker, readout, ride or goal.
     * @param string $name The part's node, the marker's, the readout's or the ride's id.
     * @return string
     */
    public static function event_id(string $itemid, string $what, string $name): string {
        $prefix = $itemid . '-' . $what . '-';
        $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower($name)), '-') ?: $what;
        $slug = rtrim(substr($slug, 0, max(1, self::ID_LENGTH - strlen($prefix))), '-') ?: $what[0];
        return $prefix . $slug;
    }

    /**
     * A text of the package in the user's language, else English; '' when the key is empty or missing.
     *
     * @param array $data The package's decoded manifest.
     * @param string $key The text's key.
     * @return string Plain text.
     */
    public static function text(array $data, string $key): string {
        if ($key === '') {
            return '';
        }
        $texts = $data['texts'] ?? [];
        return clean_param((string)(package_reader::text($texts, $key) ?? ''), PARAM_TEXT);
    }
}
