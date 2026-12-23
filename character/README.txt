Character brains (vrroomcharacter_*) are installed here, e.g. character/ai (VR Room Character AI).
A brain lets a room character hold a free conversation in place of its scripted dialogue; the scripted
dialogue still runs whenever the brain is missing, disabled or cannot answer.
mod_vrroom ships no brain of its own. Moodle needs this directory to exist because db/subplugins.json
declares the vrroomcharacter type.

A sub-plugin that stores the name of a room package (pkg<id>) or of an editor upload in a table of its own must have
mod_vrroom's classes/local/unused_files.php search that column: what nothing names there is deleted after thirty days.
