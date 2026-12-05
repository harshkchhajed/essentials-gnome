/*
 * Fire TV speakers: a switch in the system menu, right below Display Layout,
 * that sends this laptop's sound to the Fire TV (and on to the Echo pair).
 * It only runs ~/.local/bin/tv-audio on / off (see ~/Projects/smart-tv/tv-audio);
 * "on" means that script's streamer is running (its pid file is alive).
 */
const { GLib, Gio } = imports.gi;
const Main = imports.ui.main;
const PopupMenu = imports.ui.popupMenu;

const TOOL = GLib.build_filenamev([GLib.get_home_dir(), '.local', 'bin', 'tv-audio']);
const PIDFILE = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'tv-audio', 'pid']);

let item, menuOpenId, busy = false;

function isOn() {
    try {
        const [, bytes] = GLib.file_get_contents(PIDFILE);
        const pid = new TextDecoder().decode(bytes).trim();
        return pid !== '' && GLib.file_test(`/proc/${pid}`, GLib.FileTest.EXISTS);
    } catch (e) {
        return false;
    }
}

function refresh() {
    if (item && !busy)
        item.setToggleState(isOn());
}

function run(want) {
    busy = true;
    item.setSensitive(false);
    let proc;
    try {
        proc = Gio.Subprocess.new([TOOL, want ? 'on' : 'off'],
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
    } catch (e) {
        busy = false;
        item.setSensitive(true);
        Main.notify('Fire TV speakers', `Can't run ${TOOL}: ${e.message}`);
        refresh();
        return;
    }
    proc.communicate_utf8_async(null, null, (p, res) => {
        let out = '';
        try {
            [, out] = p.communicate_utf8_finish(res);
        } catch (e) {
            out = e.message;
        }
        busy = false;
        if (!item)
            return;   // disabled meanwhile
        item.setSensitive(true);
        refresh();
        if (!p.get_successful())
            Main.notify('Fire TV speakers', (out || 'Failed').trim().split('\n').pop());
    });
}

function enable(_settings) {
    item = new PopupMenu.PopupSwitchMenuItem('Fire TV speakers', isOn());
    item.insert_child_at_index(new imports.gi.St.Icon({
        icon_name: 'audio-speakers-symbolic', style_class: 'popup-menu-icon',
    }), 1);
    item.connect('toggled', (_item, state) => run(state));

    // Right below Display Layout if it's there, else just above the system section.
    const agg = Main.panel.statusArea.aggregateMenu;
    const items = agg.menu._getMenuItems();
    const display = items.findIndex(i => i.label && i.label.text && i.label.text.startsWith('Display Layout'));
    const system = agg._system ? items.indexOf(agg._system.menu) : -1;
    const at = display >= 0 ? display + 1 : system;
    agg.menu.addMenuItem(item, at >= 0 ? at : undefined);
    menuOpenId = agg.menu.connect('open-state-changed', (menu, open) => {
        if (open)
            refresh();
    });
}

function disable() {
    Main.panel.statusArea.aggregateMenu.menu.disconnect(menuOpenId);
    item.destroy();
    item = null;
    menuOpenId = 0;
}
