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

namespace mod_vrroom\local\scene;

/**
 * A cut scene check's message (cutscene_script, a data path such as "dirs.post_to_desk.from names no mark ...") in the
 * teacher's words: the part named as the editor shows it (the walk "post to desk", move 2 (Station officer), the place
 * "desk"), the value it names and why that is refused. The path itself stays in the debugging details.
 *
 * Which check spoke is found by making that check's own message again from the path and comparing (the same lang
 * strings, so it holds in any language); a message no rule knows is said as "... cannot be stored as it is".
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class cutscene_words {
    /** @var string The start of a script's data path: a way, a mark, a move, a cue or a shot (then its keys). */
    private const PATH = '/^((?:dirs\.[a-z0-9_]+|marks\.[a-z0-9_]+|moves\[\d+\]|cues\[\d+\]|shots\[\d+\])(?:\.[a-z]+|\[\d+\])*)/';

    /**
     * A cut scene's refusal in words.
     *
     * @param array $scene The room (its people, for their names).
     * @param array $entry The cut scene {id, title, script}.
     * @param string $problem What the check said after "cutscenes[i].", such as "script.dirs.x.from names no mark ...".
     * @return string Plain text, without the data path.
     */
    public static function of(array $scene, array $entry, string $problem): string {
        $script = is_array($entry['script'] ?? null) ? $entry['script'] : [];
        if (!str_starts_with($problem, 'script.')) {
            // The entry's own keys (its title or id), not its script.
            $part = str_starts_with($problem, 'title') ? get_string('cutword_title', 'mod_vrroom')
                : get_string('cutword_script', 'mod_vrroom');
            return get_string('cutword_unclear', 'mod_vrroom', $part);
        }
        $said = substr($problem, strlen('script.'));
        if (!preg_match(self::PATH, $said, $m)) {
            return get_string('cutword_unclear', 'mod_vrroom', get_string('cutword_script', 'mod_vrroom'));
        }
        $path = $m[1];
        $words = self::named($scene, $script, $path, $said);
        return $words ?? get_string('cutword_unclear', 'mod_vrroom', self::part($scene, $script, $path));
    }

    /**
     * A refusal of a name the scene lacks (a way's end, a beside, a facing, a target, a place, a thing, a person): the
     * part, the value and why; null when the message is no such refusal.
     *
     * @param array $scene The room.
     * @param array $script The cut scene's script.
     * @param string $path The data path the message starts with.
     * @param string $said The whole message.
     * @return string|null
     */
    private static function named(array $scene, array $script, string $path, string $said): ?string {
        $is = fn(string $key, $a) => $said === get_string($key, 'mod_vrroom', $a);
        $value = fn(...$keys) => self::value($script, $keys);
        $say = function (string $how, string $why, $named) use ($scene, $script, $path): string {
            $text = get_string($how, 'mod_vrroom', (object)['part' => self::part($scene, $script, $path),
                'value' => self::shown($named)]);
            return get_string($why, 'mod_vrroom', $text);
        };
        if (preg_match('/^dirs\.([a-z0-9_]+)\.(from|to)$/', $path, $d)) {
            if ($is('cutcheck_names_mark_person_scene', (object)['where' => "dirs.{$d[1]}", 'end' => $d[2]])) {
                $how = $d[2] === 'from' ? 'cutword_startsat' : 'cutword_endsat';
                return $say($how, 'cutword_notpoint', $value('dirs', $d[1], $d[2]));
            }
        } else if (preg_match('/^moves\[(\d+)\]\.path\[(\d+)\]\.(beside|stumble)$/', $path, $p)) {
            $where = "moves[{$p[1]}].path[{$p[2]}]";
            $named = $value('moves', (int)$p[1], 'path', (int)$p[2], $p[3]);
            if ($p[3] === 'beside' && $is('cutcheck_beside_names_mark_person', $where)) {
                return $say('cutword_besideat', 'cutword_notpoint', $named);
            }
            if ($p[3] === 'stumble' && $is('cutcheck_stumble_names_mark', $where)) {
                return $say('cutword_stumblesat', 'cutword_notplace', $named);
            }
        } else if (preg_match('/^moves\[(\d+)\]\.path\[(\d+)\]$/', $path, $p)) {
            $named = $value('moves', (int)$p[1], 'path', (int)$p[2]);
            if ($is('cutcheck_names_mark', (object)['where' => $path, 'mark' => (string)self::shown($named)])) {
                return $say('cutword_goesto', 'cutword_notplace', $named);
            }
        } else if (preg_match('/^moves\[(\d+)\]\.face\.towards$/', $path, $p)) {
            if ($is('cutcheck_face_towards_names_mark', "moves[{$p[1]}]")) {
                return $say('cutword_faces', 'cutword_notpoint', $value('moves', (int)$p[1], 'face', 'towards'));
            }
        } else if (preg_match('/^cues\[(\d+)\]\.target$/', $path, $p)) {
            $named = $value('cues', (int)$p[1], 'target');
            if ($is('cutcheck_target_names_mark_person', "cues[{$p[1]}]")) {
                return $say('cutword_aimedat', 'cutword_notpoint', $named);
            }
            if ($is('cutcheck_target_person_scene', "cues[{$p[1]}]")) {
                return $say('cutword_aimedat', 'cutword_notperson', $named);
            }
        } else if (preg_match('/^marks\.([a-z0-9_]+)\.object$/', $path, $p)) {
            if ($is('cutcheck_object_names_object_scene', "marks.{$p[1]}")) {
                return $say('cutword_atthing', 'cutword_notthing', $value('marks', $p[1], 'object'));
            }
        } else if (preg_match('/^(moves|cues)\[(\d+)\]\.who$/', $path, $p)) {
            if ($is('cutcheck_who_person_scene', "{$p[1]}[{$p[2]}]")) {
                return $say('cutword_isfor', 'cutword_notperson', $value($p[1], (int)$p[2], 'who'));
            }
        }
        return null;
    }

    /**
     * The part of the script a path is in, as the editor names it.
     *
     * @param array $scene The room.
     * @param array $script The script.
     * @param string $path The data path.
     * @return string
     */
    private static function part(array $scene, array $script, string $path): string {
        if (preg_match('/^dirs\.([a-z0-9_]+)/', $path, $p)) {
            return get_string('cutword_walk', 'mod_vrroom', str_replace('_', ' ', $p[1]));
        }
        if (preg_match('/^marks\.([a-z0-9_]+)/', $path, $p)) {
            return get_string('cutword_place', 'mod_vrroom', str_replace('_', ' ', $p[1]));
        }
        if (preg_match('/^(moves|cues)\[(\d+)\]/', $path, $p)) {
            $who = self::value($script, [$p[1], (int)$p[2], 'who']);
            $n = (int)$p[2] + 1;
            $kind = $p[1] === 'moves' ? 'cutword_move' : 'cutword_cue';
            return is_string($who) ? get_string($kind . 'who', 'mod_vrroom', (object)['n' => $n,
                'who' => self::person($scene, $who)]) : get_string($kind, 'mod_vrroom', $n);
        }
        if (preg_match('/^shots\[(\d+)\]/', $path, $p)) {
            return get_string('cutword_shot', 'mod_vrroom', (int)$p[1] + 1);
        }
        return get_string('cutword_script', 'mod_vrroom');
    }

    /**
     * A figure in words: the student, the guards, or a person of the room by name (else as named in the script).
     *
     * @param array $scene The room.
     * @param string $who The figure.
     * @return string
     */
    private static function person(array $scene, string $who): string {
        if ($who === 'visitor') {
            return get_string('cutword_student', 'mod_vrroom');
        }
        if ($who === 'guards') {
            return get_string('cutword_guards', 'mod_vrroom');
        }
        foreach (is_array($scene['characters'] ?? null) ? $scene['characters'] : [] as $character) {
            $name = is_array($character) && ($character['id'] ?? null) === $who ? ($character['name'] ?? null) : null;
            if (is_string($name) && trim($name) !== '') {
                return $name;
            }
        }
        return $who;
    }

    /**
     * A value of the script by its keys, or null.
     *
     * @param array $script The script.
     * @param array $keys The keys, in order.
     * @return mixed
     */
    private static function value(array $script, array $keys) {
        $at = $script;
        foreach ($keys as $key) {
            if (!is_array($at) || !array_key_exists($key, $at)) {
                return null;
            }
            $at = $at[$key];
        }
        return $at;
    }

    /**
     * A named value as text (a name as written; anything else as JSON, short).
     *
     * @param mixed $named The value.
     * @return string
     */
    private static function shown($named): string {
        $text = is_string($named) ? $named : (string)json_encode($named);
        return \core_text::substr($text, 0, 60);
    }
}
