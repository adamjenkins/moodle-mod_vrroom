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

/**
 * Behat steps for mod_vrroom.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

// NOTE: no MOODLE_INTERNAL test here, this file may be required by behat before including /config.php.

require_once(__DIR__ . '/../../../../lib/behat/behat_base.php');

use Behat\Gherkin\Node\TableNode;
use Behat\Mink\Exception\ExpectationException;
use Moodle\BehatExtension\Exception\SkippedException;

/**
 * Steps that drive the VR room room through the test hooks the built-in viewer exposes, open the
 * activity form with a chosen template, and wait for the room editor.
 *
 * When a room has started, its root element carries data-vrroom-ready ("3d" or "list") and, in the
 * 3D view, a vrroomTest object with enterZone(name) and clickObject(name). The room editor's root
 * carries data-vrroom-editor-ready once its document has loaded.
 */
class behat_mod_vrroom extends behat_base {
    /**
     * Skip the scenario unless the built-in run mode is the only installed one that can host live rooms (what CI
     * installs). Another live-capable run mode (the companion) keeps live mode available whatever the built-in
     * run mode's own setting says.
     *
     * @Given /^the built-in run mode is the only one that can host live rooms$/
     */
    public function the_builtin_run_mode_is_the_only_live_one(): void {
        $others = [];
        foreach (\mod_vrroom\local\runtime\registry::get_all() as $name => $runtime) {
            if ($name !== 'builtin' && $runtime->capabilities()->maxusers >= 2) {
                $others[] = $name;
            }
        }
        if ($others) {
            throw new SkippedException('Another run mode can host live rooms here: ' . implode(', ', $others) . '.');
        }
    }

    /**
     * Give a VR room activity's first room a clock time and a rule that turns the weather when it comes
     * (DESIGN-weather-moods stage 4), saved through the room editor's own save as the admin, as a teacher's edit is.
     *
     * @Given /^the VR room "([^"]*)" turns the weather to "([a-z]+)" at the clock time "([a-z][a-z0-9_]*)" after (\d+) minutes?$/
     * @param string $name activity name
     * @param string $weather clear, rain, snow, autumn, winter, spring or summer
     * @param string $time the clock time's name (also the rule's id)
     * @param int $minutes when it comes, in minutes into the room
     */
    public function the_vrroom_turns_the_weather(string $name, string $weather, string $time, int $minutes): void {
        global $DB;
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        \core\session\manager::set_user(get_admin());
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $loaded = \mod_vrroom\local\editor\editor_manager::load($cm, $context, $vrroom);
        $document = json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
        $document['scenes'][0]['clock'] = ['times' => [$time => $minutes]];
        $document['graph']['rules'] = array_merge($document['graph']['rules'] ?? [], [[
            'id' => $time,
            'on' => ['on' => 'time_reached', 'time' => $time],
            'actions' => [['do' => 'weather', 'to' => $weather, 'fade' => 0]],
        ]]);
        \mod_vrroom\local\editor\editor_manager::save($cm, $context, $vrroom, json_encode($document));
    }

    /**
     * Give a VR room activity's first room a thing that can be carried, and no tasks or rules (so a task the teacher
     * adds is the first), saved through the room editor's own save as the admin, as a teacher's edit is.
     *
     * @Given /^the VR room "([^"]*)" has only a thing "([^"]*)" that can be carried$/
     * @param string $name activity name
     * @param string $thing the thing's name
     */
    public function the_vrroom_has_only_a_carryable(string $name, string $thing): void {
        global $DB;
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        \core\session\manager::set_user(get_admin());
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $loaded = \mod_vrroom\local\editor\editor_manager::load($cm, $context, $vrroom);
        $document = json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
        $document['scenes'][0]['interactables'] = [['id' => 'thing1', 'kind' => 'grabbable', 'name' => $thing,
            'position' => [0, 1.2, 2], 'shape' => 'box', 'size' => [0.45, 0.13, 0.13], 'physics' => ['mass' => 2]]];
        $document['graph']['objectives'] = [];
        $document['graph']['rules'] = [];
        \mod_vrroom\local\editor\editor_manager::save($cm, $context, $vrroom, json_encode($document));
    }

