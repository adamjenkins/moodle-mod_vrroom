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

use mod_vrroom\local\scene\scene_validator;

/**
 * Exhibit packages (slices 2 and 3): reading and refusing them, keeping them, describing them, their event ids, an
 * exhibit placed in a room, the cutaway and explode keys, the open-part warning, readouts, an inside (the test vessel),
 * and removing unused packages.
 *
 * The valid package is the plain test exhibit (tests/fixtures/test-pump-0.3.0.vrpack, made by the room kit:
 * dev-docs/mavr/moodle-mod_vrroom/exhibits/test-pump/make.py); each broken one is it changed in one way.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
#[\PHPUnit\Framework\Attributes\CoversClass(package_reader::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(exhibit_view::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(glb_inspector::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(package_store::class)]
#[\PHPUnit\Framework\Attributes\CoversClass(scene_validator::class)]
final class exhibit_test extends \advanced_testcase {
    /**
     * A copy of the test pump, changed by a callback.
     *
     * @param callable|null $change Gets the open \ZipArchive and package.json as an array (to change).
     * @param string $fixture The test package (the pump; test-vessel-0.1.1 for an inside).
     * @return string The .vrpack file.
     */
    private function pump(?callable $change = null, string $fixture = 'test-pump-0.3.0'): string {
        $copy = make_request_directory() . '/pump.vrpack';
        copy(__DIR__ . "/../../fixtures/{$fixture}.vrpack", $copy);
        if ($change) {
            $zip = new \ZipArchive();
            $this->assertTrue($zip->open($copy));
            $package = json_decode($zip->getFromName('package.json'), true);
            $change($zip, $package);
            $zip->addFromString('package.json', json_encode($package));
            $zip->close();
        }
        return $copy;
    }

    /**
     * The test gas (slice 7): its simulation read with the package's limits, its readouts from the simulation, and the
     * description the viewer gets (the module here, its parameters titled, an hour's clock with no clip); then what is
     * refused, and a module the site lacks kept with a warning ("needs the simulation module").
     */
    public function test_gas_simulation_reads_and_refusals(): void {
        $this->resetAfterTest();
        $read = package_reader::read($this->pump(null, 'test-gas-0.1.0'), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $sim = $read['exhibit']['sim'];
        $this->assertSame('particles', $sim['module']);
        $this->assertSame(1, $sim['version']);
        $this->assertSame(['min' => 150.0, 'max' => 600.0, 'default' => 300.0], $sim['params']['temperature']);
        $this->assertSame(['min' => 0.4, 'max' => 1.0, 'default' => 1.0], $sim['params']['volume']);
        $this->assertSame(['pressure', 'speed'], array_column($read['exhibit']['readouts'], 'id'));
        $this->assertSame('sim', $read['exhibit']['readouts'][0]['source']);
        $this->assertSame('meanspeed', $read['exhibit']['readouts'][1]['output']);
        $this->assertSame([0.0, 1000.0], $read['exhibit']['readouts'][0]['range']);

        $view = \mod_vrroom\local\sim\registry::describe($sim);
        $this->assertTrue($view['available']);
        $this->assertSame('measured', $view['kind']);
        $this->assertSame(['particles', 'temperature', 'volume'], array_column($view['params'], 'id'));
        $this->assertSame('Temperature', $view['params'][1]['title']);
        $this->assertSame(150.0, $view['params'][1]['min']);
        $this->assertSame(['pressure', 'meanspeed'], array_column($view['outputs'], 'id'));

        $cases = [
            'within the module\'s 100 to 1000' => function ($zip, &$package) {
                $package['sim']['params']['temperature']['max'] = 5000;
            },
            'is not a parameter of this module' => function ($zip, &$package) {
                $package['sim']['params']['gravity'] = ['min' => 1, 'max' => 2, 'default' => 1];
            },
            'must be between its min' => function ($zip, &$package) {
                $package['sim']['params']['volume']['default'] = 0.2;
            },
            'must be 1: this site\'s particles module is version 1' => function ($zip, &$package) {
                $package['sim']['version'] = 2;
            },
            'must lie within the exhibit\'s size' => function ($zip, &$package) {
                $package['sim']['box']['size'][0] = 3;
            },
            'must name an output of the simulation (pressure, meanspeed)' => function ($zip, &$package) {
                $package['readouts'][0]['output'] = 'density';
            },
            'have no graph over a loop' => function ($zip, &$package) {
                $package['readouts'][0]['show'] = ['graph'];
            },
            'must be [lowest, highest]' => function ($zip, &$package) {
                $package['readouts'][0]['range'] = [10, 5];
            },
            'must ask for the same version of particles' => function ($zip, &$package) {
                $package['requires']['sim']['particles'] = '2';
            },
        ];
        foreach ($cases as $expected => $change) {
            $this->assertStringContainsString($expected, $this->refusal($this->pump($change, 'test-gas-0.1.0')), $expected);
        }

        // A module this site does not have: kept, with a warning, and described as not available.
        $read = package_reader::read($this->pump(function ($zip, &$package) {
            $package['sim']['module'] = 'nosuchsim';
            unset($package['requires']);
            $package['readouts'] = [];
        }, 'test-gas-0.1.0'), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertStringContainsString('needs the simulation module nosuchsim', json_encode($read['warnings']));
        $this->assertFalse(\mod_vrroom\local\sim\registry::describe($read['exhibit']['sim'])['available']);
    }

    /**
     * A value of another kind than its key wants (a list where a word belongs) is refused like any other, wherever it stands:
     * the check never breaks off.
     */
    public function test_values_of_another_kind_refused(): void {
        $package = null;
        $this->pump(function ($zip, &$own) use (&$package) {
            $package = $own;
        });
        $ways = [];
        $walk = function (array $value, array $way) use (&$walk, &$ways): void {
            foreach ($value as $key => $one) {
                $ways[] = [...$way, $key];
                if (is_array($one) && count($way) < 4) {
                    $walk($one, [...$way, $key]);
                }
            }
        };
        $walk($package, []);
        $this->assertGreaterThan(40, count($ways));
        $ways[] = ['parts', 0, 'layer'];
        $ways[] = ['requires'];
        foreach ($ways as $way) {
            foreach ([[], ['x' => [1]], [['a']], true, 7] as $wrong) {
                $zip = $this->pump(function ($zip, &$package) use ($way, $wrong) {
                    $at = &$package;
                    foreach ($way as $key) {
                        $at = &$at[$key];
                    }
                    $at = $wrong;
                });
                $read = package_reader::read($zip, make_request_directory());
                $this->assertSame($read['ok'], $read['errors'] === [], json_encode([$way, $wrong]));
            }
        }
        $refused = $this->refusal($this->pump(function ($zip, &$package) {
            $package['parts'][1]['layer'] = ['x'];
        }));
        $this->assertStringContainsString('must be the id of one of the layers', $refused);
    }

    /**
     * The refusal messages of a package, one string.
     *
     * @param string $zip The package.
     * @return string
     */
    private function refusal(string $zip): string {
        $read = package_reader::read($zip, make_request_directory());
        $this->assertFalse($read['ok']);
        return implode("\n", array_map(fn($e) => "{$e['file']} {$e['key']}: {$e['message']}", $read['errors']));
    }

    public function test_pump_reads(): void {
        $read = package_reader::read($this->pump(), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertSame([], $read['room']);
        $exhibit = $read['exhibit'];
        $this->assertSame('models/pump.glb', $exhibit['model']);
        $this->assertSame(['Cylinder', 'Piston', 'InletValve', 'OutletValve'], array_column($exhibit['parts'], 'node'));
        $this->assertSame(['Stroke'], $exhibit['time']['clips']);
        $this->assertSame(['intake', 'delivery'], array_column($exhibit['time']['markers'], 'id'));
        $this->assertSame(2.0, $exhibit['time']['loop']);
        // Slice 3: one plane across the front, the piston kept whole; four parts move apart.
        $this->assertSame([['axis' => 'z', 'min' => -0.2, 'max' => 0.2]], $exhibit['cut']['planes']);
        $this->assertSame(['Piston'], $exhibit['cut']['keep']);
        $this->assertSame(['Cylinder', 'Piston', 'InletValve', 'OutletValve'], array_keys($exhibit['explode']['parts']));
        $this->assertSame([0.0, 1.0, 0.0], array_map('floatval', $exhibit['explode']['parts']['Piston']['dir']));
        // Every part that can be cut is closed: nothing to warn about.
        $this->assertSame([], $read['warnings']);
        // Slice 4: the pressure in the cylinder, read off the clip's time.
        $this->assertSame(['pressure'], array_column($exhibit['readouts'], 'id'));
        $this->assertSame('kPa', $exhibit['readouts'][0]['unit']);
        $this->assertSame([1.0, 240.0], $exhibit['readouts'][0]['table'][5]);
        $this->assertSame(['gauge', 'graph', 'card'], $exhibit['readouts'][0]['show']);
    }

    public function test_broken_exhibits_refused(): void {
        $cases = [
            'must name a node of the model' => function ($zip, &$package) {
                $package['parts'][0]['node'] = 'NoSuchNode';
            },
            'must list clips of the model' => function ($zip, &$package) {
                $package['time']['clips'] = ['Spin'];
            },
            'within the loop' => function ($zip, &$package) {
                $package['time']['markers'][1]['t'] = 9.0;
            },
            'must be the id of one of the layers' => function ($zip, &$package) {
                $package['parts'][1]['layer'] = 'nolayer';
            },
            'must be the module\'s major version' => function ($zip, &$package) {
                $package['sim'] = ['module' => 'particles'];
            },
            'a free plane is not shown by this version' => function ($zip, &$package) {
                $package['cut']['planes'] = 'free';
            },
            'min below max' => function ($zip, &$package) {
                $package['cut']['planes'][0] = ['axis' => 'w', 'min' => 1, 'max' => 0];
            },
            'must list part nodes' => function ($zip, &$package) {
                $package['cut']['keep'] = ['Nowhere'];
            },
            'must be a part node with' => function ($zip, &$package) {
                $package['explode']['parts']['Piston']['dir'] = [0, 0, 0];
            },
            'needs the exhibit\'s sim' => function ($zip, &$package) {
                $package['readouts'][0]['source'] = 'sim';
            },
            'the seconds rising within the loop' => function ($zip, &$package) {
                $package['readouts'][0]['table'][2][0] = 0.05;
            },
            'rows [seconds, value]' => function ($zip, &$package) {
                $package['readouts'][0]['table'] = [[0, 1], [9, 2]];
            },
            'a unit in plain text' => function ($zip, &$package) {
                $package['readouts'][0]['unit'] = '<b>kPa</b>';
            },
            'how it is shown' => function ($zip, &$package) {
                $package['readouts'][0]['show'] = ['dial'];
            },
            'needs the exhibit\'s time' => function ($zip, &$package) {
                unset($package['time']);
            },
        ];
        foreach ($cases as $expected => $change) {
            $this->assertStringContainsString($expected, $this->refusal($this->pump($change)), $expected);
        }
    }

    public function test_vessel_inside_reads_and_refusals(): void {
        $read = package_reader::read($this->pump(null, 'test-vessel-0.1.1'), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $inside = $read['exhibit']['inside'];
        $this->assertSame('models/inside.glb', $inside['model']);
        $this->assertSame('models/inside-walk.glb', $inside['walk']);
        $this->assertSame(60.0, $inside['scale']);
        $this->assertSame(['position' => [0.0, 0.0, 13.0], 'yaw' => 0.0], $inside['entry']);
        $this->assertSame(['along'], array_column($inside['rides'], 'id'));
        $this->assertCount(5, $inside['rides'][0]['path']);
        $this->assertSame(180.0, $inside['still']['yaw']);

        $cases = [
            'not the exhibit\'s' => function ($zip, &$package) {
                $package['inside']['model'] = 'models/vessel.glb';
            },
            'walk mesh in the package' => function ($zip, &$package) {
                $package['inside']['walk'] = 'models/nowhere.glb';
            },
            'metres a second, above 0' => function ($zip, &$package) {
                $package['inside']['rides'][0]['speed'] = 0;
            },
            'must be 2 or more points' => function ($zip, &$package) {
                $package['inside']['rides'][0]['path'] = [[0, 0, 0], [0, 0, 9999]];
            },
            'inside.entry' => function ($zip, &$package) {
                unset($package['inside']['entry']);
            },
            'how many times bigger' => function ($zip, &$package) {
                $package['inside']['scale'] = 0;
            },
        ];
        foreach ($cases as $expected => $change) {
            $this->assertStringContainsString($expected, $this->refusal($this->pump($change, 'test-vessel-0.1.1')), $expected);
        }

        // Its event ids: going inside, each ride ridden.
        $ids = exhibit_view::event_ids('x-1', ['exhibit' => $read['exhibit']]);
        $this->assertSame(['x-1-inside', 'x-1-ride-along'], array_slice($ids, -2));
        $this->assertLessThanOrEqual(64, strlen(exhibit_view::inside_id(str_repeat('a', 70))));
    }

    /**
     * Goals set for a placed exhibit: their form.
     */
    public function test_goals_are_checked(): void {
        $this->resetAfterTest();
        $errors = function ($goals): array {
            $scene = ['id' => 'scene1', 'name' => 'Fair', 'environment' => ['type' => 'preset', 'preset' => 'hall'],
                'spawn' => [['id' => 's1', 'position' => [0, 0, 0], 'yaw' => 0]],
                'interactables' => [['id' => 'gas', 'kind' => 'exhibit', 'builtin' => 'particles', 'name' => 'Gas',
                'position' => [0, 0, 0], 'goals' => $goals]]];
            return array_values(array_filter(scene_validator::validate($scene), fn($e) => str_contains($e, 'interactables')));
        };
        $goal = ['id' => 'g1', 'when' => [['of' => 'temperature', 'is' => 300, 'within' => 5], ['of' => 'pressure', 'min' => 2]],
            'hold' => 2, 'set' => ['temperature' => 200], 'asked' => 'pia-Job',
            'hint' => ['text' => 'Look at the gauge.', 'by' => 'pia', 'after' => 30]];
        $this->assertSame([], $errors([$goal, ['id' => 'g2', 'or' => [$goal['when']]] + $goal]));
        $this->assertSame([], $errors([]));
        $wrong = [
            'list' => ['a' => $goal],
            'too many' => array_map(fn($n) => ['id' => "g{$n}"] + $goal, range(1, scene_validator::MAX_GOALS + 1)),
            'same id twice' => [$goal, $goal],
            'id with a dot' => [['id' => 'g.1'] + $goal],
            'hold' => [['hold' => -1] + $goal],
            'nothing asked' => [['when' => []] + $goal],
            'no number' => [['when' => [['of' => 'pressure', 'is' => '2']]] + $goal],
            'a number and a range' => [['when' => [['of' => 'pressure', 'is' => 2, 'max' => 3]]] + $goal],
            'range upside down' => [['when' => [['of' => 'pressure', 'min' => 3, 'max' => 2]]] + $goal],
            'nothing compared' => [['when' => [['of' => 'pressure']]] + $goal],
            'set' => [['set' => ['temperature' => 'hot']] + $goal],
            'or, not a list of lists' => [['or' => $goal['when'][0]] + $goal],
            'asked by nobody' => [['asked' => 'pia Job'] + $goal],
            'hint without words' => [['hint' => ['by' => 'pia']] + $goal],
            'hint at once' => [['hint' => ['text' => 'Look!', 'after' => 0]] + $goal],
            'an empty other way' => [['or' => [[]]] + $goal],
        ];
        foreach ($wrong as $what => $goals) {
            $this->assertCount(1, $errors($goals), $what);
        }
    }

    /**
     * What an exhibit sets going: its form, and that an import renames it with the thing it names.
     */
    public function test_drives_are_checked(): void {
        $this->resetAfterTest();
        $errors = function ($drives, $stuck = 'The crank is stuck.'): array {
            $scene = ['id' => 'scene1', 'name' => 'Fair', 'environment' => ['type' => 'preset', 'preset' => 'hall'],
                'spawn' => [['id' => 's1', 'position' => [0, 0, 0], 'yaw' => 0]],
                'interactables' => [['id' => 'crank', 'kind' => 'exhibit', 'builtin' => 'numbers', 'variant' => 'crank',
                'name' => 'Crank', 'position' => [0, 0, 0], 'drives' => $drives, 'stuck' => $stuck]]];
            return array_values(array_filter(scene_validator::validate($scene), fn($e) => str_contains($e, 'interactables')));
        };
        $drive = ['object' => 'wheel', 'part' => 'rotor', 'axis' => 'z', 'speed' => -2, 'lamps' => true];
        $this->assertSame([], $errors([$drive, ['object' => 'lights', 'speed' => 0.5]]));
        $this->assertSame([], $errors([]));
        $wrong = [
            'list' => ['a' => $drive],
            'too many' => array_fill(0, scene_validator::MAX_DRIVES + 1, $drive),
            'no thing' => [['object' => ''] + $drive],
            'an empty part' => [['part' => ' '] + $drive],
            'axis' => [['axis' => 'w'] + $drive],
            'no speed' => [['speed' => 0] + $drive],
            'too fast' => [['speed' => 121] + $drive],
            'lamps' => [['lamps' => 'yes'] + $drive],
            'no object' => ['wheel'],
        ];
        foreach ($wrong as $what => $drives) {
            $this->assertCount(1, $errors($drives), $what);
        }
        foreach ([7, ['Stuck'], str_repeat('a', scene_validator::MAX_GOAL_HINT + 1)] as $stuck) {
            $this->assertCount(1, $errors([$drive], $stuck));
        }
        $this->assertContains(['interactables[].drives[].object', 'object'], \mod_vrroom\local\scene\id_paths::scene());
        $this->assertTrue(exhibit_view::describe_builtin('numbers', 'crank')['drives']);
        $this->assertFalse(exhibit_view::describe_builtin('numbers', 'pizza')['drives']);
    }

    /**
     * What a placed exhibit can send: its own events and one for each goal, a room's own machine too; and what a goal may name.
     */
    public function test_goals_of_a_placed_exhibit(): void {
        $this->resetAfterTest();
        $item = ['id' => 'gas', 'kind' => 'exhibit', 'builtin' => 'particles', 'goals' => [
            ['id' => 'g1', 'when' => [['of' => 'temperature', 'is' => 300], ['of' => 'pressure', 'min' => 2]]],
            ['id' => 'warm-again', 'when' => [['of' => 'temperature', 'is' => 400]], 'set' => ['temperature' => 200]]]];
        $described = exhibit_view::describe_builtin('particles');
        if ($described === null) {
            // The module brings no exhibit of its own: nothing of that name can be placed, so nothing can be sent.
            $this->assertSame([], exhibit_view::placed_event_ids($item, 0));
            $item['builtin'] = 'orrery';
            $described = exhibit_view::describe_builtin('orrery');
        }
        $ids = exhibit_view::placed_event_ids($item, 0);
        $this->assertContains('gas', $ids);
        $this->assertContains('gas-goal-g1', $ids);
        $this->assertContains('gas-goal-warm-again', $ids);
        $this->assertNotContains('gas-goal-g2', $ids);

        $sim = $described['sim'];
        $param = $sim['params'][0];
        $goals = [['id' => 'g1', 'when' => [['of' => $param['id'], 'is' => $param['min']]],
            'set' => [$param['id'] => $param['max']]]];
        $this->assertNull(exhibit_view::goal_fault(['goals' => $goals] + $item, $described));
        $goals[0]['set'][$param['id']] = $param['max'] + 1;
        $this->assertSame("g1: {$param['id']}", exhibit_view::goal_fault(['goals' => $goals] + $item, $described));
        $goals[0]['set'] = [];
        $goals[0]['or'] = [[['of' => 'slices', 'is' => 3]]];
        $this->assertSame('g1: slices', exhibit_view::goal_fault(['goals' => $goals] + $item, $described));
    }

    /**
     * Ranges nothing in VR room needs are advice, not refusals (owner's rule on limits, 2026-12-05): a tiny exhibit, a
     * very short loop, more than 8 speeds, more than one cut plane, a part exploded far, a fast ride and an inside shown
     * smaller. What the live state cannot carry is still refused: a size over 20 m, a loop over an hour, a speed over 16.
     */
    public function test_ranges_warned_not_refused(): void {
        $warned = [
            'size' => function ($zip, &$package) {
                $package['size'][0] = 0.01;
            },
            'time.loop' => function ($zip, &$package) {
                $package['time']['loop'] = 0.05;
                unset($package['time']['markers']);
                // A readout's table runs past so short a loop, which is refused (not warned): leave those out here.
                $package['readouts'] = array_values(array_filter(
                    $package['readouts'] ?? [],
                    fn($readout) => !isset($readout['table'])
                ));
            },
            'time.speeds' => function ($zip, &$package) {
                $package['time']['speeds'] = [0.1, 0.25, 0.5, 1, 2, 3, 4, 8, 16];
            },
            'cut.planes' => function ($zip, &$package) {
                $package['cut']['planes'][] = ['axis' => 'x', 'min' => -0.1, 'max' => 0.1];
            },
            'explode.parts.Piston' => function ($zip, &$package) {
                $package['explode']['parts']['Piston']['dist'] = 6;
            },
        ];
        foreach ($warned as $key => $change) {
            $read = package_reader::read($this->pump($change), make_request_directory());
            $this->assertTrue($read['ok'], $key . ': ' . json_encode($read['errors']));
            $this->assertContains($key, array_column($read['warnings'], 'key'), $key);
        }
        foreach (['inside.rides[0].speed' => 9, 'inside.scale' => 0.5] as $key => $value) {
            $read = package_reader::read($this->pump(function ($zip, &$package) use ($key, $value) {
                if ($key === 'inside.scale') {
                    $package['inside']['scale'] = $value;
                } else {
                    $package['inside']['rides'][0]['speed'] = $value;
                }
            }, 'test-vessel-0.1.1'), make_request_directory());
            $this->assertTrue($read['ok'], $key . ': ' . json_encode($read['errors']));
            $this->assertContains($key, array_column($read['warnings'], 'key'), $key);
        }
        $refused = [
            'at most 20' => function ($zip, &$package) {
                $package['size'][0] = 21;
            },
            'at most 3600' => function ($zip, &$package) {
                $package['time']['loop'] = 4000;
            },
            'at most 16' => function ($zip, &$package) {
                $package['time']['speeds'] = [1, 32];
            },
        ];
        foreach ($refused as $expected => $change) {
            $this->assertStringContainsString($expected, $this->refusal($this->pump($change)), $expected);
        }
    }

    public function test_open_part_warned_not_refused(): void {
        // The piston is not closed (its cylinder has no bottom): cut, it would show gaps.
        $read = package_reader::read($this->pump(function ($zip, &$package) {
            $package['cut']['keep'] = [];
        }), make_request_directory());
        $this->assertTrue($read['ok'], json_encode($read['errors']));
        $this->assertCount(1, $read['warnings']);
        $this->assertSame('Piston', $read['warnings'][0]['key']);
        $this->assertStringContainsString('is not closed', $read['warnings'][0]['message']);
        $this->assertSame(['Piston'], array_keys($read['exhibit']['open']));
    }

    public function test_store_describe_and_event_ids(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $other = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $id = package_store::upload($this->pump(), (int)$vrroom->id, 2)['id'];
        $this->assertSame('exhibit', $DB->get_field('vrroom_packages', 'kind', ['id' => $id]));

        // The activity may use it; another activity may not.
        $row = exhibit_view::package_of('pkg' . $id, (int)$vrroom->id);
        $this->assertNotNull($row);
        $this->assertNull(exhibit_view::package_of('pkg' . $id, (int)$other->id));
        $this->assertNull(exhibit_view::package_of('room1', (int)$vrroom->id));
        $this->assertCount(1, package_store::exhibits((int)$vrroom->id));
        $this->assertCount(0, package_store::exhibits((int)$other->id));

        $described = exhibit_view::describe($row);
        $this->assertSame('Test pump', $described['title']);
        $this->assertSame('Outlet valve', $described['parts'][3]['title']);
        $this->assertSame('Delivery', $described['time']['markers'][1]['title']);
        $this->assertStringContainsString('/mod/vrroom/packagefile.php/' . $id . '/', $described['url']);
        $this->assertStringEndsWith('/models/pump.glb', $described['url']);
        $this->assertSame([0.0, 0.0, -1.0], array_map('floatval', $described['explode']['parts']['Cylinder']['dir']));
        $this->assertSame('#c0392b', $described['cut']['cap']);
        $this->assertSame([], $described['open']);
        $this->assertSame('Pressure in the cylinder', $described['readouts'][0]['title']);
        $this->assertSame([0.0, 100.0], $described['readouts'][0]['table'][0]);

        $ids = exhibit_view::event_ids('x-1', $row->data);
        $this->assertSame(['x-1', 'x-1-part-cylinder', 'x-1-part-piston', 'x-1-part-inletvalve', 'x-1-part-outletvalve',
            'x-1-marker-intake', 'x-1-marker-delivery', 'x-1-readout-pressure'], $ids);
        $long = exhibit_view::event_id(str_repeat('a', 40), 'marker', 'a-very-long-marker-name');
        $this->assertLessThanOrEqual(64, strlen($long));
        $this->assertMatchesRegularExpression(scene_validator::ID_PATTERN, $long);
    }

    public function test_unused_packages_found(): void {
        global $DB;
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $used = package_store::upload($this->pump(), (int)$vrroom->id, 2)['id'];
        $unused = package_store::upload($this->pump(), (int)$vrroom->id, 2)['id'];
        $library = package_store::upload($this->pump(), 0, 2)['id'];
        $row = $DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'id', '*', 0, 1);
        $row = reset($row);
        $scene = json_decode($row->scenejson, true);
        $scene['interactables'][] = ['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => [0, 0, 0],
            'package' => 'pkg' . $used];
        $DB->set_field('vrroom_scenes', 'scenejson', json_encode($scene), ['id' => $row->id]);

        $notes = \mod_vrroom\local\unused_files::mark((int)$vrroom->id, \context_module::instance($vrroom->cmid));
        // Neither the placed one nor the site library's.
        $this->assertSame([(int)$unused], array_map('intval', array_values(array_column($notes, 'itemid'))));
        $this->assertTrue($DB->record_exists('vrroom_packages', ['id' => $library]));
    }

    public function test_room_refuses_an_exhibit_file(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $errors = [];
        $draft = file_get_unused_draft_itemid();
        get_file_storage()->create_file_from_pathname(['contextid' => \context_user::instance(2)->id, 'component' => 'user',
            'filearea' => 'draft', 'itemid' => $draft, 'filepath' => '/', 'filename' => 'pump.vrpack'], $this->pump());
        package_form::validate(['env' => package_form::CHOICE, 'file' => $draft], 'file', 'env', $errors);
        $this->assertSame(get_string('packageisexhibit', 'mod_vrroom'), $errors['file']);
    }

    public function test_exhibit_item_validated(): void {
        $item = ['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => [0, 0, 0], 'package' => 'pkg7',
            'tools' => ['parts' => true, 'time' => false, 'cut' => true, 'xray' => false, 'explode' => true],
            'opens_with' => ['t' => 1.0, 'speed' => 0.5, 'paused' => true, 'layers' => ['casing'], 'xray' => ['casing'],
                'cut' => 0.05, 'explode' => 0.5],
            'follow' => false, 'plinth' => 0.75];
        $scene = ['id' => 'scene1', 'name' => 'Room', 'environment' => ['type' => 'preset', 'preset' => 'hall'],
            'spawn' => [['id' => 's1', 'position' => [0, 0, 0], 'yaw' => 0]], 'interactables' => [$item]];
        $this->assertSame([], array_values(array_filter(
            scene_validator::validate($scene),
            fn($e) => str_contains($e, 'interactables')
        )));
        $bad = $scene;
        $bad['interactables'][0] = array_merge($item, ['package' => 'room1', 'tools' => ['sim' => true],
            'opens_with' => ['speed' => 99, 'explode' => 2, 'cut' => 'x'], 'follow' => 'yes', 'plinth' => 3]);
        $errors = implode("\n", scene_validator::validate($bad));
        $expected = ['package must name an exhibit package', 'tools: sim', 'opens_with.speed', 'opens_with.explode',
            'opens_with.cut', 'follow must be', 'plinth must be'];
        foreach ($expected as $message) {
            $this->assertStringContainsString($message, $errors);
        }
    }

    /**
     * A simulation may open on up to 16 values (an eclipse with the pin, the Moon and the view), each still checked.
     */
    public function test_exhibit_opens_with_sim_takes_sixteen_values(): void {
        $item = ['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Orrery', 'position' => [0, 0, 0], 'package' => 'pkg7'];
        $scene = ['id' => 'scene1', 'name' => 'Room', 'environment' => ['type' => 'preset', 'preset' => 'hall'],
            'spawn' => [['id' => 's1', 'position' => [0, 0, 0], 'yaw' => 0]], 'interactables' => [$item]];
        $errorsof = function (array $sim) use ($scene, $item): array {
            $scene['interactables'][0] = $item + ['opens_with' => ['sim' => $sim]];
            return array_values(array_filter(scene_validator::validate($scene), fn($e) => str_contains($e, 'opens_with.sim')));
        };
        $eclipse = ['day' => 203, 'year' => 2028, 'hour' => 2.6, 'latitude' => -33.87, 'longitude' => 151.21, 'follow' => 1,
            'moon' => 1, 'view' => 2];
        $this->assertSame([], $errorsof($eclipse), 'eight values: the eclipse over Sydney with the Moon and the view');
        $sixteen = [];
        foreach (range(1, 16) as $n) {
            $sixteen['p' . $n] = $n;
        }
        $this->assertSame([], $errorsof($sixteen), 'sixteen values');
        $this->assertNotEmpty($errorsof($sixteen + ['p17' => 17]), 'seventeen values are too many');
        $this->assertNotEmpty($errorsof(['day' => 203, 'Bad-Key' => 1]), 'a key that is not a parameter id');
        $this->assertNotEmpty($errorsof(['day' => 'noon']), 'a value that is not a number');
    }

    /**
     * Security (audit since 0.2.7, 2026-12-15): a room that names another course's exhibit package (pkg<id>) gets
     * none of its parts as things a task may name; the cross-check read any package by id. Its own activity's package and
     * the site library's still give their parts.
     */
    public function test_parts_of_another_course_exhibit_are_not_offered(): void {
        $this->resetAfterTest();
        $this->setAdminUser();
        $course = $this->getDataGenerator()->create_course(['summary' => '']);
        $othercourse = $this->getDataGenerator()->create_course(['summary' => '']);
        $vrroom = $this->getDataGenerator()->create_module('vrroom', ['course' => $course->id]);
        $foreign = $this->getDataGenerator()->create_module('vrroom', ['course' => $othercourse->id]);
        $theirs = package_store::upload($this->pump(), (int)$foreign->id, 2)['id'];
        $own = package_store::upload($this->pump(), (int)$vrroom->id, 2)['id'];
        $context = \context_module::instance((int)$vrroom->cmid);

        $missing = function (int $packageid) use ($context, $vrroom): array {
            $scenes = [['id' => 'room1', 'zones' => [], 'spawn' => [], 'props' => [], 'characters' => [],
                'interactables' => [['id' => 'x-1', 'kind' => 'exhibit', 'name' => 'Pump', 'position' => [0, 0, 0],
                    'package' => 'pkg' . $packageid]]]];
            $graph = ['objectives' => [['id' => 'look', 'type' => 'interact', 'title' => 'Look at the outlet valve',
                'target' => 'x-1-part-outletvalve']]];
            return array_column(
                \mod_vrroom\local\editor\editor_manager::cross_check_details($scenes, $graph, null, $context, (int)$vrroom->id),
                'missing'
            );
        };
        // Control: the activity's own pump gives its outlet valve.
        $this->assertNotContains('x-1-part-outletvalve', $missing($own));
        // Another course's pump does not.
        $this->assertContains('x-1-part-outletvalve', $missing($theirs));
    }
}
