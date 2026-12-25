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
$string['about_heart'] = 'The numbers are those of an average healthy man: 66 beats a minute, 94 ml of blood from each side with every beat. The heart is shown ten times slower than it beats and eight times its size. Slower and faster change how you watch it, not the heart rate. Where the shape comes from: the chambers and the courses of the vessels are from BodyParts3D, © The Database Center for Life Science, CC BY 4.0. They were changed to fit the average of 19 hearts from CT scans of patients in whom no heart disease was found (Rodero and others, 2021, CC BY 4.0), and to fit measured sizes. The arch of the aorta was led anew to a measured direction, and the left pulmonary artery with it. Valves, chords, muscles inside, the band across the right ventricle and the ridges are drawn from measurements. So are the widths of the great cardiac vein\'s front part; its course under the left auricle and the place where it crosses the artery are our choice, and some short joins between vessels are ours too. The movement is calculated from measured volumes, distances and turns; it is not a film of a heart. Values between the measured moments are calculated too. Simplified: the valves of both sides move together (in life the right side opens a little earlier and shuts a little later). The number and places of the ridges and chords, and where the muscles stand in the right ventricle, are chosen. The signal\'s path is a sketch. The coronary vessels differ from person to person; this is the most common pattern. Small branches of the arteries to the two nodes and into the wall between the ventricles, fat, the sac round the heart and nerves are not shown. In life fat fills the grooves and hollows between the parts, so a cut shows small gaps between the atria and the aorta. The muscle between the aorta\'s root and the right ventricle is drawn very thin, in places almost nothing, so a cut can show the red outside of the aorta there. In life, too, the two are separate. Colours: red is blood rich in oxygen, blue is blood poor in oxygen; the right atrium is violet only to tell it from its veins, its blood is poor in oxygen too. Real blood that is poor in oxygen is dark red.';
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
$string['layer_heart_blood'] = 'Blood';
$string['layer_heart_conduction'] = 'Electrical signal';
$string['layer_heart_coronary'] = 'Coronary vessels';
$string['layer_heart_valves'] = 'Valves and their muscles';
$string['layer_heart_vessels'] = 'Great vessels';
$string['layer_heart_walls'] = 'Walls';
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
$string['moment_heart_atria'] = 'Atria contract';
$string['moment_heart_ejection'] = 'Blood leaves the ventricles';
$string['moment_heart_filling'] = 'Ventricles fill';
$string['moment_heart_pause'] = 'Before the atria contract';
$string['moment_heart_relaxing'] = 'Ventricles relax, all valves shut';
$string['moment_heart_tensing'] = 'Ventricles tense, all valves shut';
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
$string['output_heart_inflow'] = 'Mitral and tricuspid valve';
$string['output_heart_la'] = 'Space in the left atrium';
$string['output_heart_lv'] = 'Space in the left ventricle';
$string['output_heart_outflow'] = 'Aortic and pulmonary valve';
$string['output_heart_pao'] = 'Pressure, aorta';
$string['output_heart_phase'] = 'Phase';
$string['output_heart_pla'] = 'Pressure, left atrium';
$string['output_heart_plv'] = 'Pressure, left ventricle';
$string['output_heart_ppa'] = 'Pressure, pulmonary artery';
$string['output_heart_pra'] = 'Pressure, right atrium';
$string['output_heart_prv'] = 'Pressure, right ventricle';
$string['output_heart_ra'] = 'Space in the right atrium';
$string['output_heart_rv'] = 'Space in the right ventricle';
$string['output_heart_signal'] = 'Electrical signal';
$string['output_heart_time'] = 'Time since the mitral valve shut';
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
$string['part_heart_aorta'] = 'Aorta';
$string['part_heart_aorticvalve'] = 'Aortic valve';
$string['part_heart_blood'] = 'Blood';
$string['part_heart_cardiacveins'] = 'Cardiac veins';
$string['part_heart_chords'] = 'Tendinous chords';
$string['part_heart_conduction'] = 'Conduction system';
$string['part_heart_coronaryarteries'] = 'Coronary arteries';
$string['part_heart_leftatrium'] = 'Left atrium';
$string['part_heart_mitralvalve'] = 'Mitral valve';
$string['part_heart_muscles'] = 'Papillary muscles';
$string['part_heart_pulmonaryartery'] = 'Pulmonary artery';
$string['part_heart_pulmonaryvalve'] = 'Pulmonary valve';
$string['part_heart_rightatrium'] = 'Right atrium';
$string['part_heart_rings'] = 'Valve rings';
$string['part_heart_septum'] = 'Wall between the atria';
$string['part_heart_tricuspidvalve'] = 'Tricuspid valve';
$string['part_heart_ventricles'] = 'Ventricles';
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
$string['parttext_heart_aorta'] = 'It takes blood from the left ventricle to the body. Three large arteries leave its arch, for the head and arms.';
$string['parttext_heart_aorticvalve'] = 'Three cusps between the left ventricle and the aorta. It opens when the pressure in the ventricle is higher, and shuts when the blood starts to flow back.';
$string['parttext_heart_blood'] = 'Each ball stands for 2 ml. From the atria to the ventricles, and out of them, blood moves only through open valves. From the veins it flows into the atria without one.';
$string['parttext_heart_cardiacveins'] = 'They bring the blood of the heart muscle back. Most of it reaches the right atrium through the wide coronary sinus at the back. The small veins that open straight into the right atrium are not shown.';
$string['parttext_heart_chords'] = 'Thin cords from the papillary muscles, and a few from the wall itself, to the leaflets. They keep the shut valves from turning over into the atria. They do not pull the valves open.';
$string['parttext_heart_conduction'] = 'The sinus node sets the beat. The signal runs through the atria, waits in the atrioventricular node, and reaches the ventricles through the bundle of His, its branches and the Purkinje fibres.';
$string['parttext_heart_coronaryarteries'] = 'They leave the aorta just above its valve and feed the heart muscle itself. The small branches to the two nodes of the conduction system and into the wall between the ventricles are not shown.';
$string['parttext_heart_leftatrium'] = 'It takes in blood from the lungs through four pulmonary veins and passes it on to the left ventricle.';
$string['parttext_heart_mitralvalve'] = 'Two leaflets between the left atrium and the left ventricle. It opens when the pressure in the atrium is higher, and shuts when the ventricle contracts.';
$string['parttext_heart_muscles'] = 'Muscles that stand on the inner walls and hold the chords. In most hearts a band of muscle crosses the right ventricle to the foot of the front one. The ridges on the walls are called trabeculae.';
$string['parttext_heart_pulmonaryartery'] = 'It takes blood that is poor in oxygen from the right ventricle to the lungs.';
$string['parttext_heart_pulmonaryvalve'] = 'Three cusps between the right ventricle and the pulmonary artery. It opens when the pressure in the ventricle is higher, and shuts when the blood starts to flow back.';
$string['parttext_heart_rightatrium'] = 'It takes in blood from the body through the two venae cavae, and from the heart\'s own veins, and passes it on to the right ventricle. Its blunt corner at the front is the right auricle.';
$string['parttext_heart_rings'] = 'Firm tissue that holds the valves. It also keeps the electrical signal of the atria from the ventricles, but for one bundle that passes through.';
$string['parttext_heart_septum'] = 'The thin place in it is the oval fossa. Before birth there was an opening here. In about three of four adults it has closed fully; in the others a small slit remains, usually without harm.';
$string['parttext_heart_tricuspidvalve'] = 'Three leaflets between the right atrium and the right ventricle. It opens when the pressure in the atrium is higher, and shuts when the ventricle contracts.';
$string['parttext_heart_ventricles'] = 'The two pumping chambers. The left wall is about three times as thick as the right one: the left ventricle pumps through the whole body, the right one only through the lungs.';
$string['phenomenon_earthquake'] = 'Earthquake waves through the Earth';
$string['phenomenon_engine'] = 'Four-cylinder petrol engine';
$string['phenomenon_heart'] = 'The beating heart';
$string['pluginname'] = 'Phenomena';
$string['privacy:metadata'] = 'The Phenomena simulation module does not store any personal data.';
$string['summary_earthquake'] = 'How the waves of an earthquake travel through the Earth, and where they do not come.';
$string['summary_engine'] = 'A four-stroke engine with four cylinders in a row';
$string['summary_heart'] = 'One beat of a healthy heart: chambers, valves, blood, pressures and the electrical signal.';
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
$string['value_heart_inflow_0'] = 'Shut';
$string['value_heart_inflow_1'] = 'Open';
$string['value_heart_outflow_0'] = 'Shut';
$string['value_heart_outflow_1'] = 'Open';
$string['value_heart_phase_0'] = 'Ventricles tense';
$string['value_heart_phase_1'] = 'Ventricles empty';
$string['value_heart_phase_2'] = 'Ventricles relax';
$string['value_heart_phase_3'] = 'Ventricles fill';
$string['value_heart_phase_4'] = 'Pause';
$string['value_heart_phase_5'] = 'Atria contract';
$string['value_heart_signal_0'] = 'Resting';
$string['value_heart_signal_1'] = 'Sinus node';
$string['value_heart_signal_2'] = 'Atria';
$string['value_heart_signal_3'] = 'Atrioventricular node';
$string['value_heart_signal_4'] = 'Bundle of His';
$string['value_heart_signal_5'] = 'Bundle branches';
$string['value_heart_signal_6'] = 'Purkinje fibres';
$string['value_heart_signal_7'] = 'Ventricles';
