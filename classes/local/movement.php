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
 * How visitors may move in an activity's rooms: the activity's "Visitors may fly" setting (allowfly) and the graph's
 * own limit ("movement": walk, fly or noclip), as view.php and the viewer (runtime/builtin viewer.js movementLimit())
 * read them. Running is always allowed; it is the visitor's own choice (the user preference mod_vrroom_movement).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class movement {
    /** @var string[] The graph's movement limits, least first. */
    public const STATES = ['walk', 'fly', 'noclip'];

    /**
     * The most an activity allows: 'walk' with flying off, else the graph's own limit, else 'noclip' (flying through
     * walls).
     *
     * @param \stdClass $vrroom The vrroom row (allowfly, graphjson).
     * @return string 'walk', 'fly' or 'noclip'
     */
    public static function most(\stdClass $vrroom): string {
        if (empty($vrroom->allowfly ?? 1)) {
            return 'walk';
        }
        $graph = json_decode((string)($vrroom->graphjson ?? ''), true);
        $limit = is_array($graph) ? ($graph['movement'] ?? null) : null;
        return in_array($limit, self::STATES, true) ? $limit : 'noclip';
    }

    /**
     * What in an activity's graph a visitor flying through walls could get round: a time limit, and an exit (a
     * "finish" action, as an escape room's door has). The settings form names them beside "Visitors may fly".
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
     * Whether a decoded graph holds an action {"do": "finish"} anywhere.
     *
     * @param array $node Part of the graph.
     * @return bool
     */
    private static function has_finish(array $node): bool {
        if (($node['do'] ?? null) === 'finish') {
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