    /**
     * Give a VR room activity's first room a stick that is always in the hand, a ball to strike with it, which goes, and a canvas,
     * and no tasks or rules, saved through the room editor's own save as the admin, as a teacher's edit is.
     *
     * @Given /^the VR room "([^"]*)" has only the tool "([^"]*)", "([^"]*)" to strike and the canvas "([^"]*)"$/
     * @param string $name activity name
     * @param string $tool the tool's name
     * @param string $thing the name of what is struck
     * @param string $canvas the canvas's name
     */
    public function the_vrroom_has_only_a_tool_and_a_canvas(string $name, string $tool, string $thing, string $canvas): void {
        global $DB;
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        \core\session\manager::set_user(get_admin());
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $loaded = \mod_vrroom\local\editor\editor_manager::load($cm, $context, $vrroom);
        $document = json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
        $box = ['kind' => 'grabbable', 'shape' => 'box', 'size' => [0.2, 0.2, 0.2], 'rotation' => [0, 0, 0]];
        $document['scenes'][0]['interactables'] = [
            ['id' => 'stick', 'name' => $tool, 'position' => [1, 1, 0], 'tool' => ['does' => 'strike', 'stays' => true]] + $box,
            ['id' => 'ball', 'name' => $thing, 'position' => [0, 1, 0], 'struck' => ['gone' => true]] + $box,
            ['id' => 'easel', 'kind' => 'canvas', 'name' => $canvas, 'position' => [-1, 0, 0], 'rotation' => [0, 0, 0],
                'width' => 0.9, 'height' => 0.6],
        ];
        $document['graph']['objectives'] = [];
        $document['graph']['rules'] = [];
        \mod_vrroom\local\editor\editor_manager::save($cm, $context, $vrroom, json_encode($document));
    }

    /**
     * Give a VR room activity a first room with nothing in it but a door right ahead of the start point, and a second room
     * behind the door, saved through the room editor's own save as the admin, as a teacher's edit is.
     *
     * @Given /^the VR room "([^"]*)" has only a door to a second room "([^"]*)" (with|without) a way back$/
     * @param string $name activity name
     * @param string $second the second room's name
     * @param string $back with or without
     */
    public function the_vrroom_has_only_a_door(string $name, string $second, string $back): void {
        global $DB;
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        \core\session\manager::set_user(get_admin());
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $loaded = \mod_vrroom\local\editor\editor_manager::load($cm, $context, $vrroom);
        $document = json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
        $first = $document['scenes'][0];
        foreach (['zones', 'props', 'interactables'] as $key) {
            $first[$key] = [];
        }
        $first['name'] = 'The hall';
        $first['spawn'] = [['id' => 'hall-start', 'position' => [0, 0, 2], 'yaw' => 0]];
        $next = $first;
        $next['id'] = 'second-room';
        $next['name'] = $second;
        $next['spawn'] = [['id' => 'second-start', 'position' => [0, 0, 2], 'yaw' => 0]];
        $door = fn(string $id, string $scene, string $spawn): array => ['id' => $id, 'kind' => 'portal', 'name' => 'Door',
            'position' => [0, 0, 0.5], 'rotation' => [0, 0, 0], 'width' => 1.4, 'height' => 2.4,
            'target' => ['scene' => $scene, 'spawn' => $spawn]];
        $first['interactables'] = [$door('door-on', 'second-room', 'second-start')];
        if ($back === 'with') {
            $next['interactables'] = [$door('door-back', $first['id'], 'hall-start')];
        }
        $document['scenes'] = [$first, $next];
        $document['graph']['objectives'] = [];
        $document['graph']['rules'] = [];
        \mod_vrroom\local\editor\editor_manager::save($cm, $context, $vrroom, json_encode($document));
    }

