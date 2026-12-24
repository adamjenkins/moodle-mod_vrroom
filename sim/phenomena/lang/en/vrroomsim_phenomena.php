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

$string['about_engine'] = 'The measures are those of a 1.6 litre car engine (Mazda B6). It is shown 100 times slower than it runs, and about three times its size. The colours show the gas: blue is fresh, orange is burning, grey is burnt. Real gas is mostly invisible. The valve timing is fixed; many newer engines change it while they run. The spark timing is an example; a real engine changes it all the time. The valves, the distance between the cylinders and the outside are drawn plainly, and the side the intake is on is a choice. Ports, cooling, oil and the fuel system are not shown.';
$string['choice_labels_0'] = 'Hidden';
$string['choice_labels_1'] = 'Shown';
$string['layer_engine_casing'] = 'Block and head';
$string['layer_engine_drive'] = 'Timing belt';
$string['layer_engine_gas'] = 'Gas';
$string['layer_engine_valves'] = 'Camshafts and valves';
$string['layer_engine_works'] = 'Crankshaft and pistons';
$string['moment_engine_blowdown'] = 'Exhaust valves open';
$string['moment_engine_bottom'] = 'Bottom';
$string['moment_engine_burn'] = 'Power stroke begins';
$string['moment_engine_closed'] = 'Intake valves close';
$string['moment_engine_overlap'] = 'All valves open';
$string['moment_engine_pressure'] = 'Highest pressure';
$string['moment_engine_spark'] = 'Spark';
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
$string['param_engine_advance'] = 'Spark before the top';
$string['param_engine_cylinder'] = 'Cylinder to follow';
$string['param_engine_speed'] = 'Engine speed';
$string['param_labels'] = 'Names';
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
$string['phenomenon_engine'] = 'Four-cylinder petrol engine';
$string['pluginname'] = 'Phenomena';
$string['privacy:metadata'] = 'The Phenomena simulation module does not store any personal data.';
$string['summary_engine'] = 'A four-stroke engine with four cylinders in a row';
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
