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

namespace mod_vrroom\local;

/**
 * How visitors may move in an activity's rooms: the activity's settings Running (allowrun), Flying (allowfly: walls,
 * floors and ceilings stop the flier) and Flying through walls (allownoclip), capped by the graph's own limit
 * ("movement": walk, fly or noclip), as view.php, config_builder and the viewer (runtime/builtin viewer.js
 * movementAllowed()) read them. Walking is always allowed: a visitor needs one way to move. Which allowed mode a visitor
 * uses is their own choice (the user preference mod_vrroom_movement).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class movement {
    /** @var string[] The graph's movement limits, least first. */
    public const STATES = ['walk', 'fly', 'noclip'];

    /** @var string[] The ways to move, in the order the Walk / Run / Fly button goes round them. */
    public const MODES = ['walk', 'run', 'fly', 'noclip'];

    /**
     * The ways an activity lets visitors move, in MODES order: always 'walk'; 'run' with Running on; 'fly' with Flying on
     * and a graph limit of fly or noclip (or none); 'noclip' with Flying through walls on and a graph limit of noclip (or
     * none). A row from before allownoclip flies through walls as it flew.
     *
     * @param \stdClass $vrroom The vrroom row (allowrun, allowfly, allownoclip, graphjson).
     * @return string[] Some of 'walk', 'run', 'fly', 'noclip'
     */
    public static function allowed(\stdClass $vrroom): array {
        $graph = json_decode((string)($vrroom->graphjson ?? ''), true);
        $limit = is_array($graph) ? ($graph['movement'] ?? null) : null;
        $cap = in_array($limit, self::STATES, true) ? array_search($limit, self::STATES, true) : 2;
        $modes = ['walk'];
        if (!empty($vrroom->allowrun ?? 1)) {
            $modes[] = 'run';
        }
        if (!empty($vrroom->allowfly ?? 1) && $cap >= 1) {
            $modes[] = 'fly';
        }
        if (!empty($vrroom->allownoclip ?? ($vrroom->allowfly ?? 1)) && $cap >= 2) {
            $modes[] = 'noclip';
        }
        return $modes;
    }

    /**
     * The moving settings of a restored activity, cleaned to 0 or 1; a backup made before a setting existed keeps how
     * its activity moved: without allowfly an escape room walked only (unless its graph let it fly) and every other room
     * flew through walls; without allownoclip both flights follow allowfly; without allowrun or allowpoke they are on; without
     * the person menu's settings, teachers do not mute teachers and one-to-one talks are on.
     *
     * @param \stdClass $data The restored vrroom row (allowfly, allowrun, allownoclip, allowpoke, template, graphjson).
     * @return void
     */
    public static function clean_restored(\stdClass $data): void {
        if (isset($data->allowfly)) {
            $data->allowfly = (int)!empty($data->allowfly);
        } else {
            $graph = json_decode((string)($data->graphjson ?? ''), true);
            $graphflies = is_array($graph) && in_array($graph['movement'] ?? null, ['fly', 'noclip'], true);
            $data->allowfly = (int)(($data->template ?? '') !== 'escape' || $graphflies);
        }
        $data->allowrun = (int)!empty($data->allowrun ?? 1);
        $data->allownoclip = (int)!empty($data->allownoclip ?? $data->allowfly);
        $data->allowpoke = (int)!empty($data->allowpoke ?? 1);
        // The person menu's settings (0.2.6): teachers muting teachers off, one-to-one talks on.
        $data->teachermute = (int)!empty($data->teachermute ?? 0);
        $data->onetoone = (int)!empty($data->onetoone ?? 1);
    }

    /**
     * What in an activity's graph a visitor flying through walls could get round: a time limit, and an exit (a
     * "finish" action, as an escape room's door has). The settings form names them beside "Flying through walls", which
     * is off by default when there are any.
     *
     * @param string|null $graphjson The activity's graph.
     * @param string $template The activity's template (an escape room always has an exit).
     * @return string[] 'timelimit' and/or 'exit'
     */
    public static function graph_reasons(?string $graphjson, string $template = ''): array {
        $graph = json_decode((string)$graphjson, true);
        $reasons = [];
        if (is_array($graph) && is_int($graph['timelimit'] ?? null) && $graph['timelimit'] > 0) {
            $reasons[] = 'timelimit';
        }
        if ($template === 'escape' || (is_array($graph) && self::has_finish($graph))) {
            $reasons[] = 'exit';
        }
        return $reasons;
    }

    /**
     * Whether a decoded graph holds an action {"do": "finish"} or {"do": "end_attempt"} (an exit) anywhere.
     *
     * @param array $node Part of the graph.
     * @return bool
     */
    private static function has_finish(array $node): bool {
        if (in_array($node['do'] ?? null, ['finish', 'end_attempt'], true)) {
            return true;
        }
        foreach ($node as $value) {
            if (is_array($value) && self::has_finish($value)) {
                return true;
            }
        }
        return false;
    }
}