    /**
     * Give a VR room activity one room with a model that can go along a line, a door to a second room and somebody who can guide,
     * and nothing else, saved through the room editor's own save as the admin, as a teacher's edit is.
     *
     * @Given /^the VR room "([^"]*)" has only the model "([^"]*)" called "([^"]*)", a door and a guide "([^"]*)"$/
     * @param string $name activity name
     * @param string $file the model's file, already in the activity (the step before)
     * @param string $model what the model is called
     * @param string $guide the guide's name
     */
    public function the_vrroom_has_a_model_a_door_and_a_guide(string $name, string $file, string $model, string $guide): void {
        global $DB;
        $this->the_vrroom_has_only_a_door($name, 'Garden', 'without');
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        $stored = $DB->get_record('files', ['contextid' => $context->id, 'component' => 'mod_vrroom',
            'filearea' => \mod_vrroom\local\editor\editor_manager::ASSET_AREA, 'filename' => $file], '*', MUST_EXIST);
        $loaded = \mod_vrroom\local\editor\editor_manager::load($cm, $context, $vrroom);
        $document = json_decode($loaded['documentjson'], true, 512, JSON_THROW_ON_ERROR);
        $document['scenes'][0]['interactables'][] = ['id' => 'model1', 'kind' => 'model', 'name' => $model, 'position' => [3, 0, 0],
            'file' => ['area' => 'assets', 'itemid' => (int)$stored->itemid, 'filepath' => '/', 'filename' => $file]];
        $document['scenes'][0]['characters'] = [['id' => 'guide1', 'name' => $guide, 'guide' => true,
            'place' => ['position' => [-2, 0, 0], 'yaw' => 0],
            'dialogue' => ['start' => 'hello', 'lines' => ['hello' => ['text' => 'Hello.', 'replies' => [
                ['text' => 'Hello.', 'end' => 'Met']]]]]]];
        \mod_vrroom\local\editor\editor_manager::save($cm, $context, $vrroom, json_encode($document));
    }

    /**
     * Pick a colour: the browser's own picker is not part of the page, so the field gets what the picker sends when it closes.
     *
     * @When /^I pick the colour "(#[0-9a-f]{6})" in the VR room editor field "([^"]*)"$/
     * @param string $colour like #d8c27a
     * @param string $label the field's label
     */
    public function i_pick_the_colour(string $colour, string $label): void {
        $field = $this->find_field($label);
        $this->execute_js_on_node($field, '{{ELEMENT}}.value = ' . json_encode($colour) . ';'
            . "['input', 'change'].forEach((type) => {{ELEMENT}}.dispatchEvent(new Event(type, {bubbles: true})));");
    }

    /** @var string CSS selector of a started room. */
    private const READY_SELECTOR = '[data-region="vrroom-root"][data-vrroom-ready]';

    /** @var string CSS selector of a loaded room editor. */
    private const EDITOR_READY_SELECTOR = '[data-region="vrroom-editor"][data-vrroom-editor-ready]';

    /**
     * Resolve VR room page types for "I am on the ... page".
     *
     * Recognised page types: "Report", "Room editor" and "Room composer" (a new room; identifier: the activity name).
     *
     * @param string $type page type
     * @param string $identifier activity name
     * @return moodle_url
     */
    protected function resolve_page_instance_url(string $type, string $identifier): moodle_url {
        switch (strtolower($type)) {
            case 'report':
                $cm = $this->get_cm_by_activity_name('vrroom', $identifier);
                return new moodle_url('/mod/vrroom/report.php', ['id' => $cm->id]);
            case 'room editor':
                $cm = $this->get_cm_by_activity_name('vrroom', $identifier);
                return new moodle_url('/mod/vrroom/edit.php', ['id' => $cm->id]);
            case 'room composer':
                $cm = $this->get_cm_by_activity_name('vrroom', $identifier);
                return new moodle_url('/mod/vrroom/compose.php', ['id' => $cm->id, 'new' => 1]);
            default:
                throw new Exception('Unrecognised mod_vrroom page type "' . $type . '."');
        }
    }

