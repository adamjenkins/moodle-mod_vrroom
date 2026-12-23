Room packs (vrroomenv_*) are installed here, e.g. environment/rooms.
Each pack has an environments.json manifest (schema vrroom-envpack/1) listing its rooms;
see the pack's README for its rooms and their credits.
Moodle needs this directory to exist because db/subplugins.json declares the vrroomenv type.

A sub-plugin that stores the name of a room package (pkg<id>) or of an editor upload in a table of its own must have
mod_vrroom's classes/local/unused_files.php search that column: what nothing names there is deleted after thirty days.
