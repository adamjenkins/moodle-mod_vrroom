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

namespace mod_vrroom\local\sim;

/**
 * The installed simulation modules (sub-plugins vrroomsim) and what a package's sim block may ask of them.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class registry {
    /** @var string A module's name: the vrroomsim_<name> part. */
    public const NAME_PATTERN = '/^[a-z][a-z0-9]{0,29}$/';

    /** @var int Most parameters a module may have, and most values an exhibit may open on (live/codec.js MAX_SIM). */
    public const MAX_PARAMS = 16;

    /** @var string[] The exhibit panel's sections a module may put a control or an action in, in the panel's order. */
    public const SECTIONS = ['time', 'view', 'show', 'place'];

    /**
     * @var string[] The exhibit panel's icons a module may name for a control, a choice or an action (exhibit.js ICONS
     *     draws them; tests/js/exhibitpanel.test.mjs checks the two lists agree).
     */
    public const ICONS = ['calendar', 'clock', 'eye', 'eyeoff', 'layers', 'pin', 'sun', 'moon', 'earth', 'orbit',
        'heat', 'off', 'average', 'now', 'shadow', 'eclipse', 'solar', 'fly', 'lock', 'unlock', 'spin', 'midnight',
        'year', 'month', 'day', 'latitude', 'longitude', 'count', 'temperature', 'volume', 'look', 'chevron', 'diagram',
        'perspective', 'markers', 'axis', 'short', 'long'];

    /**
     * The names of the installed modules.
     *
     * @return string[]
     */
    public static function names(): array {
        return array_keys(\core_component::get_plugin_list('vrroomsim'));
    }

    /**
     * An installed module by its name, or null.
     *
     * @param string $name The name.
     * @return module|null
     */
    public static function get(string $name): ?module {
        if (preg_match(self::NAME_PATTERN, $name) !== 1 || !in_array($name, self::names(), true)) {
            return null;
        }
        $class = "\\vrroomsim_{$name}\\sim";
        // The type is checked before the class is made, so no other class is ever constructed from a package's name.
        if (!class_exists($class) || !is_a($class, module::class, true)) {
            return null;
        }
        return new $class();
    }

    /**
     * An installed module's variant (variants), the module itself when it has none, or null.
     *
     * @param string $name The module's name.
     * @param mixed $variant The variant's name, or null for a module without variants.
     * @return module|null
     */
    public static function get_variant(string $name, $variant): ?module {
        $module = self::get($name);
        if ($variant === null || $variant === '') {
            return $module;
        }
        return $module instanceof variants && is_string($variant) && preg_match(self::NAME_PATTERN, $variant) === 1
            ? $module->variant($variant) : null;
    }

    /**
     * Check a package's parameter limits against a module's: each named parameter is the module's, its min and max
     * within the module's range and in order, its default within them.
     *
     * @param module $module The module.
     * @param mixed $params The package's sim.params: {id: {min?, max?, default?}}.
     * @return array [errors (string[]), kept: {id: {min, max, default}} for every module parameter]
     */
    public static function limits(module $module, $params): array {
        $errors = [];
        $kept = [];
        if ($params !== null && (!is_array($params) || ($params && array_is_list($params)))) {
            return [[get_string('simcheck_paramsobject', 'mod_vrroom')], []];
        }
        $declared = [];
        foreach ($module->params() as $p) {
            $declared[$p['id']] = $p;
        }
        foreach (array_keys($params ?? []) as $id) {
            if (!isset($declared[$id])) {
                $errors[] = get_string(
                    'simcheck_notparam',
                    'mod_vrroom',
                    (object)['id' => $id, 'list' => implode(', ', array_keys($declared))]
                );
            }
        }
        foreach ($declared as $id => $p) {
            $given = is_array($params[$id] ?? null) ? $params[$id] : [];
            $num = fn($v) => is_int($v) || is_float($v);
            $min = $given['min'] ?? $p['min'];
            $max = $given['max'] ?? $p['max'];
            $default = $given['default'] ?? $p['default'];
            if (!$num($min) || !$num($max) || !$num($default)) {
                $errors[] = get_string('simcheck_numbers', 'mod_vrroom', $id);
                continue;
            }
            if ($min < $p['min'] || $max > $p['max'] || $min > $max) {
                $errors[] = get_string(
                    'simcheck_range',
                    'mod_vrroom',
                    (object)['id' => $id, 'min' => $p['min'], 'max' => $p['max']]
                );
                continue;
            }
            if ($default < $min || $default > $max) {
                $errors[] = get_string('simcheck_default', 'mod_vrroom', (object)['id' => $id, 'min' => $min, 'max' => $max]);
                continue;
            }
            $kept[$id] = ['min' => (float)$min, 'max' => (float)$max, 'default' => (float)$default];
        }
        return [$errors, $kept];
    }

    /**
     * How the panel shows a control, a choice or an action, as far as the module says: its section (one of SECTIONS),
     * its icon (one of ICONS) and its tooltip (the module's <key>_tip string). Anything else is left out, so the panel
     * shows what it always did.
     *
     * @param array $declared The module's declaration: section?, icon?.
     * @param string $component The module's component.
     * @param string $key Its title's string key (param_<id>, choice_<id>_<value>, action_<id>).
     * @return array {section?, icon?, tip?}
     */
    private static function looks(array $declared, string $component, string $key): array {
        $looks = [];
        if (in_array($declared['section'] ?? null, self::SECTIONS, true)) {
            $looks['section'] = $declared['section'];
        }
        if (in_array($declared['icon'] ?? null, self::ICONS, true)) {
            $looks['icon'] = $declared['icon'];
        }
        if (get_string_manager()->string_exists("{$key}_tip", $component)) {
            $looks['tip'] = get_string("{$key}_tip", $component);
        }
        return $looks;
    }

    /**
     * What the viewer and the editor need of an exhibit's simulation: whether the module is here, its parameters with
     * the package's limits and their titles, its outputs.
     *
     * @param array $sim The exhibit's sim block (package_reader).
     * @return array {module, version, available, kind, box, params: [{id, title, unit, min, max, step, default, section?,
     *     icon?, tip?, screenonly?, choices?: [{value, title, icon?, tip?}]}], outputs: [{id, title, unit}], actions: [{id, title,
     *     place, section?, icon?, tip?}], budget}
     */
    public static function describe(array $sim): array {
        $name = (string)($sim['module'] ?? '');
        $variant = $sim['variant'] ?? null;
        $module = self::get_variant($name, $variant);
        $view = ['module' => $name, 'version' => (int)($sim['version'] ?? 0), 'available' => false, 'kind' => '',
            'box' => $sim['box'] ?? null, 'params' => [], 'outputs' => [], 'actions' => [], 'budget' => null];
        if (!$module || $module->version() !== $view['version']) {
            return $view;
        }
        [$errors, $limits] = self::limits($module, $sim['params'] ?? null);
        if ($errors) {
            return $view;
        }
        $component = "vrroomsim_{$name}";
        $view['available'] = true;
        $view['kind'] = $module->kind();
        if ($variant !== null) {
            $view['variant'] = $variant;
        }
        $view['budget'] = $module->budget();
        foreach ($module->params() as $p) {
            // A variant's parameters may share an id with another's: then the string says which title (<variant>_<id>).
            $param = ['id' => $p['id'], 'title' => get_string('param_' . ($p['string'] ?? $p['id']), $component),
                'unit' => (string)$p['unit'], 'step' => (float)$p['step']] + $limits[$p['id']];
            // A choice parameter is shown as buttons (titles: the module's choice_<id>_<value>), within its limits; a
            // local one is each person's own, never sent to the others in a live room.
            if (!empty($p['choices'])) {
                $param['choices'] = [];
                foreach ($p['choices'] as $value) {
                    if ($value >= $param['min'] && $value <= $param['max']) {
                        $param['choices'][] = ['value' => (float)$value,
                            'title' => get_string("choice_{$p['id']}_{$value}", $component)];
                    }
                }
            }
            // Rows: a long choice split into groups shown one under another, each headed by the module's
            // choicerow_<id>_<n> (values outside the limits dropped, empty rows left out).
            if (!empty($param['choices']) && !empty($p['rows'])) {
                $allowed = array_column($param['choices'], 'value');
                $param['rows'] = [];
                foreach (array_values($p['rows']) as $n => $values) {
                    $values = array_values(array_filter(array_map('floatval', $values), fn($v) => in_array($v, $allowed)));
                    if ($values) {
                        $param['rows'][] = ['title' => get_string("choicerow_{$p['id']}_{$n}", $component),
                            'values' => $values];
                    }
                }
            }
            // A value shown otherwise than it is kept (hundredths as units): times scale, with so many decimals.
            if (!empty($p['scale'])) {
                $param['scale'] = (float)$p['scale'];
                $param['decimals'] = (int)($p['decimals'] ?? 0);
            }
            // What its steps are called, where the number itself says nothing (a gear's steps): one for each, from its min on.
            if (!empty($p['names'])) {
                $param['names'] = array_values(array_map('strval', $p['names']));
            }
            // What a screen reader says for its steps, where the figure reads badly ("3 quarters" for 0.75).
            if (!empty($p['said'])) {
                $param['said'] = array_values(array_map('strval', $p['said']));
            }
            // The big step of Page up and down, where a tenth of the way means nothing (a quarter turn, ten pence).
            if (!empty($p['page'])) {
                $param['page'] = (float)$p['page'];
            }
            $param['local'] = !empty($p['local']);
            // A choice only a screen can show (the orrery's diagram view: a projection a headset cannot have) is greyed
            // out in a headset.
            if (!empty($p['screenonly'])) {
                $param['screenonly'] = true;
            }
            $param += self::looks($p, $component, "param_{$p['id']}");
            foreach ($param['choices'] ?? [] as $n => $choice) {
                $value = $choice['value'] == (int)$choice['value'] ? (int)$choice['value'] : $choice['value'];
                $look = ['icon' => $p['icons'][$value] ?? null];
                $param['choices'][$n] += self::looks($look, $component, "choice_{$p['id']}_{$value}");
            }
            // A choice that applies only while another parameter has one of some values is shown only then.
            if (!empty($param['choices']) && !empty($p['when']) && is_array($p['when'])) {
                $other = (string)array_key_first($p['when']);
                $param['when'] = ['id' => $other, 'values' => array_values(array_map('floatval', (array)$p['when'][$other]))];
            }
            // Where the panel shows it among the controls (the record keeps its own order): the module's order, else
            // its place in the record.
            $param['order'] = isset($p['order']) ? (int)$p['order'] : count($view['params'] ?? []);
            $view['params'][] = $param;
        }
        foreach ($module->outputs() as $o) {
            $output = ['id' => $o['id'], 'title' => get_string('output_' . ($o['string'] ?? $o['id']), $component),
                'unit' => (string)$o['unit']];
            // What its values are called, from 0 on, where the number itself says nothing (no and yes).
            if (!empty($o['names'])) {
                $output['names'] = array_values(array_map('strval', $o['names']));
            }
            if (!empty($o['optional'])) {
                // It has no value at times (a lens without an image): what is said then.
                $output['none'] = get_string('none');
            }
            if (!empty($o['group'])) {
                // The heading over it and those after it that have the same one.
                $output['group'] = (string)$o['group'];
            }
            // The words to say a part of a whole with ("1 sixth" for 0.167).
            if (!empty($o['words'])) {
                $output['words'] = $o['words'];
            }
            $view['outputs'][] = $output;
        }
        // Buttons a module may offer under its controls (the orrery's "Next lunar eclipse"): its actions(), each titled
        // by its action_<id> string and done by its sim.js act(); optional, so a module without them needs nothing.
        if (method_exists($module, 'actions')) {
            foreach ($module->actions() as $a) {
                // Where it shows: under the controls, or in the play row ('time': the orrery's "Now").
                $view['actions'][] = ['id' => (string)$a['id'], 'title' => get_string('action_' . $a['id'], $component),
                    'place' => ($a['place'] ?? '') === 'time' ? 'time' : 'sim'] + self::looks($a, $component, "action_{$a['id']}");
            }
        }
        return $view;
    }
}