    /**
     * Open the form that adds a VR room activity built by one template, as its activity chooser
     * entry does.
     *
     * @Given I add a VR room activity using the :template template to course :coursefullname section :sectionnum
     * @param string $template template short name, e.g. gallery or escape
     * @param string $coursefullname course full name
     * @param string $sectionnum section number
     */
    public function i_add_a_vrroom_activity_using_the_template(
        string $template,
        string $coursefullname,
        string $sectionnum
    ): void {
        $courseid = $this->get_course_id($coursefullname);
        if (!$courseid) {
            throw new ExpectationException('There is no course "' . $coursefullname . '".', $this->getSession());
        }
        $addurl = new moodle_url('/course/modedit.php', [
            'add' => 'vrroom',
            'course' => $courseid,
            'section' => intval($sectionnum),
            'template' => $template,
        ]);
        $this->execute('behat_general::i_visit', [$addurl]);
    }

    // phpcs:disable moodle.Files.LineLength.TooLong -- a Behat step definition cannot be wrapped.

    /**
     * Add a VR room activity built by one template, fill the form and save it.
     *
     * @Given I add a VR room activity using the :template template to course :coursefullname section :sectionnum and I fill the form with:
     * @param string $template template short name
     * @param string $coursefullname course full name
     * @param string $sectionnum section number
     * @param TableNode $data the form fields and values
     */
    public function i_add_a_vrroom_activity_using_the_template_and_fill_the_form(
        string $template,
        string $coursefullname,
        string $sectionnum,
        TableNode $data
    ): void {
        $this->i_add_a_vrroom_activity_using_the_template($template, $coursefullname, $sectionnum);
        $this->execute('behat_general::wait_until_the_page_is_ready');
        $this->execute('behat_forms::i_set_the_following_fields_to_these_values', $data);
        $this->execute('behat_forms::press_button', get_string('savechangesandreturntocourse'));
    }

    // phpcs:enable

    /**
     * Wait until the VR room room editor has loaded its document.
     *
     * @Given /^the VR room room editor is ready$/
     */
    public function the_vrroom_room_editor_is_ready(): void {
        $this->ensure_element_exists(self::EDITOR_READY_SELECTOR, 'css_element');
    }

    /**
     * Wait until the VR room room (3D or list view) has started.
     *
     * @Given /^the VR room room is ready$/
     */
    public function the_vrroom_room_is_ready(): void {
        $this->ensure_element_exists(self::READY_SELECTOR, 'css_element');
    }

    /**
     * Move the player into a zone of the 3D room, by zone name.
     *
     * @When /^I enter the VR room zone "(?P<name_string>(?:[^"]|\\")*)"$/
     * @param string $name zone name
     */
    public function i_enter_the_vrroom_zone(string $name): void {
        $this->call_test_hook('enterZone', $name);
    }

    /**
     * Click an object of the 3D room, by name.
     *
     * @When /^I click the VR room object "(?P<name_string>(?:[^"]|\\")*)"$/
     * @param string $name interactable name
     */
    public function i_click_the_vrroom_object(string $name): void {
        $this->call_test_hook('clickObject', $name);
    }

