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

namespace mod_vrroom\local\character;

/**
 * A character brain: what a vrroomcharacter_<name> plugin gives mod_vrroom so that a room character can hold a free
 * conversation in place of its scripted dialogue (dev-docs mavr/moodle-vrroomcharacter_ai/DESIGN.md, "Contract").
 *
 * Each plugin implements it as \vrroomcharacter_<name>\brain. The plugin's settings for one character live on the
 * character in the scene JSON under a key named after the plugin (`ai` for vrroomcharacter_ai), so they travel with
 * the activity in backups and packages. A key whose plugin is not installed is kept and ignored, never an error: the
 * character then runs its scripted dialogue, which every character keeps as its fallback.
 *
 * mod_vrroom calls a brain only through \mod_vrroom\local\character\host, which catches anything a brain throws: a
 * failing brain leaves its character scripted, never breaks a room.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
abstract class brain {
    /** @var string Pattern of a plugin name of the type, which is also the character key the plugin owns. */
    public const NAME_PATTERN = '/^[a-z][a-z0-9_]*$/';

    /**
     * The plugin's name without the type prefix (`ai` for vrroomcharacter_ai): the key it owns on a character.
     *
     * @return string
     */
    final public function name(): string {
        $namespace = substr(static::class, 0, (int)strrpos(static::class, '\\'));
        return (string)preg_replace('/^vrroomcharacter_/', '', $namespace);
    }

    /**
     * The key this brain owns on a character in the scene JSON: the plugin's name.
     *
     * @return string
     */
    final public function key(): string {
        return $this->name();
    }

    /**
     * Check the brain's own settings on a character (the value under key()); called by the scene validator for every
     * character that carries the key, whether or not the brain is switched on.
     *
     * Persona and goal are mod_vrroom's character fields and are checked by mod_vrroom (text, at most
     * scene_validator::MAX_LINE_TEXT characters); a brain may add its own rules about them here (e.g. required when
     * its key says enabled).
     *
     * @param array $character the whole character as stored (id, name, persona, goal, dialogue, the brain's key ...)
     * @return string[] error messages, already in the user's language; empty when the settings are good
     */
    abstract public function validate(array $character): array;

    /**
     * The character's config for the viewer, put in the launch data, or null when the character stays scripted here
     * (its key says off, no AI provider, the user may not use it ...).
     *
     * It is sent to the browser, so it holds only what the student may see: never the persona or the goal (the
     * student would read the answer key) and never a key, a URL with a secret or a provider's settings. The host drops
     * a config that contains the character's persona or goal text and leaves the character scripted.
     *
     * @param \cm_info $cm the activity
     * @param array $character the whole character as stored
     * @param \stdClass|null $attempt the student's attempt (vrroom_attempts row), or null in a teacher's preview
     * @return array|null JSON-encodable config, given to the AMD module's createSource(config, context); null = scripted
     */
    abstract public function launch_config(\cm_info $cm, array $character, ?\stdClass $attempt): ?array;

    /**
     * The AMD module the viewer loads for a character with a launch config: it exports
     * createSource(config, context), which returns the free-talk dialogue source (DESIGN.md "Viewer": start(), say(text),
     * close(), each turn a Turn).
     *
     * @return string an AMD module name of the plugin, e.g. 'vrroomcharacter_ai/source'
     */
    abstract public function amd_module(): string;

    /**
     * Whether the character's scripted dialogue may reach the goal and effort endings itself now, though this brain runs
     * the character here: the brain could not talk with this student and the script stands in for it. The browser reports
     * a scripted ending, so the brain answers from what its own server side recorded or can check (a failed call, a limit
     * reached, a policy not accepted), never from anything the browser said.
     *
     * @param \cm_info $cm the activity
     * @param array $character the whole character as stored
     * @param \stdClass $attempt the student's attempt (vrroom_attempts row)
     * @return bool false = only the server records those endings (the default)
     */
    public function script_stands_in(\cm_info $cm, array $character, \stdClass $attempt): bool {
        return false;
    }

    /**
     * The fields of the brain's card in the room editor's character panel (DESIGN.md "Editor"), which mod_vrroom
     * draws and stores under key() on the character. Persona and goal are drawn by mod_vrroom itself whenever a brain
     * is enabled, so they are not listed here.
     *
     * Each field: ['name' => key inside the brain's object, 'type' => 'checkbox'|'number'|'text'|'textarea'|'select'|'goals'|
     * 'wants',
     * 'label' => text, 'help' => optional text, 'default' => value, and by type: 'min'/'max' (number),
     * 'maxlength' (text, textarea), 'options' => value => label (select), 'max' and 'maxlength' (goals: most goals of a
     * list, most characters of one; 'leads' and 'leadlength': most lines that lead to a goal, most characters
     * of one; without 'leads' the editor has no field for them),
     * 'maxlength' (wants)]. Labels and help are plain text in the user's language. Values are checked again by
     * validate() when the room is saved.
     *
     * The value of a field of type 'goals' is a list [['id' => string, 'text' => string, 'optional' => true (or missing),
     * 'opening' => id of the line a talk opens with (or missing), 'leads' => string[] (or missing)]]; the key is
     * missing while there is no list. The old goal text (the character's `goal`) is then no longer drawn on its own: it stands in
     * the first row of a missing list.
     *
     * The value of a field of type 'wants' is a list [['text' => what the person wants from a talk, 'opening' => as for a
     * goal (or missing)]]; the key is missing while there is none.
     *
     * A brain offers a type only when host::FIELD_TYPES has it. What it has no field for stays in the room, and
     * validate() is asked again without it before a room is refused.
     *
     * @return array[] the fields in display order; empty = no card (the default)
     */
    public function editor_fields(): array {
        return [];
    }

    /**
     * How this brain reads the lines of a room's script aloud, AI or not, or null when it does not (the default).
     *
     * The module exports createReader(config, {cmid, attemptid (0 in a preview)}) → an object of
     * - read(characterid, line id, manner) → Promise: a line of a dialogue; manner is '', 'slower' (the student asked for slower
     *   words) or the kind of a glitch (the line as it comes through wrong is read: scene_validator::GLITCHES)
     * - call(rule id, place among its actions, loudness 0..1) → Promise: what a rule's say action has somebody call out
     * - stop()
     * A Promise is over when the words are. The page names stored words only: the brain's service looks them up. One speaks at
     * a time, nobody while the room's sounds are muted (voices.js).
     *
     * @param \cm_info $cm the activity
     * @return array|null ['module' => AMD module of the sub-plugin, 'config' => array for the page]
     */
    public function reader(\cm_info $cm): ?array {
        return null;
    }

    /**
     * Links the brain adds to the activity's navigation (the "More" menu of an activity page), after Reports
     * (DESIGN vrroomcharacter_ai "Navigation nodes"): core runs no navigation hook on a module's pages, so a
     * sub-plugin can add one only through this. The brain checks capabilities and its own switches itself and returns
     * only what the current user may open.
     *
     * Each entry: ['key' => node key starting with the sub-plugin's component, 'text' => plain text,
     * 'url' => \moodle_url, 'icon' => \pix_icon or null].
     *
     * @param \cm_info $cm the activity
     * @return array[] the links; empty = none (the default)
     */
    public function navigation_nodes(\cm_info $cm): array {
        return [];
    }

    /**
     * A short message for the teachers on the activity page ("Two goals look hard to reach", with a link to the report),
     * shown above the room to users with mod/vrroom:viewreports only (host::activity_notices()), never to students.
     *
     * @param \cm_info $cm the activity
     * @return string HTML that is safe to print (a sentence and links; mod_vrroom puts the box round it); '' = none (the
     *     default)
     */
    public function activity_notice(\cm_info $cm): string {
        return '';
    }
}
