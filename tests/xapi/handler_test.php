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

namespace mod_vrroom\xapi;

use core_xapi\local\state;
use core_xapi\local\statement;
use core_xapi\local\statement\item_activity;
use core_xapi\local\statement\item_agent;
use core_xapi\xapi_exception;
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\launch\config_builder;
use mod_vrroom\local\xapi\iri;

/**
 * Trust tests of the VR room xAPI handler (DESIGN §7).
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(handler::class)]
final class handler_test extends \advanced_testcase {
    /** @var int|null Attempt that inject_rows() adds rows to, null when it should do nothing. */
    private static ?int $injectattempt = null;

    /** @var int Number of rows inject_rows() adds, once. */
    private static int $injectcount = 0;

    /**
     * Create a course, a two-station gallery and an enrolled student.
     *
     * @param array $record extra module fields
     * @return \stdClass course, vrroom, cm, context, student, sceneid, zones (name => id), objects (name => hotspot id)
     */
    private function setup_activity(array $record = []): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $generator = $this->getDataGenerator();
        $course = $generator->create_course(['summary' => '']);
        $module = $generator->create_module('vrroom', $record + [
            'course' => $course->id,
            'stations' => [
                ['title' => 'Vase', 'text' => '<p>Vase</p>', 'questionbankentryid' => 0, 'required' => 1, 'points' => 1,
                    'mediatype' => 'none'],
                ['title' => 'Portrait', 'text' => '<p>Portrait</p>', 'questionbankentryid' => 0, 'required' => 1,
                    'points' => 1, 'mediatype' => 'none'],
            ],
        ]);
        $vrroom = $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST);
        $cm = get_fast_modinfo($course)->get_cm($module->cmid);
        $student = $generator->create_and_enrol($course, 'student');

        $scene = instance_manager::get_scenes((int)$vrroom->id)[0];
        $zones = [];
        foreach ($scene['zones'] as $zone) {
            $zones[$zone['name']] = $zone['id'];
        }
        $objects = [];
        foreach ($scene['interactables'] as $item) {
            if ($item['kind'] === 'hotspot') {
                $objects[$item['name']] = $item['id'];
            }
        }
        return (object) [
            'course' => $course,
            'vrroom' => $vrroom,
            'cm' => $cm,
            'context' => \context_module::instance($cm->id),
            'student' => $student,
            'sceneid' => $scene['id'],
            'zones' => $zones,
            'objects' => $objects,
        ];
    }

    /**
     * Build a client statement.
     *
     * @param \stdClass $user actor
     * @param string $verb short verb
     * @param string $objectiri object IRI
     * @param int|string|null $attemptid attempt id extension (null = absent)
     * @param string|null $statementid statement id extension (null = fresh uuid)
     * @param string|null $piece the piece extension of a took or carried statement (null = absent)
     * @return statement
     */
    private function statement(
        \stdClass $user,
        string $verb,
        string $objectiri,
        $attemptid,
        ?string $statementid = null,
        ?string $piece = null
    ): statement {
        global $CFG;
        $extensions = [
            iri::EXT_STATEMENT => $statementid ?? \core\uuid::generate(),
            iri::EXT_VOCAB => iri::VOCAB,
            iri::EXT_CHANNEL => 'builtin-3d',
        ];
        if ($piece !== null) {
            $extensions[iri::EXT_PIECE] = $piece;
        }
        if ($attemptid !== null) {
            $extensions[iri::EXT_ATTEMPT] = $attemptid;
        }
        return statement::create_from_data((object) [
            'actor' => (object) [
                'objectType' => 'Agent',
                'account' => (object) ['homePage' => $CFG->wwwroot, 'name' => (string)$user->id],
            ],
            'verb' => (object) ['id' => iri::verb_iri($verb), 'display' => (object) ['en' => $verb]],
            'object' => (object) ['objectType' => 'Activity', 'id' => $objectiri],
            'context' => (object) ['extensions' => (object)$extensions],
            'timestamp' => date('c'),
        ]);
    }

    /**
     * Zone IRI helper.
     *
     * @param \stdClass $fx fixture
     * @param string $name zone name
     * @return string
     */
    private function zone_iri(\stdClass $fx, string $name): string {
        return iri::for_object((int)$fx->cm->id, 'zone', $fx->sceneid, $fx->zones[$name]);
    }

    /**
     * Number of client rows of an attempt.
     *
     * @param int $attemptid
     * @return int
     */
    private function client_rows(int $attemptid): int {
        global $DB;
        return $DB->count_records('vrroom_events', ['attemptid' => $attemptid, 'clientasserted' => 1]);
    }

    /**
     * A valid statement is stored, labelled client-asserted, logged, and replayed.
     *
     * @return void
     */
    public function test_valid_statement_is_stored_and_replayed(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);

        $sid = \core\uuid::generate();
        $sink = $this->redirectEvents();
        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id, $sid),
        ]);
        $events = $sink->get_events();
        $sink->close();

        $this->assertSame([0 => true], $result);
        $row = $DB->get_record('vrroom_events', ['statementid' => strtolower($sid)], '*', MUST_EXIST);
        $this->assertEquals(1, $row->clientasserted);
        $this->assertSame('entered', $row->verb);
        $this->assertSame('zone', $row->objecttype);
        $this->assertSame($fx->zones['Vase'], $row->objectid);
        $this->assertSame($fx->sceneid, $row->sceneid);
        $this->assertNull($row->resultjson);

        $recorded = array_filter($events, fn($e) => $e instanceof \mod_vrroom\event\statement_recorded);
        $this->assertCount(1, $recorded);

        // The replay recorded the completed visit objective once, as a server statement.
        $completed = $DB->get_records('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'completed',
            'objecttype' => 'objective']);
        $this->assertCount(1, $completed);
        $this->assertEquals(0, reset($completed)->clientasserted);
        $state = attempt_manager::get_state(attempt_manager::get_attempt((int)$attempt->id));
        $this->assertEqualsWithDelta(0.5, $state['score'], 1e-6);
    }

    /**
     * Presence is witnessed by a server, never the browser's say-so (DESIGN-shared-state §5): a browser-sent present
     * statement is refused, on the activity (as a witness writes it) or on a zone, and nothing is stored.
     *
     * @return void
     */
    public function test_browser_sent_present_is_refused(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'present', iri::activity((int)$fx->cm->id), (int)$attempt->id),
            $this->statement($fx->student, 'present', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);

        $this->assertSame([0 => false, 1 => false, 2 => true], $result);
        $this->assertSame(0, $DB->count_records('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'present']));
    }

    /**
     * Give an activity's current graph roles (DESIGN-shared-state §6), roles_alone one.
     *
     * @param \stdClass $fx the activity fixture
     */
    private function give_roles(\stdClass $fx): void {
        global $DB;
        $graph = instance_manager::get_graph((int)$fx->vrroom->id, (int)$fx->vrroom->graphversion);
        $graph['roles'] = [['id' => 'cook', 'name' => 'Cook'], ['id' => 'waiter', 'name' => 'Waiter']];
        $graph['roles_alone'] = 'one';
        $DB->set_field(
            'vrroom_graphs',
            'graphjson',
            json_encode($graph),
            ['vrroomid' => $fx->vrroom->id, 'version' => $fx->vrroom->graphversion]
        );
    }

    /**
     * A role claim (took_role on a role of the graph) is stored and held; a role the graph does not have is not stored;
     * a claim for another activity's attempt, or on another activity's role, is refused (cross-course).
     *
     * @return void
     */
    public function test_took_role_is_bound_to_its_attempt(): void {
        global $DB;
        $other = $this->setup_activity();
        $this->give_roles($other);
        [$otherattempt] = attempt_manager::start_or_resume($other->cm, $other->vrroom, (int)$other->student->id);
        $fx = $this->setup_activity();
        $this->give_roles($fx);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);

        $role = fn(\stdClass $f, string $id) => iri::for_object((int)$f->cm->id, 'role', $f->sceneid, $id);
        $result = handler::create('mod_vrroom')->process_statements([
            // Another course's role, for this student's own attempt.
            $this->statement($fx->student, 'took_role', $role($other, 'cook'), (int)$attempt->id),
            // This activity's role, for the other course's attempt (not this student's).
            $this->statement($fx->student, 'took_role', $role($fx, 'cook'), (int)$otherattempt->id),
            // A role the graph does not have.
            $this->statement($fx->student, 'took_role', $role($fx, 'chef'), (int)$attempt->id),
            // A took_role on a zone: the wrong object type.
            $this->statement($fx->student, 'took_role', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            // The real claim.
            $this->statement($fx->student, 'took_role', $role($fx, 'cook'), (int)$attempt->id),
        ]);

        $this->assertSame([0 => false, 1 => false, 2 => false, 3 => false, 4 => true], $result);
        $this->assertSame(0, $DB->count_records('vrroom_events', ['attemptid' => $otherattempt->id, 'verb' => 'took_role']));
        $rows = $DB->get_records('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'took_role']);
        $this->assertCount(1, $rows);
        $row = reset($rows);
        $this->assertSame(['role', 'cook'], [$row->objecttype, $row->objectid]);

        $state = attempt_manager::get_state(attempt_manager::get_attempt((int)$attempt->id));
        $this->assertSame(['cook'], $state['roles']['held']);
        $this->assertSame([], $state['roles']['notyours']);

        // The server's verdict on the claim is stored with it, for the others' replays (evaluator others_roles()).
        $this->assertSame(['verdict' => 'applied', 'reason' => ''], json_decode($row->resultjson ?? 'null', true) ?? []);
        $again = handler::create('mod_vrroom')->process_statements([
            // A claim of the role held: ignored.
            $this->statement($fx->student, 'took_role', $role($fx, 'cook'), (int)$attempt->id),
        ]);
        $this->assertSame([true], $again);
        $rows = array_values($DB->get_records('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'took_role'], 'id'));
        $this->assertSame(['verdict' => 'ignored', 'reason' => 'held'], json_decode($rows[1]->resultjson ?? 'null', true) ?? []);
        $this->assertSame('ignored', evaluator::event_from_record($rows[1])['verdict'] ?? null);
    }

    /**
     * A plate (a physical prop, 0.2.6) pressed down is a known object: its "interacted" is stored; a prop that is not
     * a plate is not.
     *
     * @return void
     */
    public function test_plate_prop_is_a_known_object(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['props'][] = ['id' => 'tub', 'shape' => 'box', 'position' => [0, 0, 0],
            'physics' => ['body' => 'fixed', 'plate' => ['weight' => 3, 'opens' => []]]];
        $scene['props'][] = ['id' => 'shelf', 'shape' => 'box', 'position' => [1, 0, 0]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $iri = fn(string $id) => iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, $id);
        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'interacted', $iri('tub'), (int)$attempt->id),
            $this->statement($fx->student, 'interacted', $iri('shelf'), (int)$attempt->id),
        ]);
        $this->assertTrue($result[0]);
        $this->assertFalse($result[1]);
        $this->assertTrue($DB->record_exists('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'interacted',
            'objectid' => 'tub']));
    }

    /**
     * What hands do with a thing that has a handle is stored, for the stops it has only; what is not in the room is refused.
     *
     * @return void
     */
    public function test_worked_things_are_known_objects(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 'lever', 'kind' => 'grabbable', 'shape' => 'box', 'position' => [0, 1, 0],
            'handle' => ['kind' => 'turn', 'axis' => 'x', 'from' => 0, 'to' => 70,
                'stops' => [['id' => 'down', 'name' => 'Pull the lever down', 'at' => 70]]]];
        $scene['interactables'][] = ['id' => 'pipe', 'kind' => 'grabbable', 'shape' => 'box', 'position' => [1, 1, 0],
            'handle' => ['kind' => 'turn', 'axis' => 'z', 'round' => true, 'name' => 'Turn the pipe']];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $statements = [];
        foreach (['lever-at-down', 'pipe-turning', 'pipe-stopped', 'lever-at-sideways', 'lever-turning', 'pipe-at-down'] as $id) {
            $iri = iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, $id);
            $statements[] = $this->statement($fx->student, 'interacted', $iri, (int)$attempt->id);
        }
        $result = handler::create('mod_vrroom')->process_statements($statements);
        $this->assertSame([true, true, true, false, false, false], array_values($result));
        $this->assertTrue($DB->record_exists('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'interacted',
            'objectid' => 'lever-at-down']));
    }

    /**
     * How a thing is held and what the body does is stored where the room makes it possible, and refused where it does not.
     *
     * @return void
     */
    public function test_held_things_and_gestures_are_known_objects(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 'tray', 'kind' => 'grabbable', 'shape' => 'box', 'position' => [0, 1, 0],
            'physics' => ['mass' => 1],
            'held' => ['level' => ['tilted' => 20, 'spilt' => 40], 'shield' => ['left' => 'Shield it']]];
        $scene['gestures'] = [['id' => 'duck', 'is' => 'ducked', 'name' => 'Get down'],
            ['id' => 'hello', 'is' => 'wave', 'name' => 'Wave']];
        $scene['shadow'] = ['id' => 'beam', 'lamp' => [0, 1, 3], 'sheet' => ['position' => [0, 1, 0], 'size' => [2, 2]],
            'hands' => ['two' => 'Both hands'], 'things' => [['object' => 'tray', 'near' => 'Near the lamp']]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $statements = [];
        $right = ['tray-tilted', 'tray-shield-off', 'duck', 'duck-over', 'hello', 'beam-tray-near', 'beam-hands-off'];
        $wrong = ['tray-hasty', 'tray-shield-right', 'tray-tipped-away', 'lean', 'hello-over', 'beam-tray-far', 'beam-hands-one'];
        foreach (array_merge($right, $wrong) as $id) {
            $iri = iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, $id);
            $statements[] = $this->statement($fx->student, 'interacted', $iri, (int)$attempt->id);
        }
        $result = handler::create('mod_vrroom')->process_statements($statements);
        $this->assertSame(array_merge(array_fill(0, 7, true), array_fill(0, 7, false)), array_values($result));
    }

    /**
     * Carrying: a piece of a carryable set is taken (took, on its prop) and put down in a zone (carried, on the zone),
     * each naming the piece; the row keeps it. A piece beyond the set, of another prop, or of a prop nobody can carry
     * is refused, and so is a piece the room used up (remove_object) until its prop's respawn time has passed.
     *
     * @return void
     */
    public function test_carried_pieces_and_respawn(): void {
        global $DB;
        $fx = $this->setup_activity();
        $zone = $fx->zones['Vase'] ?? reset($fx->zones);
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['props'][] = ['id' => 'wood', 'shape' => 'box', 'position' => [0, 0, 0],
            'physics' => ['body' => 'dynamic', 'carry' => true, 'set' => ['count' => 3, 'spacing' => [0.5, 0, 0]],
                'respawn' => ['every' => 60]]];
        $scene['props'][] = ['id' => 'shelf', 'shape' => 'box', 'position' => [1, 0, 0]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'burn', 'once' => false, 'on' => ['on' => 'carried_into', 'object' => 'wood', 'zone' => $zone],
                'actions' => [['do' => 'remove_object', 'object' => 'carried']]],
        ]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id,
            'version' => $fx->vrroom->graphversion]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $this->setUser($fx->student);
        $wood = iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, 'wood');
        $shelf = iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, 'shelf');
        $pit = iri::for_object((int)$fx->cm->id, 'zone', $fx->sceneid, $zone);
        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#1'),
            $this->statement($fx->student, 'carried', $pit, $id, null, 'wood#1'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#1'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#2'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#3'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'shelf'),
            $this->statement($fx->student, 'took', $shelf, $id, null, 'shelf'),
            $this->statement($fx->student, 'took', $wood, $id),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood'),
            // The set's first piece is the prop's own id: using it up uses up that piece only.
            $this->statement($fx->student, 'carried', $pit, $id, null, 'wood'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#2'),
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood'),
        ]);
        $this->assertSame([true, true, false, true, false, false, false, false, true, true, true, false], $result);
        $this->assertTrue($DB->record_exists('vrroom_events', ['attemptid' => $id, 'verb' => 'carried',
            'objecttype' => 'zone', 'objectid' => $zone, 'relatedid' => 'wood#1']));
        $this->assertSame(1, $DB->count_records('vrroom_events', ['attemptid' => $id, 'verb' => 'took',
            'relatedid' => 'wood#1']));

        // A minute and a second later, by the server's clock, the piece is back.
        $DB->execute('UPDATE {vrroom_events} SET timecreated = timecreated - 61 WHERE attemptid = ?', [$id]);
        $DB->set_field('vrroom_attempts', 'timestart', (int)$attempt->timestart - 61, ['id' => $id]);
        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'took', $wood, $id, null, 'wood#1'),
        ]);
        $this->assertSame([true], $result);
    }

    /**
     * Things a student carries and shows (DESIGN-carry-and-show): "showed" on an item of the room is stored, and counts
     * only while the server's own replay says the student holds it; an item the room lacks, or another object type, is
     * refused. The state the browser gets lists the items held, which only the room's rules give.
     *
     * @return void
     */
    public function test_showed_items(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['items'] = [['id' => 'boarding_pass', 'name' => 'Boarding pass']];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'pass', 'on' => ['on' => 'event', 'verb' => 'entered', 'type' => 'zone', 'id' => $fx->zones['Vase']],
                'actions' => [['do' => 'give', 'item' => 'boarding_pass']]],
        ]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id,
            'version' => $fx->vrroom->graphversion]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $this->setUser($fx->student);
        $pass = iri::for_object((int)$fx->cm->id, 'item', $fx->sceneid, 'boarding_pass');
        $key = iri::for_object((int)$fx->cm->id, 'item', $fx->sceneid, 'room_key');

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'showed', $pass, $id),
            $this->statement($fx->student, 'showed', $key, $id),
            $this->statement($fx->student, 'interacted', $pass, $id),
        ]);
        $this->assertSame([true, false, false], $result);
        $state = attempt_manager::get_state(attempt_manager::get_attempt($id));
        $this->assertSame([], $state['items']);
        $evaluation = attempt_manager::evaluate(attempt_manager::get_attempt($id));
        $this->assertSame([\mod_vrroom\local\graph\evaluator::STATUS_REFUSED], array_values(array_slice(
            $evaluation->eventstatus,
            -1
        )));

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), $id),
            $this->statement($fx->student, 'showed', $pass, $id),
        ]);
        $this->assertSame([true, true], $result);
        $state = attempt_manager::get_state(attempt_manager::get_attempt($id));
        $this->assertSame(['boarding_pass'], $state['items']);
        $this->assertSame(2, $DB->count_records('vrroom_events', ['attemptid' => $id, 'verb' => 'showed',
            'objecttype' => 'item', 'objectid' => 'boarding_pass']));
    }

    /**
     * A reply that counts, and asking again for a line that comes through wrong: stored with the line it was said on, once
     * for each line; refused without a line, or on a line that has no such reply.
     *
     * @return void
     */
    public function test_counted_replies(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['characters'] = [['id' => 'ann', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]], 'dialogue' => [
            'start' => 'a', 'lines' => [
                'a' => ['text' => 'Hello.', 'glitch' => ['kind' => 'static', 'text' => 'H... o.'],
                    'replies' => [['text' => 'Slower, please.', 'next' => 'b', 'counts' => 'slower']]],
                'b' => ['text' => 'Hel - lo.', 'replies' => [['text' => 'Again?', 'next' => 'a', 'counts' => 'ask-again'],
                    ['text' => 'Bye', 'end' => 'Done']]],
            ]]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $this->setUser($fx->student);
        $say = fn(string $name, ?string $line) => $this->statement($fx->student, 'interacted', iri::for_object(
            (int)$fx->cm->id,
            'object',
            $fx->sceneid,
            'ann-' . $name
        ), $id, null, $line);

        $result = handler::create('mod_vrroom')->process_statements([
            $say('ask-again', 'a'), $say('ask-again', 'b'), $say('ask-again', 'b'), $say('slower', 'a'),
            $say('slower', 'b'), $say('slower', null), $say('slower', 'nowhere'), $say('shouting', 'a'),
        ]);
        $this->assertSame([true, true, true, true, false, false, false, false], $result);
        $rows = array_map(
            fn($row) => $row->objectid . ' ' . $row->relatedid,
            array_values($DB->get_records('vrroom_events', ['attemptid' => $id, 'verb' => 'interacted'], 'id'))
        );
        $this->assertSame(['ann-ask-again a', 'ann-ask-again b', 'ann-slower a'], $rows);
    }

    /**
     * Once a rule has started the room again, a reply counts once more on its line, and a piece the room had used up can be
     * taken again.
     *
     * @return void
     */
    public function test_after_a_start_again(): void {
        global $DB;
        $fx = $this->setup_activity();
        $pit = $fx->zones['Vase'];
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['props'][] = ['id' => 'wood', 'shape' => 'box', 'position' => [0, 0, 0],
            'physics' => ['body' => 'dynamic', 'carry' => true]];
        $scene['characters'] = [['id' => 'ann', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]], 'dialogue' => [
            'start' => 'a', 'lines' => ['a' => ['text' => 'Hello.',
                'replies' => [['text' => 'Slower, please.', 'next' => 'a', 'counts' => 'slower']]]]]]];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [], 'rules' => [
            ['id' => 'burn', 'once' => false, 'on' => ['on' => 'carried_into', 'object' => 'wood', 'zone' => $pit],
                'actions' => [['do' => 'remove_object', 'object' => 'carried']]],
            ['id' => 'again', 'on' => ['on' => 'event', 'verb' => 'entered', 'type' => 'zone', 'id' => $fx->zones['Portrait']],
                'actions' => [['do' => 'start_again', 'target' => 's']]],
        ]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id,
            'version' => $fx->vrroom->graphversion]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        $this->setUser($fx->student);
        $object = fn(string $name): string => iri::for_object((int)$fx->cm->id, 'object', $fx->sceneid, $name);
        $say = fn() => $this->statement($fx->student, 'interacted', $object('ann-slower'), $id, null, 'a');
        $take = fn() => $this->statement($fx->student, 'took', $object('wood'), $id, null, 'wood');
        $result = handler::create('mod_vrroom')->process_statements([
            $say(), $say(), $take(),
            $this->statement($fx->student, 'carried', $this->zone_iri($fx, 'Vase'), $id, null, 'wood'), $take(),
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Portrait'), $id),
            $take(), $say(), $say(),
        ]);
        $this->assertSame([true, true, true, true, false, true, true, true, true], $result);
        $this->assertSame(2, $DB->count_records('vrroom_events', ['attemptid' => $id, 'objectid' => 'ann-slower']));
    }

    /**
     * The order is the server's: only the checkpoint whose turn it is counts, whatever the page says it drew.
     *
     * @return void
     */
    public function test_a_random_order_is_the_servers(): void {
        global $DB;
        $fx = $this->setup_activity();
        $task = fn(string $name): array => ['id' => "to-{$name}", 'type' => 'visit_zone', 'title' => $name,
            'zone' => $fx->zones[$name], 'points' => 1, 'required' => true];
        $graph = ['schema' => 'vrroom-graph/1', 'objectives' => [$task('Vase'), $task('Portrait')], 'rules' => [],
            'shuffles' => [['id' => 'race', 'cards' => [['id' => 'Vase', 'task' => 'to-Vase'],
                ['id' => 'Portrait', 'task' => 'to-Portrait']]]]];
        $DB->set_field('vrroom_graphs', 'graphjson', json_encode($graph), ['vrroomid' => $fx->vrroom->id,
            'version' => $fx->vrroom->graphversion]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $id = (int)$attempt->id;
        [$first, $second] = attempt_manager::evaluate($attempt)->shuffles['race']['order'];
        $this->setUser($fx->student);
        $enter = fn(string $name) => $this->statement($fx->student, 'entered', $this->zone_iri($fx, $name), $id);
        $this->assertSame([false, true, true], handler::create('mod_vrroom')->process_statements([
            $enter($second), $enter($first), $enter($second)]));
        $state = attempt_manager::evaluate(attempt_manager::get_attempt($id))->shuffles['race'];
        $this->assertSame([[$first, $second], true], [$state['done'], $state['over']]);
    }

    /**
     * Nobody talks to somebody without a conversation: a statement that says so is refused.
     *
     * @return void
     */
    public function test_a_silent_person_is_not_talked_to(): void {
        global $DB;
        $fx = $this->setup_activity();
        $row = $DB->get_record('vrroom_scenes', ['vrroomid' => $fx->vrroom->id], '*', IGNORE_MULTIPLE);
        $scene = json_decode($row->scenejson, true);
        $scene['characters'] = [
            ['id' => 'ann', 'name' => 'Ann', 'place' => ['position' => [1, 0, 1]],
                'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello.']]]],
            ['id' => 'jogger', 'name' => 'Jogger', 'place' => ['position' => [2, 0, 1]], 'passing' => 'I must go!'],
        ];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $say = fn(string $who) => $this->statement($fx->student, 'interacted', iri::for_object(
            (int)$fx->cm->id,
            'object',
            $fx->sceneid,
            $who
        ), (int)$attempt->id);
        $this->assertSame([true, false], handler::create('mod_vrroom')->process_statements([$say('ann'), $say('jogger')]));
    }

    /**
     * Core refuses a statement whose actor is not the current user.
     *
     * @return void
     */
    public function test_forged_actor_is_refused_by_core(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        $this->setUser($other);

        $statement = $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id);
        $this->expectException(xapi_exception::class);
        \core_xapi\external\post_statement::execute('mod_vrroom', json_encode([$statement]));
    }

    /**
     * A statement about another activity is rejected.
     *
     * @return void
     */
    public function test_wrong_activity_is_rejected(): void {
        global $DB;
        $fx = $this->setup_activity();
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $fx->course->id]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);

        $iri = iri::for_object((int)$other->cmid, 'zone', $fx->sceneid, $fx->zones['Vase']);
        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $iri, (int)$attempt->id),
            $this->statement($fx->student, 'entered', 'http://example.com/mod/vrroom/xapi/' . $fx->cm->id, (int)$attempt->id),
        ]);
        $this->assertSame([0 => false, 1 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));
    }

    /**
     * Statements for a finished attempt are rejected.
     *
     * @return void
     */
    public function test_closed_attempt_is_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        attempt_manager::finish($attempt);
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));
    }

    /**
     * A user cannot post into another user's attempt.
     *
     * @return void
     */
    public function test_other_users_attempt_is_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $intruder = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$intruder->id);
        $this->setUser($intruder);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($intruder, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));
    }

    /**
     * An event whose objective is locked on the server is rejected, then accepted once unlocked.
     *
     * @return void
     */
    public function test_locked_objective_is_rejected(): void {
        $fx = $this->setup_activity(['gallery_ordered' => 1]);
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $handler = handler::create('mod_vrroom');

        // Station 2 opens only after station 1 has been visited.
        $result = $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Portrait'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));

        // In one batch: the first visit unlocks the second, so both are accepted.
        $result = $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Portrait'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => true, 1 => true], $result);
        $this->assertSame(2, $this->client_rows((int)$attempt->id));
    }

    /**
     * A resent statement id is accepted but stored once, in the same batch and across batches.
     *
     * @return void
     */
    public function test_resent_statement_is_counted_once(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $handler = handler::create('mod_vrroom');
        $sid = \core\uuid::generate();

        $result = $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id, $sid),
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id, $sid),
        ]);
        $this->assertSame([0 => true, 1 => true], $result);
        $result = $handler->process_statements([
            $this->statement(
                $fx->student,
                'entered',
                $this->zone_iri($fx, 'Vase'),
                (int)$attempt->id,
                strtoupper($sid)
            ),
        ]);
        $this->assertSame([0 => true], $result);
        $this->assertSame(1, $this->client_rows((int)$attempt->id));

        // Through core's web service the resend is not an error either.
        $statement = $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id, $sid);
        $this->assertSame([true], \core_xapi\external\post_statement::execute('mod_vrroom', json_encode([$statement])));
        $this->assertSame(1, $this->client_rows((int)$attempt->id));
    }

    /**
     * A resent statement id posted by a different user is not accepted.
     *
     * @return void
     */
    public function test_resent_statement_of_another_user_is_not_accepted(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        [$otherattempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$other->id);
        $handler = handler::create('mod_vrroom');
        $sid = \core\uuid::generate();

        $this->setUser($fx->student);
        $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id, $sid),
        ]);
        $this->setUser($other);
        $result = $handler->process_statements([
            $this->statement($other, 'entered', $this->zone_iri($fx, 'Vase'), (int)$otherattempt->id, $sid),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$otherattempt->id));
    }

    /**
     * A batch over the maxbatch setting is refused as a whole.
     *
     * @return void
     */
    public function test_over_limit_batch_is_refused(): void {
        $fx = $this->setup_activity();
        set_config('maxbatch', 2, 'mod_vrroom');
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);

        $statements = [];
        for ($i = 0; $i < 3; $i++) {
            $statements[] = $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id);
        }
        try {
            handler::create('mod_vrroom')->process_statements($statements);
            $this->fail('An over-limit batch must throw');
        } catch (xapi_exception $e) {
            $this->assertSame(0, $this->client_rows((int)$attempt->id));
        }
    }

    /**
     * The per-attempt volume limit stops storing further statements.
     *
     * @return void
     */
    public function test_max_attempt_events(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $stored = $DB->count_records('vrroom_events', ['attemptid' => $attempt->id]);
        set_config('maxattemptevents', $stored + 1, 'mod_vrroom');
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'exited', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'exited', $this->zone_iri($fx, 'Portrait'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => true, 1 => false], $result);
        $this->assertSame(1, $this->client_rows((int)$attempt->id));
    }

    /**
     * Test observer: after the first stored statement, store rows for the attempt as another
     * request of the same attempt would.
     *
     * @param \mod_vrroom\event\statement_recorded $event
     * @return void
     */
    public static function inject_rows(\mod_vrroom\event\statement_recorded $event): void {
        if (self::$injectattempt === null) {
            return;
        }
        $attemptid = self::$injectattempt;
        self::$injectattempt = null;
        for ($i = 0; $i < self::$injectcount; $i++) {
            \mod_vrroom\local\attempt\event_store::insert(
                $attemptid,
                \core\uuid::generate(),
                ['verb' => 'exited', 'type' => 'activity', 'id' => '', 'scene' => null],
                false,
                null,
                time()
            );
        }
    }

    /**
     * The volume limit counts rows stored meanwhile by another request, not a count read once per batch.
     *
     * @return void
     */
    public function test_max_attempt_events_counts_rows_stored_meanwhile(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $stored = $DB->count_records('vrroom_events', ['attemptid' => $attempt->id]);
        set_config('maxattemptevents', $stored + 3, 'mod_vrroom');
        $this->setUser($fx->student);

        // Two rows land between the batch's first and second statement.
        self::$injectattempt = (int)$attempt->id;
        self::$injectcount = 2;
        \core\event\manager::phpunit_replace_observers([[
            'eventname' => '\mod_vrroom\event\statement_recorded',
            'callback' => '\\' . self::class . '::inject_rows',
        ]]);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'exited', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'exited', $this->zone_iri($fx, 'Portrait'), (int)$attempt->id),
        ]);
        $this->assertNull(self::$injectattempt, 'The observer must have run');
        $this->assertSame([0 => true, 1 => false], $result);
        $this->assertSame(1, $this->client_rows((int)$attempt->id));
        $this->assertSame($stored + 3, $DB->count_records('vrroom_events', ['attemptid' => $attempt->id]));
    }

    /**
     * Statements and the resume state are refused once the activity is hidden from the student.
     *
     * @return void
     */
    public function test_hidden_activity_is_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        set_coursemodule_visible((int)$fx->cm->id, 0);
        $this->assertTrue(has_capability('mod/vrroom:attempt', $fx->context, $fx->student));
        $this->setUser($fx->student);

        $handler = handler::create('mod_vrroom');
        $result = $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));

        $this->assert_state_refused($handler, $fx, (int)$attempt->id);
    }

    /**
     * Statements and the resume state are refused once the student's enrolment is suspended,
     * although the role (and so the capability) is kept.
     *
     * @return void
     */
    public function test_suspended_enrolment_is_rejected(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $instance = $DB->get_record('enrol', ['courseid' => $fx->course->id, 'enrol' => 'manual'], '*', MUST_EXIST);
        enrol_get_plugin('manual')->update_user_enrol($instance, (int)$fx->student->id, ENROL_USER_SUSPENDED);
        $this->assertTrue(has_capability('mod/vrroom:attempt', $fx->context, $fx->student));
        $this->setUser($fx->student);

        $handler = handler::create('mod_vrroom');
        $result = $handler->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));

        $this->assert_state_refused($handler, $fx, (int)$attempt->id);
    }

    /**
     * Assert that the current user's resume state is refused.
     *
     * @param handler $handler
     * @param \stdClass $fx fixture
     * @param int $attemptid the user's attempt
     * @return void
     */
    private function assert_state_refused(handler $handler, \stdClass $fx, int $attemptid): void {
        global $USER;
        $state = new state(
            item_agent::create_from_user($USER),
            item_activity::create_from_id((string)$fx->context->id),
            config_builder::resume_stateid($attemptid),
            (object) ['scene' => $fx->sceneid, 'position' => [0, 0, 1], 'yaw' => 0],
            null
        );
        try {
            $handler->save_state($state);
            $this->fail('State must be refused');
        } catch (xapi_exception $e) {
            $this->assertStringContainsString('not accepted', $e->getMessage());
        }
    }

    /**
     * Ids that do not exist in the activity's scenes are rejected.
     *
     * @return void
     */
    public function test_unknown_ids_are_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $cmid = (int)$fx->cm->id;

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement(
                $fx->student,
                'entered',
                iri::for_object($cmid, 'zone', $fx->sceneid, 'nosuchzone'),
                (int)$attempt->id
            ),
            $this->statement(
                $fx->student,
                'entered',
                iri::for_object($cmid, 'scene', 'nosuchscene', null),
                (int)$attempt->id
            ),
            $this->statement(
                $fx->student,
                'interacted',
                iri::for_object($cmid, 'object', $fx->sceneid, 'nosuchobject'),
                (int)$attempt->id
            ),
            $this->statement($fx->student, 'interacted', iri::for_object(
                $cmid,
                'object',
                $fx->sceneid,
                $fx->objects['Vase']
            ), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false, 1 => false, 2 => false, 3 => true], $result);
    }

    /**
     * Server-only verbs, wrong object types and missing extensions are rejected.
     *
     * @return void
     */
    public function test_server_verbs_and_malformed_statements_are_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $cmid = (int)$fx->cm->id;
        $activity = iri::activity($cmid);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'answered', iri::for_object($cmid, 'question', null, '1'), (int)$attempt->id),
            $this->statement($fx->student, 'completed', $activity, (int)$attempt->id),
            $this->statement($fx->student, 'passed', $activity, (int)$attempt->id),
            $this->statement($fx->student, 'launched', $activity, (int)$attempt->id),
            $this->statement($fx->student, 'initialized', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'initialized', $activity, null),
            $this->statement($fx->student, 'initialized', $activity, (int)$attempt->id, 'not-a-uuid'),
            $this->statement($fx->student, 'initialized', $activity, (int)$attempt->id),
        ]);
        $this->assertSame([0 => false, 1 => false, 2 => false, 3 => false, 4 => false, 5 => false, 6 => false,
            7 => true], $result);
        $this->assertSame(1, $this->client_rows((int)$attempt->id));
    }

    /**
     * A student without the attempt capability cannot post.
     *
     * @return void
     */
    public function test_missing_capability_is_rejected(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $roleid = $this->getDataGenerator()->create_role();
        $this->getDataGenerator()->role_assign($roleid, (int)$fx->student->id, $fx->context->id);
        assign_capability('mod/vrroom:attempt', CAP_PROHIBIT, $roleid, $fx->context->id, true);
        accesslib_clear_all_caches_for_unit_testing();
        $this->assertFalse(has_capability('mod/vrroom:attempt', $fx->context, $fx->student));
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => false], $result);
    }

    /**
     * The resume state is accepted only with the state id of the user's own open attempt, on a VR room
     * module, for a user who can attempt.
     *
     * @return void
     */
    public function test_validate_state(): void {
        $fx = $this->setup_activity();
        $handler = handler::create('mod_vrroom');
        $data = (object) ['scene' => $fx->sceneid, 'position' => [0, 0, 1], 'yaw' => 12.5];
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $other = $this->getDataGenerator()->create_and_enrol($fx->course, 'student');
        [$otherattempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$other->id);
        $stateid = config_builder::resume_stateid((int)$attempt->id);
        $modulecontext = (string)$fx->context->id;

        $this->setUser($fx->student);
        $agent = item_agent::create_from_user($fx->student);
        $ok = new state($agent, item_activity::create_from_id($modulecontext), $stateid, $data, null);
        $this->assertTrue($handler->save_state($ok));
        $loaded = $handler->load_state($ok);
        $this->assertEquals(12.5, $loaded->get_state_data()->yaw);

        $coursecontext = (string)\context_course::instance($fx->course->id)->id;
        $rejected = [
            new state($agent, item_activity::create_from_id($modulecontext), 'other', $data, null),
            new state($agent, item_activity::create_from_id($modulecontext), config_builder::RESUME_STATEID, $data, null),
            new state(
                $agent,
                item_activity::create_from_id($modulecontext),
                config_builder::resume_stateid((int)$otherattempt->id),
                $data,
                null
            ),
            new state($agent, item_activity::create_from_id($coursecontext), $stateid, $data, null),
            new state($agent, item_activity::create_from_id('999999999'), $stateid, $data, null),
        ];
        foreach ($rejected as $state) {
            try {
                $handler->save_state($state);
                $this->fail('State must be refused');
            } catch (xapi_exception $e) {
                $this->assertStringContainsString('not accepted', $e->getMessage());
            }
        }

        // A finished attempt has no resume state any more.
        attempt_manager::finish($attempt);
        try {
            $handler->save_state($ok);
            $this->fail('State of a finished attempt must be refused');
        } catch (xapi_exception $e) {
            $this->assertStringContainsString('not accepted', $e->getMessage());
        }

        // A teacher cannot attempt, so has no resume state.
        $teacher = $this->getDataGenerator()->create_and_enrol($fx->course, 'editingteacher');
        $this->setUser($teacher);
        $state = new state(
            item_agent::create_from_user($teacher),
            item_activity::create_from_id($modulecontext),
            $stateid,
            $data,
            null
        );
        $this->expectException(xapi_exception::class);
        $handler->save_state($state);
    }

    /**
     * The resume position is saved and loaded through core's own state web services, whose
     * parameter checks (the state id is PARAM_ALPHAEXT) run before the handler.
     *
     * @return void
     */
    public function test_resume_state_through_web_services(): void {
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $this->setUser($fx->student);
        $params = [
            'component' => 'mod_vrroom',
            'activityId' => item_activity::create_from_id((string)$fx->context->id)->get_data()->id,
            'agent' => json_encode(item_agent::create_from_user($fx->student)->get_data()),
            'stateId' => config_builder::resume_stateid((int)$attempt->id),
        ];
        $data = ['scene' => $fx->sceneid, 'position' => [1, 0, 2], 'yaw' => 30];
        // The web service layer reads the sesskey from the request, as the AJAX call carries it.
        $_POST['sesskey'] = sesskey();

        $saved = \core_external\external_api::call_external_function(
            'core_xapi_post_state',
            $params + ['stateData' => json_encode($data)]
        );
        $this->assertFalse($saved['error'], json_encode($saved['exception'] ?? null));
        $this->assertTrue($saved['data']);

        $loaded = \core_external\external_api::call_external_function('core_xapi_get_state', $params);
        $this->assertFalse($loaded['error'], json_encode($loaded['exception'] ?? null));
        $this->assertEquals($data, json_decode($loaded['data'], true));
        unset($_POST['sesskey']);
    }

    /**
     * A statement that arrives after the attempt's deadline is refused, and the attempt is
     * finished as of the deadline with a "timeup" completed statement.
     *
     * @return void
     */
    public function test_late_statement_is_refused_and_attempt_finished(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        $deadline = time() - attempt_manager::DEADLINE_GRACE - 60;
        $DB->set_field('vrroom_attempts', 'timedue', $deadline, ['id' => $attempt->id]);
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Portrait'), (int)$attempt->id),
        ]);

        $this->assertSame([0 => false, 1 => false], $result);
        $this->assertSame(0, $this->client_rows((int)$attempt->id));
        $row = $DB->get_record('vrroom_attempts', ['id' => $attempt->id], '*', MUST_EXIST);
        $this->assertSame(attempt_manager::STATE_FINISHED, $row->state);
        $this->assertEquals($deadline, $row->timefinish);
        $completed = $DB->get_records('vrroom_events', ['attemptid' => $attempt->id, 'verb' => 'completed',
            'objecttype' => 'activity']);
        $this->assertCount(1, $completed);
        $this->assertTrue(json_decode(reset($completed)->resultjson)->timeup);
    }

    /**
     * Within the grace period after the deadline a statement is still accepted.
     *
     * @return void
     */
    public function test_statement_within_grace_is_accepted(): void {
        global $DB;
        $fx = $this->setup_activity();
        [$attempt] = attempt_manager::start_or_resume($fx->cm, $fx->vrroom, (int)$fx->student->id);
        // Two seconds past the deadline is inside the grace period.
        $DB->set_field('vrroom_attempts', 'timedue', time() - 2, ['id' => $attempt->id]);
        $this->setUser($fx->student);

        $result = handler::create('mod_vrroom')->process_statements([
            $this->statement($fx->student, 'entered', $this->zone_iri($fx, 'Vase'), (int)$attempt->id),
        ]);
        $this->assertSame([0 => true], $result);
        $this->assertSame(
            attempt_manager::STATE_INPROGRESS,
            $DB->get_field('vrroom_attempts', 'state', ['id' => $attempt->id])
        );
    }
}