    /**
     * Start walking straight ahead in the 3D room, as with the W key held down.
     *
     * @When /^I start walking forward in the VR room$/
     */
    public function i_start_walking_forward(): void {
        $this->the_vrroom_room_is_ready();
        $selector = json_encode(self::READY_SELECTOR . ' canvas');
        $this->execute_script("(function() {
            var canvas = document.querySelector({$selector});
            canvas.focus();
            canvas.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyW', key: 'w', bubbles: true, cancelable: true}));
        })()");
    }

    /**
     * Check which room of the activity the 3D view shows, waiting for a change of room under way.
     *
     * @Then /^I should be in the (first|second) room of the VR room$/
     * @param string $which first or second
     */
    public function i_should_be_in_the_room(string $which): void {
        $this->the_vrroom_room_is_ready();
        $selector = json_encode(self::READY_SELECTOR);
        $this->spin(function () use ($selector, $which): bool {
            $script = "document.querySelector({$selector}).vrroomTest.currentScene()";
            if (($this->evaluate_script($script) === 'second-room') === ($which === 'second')) {
                return true;
            }
            throw new ExpectationException("The {$which} room is not the one shown.", $this->getSession());
        }, [], self::get_extended_timeout());
    }

    /**
     * Call one of the 3D room's test hooks and fail when it reports false.
     *
     * @param string $method enterZone or clickObject
     * @param string $name zone or object name
     * @return void
     */
    private function call_test_hook(string $method, string $name): void {
        $this->the_vrroom_room_is_ready();
        $selector = json_encode(self::READY_SELECTOR);
        $arg = json_encode($name);
        $script = "(function() {
            var root = document.querySelector({$selector});
            if (!root || !root.vrroomTest || typeof root.vrroomTest.{$method} !== 'function') {
                return 'nohook';
            }
            return root.vrroomTest.{$method}({$arg}) ? 'ok' : 'notfound';
        })()";
        $result = $this->evaluate_script($script);
        if ($result === 'nohook') {
            throw new ExpectationException('The VR room 3D room has no test hooks (is it the 3D view?).', $this->getSession());
        }
        if ($result !== 'ok') {
            throw new ExpectationException('"' . $name . '" was not found in the VR room room.', $this->getSession());
        }
        $this->wait_for_pending_js();
    }

    /**
     * Hold a live room's Join button in the browser, let the room list load again (the poll a waiting student's page
     * makes every few seconds, asked for at once as when the page is shown again), then click the button held: it
     * must still be in the page. A list that draws its rows again on every load leaves it detached, and a person's
     * click on it then is lost. The button is held in the browser because Mink finds an element again by its XPath
     * at every action, which would click the new button.
     *
     * @When /^I click Join on live room "(?P<room_number>\d+)" after the room list loads again$/
     * @param int $room The room number.
     * @return void
     */
    public function i_click_join_on_live_room_after_the_room_list_loads_again(int $room): void {
        $selector = json_encode("[data-region='vrroom-live-room'][data-room='{$room}'] [data-action='vrroom-live-joinroom']");
        $this->wait_for_pending_js();
        $found = $this->evaluate_script("(function() {
            window.vrroomHeldJoin = document.querySelector({$selector});
            return !!window.vrroomHeldJoin;
        })()");
        if (!$found) {
            throw new ExpectationException("Live room {$room} has no Join button.", $this->getSession());
        }
        $this->execute_script("document.dispatchEvent(new Event('visibilitychange'));");
        $this->wait_for_pending_js();
        $clicked = $this->evaluate_script("(function() {
            var button = window.vrroomHeldJoin;
            delete window.vrroomHeldJoin;
            if (!button || !button.isConnected) {
                return false;
            }
            button.click();
            return true;
        })()");
        if (!$clicked) {
            throw new ExpectationException("The Join button of live room {$room} was replaced when the room list loaded again: "
                . 'a click on it then is lost.', $this->getSession());
        }
        $this->wait_for_pending_js();
    }

    /**
     * Put a .glb model in a VR room activity's own files (its assets area, where the room editor's uploads go), made
     * from the triangles of one of the room composer's walk fixtures (tests/fixtures/composer/<fixture>.json), written
     * as a GLB the way the composer writes walk.glb.
     *
     * @Given /^the VR room "([^"]*)" has the uploaded model "([^"]*)" made from the composer fixture "([a-z0-9-]+)"$/
     * @param string $name activity name
     * @param string $filename the model's file name (ending .glb)
     * @param string $fixture the fixture's name, without .json
     */
    public function the_vrroom_has_the_uploaded_model(string $name, string $filename, string $fixture): void {
        global $CFG;
        $cm = $this->get_cm_by_activity_name('vrroom', $name);
        $context = \context_module::instance($cm->id);
        $path = $CFG->dirroot . '/mod/vrroom/tests/fixtures/composer/' . $fixture . '.json';
        $data = json_decode((string)file_get_contents($path), true, 512, JSON_THROW_ON_ERROR);
        $positions = array_map('floatval', $data['positions']);
        $glb = \mod_vrroom\local\composer\composer_walk::glb([
            'positions' => $positions,
            'indices' => range(0, intdiv(count($positions), 3) - 1),
        ]);
        get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => \mod_vrroom\local\editor\editor_manager::ASSET_AREA,
            'itemid' => \mod_vrroom\local\editor\editor_manager::next_asset_itemid($context),
            'filepath' => '/',
            'filename' => $filename,
        ], $glb);
    }
}
