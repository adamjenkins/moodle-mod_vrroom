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

/**
 * What a binary glTF (GLB) file holds, and whether VR room may show it (DESIGN-exhibit-framework-BUILD section 6).
 *
 * Reads the 12-byte header, the JSON chunk and the image headers in the BIN chunk; decodes nothing else. Refuses:
 * - a file that is not glTF 2.0 binary, or whose chunks do not fit it;
 * - any buffer or image with a uri (external addresses would be fetched by every student's browser; data URIs hide
 *   content from these checks): all data must be in the file's own BIN chunk;
 * - a required extension the viewer cannot decode (Draco, Meshopt, KTX2 and anything not in ALLOWED_EXTENSIONS),
 *   with the fix a maker can apply;
 * - extras larger than MAX_EXTRAS bytes in all.
 * It counts what the limits are about: triangles, draw calls (mesh primitives used by nodes), nodes, animation clips
 * and keyframes, and each embedded image's size (from its PNG or JPEG header) and its decoded memory.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class glb_inspector {
    /** @var string[] Extensions a GLB may require: the ones three.js r186 reads without a decoder. */
    public const ALLOWED_EXTENSIONS = [
        'KHR_materials_clearcoat', 'KHR_materials_dispersion', 'KHR_materials_emissive_strength', 'KHR_materials_ior',
        'KHR_materials_iridescence', 'KHR_materials_sheen', 'KHR_materials_specular', 'KHR_materials_transmission',
        'KHR_materials_unlit', 'KHR_materials_volume', 'KHR_materials_anisotropy', 'KHR_texture_transform',
        'KHR_mesh_quantization', 'KHR_lights_punctual',
    ];

    /** @var array Compressed formats the viewer has no decoder for: extension => how to export without it. */
    public const COMPRESSED = [
        'KHR_draco_mesh_compression' => 'Draco mesh compression: re-export without it (Blender: glTF export, untick '
            . '"Compression"; or run: gltf-transform cp in.glb out.glb, which writes uncompressed geometry).',
        'EXT_meshopt_compression' => 'Meshopt compression: re-export without it (gltf-transform cp in.glb out.glb; or '
            . 'Blender glTF export with no compression).',
        'KHR_texture_basisu' => 'KTX2 (Basis) textures: re-export with PNG or JPEG textures (gltf-transform png in.glb '
            . 'out.glb, or Blender glTF export with images as "JPEG" or "PNG").',
    ];

    /** @var int Most bytes of extras in all. */
    public const MAX_EXTRAS = 16384;

    /** @var int Most bytes of the JSON chunk. */
    public const MAX_JSON = 4194304;

    /**
     * Inspect a GLB file.
     *
     * @param string $path The file.
     * @return array {errors: string[], nodes: string[] (names), clips: string[] (names), stats: {triangles,
     *     drawcalls, nodes, clips, keyframes, images: [{width, height, mime}], texturebytes, bytes}}
     */
    public static function inspect(string $path): array {
        $result = ['errors' => [], 'nodes' => [], 'clips' => [], 'stats' => ['triangles' => 0, 'drawcalls' => 0,
            'nodes' => 0, 'clips' => 0, 'keyframes' => 0, 'images' => [], 'texturebytes' => 0, 'bytes' => 0]];
        $size = is_file($path) ? (int)filesize($path) : 0;
        $result['stats']['bytes'] = $size;
        $handle = $size >= 20 ? fopen($path, 'rb') : false;
        if (!$handle) {
            $result['errors'][] = 'is not a binary glTF (.glb) file';
            return $result;
        }
        try {
            $header = unpack('a4magic/Vversion/Vlength', (string)fread($handle, 12));
            if (
                !$header || $header['magic'] !== 'glTF' || $header['version'] !== 2 || $header['length'] > $size
                    || $header['length'] < 20
            ) {
                $result['errors'][] = 'is not a binary glTF 2.0 file (or its length does not fit)';
                return $result;
            }
            $chunk = unpack('Vlength/Vtype', (string)fread($handle, 8));
            if (
                !$chunk || $chunk['type'] !== 0x4E4F534A || $chunk['length'] > self::MAX_JSON
                    || 20 + $chunk['length'] > $header['length']
            ) {
                $result['errors'][] = 'has no JSON chunk that fits the file (or one larger than ' . self::MAX_JSON . ' bytes)';
                return $result;
            }
            $json = (string)fread($handle, $chunk['length']);
            $gltf = json_decode($json, true, 64);
            if (!is_array($gltf)) {
                $result['errors'][] = 'has a JSON chunk that is not valid JSON';
                return $result;
            }
            // The BIN chunk, if any: where the embedded images are.
            $binat = null;
            $binlength = 0;
            $next = 20 + $chunk['length'];
            if ($next + 8 <= $header['length']) {
                fseek($handle, $next);
                $bin = unpack('Vlength/Vtype', (string)fread($handle, 8));
                if ($bin && $bin['type'] === 0x004E4942 && $next + 8 + $bin['length'] <= $header['length']) {
                    $binat = $next + 8;
                    $binlength = $bin['length'];
                }
            }
            self::check_uris($gltf, $result['errors']);
            self::check_extensions($gltf, $result['errors']);
            self::check_extras($gltf, $result['errors']);
            self::count($gltf, $result);
            self::images($gltf, $handle, $binat, $binlength, $result);
        } finally {
            fclose($handle);
        }
        return $result;
    }

    /**
     * How many open edges each named node's meshes have (and its children's): edges used by one triangle only, after
     * vertices at the same place are joined. A part with open edges is not closed: cut, it shows gaps where the
     * viewer's back-face cap has nothing to draw. Only triangle lists with indices are counted (others count as 0).
     *
     * @param string $path A GLB file that inspect() accepted.
     * @param string[] $names The nodes to count.
     * @return int[] node name => open edges
     */
    public static function open_edges(string $path, array $names): array {
        $data = (string)file_get_contents($path);
        $header = unpack('Vlength', substr($data, 12, 4));
        $gltf = json_decode(substr($data, 20, $header['length']), true, 64) ?: [];
        $binat = 20 + $header['length'] + 8;
        $nodes = is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [];
        $read = function (int $index) use ($gltf, $data, $binat): array {
            $accessor = $gltf['accessors'][$index] ?? null;
            $view = is_array($accessor) ? ($gltf['bufferViews'][$accessor['bufferView'] ?? -1] ?? null) : null;
            if (!$view || ($view['buffer'] ?? 0) !== 0) {
                return [];
            }
            $formats = [5121 => ['C', 1], 5123 => ['v', 2], 5125 => ['V', 4], 5126 => ['g', 4]];
            [$format, $bytes] = $formats[$accessor['componentType']] ?? [null, 0];
            $width = ['SCALAR' => 1, 'VEC2' => 2, 'VEC3' => 3, 'VEC4' => 4][$accessor['type']] ?? 0;
            if (!$format || !$width) {
                return [];
            }
            $stride = (int)($view['byteStride'] ?? $bytes * $width);
            $start = $binat + (int)($view['byteOffset'] ?? 0) + (int)($accessor['byteOffset'] ?? 0);
            $values = [];
            for ($i = 0; $i < (int)$accessor['count']; $i++) {
                $values[] = array_values(unpack($format . $width, $data, $start + $i * $stride));
            }
            return $values;
        };
        $counts = [];
        foreach ($nodes as $index => $node) {
            $name = $node['name'] ?? null;
            if (!in_array($name, $names, true)) {
                continue;
            }
            $edges = [];
            $stack = [$index];
            while ($stack) {
                $at = $nodes[array_pop($stack)] ?? [];
                foreach (is_array($at['children'] ?? null) ? $at['children'] : [] as $child) {
                    $stack[] = (int)$child;
                }
                $mesh = $gltf['meshes'][$at['mesh'] ?? -1] ?? null;
                foreach (is_array($mesh['primitives'] ?? null) ? $mesh['primitives'] : [] as $primitive) {
                    $triangles = (int)($primitive['mode'] ?? 4) === 4;
                    if (!$triangles || !isset($primitive['indices'], $primitive['attributes']['POSITION'])) {
                        continue;
                    }
                    // Rounded, and -0 made 0, so the same corner is one key whatever side of zero it came from.
                    $positions = array_map(
                        fn($p) => sprintf(
                            '%.4f,%.4f,%.4f',
                            round($p[0], 4) + 0.0,
                            round($p[1], 4) + 0.0,
                            round($p[2], 4) + 0.0
                        ),
                        $read((int)$primitive['attributes']['POSITION'])
                    );
                    $indices = array_map(fn($i) => $i[0], $read((int)$primitive['indices']));
                    for ($t = 0; $t + 2 < count($indices); $t += 3) {
                        for ($e = 0; $e < 3; $e++) {
                            $a = $positions[$indices[$t + $e]] ?? '';
                            $b = $positions[$indices[$t + ($e + 1) % 3]] ?? '';
                            $key = strcmp($a, $b) < 0 ? "{$a}|{$b}" : "{$b}|{$a}";
                            $edges[$key] = ($edges[$key] ?? 0) + 1;
                        }
                    }
                }
            }
            $counts[$name] = count(array_filter($edges, fn($used) => $used === 1));
        }
        return $counts;
    }

    /**
     * Refuse any buffer or image with a uri: everything must be in the file's own BIN chunk.
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_uris(array $gltf, array &$errors): void {
        foreach (['buffers', 'images'] as $list) {
            foreach (is_array($gltf[$list] ?? null) ? $gltf[$list] : [] as $i => $entry) {
                if (is_array($entry) && array_key_exists('uri', $entry)) {
                    $kind = str_starts_with((string)$entry['uri'], 'data:') ? 'a data URI' : 'an external file or address';
                    $what = $list === 'images' ? 'a picture' : 'part of the model';
                    $errors[] = "keeps {$what} outside the file ({$kind}): everything must be inside the .glb (export it "
                        . "as a single binary .glb with the images embedded). In the file: {$list}[{$i}]";
                }
            }
        }
    }

    /**
     * Refuse required extensions the viewer cannot decode.
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_extensions(array $gltf, array &$errors): void {
        foreach (is_array($gltf['extensionsRequired'] ?? null) ? $gltf['extensionsRequired'] : [] as $name) {
            $name = (string)$name;
            if (isset(self::COMPRESSED[$name])) {
                $errors[] = 'uses ' . self::COMPRESSED[$name];
            } else if (!in_array($name, self::ALLOWED_EXTENSIONS, true)) {
                $errors[] = "requires the glTF extension {$name}, which VR room cannot show";
            }
        }
    }

    /**
     * Refuse more than MAX_EXTRAS bytes of extras (data a tool left in the file; never shown or run).
     *
     * @param array $gltf The JSON.
     * @param string[] $errors Errors, appended to.
     */
    private static function check_extras(array $gltf, array &$errors): void {
        $bytes = 0;
        $walk = function ($value) use (&$walk, &$bytes): void {
            if (!is_array($value)) {
                return;
            }
            foreach ($value as $key => $item) {
                if ($key === 'extras') {
                    $bytes += strlen((string)json_encode($item));
                } else {
                    $walk($item);
                }
            }
        };
        $walk($gltf);
        if ($bytes > self::MAX_EXTRAS) {
            $errors[] = "carries {$bytes} bytes of extras (at most " . self::MAX_EXTRAS . '): remove the custom properties '
                . 'your tool exported (Blender: untick "Custom Properties")';
        }
    }

    /**
     * Count nodes, names, triangles, draw calls, clips and keyframes.
     *
     * @param array $gltf The JSON.
     * @param array $result The result, filled in.
     */
    private static function count(array $gltf, array &$result): void {
        $accessors = is_array($gltf['accessors'] ?? null) ? $gltf['accessors'] : [];
        $countof = fn($i) => is_int($i) && isset($accessors[$i]['count']) ? (int)$accessors[$i]['count'] : 0;
        $nodes = is_array($gltf['nodes'] ?? null) ? $gltf['nodes'] : [];
        $meshes = is_array($gltf['meshes'] ?? null) ? $gltf['meshes'] : [];
        $result['stats']['nodes'] = count($nodes);
        foreach ($nodes as $node) {
            if (is_array($node) && is_string($node['name'] ?? null) && $node['name'] !== '') {
                $result['nodes'][] = $node['name'];
            }
            $mesh = is_array($node) && is_int($node['mesh'] ?? null) ? ($meshes[$node['mesh']] ?? null) : null;
            foreach (is_array($mesh['primitives'] ?? null) ? $mesh['primitives'] : [] as $primitive) {
                $result['stats']['drawcalls']++;
                $mode = (int)($primitive['mode'] ?? 4);
                $vertices = isset($primitive['indices']) ? $countof($primitive['indices'])
                    : $countof($primitive['attributes']['POSITION'] ?? null);
                if ($mode === 4) {
                    $result['stats']['triangles'] += intdiv($vertices, 3);
                } else if ($mode === 5 || $mode === 6) {
                    $result['stats']['triangles'] += max(0, $vertices - 2);
                }
            }
        }
        foreach (is_array($gltf['animations'] ?? null) ? $gltf['animations'] : [] as $i => $animation) {
            $result['stats']['clips']++;
            $result['clips'][] = is_string($animation['name'] ?? null) ? $animation['name'] : 'animation ' . $i;
            foreach (is_array($animation['samplers'] ?? null) ? $animation['samplers'] : [] as $sampler) {
                $result['stats']['keyframes'] += $countof($sampler['input'] ?? null);
            }
        }
    }

    /**
     * The embedded images' sizes from their PNG or JPEG headers, and the memory they take decoded (RGBA, with mips).
     *
     * @param array $gltf The JSON.
     * @param resource $handle The open file.
     * @param int|null $binat Where the BIN chunk's data starts.
     * @param int $binlength Its length.
     * @param array $result The result, filled in.
     */
    private static function images(array $gltf, $handle, ?int $binat, int $binlength, array &$result): void {
        $views = is_array($gltf['bufferViews'] ?? null) ? $gltf['bufferViews'] : [];
        foreach (is_array($gltf['images'] ?? null) ? $gltf['images'] : [] as $i => $image) {
            $view = is_array($image) && is_int($image['bufferView'] ?? null) ? ($views[$image['bufferView']] ?? null) : null;
            if (!$view || $binat === null) {
                continue;
            }
            $offset = (int)($view['byteOffset'] ?? 0);
            $length = (int)($view['byteLength'] ?? 0);
            if ($offset < 0 || $length <= 0 || $offset + $length > $binlength) {
                $result['errors'][] = "has a picture that does not fit inside the file (it is damaged). In the file: images[{$i}]";
                continue;
            }
            fseek($handle, $binat + $offset);
            $head = (string)fread($handle, min($length, 65536));
            $size = image_header::size($head);
            if ($size === null) {
                $result['errors'][] = "has a picture that is not a PNG or JPEG image. In the file: images[{$i}]";
                continue;
            }
            $result['stats']['images'][] = $size;
            $result['stats']['texturebytes'] += (int)round($size['width'] * $size['height'] * 4 * 4 / 3);
        }
    }
}
