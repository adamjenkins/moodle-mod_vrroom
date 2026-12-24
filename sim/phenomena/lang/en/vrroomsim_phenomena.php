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
 * English strings for the Phenomena simulation module.
 *
 * @package    vrroomsim_phenomena
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$string['about_earthquake'] = 'The waves are sped up: in real life P needs about 20 minutes to cross the Earth. The earthquake is placed at the surface; real ones happen at the surface and deeper. Only the main waves are drawn. Real records show many more, from waves that bounce and change their type, and waves that run along the surface are left out. The Earth is drawn as perfect shells; real rock varies from place to place. The edges of the shadows are about right, and other waves do reach the P shadow. Beyond about 116 degrees weak waves still creep round the core, but only P through the core is shown there: so P seems to come some minutes later all at once. The shaking is drawn far larger than in reality. The times are calculated from a model of the Earth, those of the P waves that creep round the core too. The record shows when a wave comes, not how strong it is: all are drawn alike, though waves that creep round the core are weak in reality.';
$string['about_engine'] = 'The measures are those of a 1.6 litre car engine (Mazda B6). It is shown 100 times slower than it runs, and about three times its size. The colours show the gas: blue is fresh, orange is burning, grey is burnt. Real gas is mostly invisible. The valve timing is fixed; many newer engines change it while they run. The spark timing is an example; a real engine changes it all the time. The valves, the distance between the cylinders and the outside are drawn plainly, and the side the intake is on is a choice. Ports, cooling, oil and the fuel system are not shown.';
$string['choice_labels_0'] = 'Hidden';
$string['choice_labels_1'] = 'Shown';
$string['layer_earthquake_earth'] = 'Earth';
$string['layer_earthquake_p'] = 'P waves';
$string['layer_earthquake_record'] = 'Station and record';
$string['layer_earthquake_s'] = 'S waves';
$string['layer_earthquake_shadows'] = 'Shadows';
$string['layer_engine_casing'] = 'Block and head';
$string['layer_engine_drive'] = 'Timing belt';
$string['layer_engine_gas'] = 'Gas';
$string['layer_engine_valves'] = 'Camshafts and valves';
$string['layer_engine_works'] = 'Crankshaft and pistons';
$string['moment_earthquake_p60'] = 'P at 60°';
$string['moment_earthquake_p90'] = 'P at 90°';
$string['moment_earthquake_pcore'] = 'P at the core';
$string['moment_earthquake_pfar'] = 'P at the far side';
$string['moment_earthquake_quake'] = 'Earthquake';
$string['moment_earthquake_s60'] = 'S at 60°';
$string['moment_earthquake_s90'] = 'S at 90°';
$string['moment_earthquake_score'] = 'S stops at the core';
$string['moment_earthquake_shadows'] = 'The shadows';
$string['moment_engine_blowdown'] = 'Exhaust valves open';
$string['moment_engine_bottom'] = 'Bottom';
$string['moment_engine_burn'] = 'Power stroke begins';
$string['moment_engine_closed'] = 'Intake valves close';
$string['moment_engine_overlap'] = 'All valves open';
$string['moment_engine_pressure'] = 'Highest pressure';
$string['moment_engine_spark'] = 'Spark';
$string['output_earthquake_came'] = 'Come so far, of the waves shown';
$string['output_earthquake_minutes'] = 'Time since the earthquake';
$string['output_earthquake_ptime'] = 'P comes after';
$string['output_earthquake_stime'] = 'S comes after';
$string['output_earthquake_sway'] = 'S at the station';
$string['output_earthquake_way'] = 'P at the station';
$string['output_engine_angle'] = 'Crank angle in the cycle';
$string['output_engine_exhaust'] = 'Exhaust valves';
$string['output_engine_intake'] = 'Intake valves';
$string['output_engine_piston'] = 'Piston below the top';
$string['output_engine_stroke1'] = 'Cylinder 1';
$string['output_engine_stroke2'] = 'Cylinder 2';
$string['output_engine_stroke3'] = 'Cylinder 3';
$string['output_engine_stroke4'] = 'Cylinder 4';
$string['output_faster'] = 'Faster than in reality';
$string['output_slower'] = 'Slower than in reality';
$string['param_earthquake_place'] = 'Place of the earthquake';
$string['param_earthquake_station'] = 'Station: distance from the earthquake';
$string['param_earthquake_view'] = 'Show';
$string['param_earthquake_waves'] = 'Waves';
$string['param_engine_advance'] = 'Spark before the top';
$string['param_engine_cylinder'] = 'Cylinder to follow';
$string['param_engine_speed'] = 'Engine speed';
$string['param_labels'] = 'Names';
$string['part_earthquake_crust'] = 'Crust';
$string['part_earthquake_innercore'] = 'Inner core';
$string['part_earthquake_mantle'] = 'Mantle';
$string['part_earthquake_outercore'] = 'Outer core';
$string['part_earthquake_pshadow'] = 'P shadow';
$string['part_earthquake_pwaves'] = 'P waves';
$string['part_earthquake_quake'] = 'Earthquake';
$string['part_earthquake_record'] = 'Record';
$string['part_earthquake_sshadow'] = 'S shadow';
$string['part_earthquake_station'] = 'Station';
$string['part_earthquake_swaves'] = 'S waves';
$string['part_engine_belt'] = 'Timing belt';
$string['part_engine_block'] = 'Engine block';
$string['part_engine_crankshaft'] = 'Crankshaft';
$string['part_engine_exhaustcam'] = 'Exhaust camshaft';
$string['part_engine_exhaustvalves'] = 'Exhaust valves';
$string['part_engine_gas'] = 'Gas';
$string['part_engine_head'] = 'Cylinder head';
$string['part_engine_intakecam'] = 'Intake camshaft';
$string['part_engine_intakevalves'] = 'Intake valves';
$string['part_engine_piston1'] = 'Piston 1';
$string['part_engine_piston2'] = 'Piston 2';
$string['part_engine_piston3'] = 'Piston 3';
$string['part_engine_piston4'] = 'Piston 4';
$string['part_engine_plugs'] = 'Spark plugs';
$string['part_engine_rods'] = 'Connecting rods';
$string['parttext_earthquake_crust'] = 'The thin outer layer. At this size it is thinner than the line that is drawn. There is a mark every 30°, counted from the earthquake.';
$string['parttext_earthquake_innercore'] = 'Solid. It begins at a depth of about 5150 km. In 1936 Inge Lehmann showed with earthquake waves that it is there.';
$string['parttext_earthquake_mantle'] = 'Solid rock, down to 2891 km. Waves get faster with depth here, so their paths curve back up.';
$string['parttext_earthquake_outercore'] = 'Liquid. S waves cannot pass through a liquid, so they stop at its edge. P waves slow down here and bend.';
$string['parttext_earthquake_pshadow'] = 'From about 104 to 140 degrees no direct P wave comes. The core has bent the waves away. Other waves still arrive here: some creep round the edge of the core, some come through the inner core.';
$string['parttext_earthquake_pwaves'] = 'They push and pull the ground along the way they travel. They are the fastest and come first. They pass through solids and liquids. The faint paths creep round the edge of the core, or come up in the P shadow through the inner core.';
$string['parttext_earthquake_quake'] = 'From here waves go out in all directions.';
$string['parttext_earthquake_record'] = 'What the station writes in 30 minutes, with a mark every five minutes. It writes only the waves you have chosen. P comes before S. In the S shadow no direct S comes.';
$string['parttext_earthquake_sshadow'] = 'Beyond about 104 degrees no direct S wave comes, right to the far side. The liquid outer core has stopped them.';
$string['parttext_earthquake_station'] = 'It writes down how the ground shakes. Its distance is the angle between it and the earthquake, seen from the middle of the Earth.';
$string['parttext_earthquake_swaves'] = 'They shake the ground across the way they travel. They are slower than P waves and pass through solids only. Their paths are dashed.';
$string['parttext_engine_belt'] = 'Drives the camshafts from the crankshaft, at half its speed.';
$string['parttext_engine_block'] = 'Holds the four cylinders and the crankshaft.';
$string['parttext_engine_crankshaft'] = 'Turns twice in one cycle. Its outer two pins stand opposite its inner two.';
$string['parttext_engine_exhaustcam'] = 'Turns once while the crankshaft turns twice. Its lobes push the exhaust valves open.';
$string['parttext_engine_exhaustvalves'] = 'Let the burnt gas out, two for each cylinder.';
$string['parttext_engine_gas'] = 'A flame travels through it from the spark plug. It does not explode all at once.';
$string['parttext_engine_head'] = 'Closes the cylinders at the top. The valves and spark plugs sit in it.';
$string['parttext_engine_intakecam'] = 'Turns once while the crankshaft turns twice. Its lobes push the intake valves open.';
$string['parttext_engine_intakevalves'] = 'Let the fresh mixture in, two for each cylinder.';
$string['parttext_engine_piston1'] = 'Moves together with piston 4, but is a full turn of the crankshaft apart from it in the cycle.';
$string['parttext_engine_piston2'] = 'Moves together with piston 3, but is a full turn of the crankshaft apart from it in the cycle.';
$string['parttext_engine_piston3'] = 'Moves together with piston 2, but is a full turn of the crankshaft apart from it in the cycle.';
$string['parttext_engine_piston4'] = 'Moves together with piston 1, but is a full turn of the crankshaft apart from it in the cycle.';
$string['parttext_engine_plugs'] = 'Light the mixture shortly before the piston reaches the top.';
$string['parttext_engine_rods'] = 'Join the pistons to the crankshaft.';
$string['phenomenon_earthquake'] = 'Earthquake waves through the Earth';
$string['phenomenon_engine'] = 'Four-cylinder petrol engine';
$string['pluginname'] = 'Phenomena';
$string['privacy:metadata'] = 'The Phenomena simulation module does not store any personal data.';
$string['summary_earthquake'] = 'How the waves of an earthquake travel through the Earth, and where they do not come.';
$string['summary_engine'] = 'A four-stroke engine with four cylinders in a row';
$string['value_earthquake_came_0'] = 'Nothing yet';
$string['value_earthquake_came_1'] = 'One wave';
$string['value_earthquake_came_2'] = 'P and S';
$string['value_earthquake_sway_0'] = 'Direct, through the mantle';
$string['value_earthquake_sway_1'] = 'No direct S: S shadow';
$string['value_earthquake_view_0'] = 'Paths';
$string['value_earthquake_view_1'] = 'Wave fronts';
$string['value_earthquake_view_2'] = 'Paths and wave fronts';
$string['value_earthquake_waves_0'] = 'P waves';
$string['value_earthquake_waves_1'] = 'S waves';
$string['value_earthquake_waves_2'] = 'P and S waves';
$string['value_earthquake_way_0'] = 'Direct, through the mantle';
$string['value_earthquake_way_1'] = 'No direct P: weak, creeping round the core';
$string['value_earthquake_way_2'] = 'Through the outer core';
$string['value_earthquake_way_3'] = 'Through the inner core';
$string['value_engine_cylinder_0'] = '1';
$string['value_engine_cylinder_1'] = '2';
$string['value_engine_cylinder_2'] = '3';
$string['value_engine_cylinder_3'] = '4';
$string['value_engine_exhaust_0'] = 'Shut';
$string['value_engine_exhaust_1'] = 'Open';
$string['value_engine_intake_0'] = 'Shut';
$string['value_engine_intake_1'] = 'Open';
$string['value_engine_stroke1_0'] = 'Power';
$string['value_engine_stroke1_1'] = 'Exhaust';
$string['value_engine_stroke1_2'] = 'Intake';
$string['value_engine_stroke1_3'] = 'Compression';
$string['value_engine_stroke2_0'] = 'Power';
$string['value_engine_stroke2_1'] = 'Exhaust';
$string['value_engine_stroke2_2'] = 'Intake';
$string['value_engine_stroke2_3'] = 'Compression';
$string['value_engine_stroke3_0'] = 'Power';
$string['value_engine_stroke3_1'] = 'Exhaust';
$string['value_engine_stroke3_2'] = 'Intake';
$string['value_engine_stroke3_3'] = 'Compression';
$string['value_engine_stroke4_0'] = 'Power';
$string['value_engine_stroke4_1'] = 'Exhaust';
$string['value_engine_stroke4_2'] = 'Intake';
$string['value_engine_stroke4_3'] = 'Compression';
