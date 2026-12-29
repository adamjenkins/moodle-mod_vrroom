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

namespace mod_vrroom\local\launch;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\panorama;
use mod_vrroom\local\panorama_test_image;

defined('MOODLE_INTERNAL') || die();

global $CFG;
require_once($CFG->dirroot . '/mod/vrroom/tests/fixtures/panorama_test_image.php');

/**
 * Tests for the scene formatter: VR room's launch config, photo rooms, media kinds and the
 * standalone config other plugins embed.
 *
 * @package    mod_vrroom
 * @category   test
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(scene_formatter::class)]
final class scene_formatter_test extends \advanced_testcase {
    /**
     * A course with a two-station gallery, as the admin.
     *
     * @return \stdClass cm (cm_info), context, vrroom row
     */
    private function setup_activity(): \stdClass {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course();
        $module = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id, 'stationtitles' => 'Vase|Portrait']);
        [, $cm] = get_course_and_cm_from_cmid($module->cmid, 'vrroom');
        return (object)[
            'cm' => $cm,
            'context' => \context_module::instance($cm->id),
            'vrroom' => $DB->get_record('vrroom', ['id' => $module->id], '*', MUST_EXIST),
        ];
    }

    /**
     * Store a file of the activity.
     *
     * @param \context $context
     * @param string $area
     * @param int $itemid
     * @param string $filename
     * @param string $content
     * @return \stored_file
     */
    private static function store(\context $context, string $area, int $itemid, string $filename, string $content): \stored_file {
        return get_file_storage()->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'mod_vrroom',
            'filearea' => $area,
            'itemid' => $itemid,
            'filepath' => '/',
            'filename' => $filename,
        ], $content);
    }

    /**
     * A photo room with a hotspot holding an image, a sound and a film.
     *
     * @return array
     */
    private static function photo_scene(): array {
        $ref = fn(string $area, int $itemid, string $name): array =>
            ['area' => $area, 'itemid' => $itemid, 'filepath' => '/', 'filename' => $name];
        return [
            'schema' => 'vrroom-scene/1',
            'id' => 'photo-1',
            'name' => 'Yard <b>photo</b>',
            'environment' => ['type' => 'panorama', 'file' => $ref('environment', 1, 'yard.jpg'), 'northoffset' => 10],
            'spawn' => [['id' => 'sp-1', 'position' => [0, 0, 0], 'yaw' => 0]],
            'interactables' => [[
                'id' => 'h-1',
                'kind' => 'hotspot',
                'name' => 'Well',
                'placement' => ['yaw' => 20, 'pitch' => 0],
                'position' => panorama::placement_position(20, 0),
                'content' => [
                    'title' => 'Well',
                    'text' => '<p>Deep</p>',
                    'textformat' => '1',
                    'media' => [
                        $ref('media', 1001, 'bucket.png'),
                        $ref('assets', 2, 'splash.mp3'),
                        $ref('assets', 3, 'drop.mp4'),
                        $ref('other', 4, 'nowhere.webm'),
                    ],
                ],
            ]],
        ];
    }

    /**
     * The names of the places lightning strikes, of a ride's stops and of what hands do go through the filters as every other
     * name does.
     */
    public function test_names_of_strikes_and_stops_are_filtered(): void {
        $setup = $this->setup_activity();
        filter_set_global_state('multilang', TEXTFILTER_ON);
        filter_set_applies_to_strings('multilang', true);
        \filter_manager::reset_caches();
        $name = '<span lang="en" class="multilang">Oak</span><span lang="ja" class="multilang">Kashi</span>';
        $scene = ['schema' => 'vrroom-scene/1', 'id' => 's', 'name' => 'Wood',
            'strikes' => ['places' => [['id' => 'oak', 'name' => $name, 'at' => [1, 0, 1]], ['id' => 'ash', 'at' => [2, 0, 1]]]],
            'interactables' => [['id' => 'boat', 'kind' => 'model', 'name' => $name,
                'line' => ['stops' => [['id' => 'one', 'name' => $name], ['id' => 'two']]]],
                ['id' => 'lever', 'kind' => 'model', 'handle' => ['stops' => [['id' => 'up', 'name' => $name]]]],
                ['id' => 'pipe', 'kind' => 'model', 'handle' => ['round' => true, 'name' => $name]],
                ['id' => 'tray', 'kind' => 'model', 'button' => $name, 'held' => ['fast' => 1, 'names' => ['hasty' => $name],
                    'tips' => [['way' => 'away', 'name' => $name]], 'shield' => ['left' => $name]]]],
            'gestures' => [['id' => 'duck', 'is' => 'ducked', 'name' => $name, 'after' => $name],
                ['id' => 'lean', 'name' => $name]],
            'shadow' => ['id' => 'beam', 'hands' => ['two' => $name], 'things' => [['object' => 'tray', 'near' => $name]]]];
        $shown = scene_formatter::prepare_scene($scene, $setup->context);
        $this->assertSame('Oak', $shown['interactables'][0]['name']);
        $this->assertSame('Oak', $shown['strikes']['places'][0]['name']);
        $this->assertSame(['id' => 'ash', 'at' => [2, 0, 1]], $shown['strikes']['places'][1]);
        $this->assertSame('Oak', $shown['interactables'][0]['line']['stops'][0]['name']);
        $this->assertSame(['id' => 'two'], $shown['interactables'][0]['line']['stops'][1]);
        $this->assertSame(['stops' => [['id' => 'up', 'name' => 'Oak']]], $shown['interactables'][1]['handle']);
        $this->assertSame(['round' => true, 'name' => 'Oak'], $shown['interactables'][2]['handle']);
        $this->assertSame('Oak', $shown['interactables'][3]['button']);
        $this->assertSame(['fast' => 1, 'names' => ['hasty' => 'Oak'], 'tips' => [['way' => 'away', 'name' => 'Oak']],
            'shield' => ['left' => 'Oak']], $shown['interactables'][3]['held']);
        $this->assertSame([['id' => 'duck', 'is' => 'ducked', 'name' => 'Oak', 'after' => 'Oak'],
            ['id' => 'lean', 'name' => 'Oak']], $shown['gestures']);
        $this->assertSame(
            ['id' => 'beam', 'hands' => ['two' => 'Oak'], 'things' => [['object' => 'tray', 'near' => 'Oak']]],
            $shown['shadow']
        );
    }

    /**
     * A scene that names a pack room without its sky or lights (a script's or a hand-made document's bare reference)
     * shows the room with the room's own sky and lights, not the viewer's default lights; a scene that sets its own
     * sky or lights (even an empty list) keeps them unchanged.
     */
    public function test_bare_pack_reference_gets_the_rooms_sky_and_lights(): void {
        $a = $this->setup_activity();
        $def = \mod_vrroom\local\scene\environment_registry::get_pack_room('vrroom', 'home-kitchen', (int)$a->vrroom->id);
        $this->assertNotEmpty($def['lights']);
        $scene = fn(array $environment): array => ['schema' => 'vrroom-scene/1', 'id' => 'k', 'name' => 'Kitchen',
            'environment' => $environment, 'spawn' => [['id' => 'sp-1', 'position' => [0, 0, 0], 'yaw' => 0]]];
        $bare = ['type' => 'pack', 'pack' => 'vrroom', 'room' => 'home-kitchen'];

        $env = scene_formatter::prepare_scene($scene($bare), $a->context)['environment'];
        $this->assertSame($def['lights'], $env['lights']);
        $this->assertSame($def['sky'], $env['sky']);

        // Golden: a scene's own sky and lights are kept as stored, and so is a stored empty list (the viewer's defaults).
        $own = $bare + ['sky' => '#123456', 'lights' => [['type' => 'ambient', 'intensity' => 0.3]]];
        $env = scene_formatter::prepare_scene($scene($own), $a->context)['environment'];
        $this->assertSame('#123456', $env['sky']);
        $this->assertSame([['type' => 'ambient', 'intensity' => 0.3]], $env['lights']);
        $env = scene_formatter::prepare_scene($scene($bare + ['lights' => []]), $a->context)['environment'];
        $this->assertSame([], $env['lights']);
        $this->assertSame($def['sky'], $env['sky']);
    }

    /**
     * A picture naming a slot of its room goes where the room has the slot now, fitted; one whose slot is
     * gone stays where it was stored; other items and pictures without a slot are untouched.
     */
    public function test_place_in_slot(): void {
        $slots = [['name' => 'wall_1', 'kind' => 'frame', 'position' => [1.0, 1.6, -4.9], 'yaw' => 180.0,
            'size' => [1.2, 0.9], 'node' => null]];
        $picture = ['id' => 'i-1', 'kind' => 'image', 'slot' => 'wall_1', 'position' => [0, 1.5, 0],
            'rotation' => [0, 0, 0], 'width' => 1.6];
        $placed = scene_formatter::place_in_slot($picture, $slots);
        $this->assertSame([1.0, 1.6, -4.9], $placed['position']);
        $this->assertSame([0.0, 180.0, 0.0], $placed['rotation']);
        $this->assertSame(1.2, $placed['width']);
        $this->assertSame([1.2, 0.9], $placed['fitbox']);
        $this->assertSame('frame', $placed['slotkind']);

        $gone = ['slot' => 'wall_2'] + $picture;
        $this->assertSame($gone, scene_formatter::place_in_slot($gone, $slots));
        $text = ['kind' => 'text', 'slot' => 'wall_1'] + $picture;
        $this->assertSame($text, scene_formatter::place_in_slot($text, $slots));
        $free = $picture;
        unset($free['slot']);
        $this->assertSame($free, scene_formatter::place_in_slot($free, $slots));
        $this->assertSame($picture, scene_formatter::place_in_slot($picture, []));
    }

    /**
     * VR room's own launch config is what the formatter makes of the stored rooms (no behaviour change).
     */
    public function test_config_builder_uses_formatter(): void {
        global $USER;
        $fx = $this->setup_activity();
        $config = config_builder::build($fx->cm, $fx->context, $fx->vrroom, null, $USER);
        $expected = [];
        foreach (instance_manager::get_scenes((int)$fx->vrroom->id) as $scene) {
            $expected[] = scene_formatter::prepare_scene($scene, $fx->context);
        }
        $this->assertSame($expected, $config['scenes']);
        $this->assertSame(scene_formatter::look($USER), $config['look']);

        // A gallery: formatted hotspot HTML, plain names, no photo-room keys.
        $scene = $config['scenes'][0];
        $this->assertArrayNotHasKey('variants', $scene['environment']);
        $hotspots = array_values(array_filter($scene['interactables'], fn($i) => $i['kind'] === 'hotspot'));
        $this->assertNotEmpty($hotspots);
        $this->assertArrayHasKey('html', $hotspots[0]['content']);
        $this->assertArrayNotHasKey('text', $hotspots[0]['content']);
    }

    /**
     * A photo room gets its photo URL and the URLs of the smaller copies; hotspot media get their kind.
     */
    public function test_photo_room_variants_and_media_kinds(): void {
        $fx = $this->setup_activity();
        set_config('panodesktopwidth', 1536, 'mod_vrroom');
        set_config('panomobilewidth', 1024, 'mod_vrroom');
        $photo = self::store($fx->context, 'environment', 1, 'yard.jpg', panorama_test_image::make(2048, 1024));
        $this->assertSame(['desktop', 'mobile'], panorama::make_variants($photo));
        self::store($fx->context, 'media', 1001, 'bucket.png', panorama_test_image::make(64, 64, 'png'));
        self::store($fx->context, 'assets', 2, 'splash.mp3', 'ID3 not really');
        self::store($fx->context, 'assets', 3, 'drop.mp4', 'not really');

        $scene = scene_formatter::prepare_scene(self::photo_scene(), $fx->context);
        $this->assertSame('Yard photo', $scene['name']);
        $environment = $scene['environment'];
        $this->assertStringContainsString("/{$fx->context->id}/mod_vrroom/environment/1/yard.jpg", $environment['file']['url']);
        $variants = (array)$environment['variants'];
        $this->assertSame(['desktop', 'mobile'], array_keys($variants));
        $this->assertStringContainsString('/mod_vrroom/environment/1/variants/desktop.jpg', $variants['desktop']);
        $this->assertStringContainsString('/mod_vrroom/environment/1/variants/mobile.jpg', $variants['mobile']);

        $media = $scene['interactables'][0]['content']['media'];
        $this->assertSame(['image', 'audio', 'video', 'video'], array_column($media, 'kind'));
        $this->assertStringContainsString('/mod_vrroom/media/1001/bucket.png', $media[0]['url']);
        $this->assertStringContainsString('/mod_vrroom/assets/3/drop.mp4', $media[2]['url']);
        // An area VR room does not serve gets no URL (its kind comes from the file name).
        $this->assertArrayNotHasKey('url', $media[3]);

        // The editor's save removes every runtime key again.
        $stripped = editor_manager::strip_runtime_keys($scene);
        $this->assertArrayNotHasKey('variants', $stripped['environment']);
        $this->assertArrayNotHasKey('url', $stripped['environment']['file']);
        foreach ($stripped['interactables'][0]['content']['media'] as $entry) {
            $this->assertArrayNotHasKey('kind', $entry);
            $this->assertArrayNotHasKey('url', $entry);
        }
        $this->assertArrayNotHasKey('html', $stripped['interactables'][0]['content']);

        // Without copies there is an empty variants object (the viewer then uses the photo itself).
        panorama::delete_variants($photo);
        $scene = scene_formatter::prepare_scene(self::photo_scene(), $fx->context);
        $this->assertSame([], (array)$scene['environment']['variants']);
    }

    /**
     * Another plugin's callback decides the URLs; copies of its files are found beside them.
     */
    public function test_custom_fileurl(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        set_config('panomobilewidth', 1024, 'mod_vrroom');
        $context = \context_system::instance();
        $fs = get_file_storage();
        $photo = $fs->create_file_from_string([
            'contextid' => $context->id,
            'component' => 'assignsubmission_vrtour',
            'filearea' => 'tour',
            'itemid' => 7,
            'filepath' => '/1/',
            'filename' => 'yard.jpg',
        ], panorama_test_image::make(2048, 1024));
        panorama::make_variants($photo);

        $calls = [];
        $fileurl = function (array $ref) use ($photo, &$calls): ?array {
            $calls[] = $ref['filename'];
            if ($ref['filename'] !== 'yard.jpg') {
                return null;
            }
            return ['url' => 'https://example.org/tour/yard.jpg', 'file' => $photo];
        };
        $scene = self::photo_scene();
        $scene['environment']['file'] = ['area' => 'assets', 'itemid' => 1, 'filepath' => '/', 'filename' => 'yard.jpg'];
        $scene = scene_formatter::prepare_scene($scene, $context, $fileurl);

        $this->assertSame('https://example.org/tour/yard.jpg', $scene['environment']['file']['url']);
        $variants = (array)$scene['environment']['variants'];
        $this->assertSame(['mobile'], array_keys($variants));
        $this->assertStringContainsString('/assignsubmission_vrtour/tour/7/1/variants/mobile.jpg', $variants['mobile']);
        $this->assertContains('bucket.png', $calls);
        foreach ($scene['interactables'][0]['content']['media'] as $entry) {
            $this->assertArrayNotHasKey('url', $entry);
        }
        $media = $scene['interactables'][0]['content']['media'];
        $this->assertSame(['image', 'audio', 'video', 'video'], array_column($media, 'kind'));
    }

    /**
     * The standalone config: a preview with no tasks, no questions, no resume and no live room.
     */
    public function test_standalone_config(): void {
        global $USER;
        $fx = $this->setup_activity();
        $config = scene_formatter::standalone_config(
            [self::photo_scene()],
            $fx->context,
            $USER,
            null,
            ['uid' => 42, 'finishurl' => 'https://example.org/done']
        );
        $this->assertSame(config_builder::SCHEMA, $config['schema']);
        $this->assertTrue($config['preview']);
        $this->assertTrue($config['standalone']);
        $this->assertSame(42, $config['cmid']);
        $this->assertSame((int)$fx->context->id, $config['contextid']);
        $this->assertSame((int)$fx->cm->course, $config['courseid']);
        $this->assertSame((int)$USER->id, $config['userid']);
        $this->assertSame('photo-1', $config['startscene']);
        $this->assertCount(1, $config['scenes']);
        $this->assertSame('Yard photo', $config['scenes'][0]['name']);
        $this->assertSame(['schema' => 'vrroom-graph/1', 'hidden' => [], 'objectives' => [], 'rules' => []], $config['graph']);
        $this->assertEquals((object)[], $config['hints']);
        $this->assertSame('preview', $config['state']['state']);
        $this->assertSame(0, $config['state']['attemptid']);
        $this->assertSame([], $config['events']);
        $this->assertSame([], $config['questions']);
        $this->assertNull($config['resume']);
        $this->assertSame('https://example.org/done', $config['finishurl']);
        $this->assertSame(['mode' => 'once', 'retrypenalty' => 0], $config['questionmode']);
        $this->assertSame(scene_formatter::look($USER), $config['look']);
        $this->assertSame(['available' => false], $config['live']);

        // Defaults: no uid, no finish URL.
        $config = scene_formatter::standalone_config([], $fx->context, $USER, null);
        $this->assertSame(0, $config['cmid']);
        $this->assertSame('', $config['finishurl']);
        $this->assertSame('', $config['startscene']);
    }

    /**
     * What a stored character says about an AI of its own never reaches a viewer, embedded by another plugin or not: only the
     * server names the module that runs a character (character\\host).
     */
    public function test_stored_brain_is_not_sent(): void {
        global $USER;
        $fx = $this->setup_activity();
        $scene = self::photo_scene();
        $scene['characters'] = [['id' => 'c-sam', 'name' => 'Sam', 'position' => [1, 0, 1],
            'brain' => ['name' => 'x', 'module' => 'https://example.invalid/x.js', 'config' => []],
            'gone' => ['level' => 'beginners', 'opening' => 'Hello there'],
            'ai' => ['on' => true, 'goals' => ['secret'], 'closing' => 'bye', 'wants' => ['tea']],
            'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello']]]]];
        $prepared = scene_formatter::prepare_scene($scene, $fx->context)['characters'][0];
        $sent = scene_formatter::standalone_config([$scene], $fx->context, $USER, null)['scenes'][0]['characters'][0];
        foreach ([$prepared, $sent] as $character) {
            $this->assertSame('Sam', $character['name']);
            $this->assertSame('Hello', $character['dialogue']['lines']['a']['text']);
            $this->assertArrayNotHasKey('brain', $character);
            $this->assertArrayNotHasKey('gone', $character, 'an AI whose plugin is not installed');
            $this->assertArrayNotHasKey('ai', $character);
        }
    }

    /**
     * Everything the viewer reads of a character is still sent, with every setting and for all the people of the rooms and
     * stories that come with the plugin.
     */
    public function test_characters_keep_what_the_viewer_reads(): void {
        global $CFG;
        $fx = $this->setup_activity();
        $all = ['id' => 'c-sam', 'name' => 'Sam', 'look' => ['costume' => 'guide'], 'place' => ['position' => [1, 0, 1],
            'yaw' => 90, 'spot' => 'seat:a'], 'routine' => ['kind' => 'patrol', 'points' => [[0, 0, 0], [1, 0, 1]], 'pause' => 2,
            'stops' => [['act' => 'wipe']]], 'dialogue' => ['start' => 'a', 'lines' => ['a' => ['text' => 'Hello', 'point' => 'x',
            'replies' => [['text' => 'Bye', 'end' => true]]]]], 'directions' => true, 'guide' => true, 'leads' => true,
            'nametag' => false, 'passing' => 'Good morning', 'tour' => ['along' => 'ride', 'stops' => [['line' => 'a']]]];
        $scene = ['environment' => ['type' => 'preset', 'preset' => 'vrroom/plain'], 'characters' => [$all]];
        $this->assertSame($all, scene_formatter::prepare_scene($scene, $fx->context)['characters'][0]);

        $found = [];
        $collect = function ($data) use (&$collect, &$found): void {
            foreach (is_array($data) ? $data : [] as $key => $value) {
                if ($key === 'characters' && is_array($value)) {
                    array_push($found, ...array_values(array_filter($value, 'is_array')));
                }
                $collect($value);
            }
        };
        $root = $CFG->dirroot . '/mod/vrroom';
        // The rooms of real activities (every room and template, as stored), and the stories.
        foreach (glob($root . '/tests/fixtures/{rooms-2026-12-13,story,stories}/*.json', GLOB_BRACE) as $file) {
            $collect(json_decode(file_get_contents($file), true));
        }
        foreach (glob($root . '/stories/*.vrpack') as $file) {
            $zip = new \ZipArchive();
            $zip->open($file);
            for ($i = 0; $i < $zip->numFiles; $i++) {
                if (str_ends_with($zip->getNameIndex($i), '.json')) {
                    $collect(json_decode($zip->getFromIndex($i), true));
                }
            }
            $zip->close();
        }
        $this->assertGreaterThan(50, count($found));
        foreach (scene_formatter::prepare_characters($found, $fx->context) as $i => $sent) {
            unset($found[$i]['persona'], $found[$i]['goal'], $found[$i]['ai']);
            $this->assertSame(array_keys($found[$i]), array_keys($sent), $found[$i]['name'] ?? '');
        }
    }

    /**
     * Every key of a person and of a room's surroundings that the check of a room or the room editor knows is in one of the
     * lists: sent, or left out on purpose. A new key that is in none fails here, instead of never reaching the viewer.
     */
    public function test_every_known_key_is_in_a_list(): void {
        global $CFG;
        $keys = function (string $code, string $pattern): array {
            preg_match_all($pattern, $code, $found);
            return array_values(array_unique($found[1]));
        };
        $method = function (string $name): string {
            $method = new \ReflectionMethod(\mod_vrroom\local\scene\scene_validator::class, $name);
            $first = $method->getStartLine() - 1;
            return implode('', array_slice(file($method->getFileName()), $first, $method->getEndLine() - $first));
        };
        $editor = '';
        foreach (glob($CFG->dirroot . '/mod/vrroom/amd/src/editor_*.js') as $file) {
            $editor .= file_get_contents($file);
        }
        $people = file_get_contents($CFG->dirroot . '/mod/vrroom/amd/src/editor_characters-lazy.js');

        $known = array_merge(
            $keys($method('validate_characters'), '/\$c\[\'(\w+)\'\]/'),
            $keys($people, '/\bc\.(\w+)\b(?!\()/')
        );
        $this->assertContains('tour', $known);
        $this->assertContains('persona', scene_formatter::CHARACTER_KEYS_KEPT);
        $lists = [scene_formatter::CHARACTER_KEYS, scene_formatter::CHARACTER_KEYS_KEPT];
        $this->assertSame([], array_values(array_diff($known, ...$lists)), 'a person');
        $this->assertSame([], array_intersect(...$lists));

        $known = array_merge(
            $keys($method('validate_environment'), '/\$environment\[\'(\w+)\'\]/'),
            $keys($editor, '/\benvironment\.(\w+) = /')
        );
        $this->assertContains('northoffset', $known);
        $lists = [scene_formatter::ENVIRONMENT_KEYS_STORED, scene_formatter::ENVIRONMENT_KEYS];
        // The sizes of a photo are found by the server each time (variants); the editor sets them in its preview only.
        $this->assertSame([], array_values(array_diff($known, ['variants'], ...$lists)), 'surroundings');
        $this->assertSame([], array_intersect(...$lists));
    }

    /**
     * The addresses a viewer loads a room from are the server's: those a stored scene brings along are left out, in a photo
     * room as in a room of a pack.
     */
    public function test_stored_addresses_are_not_sent(): void {
        $fx = $this->setup_activity();
        $scene = self::photo_scene();
        $kept = ['type' => 'preset', 'preset' => 'vrroom/plain', 'sky' => '#aabbcc', 'lights' => [['type' => 'ambient']],
            'shape' => ['kind' => 'hall'], 'bounds' => ['min' => [-5, 0, -5], 'max' => [5, 4, 5]]];
        $file = ['area' => 'assets', 'itemid' => 9, 'filepath' => '/', 'filename' => 'own.glb'];
        foreach ([$scene['environment'], $kept, ['type' => 'model', 'file' => $file] + $kept] as $environment) {
            $stored = $environment;
            foreach (['url', 'walk', 'floor', 'previewurl', 'env'] as $key) {
                $stored[$key] = 'https://example.invalid/' . $key;
            }
            $stored['ambient'] = ['url' => 'https://example.invalid/sound.mp3', 'gain' => 1];
            $stored['props'] = ['p' => ['url' => 'https://example.invalid/prop.glb']];
            $sent = scene_formatter::prepare_scene(['environment' => $stored] + $scene, $fx->context)['environment'];
            $saved = \mod_vrroom\local\editor\editor_manager::strip_runtime_keys(['environment' => $stored])['environment'];
            foreach ([$sent, $saved] as $result) {
                $this->assertStringNotContainsString('example.invalid', json_encode($result, JSON_UNESCAPED_SLASHES));
                $this->assertSame([], array_diff_key($environment, $result), 'what the editor sets stays');
            }
            $this->assertSame($environment, $saved);
        }
    }

    /**
     * A thing with the standard physical settings stays one on its way to the page: an empty object, not an empty list.
     */
    public function test_standard_physics_is_an_object(): void {
        $fx = $this->setup_activity();
        $scene = self::photo_scene();
        $scene['props'] = [['id' => 'cup', 'name' => 'Cup', 'physics' => []]];
        $sent = json_decode(json_encode(scene_formatter::prepare_scene($scene, $fx->context)));
        $this->assertIsObject($sent->props[0]->physics);
    }

    /**
     * The follow view's stored choice as the viewer takes it: off, either shoulder, or the whole avatar from further back
     * (owner, 2026-12-15); anything else is off.
     */
    public function test_follow_choices(): void {
        $this->assertSame(0, scene_formatter::follow(0));
        $this->assertSame(1, scene_formatter::follow('1'));
        $this->assertSame(2, scene_formatter::follow(2));
        $this->assertSame(3, scene_formatter::follow('3'));
        $this->assertSame(0, scene_formatter::follow(4));
        $this->assertSame(0, scene_formatter::follow('whole'));
    }

    /**
     * A goal's hint is said to students: filtered and plain like everything else people say.
     */
    public function test_goal_hint_is_plain(): void {
        $fx = $this->setup_activity();
        $scene = ['id' => 'room', 'name' => 'Room', 'interactables' => [['id' => 'machine', 'kind' => 'exhibit',
            'name' => 'Orrery', 'position' => [0, 0, 0], 'builtin' => 'orrery', 'stuck' => '<i>Stuck</i> &amp; shut', 'goals' => [
                ['id' => 'g1', 'when' => [['of' => 'day', 'is' => 1]],
                    'hint' => ['text' => '<b>Cut</b> &amp; look', 'by' => 'pia']],
                ['id' => 'g2', 'when' => [['of' => 'day', 'is' => 2]]]]]]];
        $item = scene_formatter::prepare_scene($scene, $fx->context)['interactables'][0];
        $this->assertSame('Stuck & shut', $item['stuck']);
        $goals = $item['goals'];
        $this->assertSame(['text' => 'Cut & look', 'by' => 'pia'], $goals[0]['hint']);
        $this->assertArrayNotHasKey('hint', $goals[1]);
    }

    /**
     * A line in passing is plain text too, and somebody silent stays without a conversation.
     */
    public function test_a_line_in_passing_is_plain(): void {
        $jogger = ['id' => 'c-jogger', 'name' => 'Jogger', 'passing' => '<b>I must</b> go &amp; run'];
        $people = scene_formatter::prepare_characters([$jogger], \context_system::instance());
        $this->assertSame([['id' => 'c-jogger', 'name' => 'Jogger', 'passing' => 'I must go & run']], $people);
    }
}
