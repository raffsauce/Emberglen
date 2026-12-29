extends Node
## Emberglen Godot client: login, character creation, world, HUD, panels, chat and trading.

const COLOR_TEXT := Color("#f2efe6")
const COLOR_MUTED := Color("#9fb0c6")
const COLOR_GOLD := Color("#ffe08a")
const COLOR_GOOD := Color("#9ff0a8")
const COLOR_WARN := Color("#ffd27a")
const COLOR_BAD := Color("#ff8f80")

const CLASS_TEX := {
	"warrior": preload("res://assets/warrior.jpg"),
	"mage": preload("res://assets/mage.jpg"),
	"thief": preload("res://assets/thief.jpg"),
	"priest": preload("res://assets/priest.jpg")
}
const ICON_TEX := preload("res://assets/icon.jpg")

# ------------------------------------------------------------ state

var net: GameNet
var view: WorldView
var sfx: Sfx

var screen := "auth"
var server_url := ""
var auth_intent := "login"
var pending_auth := false
var pending_user := ""
var pending_pass := ""
var saved_user := ""
var saved_pass := ""
var username := ""
var selected_class := "warrior"

var self_data: Dictionary = {}
var self_id := -1
var map_id := ""
var map_info: Dictionary = {}
var players: Dictionary = {}
var monsters: Dictionary = {}
var party = null
var local_pos := Vector2.ZERO
var self_dx := 0.0
var self_dy := 1.0
var self_moving := false
var self_dead := false
var shield_until := 0
var target_id = null
var fx: Array = []
var floats: Array = []
var npc_marks: Dictionary = {}
var chat: Array = []
var chat_chan := "world"
var chat_unread := 0
var online := 0
var panel := ""
var dialog = null
var dialog_tab := "quests"
var invite = null
var trade = null
var trade_invite = null
var profile = null
var near_npc: String = ""
var anim_until := 0
var anim_kind := ""
var anim_dur := 1
var anim_color := Color.WHITE

var stick_dx := 0.0
var stick_dy := 0.0
var stick_moving := false
var keys: Dictionary = {}
var attack_held := false
var attack_touch := -1
var attack_mouse := false
var slide_target := ""
var tap_start = null
var last_send_ms := 0
var last_sent_pos := Vector2.ZERO
var was_moving := false
var skill_ready_ms: Dictionary = {}
var attack_ready_ms := 0
var now_ms := 0
var last_frame_ms := 0
var trade_gold_edit: LineEdit
var trade_gold_draft := ""
var invite_name_edit: LineEdit
var invite_seq := 0
var trade_invite_seq := 0
var muted := false

# ------------------------------------------------------------ ui nodes

var auth_screen: Control
var auth_user: LineEdit
var auth_pass: LineEdit
var auth_msg: Label
var server_box: VBoxContainer
var server_edit: LineEdit
var btn_login: Button
var btn_register: Button

var create_screen: Control
var class_buttons: Dictionary = {}
var char_name: LineEdit
var create_msg: Label
var create_stats: Label
var preview: CreatePreview
var look_gender_label: Label
var look_hair_label: Label
var look_color_label: Label
var look_gender_idx := 0
var look_hair_idx := 0
var look_color_idx := 0
var look_touched := false

var game_ui: Control
var me_portrait: TextureRect
var rotate_layer: CanvasLayer
var me_name: Label
var me_lvl: Label
var bar_hp: StatBar
var bar_mp: StatBar
var bar_xp: StatBar
var quest_tracker: Label
var party_mini: Label
var online_tag: Label
var map_tag: Label
var btn_interact: Button
var heal_btn: Button
var mana_btn: Button
var skill_btns: Array = []
var attack_btn: Button
var stick: TouchStick
var toasts_box: VBoxContainer
var chat_mini: Label
var death_overlay: Control
var chat_panel: Control
var chat_log: RichTextLabel
var chat_input: LineEdit
var chat_world_btn: Button
var chat_party_btn: Button
var chat_open_btn: Button
var panel_root: Control
var panel_card: PanelContainer
var panel_title: Label
var panel_body: VBoxContainer
var panel_scroll: ScrollContainer
var invite_box: PanelContainer
var invite_text: Label
var trade_box: PanelContainer
var trade_text: Label
var conn_banner: PanelContainer

# ------------------------------------------------------------ setup

func _ready() -> void:
	net = GameNet.new()
	net.name = "Net"
	add_child(net)
	net.msg.connect(_on_msg)
	net.opened.connect(_on_opened)
	net.closed.connect(_on_closed)

	sfx = Sfx.new()
	sfx.name = "Sfx"
	add_child(sfx)

	view = WorldView.new()
	view.name = "World"
	add_child(view)
	view.visible = false

	_build_ui()
	_load_settings()
	show_screen("auth")

func _load_settings() -> void:
	var cfg := ConfigFile.new()
	if cfg.load("user://emberglen.cfg") == OK:
		var v = cfg.get_value("net", "server", "")
		if typeof(v) == TYPE_STRING and str(v).strip_edges() != "":
			server_url = str(v).strip_edges()
		muted = bool(cfg.get_value("audio", "muted", false))
	if sfx != null:
		sfx.set_muted(muted)
	var env = OS.get_environment("EMBER_SERVER")
	if env != "":
		server_url = env
	for a in OS.get_cmdline_user_args():
		if str(a).begins_with("--server="):
			server_url = str(a).substr(9)
	if server_url == "":
		server_url = _default_host_server()
	server_edit.text = server_url

# In a browser, connect to the same host that served the page (so local tests and the live site both work).
# The Android app uses the hosted server.
func _default_host_server() -> String:
	if OS.has_feature("web"):
		var host: String = str(JavaScriptBridge.eval("location.host", true))
		if host != "":
			var proto: String = str(JavaScriptBridge.eval("location.protocol === 'https:' ? 'wss://' : 'ws://'", true))
			return proto + host + "/ws"
	return "wss://emberglen.onrender.com/ws"

func _save_settings() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("net", "server", server_url)
	cfg.set_value("audio", "muted", muted)
	cfg.save("user://emberglen.cfg")

func _sfx_click() -> void:
	if sfx != null:
		sfx.play("click")

# ------------------------------------------------------------ theme + widgets

func _sb(bg: Color, border: Color = Color(0, 0, 0, 0), bw: float = 0.0, radius: int = 8, margin: int = 8) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(int(ceil(bw)))
	s.set_corner_radius_all(radius)
	s.content_margin_left = margin
	s.content_margin_right = margin
	s.content_margin_top = margin
	s.content_margin_bottom = margin
	return s

func _make_theme() -> Theme:
	var th := Theme.new()
	th.default_font_size = 16
	th.set_constant("separation", "VBoxContainer", 8)
	th.set_constant("separation", "HBoxContainer", 8)
	th.set_stylebox("panel", "PanelContainer", _sb(Color("#1a2638"), Color("#3a4f6c"), 1.5, 12, 14))
	th.set_stylebox("normal", "Button", _sb(Color("#2c3e57"), Color("#4a6487"), 1.5, 8, 8))
	th.set_stylebox("hover", "Button", _sb(Color("#37506f"), Color("#7d9cc4"), 1.5, 8, 8))
	th.set_stylebox("pressed", "Button", _sb(Color("#22344d"), Color("#7d9cc4"), 1.5, 8, 8))
	th.set_stylebox("disabled", "Button", _sb(Color("#1e2938"), Color("#2c3a4e"), 1.0, 8, 8))
	th.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	th.set_color("font_color", "Button", COLOR_TEXT)
	th.set_color("font_hover_color", "Button", Color.WHITE)
	th.set_color("font_pressed_color", "Button", Color.WHITE)
	th.set_color("font_disabled_color", "Button", Color(1, 1, 1, 0.32))
	th.set_stylebox("normal", "LineEdit", _sb(Color("#101a27"), Color("#3a4f6c"), 1.5, 8, 10))
	th.set_stylebox("focus", "LineEdit", _sb(Color("#101a27"), Color("#ffd76b"), 2.0, 8, 10))
	th.set_stylebox("read_only", "LineEdit", _sb(Color("#16202d"), Color("#2c3a4e"), 1.0, 8, 10))
	th.set_color("font_color", "LineEdit", COLOR_TEXT)
	th.set_color("font_placeholder_color", "LineEdit", Color(1, 1, 1, 0.32))
	th.set_color("caret_color", "LineEdit", COLOR_GOLD)
	th.set_stylebox("normal", "RichTextLabel", StyleBoxEmpty.new())
	th.set_color("default_color", "RichTextLabel", COLOR_TEXT)
	return th

func _paint_btn(b: Button, bg: Color, text_col: Color = Color.WHITE, border: Color = Color(1, 1, 1, 0.18)) -> void:
	b.add_theme_stylebox_override("normal", _sb(bg, border, 1.5, 8, 8))
	b.add_theme_stylebox_override("hover", _sb(bg.lightened(0.12), border, 1.5, 8, 8))
	b.add_theme_stylebox_override("pressed", _sb(bg.darkened(0.15), border, 1.5, 8, 8))
	b.add_theme_stylebox_override("disabled", _sb(bg.darkened(0.45), border, 1.0, 8, 8))
	b.add_theme_color_override("font_color", text_col)
	b.add_theme_color_override("font_hover_color", text_col)
	b.add_theme_color_override("font_pressed_color", text_col)

func _label(text: String, size: int = 16, c: Color = COLOR_TEXT, wrap: bool = false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", c)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l

func _btn(text: String, cb = Callable(), min_size: Vector2 = Vector2.ZERO, fs: int = 15) -> Button:
	var b := Button.new()
	b.text = text
	if min_size != Vector2.ZERO:
		b.custom_minimum_size = min_size
	if fs > 0:
		b.add_theme_font_size_override("font_size", fs)
	if cb is Callable and cb.is_valid():
		b.pressed.connect(cb)
	b.pressed.connect(_sfx_click)
	return b

func _box(vertical: bool, sep: int = 8) -> BoxContainer:
	var b: BoxContainer = VBoxContainer.new() if vertical else HBoxContainer.new()
	b.add_theme_constant_override("separation", sep)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b

func _clear(node: Node) -> void:
	for ch in node.get_children():
		node.remove_child(ch)
		ch.queue_free()

func _spacer() -> Control:
	var c := Control.new()
	c.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return c

func _vspacer() -> Control:
	var c := Control.new()
	c.size_flags_vertical = Control.SIZE_EXPAND_FILL
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return c

# ------------------------------------------------------------ auth / create screens

func _build_ui() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 1
	add_child(layer)
	var root := Control.new()
	root.name = "UIRoot"
	layer.add_child(root)
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = _make_theme()

	# "Turn your phone sideways" screen. Android is locked to landscape, but web browsers can be portrait.
	rotate_layer = CanvasLayer.new()
	rotate_layer.layer = 10
	add_child(rotate_layer)
	var rotate_bg := ColorRect.new()
	rotate_bg.color = Color("#0f1822")
	rotate_layer.add_child(rotate_bg)
	rotate_bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var rotate_cc := CenterContainer.new()
	rotate_bg.add_child(rotate_cc)
	rotate_cc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var rotate_lbl := _label("Turn your phone sideways to play Emberglen.", 22, Color("#ffd76b"))
	rotate_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	rotate_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	rotate_lbl.custom_minimum_size = Vector2(320, 0)
	rotate_cc.add_child(rotate_lbl)
	rotate_layer.visible = false

	auth_screen = Control.new()
	root.add_child(auth_screen)
	auth_screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	auth_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bg := ColorRect.new()
	bg.color = Color("#16212e")
	auth_screen.add_child(bg)
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var cc := CenterContainer.new()
	auth_screen.add_child(cc)
	cc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(440, 0)
	cc.add_child(card)
	var v := _box(true, 10)
	card.add_child(v)
	var logo := TextureRect.new()
	logo.texture = ICON_TEX
	logo.custom_minimum_size = Vector2(92, 92)
	logo.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	logo.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	logo.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(logo)
	var t := _label("Emberglen", 38, COLOR_GOLD)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(t)
	var sub := _label("A small shared adventure with friends", 15, COLOR_MUTED)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(sub)
	v.add_child(_label("Username", 14, COLOR_MUTED))
	auth_user = LineEdit.new()
	auth_user.placeholder_text = "3 to 16 letters or numbers"
	auth_user.max_length = 16
	auth_user.text_submitted.connect(func(_s): auth_pass.grab_focus())
	v.add_child(auth_user)
	v.add_child(_label("Password", 14, COLOR_MUTED))
	auth_pass = LineEdit.new()
	auth_pass.placeholder_text = "At least 4 characters"
	auth_pass.max_length = 64
	auth_pass.secret = true
	auth_pass.text_submitted.connect(func(_s): do_auth("login"))
	v.add_child(auth_pass)
	var row := _box(false, 10)
	v.add_child(row)
	btn_login = _btn("Log in", do_auth.bind("login"), Vector2(0, 48), 17)
	_paint_btn(btn_login, Color("#c9793a"))
	btn_login.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(btn_login)
	btn_register = _btn("Create account", do_auth.bind("register"), Vector2(0, 48), 17)
	btn_register.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(btn_register)
	auth_msg = _label("", 14, COLOR_BAD, true)
	auth_msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	auth_msg.custom_minimum_size = Vector2(0, 22)
	v.add_child(auth_msg)
	var toggle := _btn("Server address", Callable(), Vector2(0, 34), 14)
	_paint_btn(toggle, Color("#22344d"))
	toggle.pressed.connect(func(): server_box.visible = not server_box.visible)
	v.add_child(toggle)
	server_box = _box(true, 6)
	server_box.visible = false
	v.add_child(server_box)
	server_edit = LineEdit.new()
	server_edit.placeholder_text = "wss://your-server.onrender.com/ws"
	server_box.add_child(server_edit)
	var srow := _box(false, 8)
	server_box.add_child(srow)
	var save_btn := _btn("Save", _on_save_server, Vector2(0, 36), 14)
	srow.add_child(save_btn)
	srow.add_child(_label("Leave empty to use the hosted server.", 12, COLOR_MUTED, true))
	var ver := _label("v%s · Original art, names and story" % GameData.APP_VERSION, 12, Color("#6f8299"))
	ver.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(ver)

	# create character screen
	create_screen = Control.new()
	root.add_child(create_screen)
	create_screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	create_screen.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var bg2 := ColorRect.new()
	bg2.color = Color("#16212e")
	create_screen.add_child(bg2)
	bg2.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var cc2 := CenterContainer.new()
	create_screen.add_child(cc2)
	cc2.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var card2 := PanelContainer.new()
	card2.custom_minimum_size = Vector2(920, 0)
	cc2.add_child(card2)
	var v2 := _box(true, 10)
	card2.add_child(v2)
	var h2 := _label("Create your hero", 28, COLOR_GOLD)
	h2.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v2.add_child(h2)
	# class row
	var class_row := HBoxContainer.new()
	class_row.add_theme_constant_override("separation", 8)
	v2.add_child(class_row)
	for cid in GameData.CLASS_ORDER:
		var c: Dictionary = GameData.CLASSES[cid]
		var b := _btn("", _select_class.bind(cid), Vector2(0, 62), 12)
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.icon = CLASS_TEX.get(cid, null)
		b.add_theme_constant_override("icon_max_width", 44)
		b.expand_icon = false
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		class_row.add_child(b)
		class_buttons[cid] = b
	# main row: stats on the left, turning hero in the middle, options on the right
	var mainrow := HBoxContainer.new()
	mainrow.add_theme_constant_override("separation", 12)
	v2.add_child(mainrow)
	var stats_panel := PanelContainer.new()
	stats_panel.custom_minimum_size = Vector2(232, 0)
	stats_panel.add_theme_stylebox_override("panel", _sb(Color("#1b2a3c"), Color("#3c5273"), 1.5, 10, 10))
	mainrow.add_child(stats_panel)
	var sv := _box(true, 4)
	stats_panel.add_child(sv)
	sv.add_child(_label("Stats", 15, COLOR_GOLD))
	create_stats = _label("", 13, COLOR_TEXT, true)
	create_stats.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sv.add_child(create_stats)
	preview = CreatePreview.new()
	preview.main = self
	preview.custom_minimum_size = Vector2(300, 300)
	preview.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	preview.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mainrow.add_child(preview)
	var opts := VBoxContainer.new()
	opts.custom_minimum_size = Vector2(300, 0)
	opts.add_theme_constant_override("separation", 6)
	mainrow.add_child(opts)
	opts.add_child(_label("Name", 12, COLOR_MUTED, true))
	char_name = LineEdit.new()
	char_name.placeholder_text = "Character name"
	char_name.max_length = 14
	char_name.text_submitted.connect(func(_s): do_create())
	opts.add_child(char_name)
	opts.add_child(_label("Gender", 12, COLOR_MUTED, true))
	var grow := _option_row(_look_cycle.bind("genders", -1), _look_cycle.bind("genders", 1))
	opts.add_child(grow[0])
	look_gender_label = grow[1]
	opts.add_child(_label("Hair style", 12, COLOR_MUTED, true))
	var hrow := _option_row(_look_cycle.bind("hairs", -1), _look_cycle.bind("hairs", 1))
	opts.add_child(hrow[0])
	look_hair_label = hrow[1]
	opts.add_child(_label("Hair color", 12, COLOR_MUTED, true))
	var crow2 := _option_row(_look_cycle.bind("colors", -1), _look_cycle.bind("colors", 1))
	opts.add_child(crow2[0])
	look_color_label = crow2[1]
	var brow := _box(false, 10)
	brow.alignment = BoxContainer.ALIGNMENT_CENTER
	v2.add_child(brow)
	var enter := _btn("Enter Emberglen", do_create, Vector2(220, 48), 17)
	_paint_btn(enter, Color("#c9793a"))
	brow.add_child(enter)
	var back := _btn("Back to login", _on_create_back, Vector2(160, 48), 15)
	_paint_btn(back, Color("#22344d"))
	brow.add_child(back)
	create_msg = _label("", 14, COLOR_BAD, true)
	create_msg.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	create_msg.custom_minimum_size = Vector2(0, 22)
	v2.add_child(create_msg)

	_build_game_ui(root)
	_refresh_class_cards()

func _option_row(prev_cb: Callable, next_cb: Callable) -> Array:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	var left := _btn("<", prev_cb, Vector2(46, 40), 18)
	row.add_child(left)
	var lab := _label("", 17, COLOR_TEXT)
	lab.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lab.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lab.custom_minimum_size = Vector2(170, 0)
	row.add_child(lab)
	var right := _btn(">", next_cb, Vector2(46, 40), 18)
	row.add_child(right)
	return [row, lab]

func _look_idx_var(field: String) -> int:
	match field:
		"genders": return look_gender_idx
		"hairs": return look_hair_idx
	return look_color_idx

func _look_set_idx(field: String, value: int) -> void:
	match field:
		"genders": look_gender_idx = value
		"hairs": look_hair_idx = value
		_: look_color_idx = value

func _look_name(field: String, idx: int) -> String:
	var list: Array = GameData.look_options(field)
	if list.is_empty():
		return ""
	return str(list[posmod(idx, list.size())].get("name", ""))

func _look_id(field: String, idx: int) -> String:
	var list: Array = GameData.look_options(field)
	if list.is_empty():
		return ""
	return str(list[posmod(idx, list.size())].get("id", ""))

func preview_look() -> Dictionary:
	return {
		"gender": _look_id("genders", look_gender_idx),
		"hair": _look_id("hairs", look_hair_idx),
		"color": _look_id("colors", look_color_idx)
	}

func preview_def() -> Dictionary:
	var d: Dictionary = GameData.CLASSES.get(selected_class, {}).duplicate()
	d["cls"] = selected_class
	d["look"] = preview_look()
	d["equipment"] = {"weapon": GameData.class_weapon(selected_class, "starter")}
	return d

func _look_cycle(field: String, dir: int) -> void:
	var n: int = GameData.look_options(field).size()
	if n <= 0:
		return
	_look_set_idx(field, posmod(_look_idx_var(field) + dir, n))
	look_touched = true
	if sfx != null:
		sfx.play("click", -4.0)
	_refresh_look_ui()

func _sync_look_to_defaults(def: Dictionary) -> void:
	for pair in [["genders", "gender"], ["hairs", "hair"], ["colors", "color"]]:
		var list: Array = GameData.look_options(str(pair[0]))
		for i in list.size():
			if str(list[i].get("id", "")) == str(def.get(pair[1], "")):
				_look_set_idx(str(pair[0]), i)

func _reset_create() -> void:
	look_touched = false
	_sync_look_to_defaults(GameData.default_look(selected_class))
	_refresh_look_ui()

func _refresh_look_ui() -> void:
	if look_gender_label != null:
		look_gender_label.text = _look_name("genders", look_gender_idx)
		look_hair_label.text = _look_name("hairs", look_hair_idx)
		look_color_label.text = _look_name("colors", look_color_idx)
	if preview != null:
		preview.queue_redraw()
	_refresh_class_cards()

func _select_class(cid: String) -> void:
	selected_class = cid
	if not look_touched:
		_sync_look_to_defaults(GameData.default_look(cid))
	_refresh_look_ui()

func _refresh_class_cards() -> void:
	for cid in GameData.CLASS_ORDER:
		var c: Dictionary = GameData.CLASSES[cid]
		var b: Button = class_buttons[cid]
		var prefix := "Selected - " if cid == selected_class else ""
		b.text = "%s%s\n%s" % [prefix, c["name"], c["tagline"]]
		if cid == selected_class:
			b.add_theme_stylebox_override("normal", _sb(Color("#33496b"), COLOR_GOLD, 3.0, 10, 10))
			b.add_theme_stylebox_override("hover", _sb(Color("#3a5278"), COLOR_GOLD, 3.0, 10, 10))
			b.add_theme_color_override("font_color", Color.WHITE)
		else:
			b.add_theme_stylebox_override("normal", _sb(Color("#223349"), Color("#3c5273"), 1.5, 10, 10))
			b.add_theme_stylebox_override("hover", _sb(Color("#2c4160"), Color("#5a779e"), 1.5, 10, 10))
			b.add_theme_color_override("font_color", Color("#dfe7f2"))
	if create_stats != null:
		var c2: Dictionary = GameData.CLASSES.get(selected_class, {})
		var lines: Array = []
		lines.append(str(c2.get("name", "")))
		lines.append(str(c2.get("desc", "")))
		lines.append("")
		lines.append("Health  %d" % int(c2.get("hp", 0)))
		lines.append("Mana    %d" % int(c2.get("mp", 0)))
		lines.append("Attack  %d" % int(c2.get("atk", 0)))
		lines.append("Defense %d" % int(c2.get("def", 0)))
		lines.append("Speed   %d" % int(c2.get("speed", 0)))
		lines.append("")
		lines.append("Skills")
		for sid in c2.get("skills", []):
			var sk: Dictionary = GameData.SKILLS[sid]
			lines.append("%s (Lv %d)" % [sk["name"], int(sk["lvl"])])
		create_stats.text = "\n".join(lines)

func show_screen(name: String) -> void:
	screen = name
	auth_screen.visible = name == "auth"
	create_screen.visible = name == "create"
	game_ui.visible = name == "game"
	view.visible = name == "game"

func _auth_msg(text: String, ok: bool = false) -> void:
	auth_msg.text = text
	auth_msg.add_theme_color_override("font_color", COLOR_GOOD if ok else COLOR_BAD)

func _create_msg(text: String, ok: bool = false) -> void:
	create_msg.text = text
	create_msg.add_theme_color_override("font_color", COLOR_GOOD if ok else COLOR_BAD)

func _on_save_server() -> void:
	var v := server_edit.text.strip_edges()
	server_url = v if v != "" else _default_host_server()
	server_edit.text = server_url
	_save_settings()
	_auth_msg("Server address saved. Log in again to use it.", true)

func do_auth(intent: String) -> void:
	var u := auth_user.text.strip_edges()
	var p := auth_pass.text
	if u.length() < 3:
		_auth_msg("Username needs at least 3 letters or numbers.")
		return
	if p.length() < 4:
		_auth_msg("Password needs at least 4 characters.")
		return
	if server_url.strip_edges() == "":
		server_box.visible = true
		_auth_msg("Enter the game server address first (see the box below).")
		return
	auth_intent = intent
	pending_user = u
	pending_pass = p
	saved_user = u
	saved_pass = p
	_auth_msg("Connecting...", true)
	btn_login.disabled = true
	btn_register.disabled = true
	if net.connected:
		pending_auth = false
		send_msg({"t": intent, "username": u, "password": p})
		btn_login.disabled = false
		btn_register.disabled = false
	else:
		pending_auth = true
		net.connect_to(server_url)

func _on_opened() -> void:
	btn_login.disabled = false
	btn_register.disabled = false
	if pending_auth:
		pending_auth = false
		send_msg({"t": auth_intent, "username": pending_user, "password": pending_pass})

func _on_closed() -> void:
	btn_login.disabled = false
	btn_register.disabled = false
	if screen == "game":
		conn_banner.visible = true
		# The server cancels trades and drops party invites on disconnect: close dead panels and boxes.
		if panel != "":
			close_panel(true)
		if chat_panel.visible:
			close_chat()
		invite = null
		invite_box.visible = false
		trade_invite = null
		trade_box.visible = false
		keys.clear()
		attack_held = false
		self_moving = false
		if stick != null:
			stick.cancel()
	else:
		pending_auth = false
		_auth_msg("Could not reach the server. Check your connection and the server address.")
		server_box.visible = true

func _on_reconnect() -> void:
	conn_banner.visible = false
	if saved_user == "":
		show_screen("auth")
		_auth_msg("Connection lost. Log in again.", false)
		return
	auth_intent = "login"
	pending_user = saved_user
	pending_pass = saved_pass
	pending_auth = true
	net.connect_to(server_url)

func do_create() -> void:
	var nm := char_name.text.strip_edges()
	if nm.length() < 3:
		_create_msg("Name must be at least 3 letters.")
		return
	send_msg({"t": "createChar", "name": nm, "cls": selected_class, "look": preview_look()})

func _on_create_back() -> void:
	net.close()
	pending_auth = false
	show_screen("auth")
	_auth_msg("")

# ------------------------------------------------------------ game UI

func _corner_anchor(c: Control, preset: int, left: float, top: float, right: float, bottom: float, h_grow: int, v_grow: int) -> void:
	c.set_anchors_preset(preset)
	c.offset_left = left
	c.offset_top = top
	c.offset_right = right
	c.offset_bottom = bottom
	c.grow_horizontal = h_grow
	c.grow_vertical = v_grow

func _build_game_ui(root: Control) -> void:
	game_ui = Control.new()
	game_ui.name = "GameUI"
	root.add_child(game_ui)
	game_ui.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	game_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	game_ui.visible = false

	# ---- top-left: me card + quest tracker + party mini
	var tl := _box(true, 6)
	game_ui.add_child(tl)
	tl.set_anchors_preset(Control.PRESET_TOP_LEFT)
	tl.offset_left = 12
	tl.offset_top = 12
	tl.offset_right = 292
	tl.offset_bottom = 12
	var me_card := PanelContainer.new()
	me_card.add_theme_stylebox_override("panel", _sb(Color(0.08, 0.12, 0.18, 0.82), Color(1, 1, 1, 0.12), 1.0, 10, 8))
	me_card.mouse_filter = Control.MOUSE_FILTER_STOP
	tl.add_child(me_card)
	var meh := _box(false, 8)
	me_card.add_child(meh)
	me_portrait = TextureRect.new()
	me_portrait.custom_minimum_size = Vector2(52, 52)
	me_portrait.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	me_portrait.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	me_portrait.mouse_filter = Control.MOUSE_FILTER_IGNORE
	meh.add_child(me_portrait)
	var mev := _box(true, 3)
	mev.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	meh.add_child(mev)
	var mehrow := _box(false, 6)
	mev.add_child(mehrow)
	me_name = _label("-", 15, Color.WHITE)
	me_name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	me_name.clip_text = true
	mehrow.add_child(me_name)
	me_lvl = _label("Lv 1", 13, COLOR_GOLD)
	mehrow.add_child(me_lvl)
	bar_hp = StatBar.new(Color("#e85555"), 11)
	bar_hp.custom_minimum_size = Vector2(0, 17)
	mev.add_child(bar_hp)
	bar_mp = StatBar.new(Color("#4f8fe8"), 11)
	bar_mp.custom_minimum_size = Vector2(0, 17)
	mev.add_child(bar_mp)
	bar_xp = StatBar.new(Color("#d9b25a"), 10)
	bar_xp.custom_minimum_size = Vector2(0, 14)
	mev.add_child(bar_xp)
	quest_tracker = _label("", 13, Color("#ffe9b8"), true)
	quest_tracker.add_theme_stylebox_override("normal", _sb(Color(0.08, 0.12, 0.18, 0.62), Color(1, 1, 1, 0.08), 1.0, 8, 7))
	quest_tracker.custom_minimum_size = Vector2(280, 0)
	tl.add_child(quest_tracker)
	party_mini = _label("", 12, Color("#cfe4ff"), true)
	party_mini.custom_minimum_size = Vector2(280, 0)
	tl.add_child(party_mini)

	# ---- top-right: menu buttons
	var tr := _box(false, 6)
	game_ui.add_child(tr)
	_corner_anchor(tr, Control.PRESET_TOP_RIGHT, -12, 12, -12, 12, Control.GROW_DIRECTION_BEGIN, Control.GROW_DIRECTION_END)
	for item in [["Bag", "bag"], ["Quests", "quests"], ["Party", "party"], ["Skills", "skills"], ["Help", "help"]]:
		var b := _btn(item[0], open_panel.bind(item[1]), Vector2(62, 48), 13)
		_paint_btn(b, Color(0.13, 0.2, 0.3, 0.88))
		tr.add_child(b)
	chat_open_btn = _btn("Chat", open_chat, Vector2(62, 48), 13)
	_paint_btn(chat_open_btn, Color(0.13, 0.2, 0.3, 0.88))
	tr.add_child(chat_open_btn)
	map_tag = _label("", 14, Color("#e8f0f8"))
	map_tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	game_ui.add_child(map_tag)
	_corner_anchor(map_tag, Control.PRESET_TOP_RIGHT, -14, 68, -14, 68, Control.GROW_DIRECTION_BEGIN, Control.GROW_DIRECTION_END)
	online_tag = _label("", 12, COLOR_MUTED)
	online_tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	game_ui.add_child(online_tag)
	_corner_anchor(online_tag, Control.PRESET_TOP_RIGHT, -14, 90, -14, 90, Control.GROW_DIRECTION_BEGIN, Control.GROW_DIRECTION_END)

	# ---- toasts (top center)
	toasts_box = _box(true, 6)
	game_ui.add_child(toasts_box)
	toasts_box.anchor_left = 0.5
	toasts_box.anchor_right = 0.5
	toasts_box.offset_top = 96
	toasts_box.offset_bottom = 96
	toasts_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	toasts_box.alignment = BoxContainer.ALIGNMENT_BEGIN

	# ---- chat mini (bottom left, above stick)
	chat_mini = _label("", 12, Color("#e6edf5"), true)
	chat_mini.vertical_alignment = VERTICAL_ALIGNMENT_BOTTOM
	chat_mini.clip_text = false
	game_ui.add_child(chat_mini)
	chat_mini.anchor_left = 0.0
	chat_mini.anchor_right = 0.0
	chat_mini.anchor_top = 1.0
	chat_mini.anchor_bottom = 1.0
	chat_mini.offset_left = 12
	chat_mini.offset_right = 372
	chat_mini.offset_top = -300
	chat_mini.offset_bottom = -236

	# ---- stick
	stick = TouchStick.new()
	game_ui.add_child(stick)
	_corner_anchor(stick, Control.PRESET_BOTTOM_LEFT, 8, -228, 228, -8, Control.GROW_DIRECTION_END, Control.GROW_DIRECTION_BEGIN)
	stick.moved.connect(_on_stick_moved)

	# ---- actions (bottom right)
	var actions := _box(false, 12)
	game_ui.add_child(actions)
	_corner_anchor(actions, Control.PRESET_BOTTOM_RIGHT, -12, -12, -12, -12, Control.GROW_DIRECTION_BEGIN, Control.GROW_DIRECTION_BEGIN)
	var action_col := _box(true, 8)
	action_col.size_flags_vertical = Control.SIZE_SHRINK_END
	actions.add_child(action_col)
	var pots := _box(false, 8)
	action_col.add_child(pots)
	heal_btn = _btn("Health 0", _use_best_potion.bind(["small_hp", "large_hp", "greater_hp"]), Vector2(104, 46), 13)
	_paint_btn(heal_btn, Color(0.55, 0.22, 0.22, 0.92))
	pots.add_child(heal_btn)
	mana_btn = _btn("Mana 0", _use_best_potion.bind(["small_mp", "large_mp", "greater_mp"]), Vector2(104, 46), 13)
	_paint_btn(mana_btn, Color(0.2, 0.34, 0.62, 0.92))
	pots.add_child(mana_btn)
	var skrow := _box(false, 8)
	skrow.alignment = BoxContainer.ALIGNMENT_END
	action_col.add_child(skrow)
	for i in 3:
		var sb := _btn("", _on_skill_btn.bind(i), Vector2(96, 56), 12)
		sb.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		skrow.add_child(sb)
		skill_btns.append(sb)
	attack_btn = _btn("Attack", Callable(), Vector2(112, 112), 20)
	attack_btn.mouse_filter = Control.MOUSE_FILTER_IGNORE
	attack_btn.focus_mode = Control.FOCUS_NONE
	attack_btn.add_theme_stylebox_override("normal", _sb(Color("#c9483a"), Color("#ffb3a6"), 3.0, 56, 8))
	attack_btn.add_theme_stylebox_override("hover", _sb(Color("#d85a4a"), Color("#ffd0c6"), 3.0, 56, 8))
	attack_btn.add_theme_stylebox_override("pressed", _sb(Color("#a83a2e"), Color("#ffd0c6"), 3.0, 56, 8))
	attack_btn.add_theme_stylebox_override("disabled", _sb(Color("#6b3a36"), Color("#8a5a55"), 2.0, 56, 8))
	attack_btn.size_flags_vertical = Control.SIZE_SHRINK_END
	actions.add_child(attack_btn)

	# ---- interact button
	btn_interact = _btn("Talk", _on_interact_btn, Vector2(0, 44), 15)
	_paint_btn(btn_interact, Color(0.78, 0.48, 0.23, 0.95))
	btn_interact.visible = false
	game_ui.add_child(btn_interact)
	_corner_anchor(btn_interact, Control.PRESET_BOTTOM_RIGHT, -150, -196, -150, -196, Control.GROW_DIRECTION_BEGIN, Control.GROW_DIRECTION_BEGIN)

	# ---- death overlay
	death_overlay = ColorRect.new()
	(death_overlay as ColorRect).color = Color(0.05, 0.03, 0.08, 0.6)
	game_ui.add_child(death_overlay)
	death_overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	death_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	death_overlay.visible = false
	var dcc := CenterContainer.new()
	death_overlay.add_child(dcc)
	dcc.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	dcc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var dv := _box(true, 6)
	dcc.add_child(dv)
	var dt := _label("You fell...", 36, Color("#ffd0c6"))
	dt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	dv.add_child(dt)
	var dp := _label("Waking up at the entrance of this area in a moment.", 18, COLOR_MUTED)
	dp.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	dv.add_child(dp)

	_build_chat_panel()
	_build_panel()

	# ---- invite boxes
	invite_box = _make_invite_box("invite")
	invite_text = invite_box.get_meta("text_label")
	invite_box.get_meta("yes_btn").pressed.connect(_on_invite_yes)
	invite_box.get_meta("no_btn").pressed.connect(_on_invite_no)
	game_ui.add_child(invite_box)
	trade_box = _make_invite_box("trade")
	trade_text = trade_box.get_meta("text_label")
	trade_box.get_meta("yes_btn").pressed.connect(_on_trade_yes)
	trade_box.get_meta("no_btn").pressed.connect(_on_trade_no)
	game_ui.add_child(trade_box)

	# ---- connection banner
	conn_banner = PanelContainer.new()
	conn_banner.add_theme_stylebox_override("panel", _sb(Color("#3a1f1f"), Color("#c96a5a"), 2.0, 10, 10))
	conn_banner.visible = false
	game_ui.add_child(conn_banner)
	conn_banner.anchor_left = 0.5
	conn_banner.anchor_right = 0.5
	conn_banner.offset_top = 10
	conn_banner.offset_bottom = 10
	conn_banner.grow_horizontal = Control.GROW_DIRECTION_BOTH
	var ch := _box(false, 10)
	conn_banner.add_child(ch)
	ch.add_child(_label("Connection lost.", 15, Color("#ffd0c6")))
	var rb := _btn("Reconnect", _on_reconnect, Vector2(0, 36), 14)
	_paint_btn(rb, Color("#c9793a"))
	ch.add_child(rb)

func _make_invite_box(box_name: String) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _sb(Color(0.1, 0.15, 0.23, 0.97), COLOR_GOLD, 2.0, 12, 14))
	p.visible = false
	p.custom_minimum_size = Vector2(360, 0)
	p.anchor_left = 0.5
	p.anchor_right = 0.5
	p.offset_top = 268 if box_name == "trade" else 132
	p.offset_bottom = 268 if box_name == "trade" else 132
	p.grow_horizontal = Control.GROW_DIRECTION_BOTH
	var v := _box(true, 10)
	p.add_child(v)
	var l := _label("", 15, COLOR_TEXT, true)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(l)
	var row := _box(false, 10)
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_child(row)
	var yes := _btn("Trade" if box_name == "trade" else "Join", Callable(), Vector2(110, 42), 15)
	_paint_btn(yes, Color("#c9793a"))
	row.add_child(yes)
	var no := _btn("No", Callable(), Vector2(110, 42), 15)
	row.add_child(no)
	p.set_meta("text_label", l)
	p.set_meta("yes_btn", yes)
	p.set_meta("no_btn", no)
	return p

func _build_chat_panel() -> void:
	chat_panel = PanelContainer.new()
	(game_ui as Control).add_child(chat_panel)
	chat_panel.anchor_left = 0.0
	chat_panel.anchor_right = 0.0
	chat_panel.anchor_top = 1.0
	chat_panel.anchor_bottom = 1.0
	chat_panel.offset_left = 12
	chat_panel.offset_right = 444
	chat_panel.offset_top = -586
	chat_panel.offset_bottom = -246
	chat_panel.visible = false
	chat_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	var v := _box(true, 6)
	chat_panel.add_child(v)
	var head := _box(false, 6)
	v.add_child(head)
	chat_world_btn = _btn("World", _set_chat_chan.bind("world"), Vector2(86, 36), 14)
	head.add_child(chat_world_btn)
	chat_party_btn = _btn("Party", _set_chat_chan.bind("party"), Vector2(86, 36), 14)
	head.add_child(chat_party_btn)
	head.add_child(_spacer())
	head.add_child(_btn("X", close_chat, Vector2(40, 36), 15))
	chat_log = RichTextLabel.new()
	chat_log.bbcode_enabled = true
	chat_log.scroll_following = true
	chat_log.size_flags_vertical = Control.SIZE_EXPAND_FILL
	chat_log.custom_minimum_size = Vector2(0, 160)
	chat_log.add_theme_font_size_override("normal_font_size", 14)
	chat_log.selection_enabled = false
	v.add_child(chat_log)
	var row := _box(false, 6)
	v.add_child(row)
	chat_input = LineEdit.new()
	chat_input.placeholder_text = "Type a message..."
	chat_input.max_length = 160
	chat_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	chat_input.text_submitted.connect(func(_s): send_chat())
	row.add_child(chat_input)
	var sb := _btn("Send", send_chat, Vector2(80, 42), 15)
	_paint_btn(sb, Color("#c9793a"))
	row.add_child(sb)

func _set_chat_chan(chan_name: String) -> void:
	chat_chan = chan_name
	_render_chat_log()

func _build_panel() -> void:
	panel_root = Control.new()
	game_ui.add_child(panel_root)
	panel_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel_root.visible = false
	panel_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var dim := ColorRect.new()
	dim.color = Color(0.03, 0.05, 0.09, 0.62)
	dim.mouse_filter = Control.MOUSE_FILTER_STOP
	dim.gui_input.connect(func(ev):
		if (ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT) or (ev is InputEventScreenTouch and ev.pressed):
			close_panel())
	panel_root.add_child(dim)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var card := PanelContainer.new()
	panel_card = card
	card.add_theme_stylebox_override("panel", _sb(Color("#162334"), Color("#4a6487"), 2.0, 14, 14))
	panel_root.add_child(card)
	card.anchor_left = 0.05
	card.anchor_right = 0.95
	card.anchor_top = 0.5
	card.anchor_bottom = 0.5
	card.offset_top = -300
	card.offset_bottom = 300
	var cv := _box(true, 8)
	card.add_child(cv)
	var head := _box(false, 8)
	cv.add_child(head)
	panel_title = _label("", 22, COLOR_GOLD)
	panel_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(panel_title)
	head.add_child(_btn("X", close_panel, Vector2(46, 40), 17))
	panel_scroll = ScrollContainer.new()
	panel_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	panel_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	cv.add_child(panel_scroll)
	panel_body = _box(true, 8)
	panel_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel_scroll.add_child(panel_body)

# ------------------------------------------------------------ network handlers

func send_msg(obj: Dictionary) -> void:
	net.send(obj)

func _on_msg(type: String, msg: Dictionary) -> void:
	match type:
		"auth": _on_auth(msg)
		"error":
			if screen == "game":
				toast(str(msg.get("msg", "Error")), "error")
				sfx.play("deny")
			elif screen == "create":
				_create_msg(str(msg.get("msg", "Error")))
				sfx.play("deny")
			else:
				_auth_msg(str(msg.get("msg", "Error")))
				sfx.play("deny")
		"welcome": _enter_game(msg, false)
		"self": _apply_self(msg["self"])
		"snap": _on_snap(msg)
		"travel": _enter_game(msg, true)
		"fx": _on_fx(msg)
		"loot":
			sfx.play("loot")
			var parts: Array = ["+%d XP" % int(msg.get("xp", 0)), "+%d gold" % int(msg.get("gold", 0))]
			var items: Array = msg.get("items", [])
			if not items.is_empty():
				parts.append(", ".join(items))
			toast("%s: %s" % [str(msg.get("name", "")), " · ".join(parts)], "good", 3200)
		"notify":
			var nk: String = str(msg.get("kind", "info"))
			toast(str(msg.get("msg", "")), nk)
			if sfx != null:
				if nk == "warn" or nk == "bad" or nk == "error":
					sfx.play("deny", -3.0)
				elif nk == "good":
					sfx.play("notify", -4.0)
		"chat": _on_chat(msg)
		"party":
			party = msg.get("party", null)
			_render_party_mini()
			if panel == "party":
				render_panel()
		"partyInvite":
			invite = msg
			invite_seq += 1
			var inv_seq: int = invite_seq
			invite_text.text = "%s invites you to a party." % str(msg.get("fromName", "A player"))
			invite_box.visible = panel == ""
			sfx.play("notify")
			get_tree().create_timer(60.0).timeout.connect(func():
				if invite_seq == inv_seq and invite != null:
					invite = null
					invite_box.visible = false)
		"tradeInvite":
			trade_invite = msg
			trade_invite_seq += 1
			var tinv_seq: int = trade_invite_seq
			trade_text.text = "%s wants to trade with you." % str(msg.get("fromName", "A player"))
			trade_box.visible = panel == ""
			sfx.play("notify")
			get_tree().create_timer(30.0).timeout.connect(func():
				if trade_invite_seq == tinv_seq and trade_invite != null:
					trade_invite = null
					trade_box.visible = false)
		"profile":
			profile = msg.get("profile", null)
			if panel != "trade":
				open_panel("profile")
		"trade":
			trade = msg.get("trade", null)
			if panel != "trade":
				open_panel("trade")
			else:
				render_panel()
		"tradeEnd":
			trade = null
			if panel == "trade":
				close_panel(true)
			if str(msg.get("msg", "")) != "":
				toast(str(msg["msg"]), "good" if bool(msg.get("good", false)) else "info")
		"dialog": _on_dialog(msg)

func _on_auth(msg: Dictionary) -> void:
	if not bool(msg.get("ok", false)):
		if screen == "game":
			toast(str(msg.get("error", "Login failed")), "error")
			return
		if bool(msg.get("fatal", false)):
			return
		_auth_msg(str(msg.get("error", "Could not sign in.")))
		return
	username = str(msg.get("username", username))
	if not bool(msg.get("hasCharacter", false)):
		_auth_msg("")
		show_screen("create")
		_reset_create()
		char_name.grab_focus()

func _mk_monster(inc: Dictionary) -> Dictionary:
	return {
		"id": str(inc["id"]), "type": str(inc.get("type", "")), "x": float(inc.get("x", 0)), "y": float(inc.get("y", 0)),
		"tx": float(inc.get("x", 0)), "ty": float(inc.get("y", 0)), "hp": float(inc.get("hp", 0)),
		"max_hp": float(inc.get("maxHp", 1)), "dead": bool(inc.get("dead", false)), "dead_at": 0,
		"slowed": bool(inc.get("slowed", false)), "poison": bool(inc.get("poison", false))
	}

func _enter_game(msg: Dictionary, is_travel: bool) -> void:
	map_id = str(msg.get("mapId", "town"))
	map_info = msg.get("mapInfo", {})
	if not is_travel and msg.has("self"):
		self_data = msg["self"]
		self_id = int(self_data.get("id", -1))
	players.clear()
	monsters.clear()
	for p in msg.get("players", []):
		var pid: int = int(p["id"])
		if pid == self_id:
			continue
		players[pid] = {
			"id": pid, "name": str(p.get("name", "")), "cls": str(p.get("cls", "")), "level": int(p.get("level", 1)),
			"x": float(p.get("x", 0)), "y": float(p.get("y", 0)), "tx": float(p.get("x", 0)), "ty": float(p.get("y", 0)),
			"dx": float(p.get("dx", 0)), "dy": float(p.get("dy", 1)), "hp": float(p.get("hp", 0)), "max_hp": float(p.get("maxHp", 1)),
			"mp": float(p.get("mp", 0)), "max_mp": float(p.get("maxMp", 1)), "dead": bool(p.get("dead", false)),
			"moving": bool(p.get("moving", false)), "shield": bool(p.get("shield", false)), "party_id": null, "look": p.get("look", {}), "equipment": p.get("equipment", {})
		}
	for m in msg.get("monsters", []):
		var md: Dictionary = _mk_monster(m)
		monsters[str(md["id"])] = md
	var px: float = float(self_data.get("x", 0))
	var py: float = float(self_data.get("y", 0))
	if msg.has("x"):
		px = float(msg["x"])
	if msg.has("y"):
		py = float(msg["y"])
	local_pos = Vector2(px, py)
	target_id = null
	fx.clear()
	floats.clear()
	last_sent_pos = local_pos
	was_moving = false
	if not is_travel:
		party = msg.get("party", null)
		chat = msg.get("chatLog", []) if msg.get("chatLog", null) != null else []
		online = int(msg.get("online", 1))
	if not self_data.is_empty():
		self_data["map"] = map_id
	self_dead = bool(self_data.get("dead", false))
	self_moving = false
	view.set_map(map_id)
	if sfx != null:
		sfx.music(map_id)
		if is_travel:
			sfx.play("portal")
	var mname: String = str(map_info.get("name", ""))
	map_tag.text = mname + (" · Safe" if bool(map_info.get("safe", false)) else "")
	if not is_travel:
		show_screen("game")
		_build_skill_buttons()
		me_portrait.texture = CLASS_TEX.get(str(self_data.get("cls", "warrior")), ICON_TEX)
		_apply_self(self_data)
		_render_chat_mini()
	else:
		toast("Entered %s" % (mname if mname != "" else "a new area"), "info", 2500)
	_update_hud()
	_render_party_mini()

func _build_skill_buttons() -> void:
	if self_data.is_empty():
		return
	var c: Dictionary = GameData.CLASSES.get(str(self_data.get("cls", "warrior")), {})
	var sks: Array = c.get("skills", [])
	for i in skill_btns.size():
		var b: Button = skill_btns[i]
		b.visible = i < sks.size()

func _on_skill_btn(index: int) -> void:
	if self_data.is_empty():
		return
	var c: Dictionary = GameData.CLASSES.get(str(self_data.get("cls", "warrior")), {})
	var sks: Array = c.get("skills", [])
	if index >= 0 and index < sks.size():
		do_skill(str(sks[index]))

func _apply_self(s: Dictionary) -> void:
	self_data = s
	self_id = int(s.get("id", self_id))
	self_dead = bool(s.get("dead", false))
	me_name.text = str(s.get("name", "-"))
	me_lvl.text = "Lv %d" % int(s.get("level", 1))
	_compute_npc_marks()
	_update_hud()
	if panel in ["bag", "quests", "party", "skills", "trade"]:
		render_panel()
	elif panel == "dialog":
		_sync_dialog_quests()

func _compute_npc_marks() -> void:
	npc_marks.clear()
	if self_data.is_empty():
		return
	var qs: Dictionary = self_data.get("quests", {})
	for npc_id in GameData.NPC_ORDER:
		var npc: Dictionary = GameData.NPCS[npc_id]
		var ready := false
		var avail := false
		for qid in npc.get("quests", []):
			var def: Dictionary = GameData.QUESTS[qid]
			var st: String = ""
			if qs.has(qid):
				st = str(qs[qid].get("status", ""))
			if st == "ready":
				ready = true
			elif st == "":
				var req_ok := true
				if def.has("requires"):
					req_ok = qs.has(def["requires"]) and str(qs[def["requires"]].get("status", "")) == "done"
				if int(def["minLvl"]) <= int(self_data.get("level", 1)) and req_ok:
					avail = true
		if ready:
			npc_marks[npc_id] = "?"
		elif avail:
			npc_marks[npc_id] = "!"

func _count_bag(ids: Array) -> int:
	if self_data.is_empty():
		return 0
	var total := 0
	for inv in self_data.get("inventory", []):
		if ids.has(str(inv["id"])):
			total += int(inv.get("qty", 0))
	return total

func _update_hud() -> void:
	if self_data.is_empty():
		return
	var s: Dictionary = self_data
	bar_hp.set_values(float(s.get("hp", 0)), float(s.get("maxHp", 1)), "%d / %d" % [int(round(float(s.get("hp", 0)))), int(s.get("maxHp", 1))])
	bar_mp.set_values(float(s.get("mp", 0)), float(s.get("maxMp", 1)), "%d / %d" % [int(round(float(s.get("mp", 0)))), int(s.get("maxMp", 1))])
	var lvl: int = int(s.get("level", 1))
	var max_lvl: int = int(s.get("maxLevel", 15))
	var xp_txt: String = "Max level" if lvl >= max_lvl else "%d / %d XP" % [int(s.get("xp", 0)), int(s.get("xpNext", 1))]
	bar_xp.set_values(float(s.get("xp", 0)), float(s.get("xpNext", 1)), xp_txt)

	var tracked := {}
	for qid in GameData.QUEST_ORDER:
		var qs: Dictionary = s.get("quests", {})
		if qs.has(qid) and str(qs[qid].get("status", "")) != "done":
			tracked = {"id": qid, "q": qs[qid]}
			break
	if tracked.is_empty():
		quest_tracker.text = ""
		quest_tracker.visible = false
	else:
		quest_tracker.visible = true
		var def: Dictionary = GameData.QUESTS[tracked["id"]]
		var q: Dictionary = tracked["q"]
		if str(q.get("status", "")) == "ready":
			quest_tracker.text = "%s\nReturn to %s" % [def["name"], GameData.NPCS[def["giver"]]["name"]]
		else:
			var steps: Array = q.get("steps", [])
			var step: Dictionary = steps[steps.size() - 1] if not steps.is_empty() else {"text": "", "cur": 0, "need": 1}
			for st in steps:
				if float(st.get("cur", 0)) < float(st.get("need", 1)):
					step = st
					break
			quest_tracker.text = "%s\n%s" % [def["name"], _step_line(step, false)]

	var hp_count: int = _count_bag(["small_hp", "large_hp", "greater_hp"])
	var mp_count: int = _count_bag(["small_mp", "large_mp", "greater_mp"])
	heal_btn.text = "Health %d" % hp_count
	heal_btn.disabled = hp_count <= 0
	mana_btn.text = "Mana %d" % mp_count
	mana_btn.disabled = mp_count <= 0
	online_tag.text = ("%d online" % online) if online > 0 else ""
	var near: String = _nearest_npc()
	near_npc = near
	var show_talk: bool = near != "" and panel != "dialog"
	btn_interact.visible = show_talk
	if show_talk:
		var npc: Dictionary = GameData.NPCS[near]
		btn_interact.text = "Talk to %s" % str(npc["name"])
	chat_mini.visible = not show_talk and (not chat.is_empty())

func _render_party_mini() -> void:
	if party == null or not party.has("members"):
		party_mini.text = ""
		return
	var lines: Array = []
	for m in party["members"]:
		var away: bool = str(m.get("map", "")) != map_id or bool(m.get("dead", false))
		var line: String = "%s%s Lv %d  %s" % ["[Leader] " if bool(m.get("leader", false)) else "", str(m.get("name", "")), int(m.get("level", 1)), "down" if bool(m.get("dead", false)) else str(int(round(float(m.get("hp", 0)))))]
		if away:
			line = "(%s) %s" % ["away", line]
		lines.append(line)
	party_mini.text = "\n".join(lines)

func _on_snap(msg: Dictionary) -> void:
	if str(msg.get("map", "")) != map_id:
		return
	var t: int = now_ms
	var seen_p: Dictionary = {}
	for inc in msg.get("players", []):
		var pid: int = int(inc["id"])
		seen_p[pid] = true
		if pid == self_id:
			if not self_data.is_empty():
				self_data["hp"] = inc.get("hp", self_data.get("hp", 0))
				self_data["maxHp"] = inc.get("maxHp", self_data.get("maxHp", 1))
				self_data["mp"] = inc.get("mp", self_data.get("mp", 0))
				self_data["maxMp"] = inc.get("maxMp", self_data.get("maxMp", 1))
				self_dead = bool(inc.get("dead", false))
				self_data["dead"] = self_dead
				var d: float = GameData.dist(float(inc["x"]), float(inc["y"]), local_pos.x, local_pos.y)
				if d > 75.0 and not self_dead:
					local_pos = Vector2(float(inc["x"]), float(inc["y"]))
			continue
		if not players.has(pid):
			players[pid] = {
				"id": pid, "name": str(inc.get("name", "")), "cls": str(inc.get("cls", "")), "level": int(inc.get("level", 1)),
				"x": float(inc["x"]), "y": float(inc["y"]), "tx": float(inc["x"]), "ty": float(inc["y"]),
				"dx": float(inc.get("dx", 0)), "dy": float(inc.get("dy", 1)), "hp": float(inc.get("hp", 0)), "max_hp": float(inc.get("maxHp", 1)),
				"mp": float(inc.get("mp", 0)), "max_mp": float(inc.get("maxMp", 1)), "dead": bool(inc.get("dead", false)),
				"moving": bool(inc.get("moving", false)), "shield": bool(inc.get("shield", false)), "party_id": null, "look": inc.get("look", {}), "equipment": inc.get("equipment", {})
			}
		else:
			var p: Dictionary = players[pid]
			var ox: float = float(p["x"])
			var oy: float = float(p["y"])
			p["name"] = str(inc.get("name", p["name"]))
			p["cls"] = str(inc.get("cls", p["cls"]))
			p["level"] = int(inc.get("level", p["level"]))
			p["tx"] = float(inc["x"])
			p["ty"] = float(inc["y"])
			p["dx"] = float(inc.get("dx", p["dx"]))
			p["dy"] = float(inc.get("dy", p["dy"]))
			p["hp"] = float(inc.get("hp", p["hp"]))
			p["max_hp"] = float(inc.get("maxHp", p["max_hp"]))
			p["mp"] = float(inc.get("mp", p["mp"]))
			p["max_mp"] = float(inc.get("maxMp", p["max_mp"]))
			p["dead"] = bool(inc.get("dead", p["dead"]))
			p["moving"] = bool(inc.get("moving", p["moving"]))
			p["shield"] = bool(inc.get("shield", p["shield"]))
			p["x"] = ox
			p["y"] = oy
	for pid in players.keys():
		if not seen_p.has(pid):
			players.erase(pid)

	var seen_m: Dictionary = {}
	for inc in msg.get("monsters", []):
		var mid: String = str(inc["id"])
		seen_m[mid] = true
		if not monsters.has(mid):
			monsters[mid] = _mk_monster(inc)
		else:
			var m: Dictionary = monsters[mid]
			var mx: float = float(m["x"])
			var my: float = float(m["y"])
			var inc_dead: bool = bool(inc.get("dead", false))
			if inc_dead and not bool(m["dead"]):
				m["dead_at"] = t
			if not inc_dead:
				m["dead_at"] = 0
				if bool(m["dead"]):
					mx = float(inc["x"])
					my = float(inc["y"])
					m["x"] = mx
					m["y"] = my
					m["tx"] = mx
					m["ty"] = my
			if not inc_dead:
				m["tx"] = float(inc["x"])
				m["ty"] = float(inc["y"])
			m["type"] = str(inc.get("type", m["type"]))
			m["hp"] = float(inc.get("hp", m["hp"]))
			m["max_hp"] = float(inc.get("maxHp", m["max_hp"]))
			m["slowed"] = bool(inc.get("slowed", false))
			m["poison"] = bool(inc.get("poison", false))
			m["dead"] = inc_dead
			if inc_dead and int(m.get("dead_at", 0)) == 0:
				m["dead_at"] = t
	for mid in monsters.keys():
		if not seen_m.has(mid):
			monsters.erase(mid)

	party = msg.get("party", null)
	if msg.has("online"):
		var on: int = int(msg["online"])
		if on != online:
			online = on
			online_tag.text = "%d online" % online
	var my_party_id = party.get("id", null) if party != null else null
	for p in players.values():
		var in_party := false
		if party != null and party.has("members"):
			for mem in party["members"]:
				if int(mem.get("id", -1)) == int(p["id"]):
					in_party = true
					break
		p["party_id"] = my_party_id if in_party else null
	if target_id != null:
		if not monsters.has(target_id) or bool(monsters[target_id].get("dead", false)) or GameData.dist(float(monsters[target_id]["x"]), float(monsters[target_id]["y"]), local_pos.x, local_pos.y) > 620.0:
			target_id = null

func _add_float(x: float, y: float, text: String, color: Color, size: int = 13, dur: int = 900) -> void:
	floats.append({"x": x + randf_range(-5.0, 5.0), "y": y, "text": text, "color": color, "t0": now_ms, "dur": dur, "size": size})

func _on_fx(msg: Dictionary) -> void:
	var t: int = now_ms
	var kind: String = str(msg.get("kind", ""))
	var x: float = float(msg.get("x", 0.0))
	var y: float = float(msg.get("y", 0.0))
	var fx_dur := 0
	match kind:
		"dmg":
			if bool(msg.get("onMonster", false)):
				var crit: bool = bool(msg.get("crit", false))
				_add_float(x, y - 26.0, str(int(msg.get("amount", 0))), Color("#ffe08a") if crit else Color.WHITE, 17 if crit else 13)
				sfx.play("crit" if crit else "hit", 0.0, randf_range(0.94, 1.08))
			else:
				_add_float(x, y - 30.0, "-%d" % int(msg.get("amount", 0)), Color("#ff7a6a"), 14)
				sfx.play("hurt")
		"dodge":
			_add_float(x, y - 40.0, "Dodge!", Color("#9fe1ff"), 13)
		"block":
			_add_float(x, y - 40.0, "Blocked %d" % int(msg.get("amount", 0)), Color("#ffe9a8"), 12)
		"heal":
			_add_float(x, y - 46.0, "+%d" % int(msg.get("amount", 0)), Color("#9ff0a8"), 14)
			sfx.play("heal", 0.0, randf_range(0.96, 1.05))
			fx_dur = 700
		"mana":
			_add_float(x, y - 46.0, "+%d MP" % int(msg.get("amount", 0)), Color("#7fc2ff"), 13)
			sfx.play("potion")
			fx_dur = 700
		"shield":
			if int(msg.get("target", -1)) == self_id:
				shield_until = t + 8000
			_add_float(x, y - 50.0, "Shielded", Color("#ffe9a8"), 12)
			sfx.play("cast", -3.0)
			fx_dur = 750
		"buff":
			if int(msg.get("amount", 0)) > 0:
				_add_float(x, y - 46.0, "+%d" % int(msg.get("amount", 0)), Color("#9ff0a8"), 14)
			sfx.play("cast", -3.0)
			fx_dur = 750
		"levelup":
			if int(msg.get("target", -1)) == self_id:
				_add_float(x, y - 64.0, "LEVEL UP!", Color("#ffe08a"), 18, 1600)
				sfx.play("levelup")
			fx_dur = 1100
		"playerDeath":
			if int(msg.get("target", -1)) == self_id:
				toast("You fell. Waking up at the entrance of this area...", "error")
				sfx.play("death")
			fx_dur = 800
		"respawn":
			if int(msg.get("target", -1)) == self_id:
				self_dead = false
				sfx.play("heal")
			fx_dur = 800
		"slash": fx_dur = 380
		"miss":
			sfx.play("miss", -4.0)
			fx_dur = 300
		"bolt": fx_dur = 460 if bool(msg.get("big", false)) else 380
		"aoe": fx_dur = 700
		"death": fx_dur = 700
		"dash": fx_dur = 450
	if fx_dur > 0:
		var e: Dictionary = msg.duplicate()
		e["t0"] = t
		e["dur"] = fx_dur
		fx.append(e)
		if fx.size() > 80:
			fx = fx.slice(fx.size() - 80)
		# Show the attack or cast motion on other players too.
		var by_id: int = int(msg.get("by", -1))
		if by_id >= 0 and by_id != self_id and players.has(by_id) and kind in ["slash", "miss", "bolt", "aoe", "dash"]:
			var ap: Dictionary = players[by_id]
			ap["anim_kind"] = "cast" if kind in ["bolt", "aoe"] else "attack"
			ap["anim_until"] = t + 320
			ap["anim_dur"] = 320
			ap["anim_color"] = GameData.col(msg.get("color", "#ffffff"))

func _on_chat(msg: Dictionary) -> void:
	chat.append(msg)
	if sfx != null:
		sfx.play("notify", -4.0)
	if chat.size() > 120:
		chat.pop_front()
	_render_chat_mini()
	if chat_panel.visible:
		_render_chat_log()
	else:
		chat_unread += 1
		_update_chat_badge()

func _update_chat_badge() -> void:
	chat_open_btn.text = "Chat*" if chat_unread > 0 else "Chat"

func _on_dialog(msg: Dictionary) -> void:
	var npc_id: String = str(msg.get("npcId", ""))
	if not GameData.NPCS.has(npc_id):
		return
	dialog = msg
	var tabs: Array = _dialog_tabs(msg)
	var has_quests: bool = msg.get("quests", []).size() > 0
	var want: String = "quests"
	if not has_quests:
		for tname in tabs:
			if tname != "quests":
				want = tname
				break
	if not tabs.has(dialog_tab) or not has_quests:
		dialog_tab = want
	open_panel("dialog")

# ------------------------------------------------------------ toasts

func toast(text: String, kind: String = "info", ms: int = 3600) -> void:
	if text == "":
		return
	var border: Color = Color(1, 1, 1, 0.25)
	var bg := Color(0.08, 0.12, 0.18, 0.94)
	match kind:
		"good":
			border = Color("#6fd3a0")
		"bad", "error":
			border = Color("#e0655a")
			bg = Color(0.2, 0.09, 0.09, 0.95)
		"warn":
			border = Color("#ffd27a")
		_:
			border = Color("#6f9cd0")
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _sb(bg, border, 1.5, 10, 8))
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	p.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var l := _label(text, 14, COLOR_TEXT if kind not in ["error", "bad"] else Color("#ffd0c6"))
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	p.add_child(l)
	toasts_box.add_child(p)
	while toasts_box.get_child_count() > 4:
		var first := toasts_box.get_child(0)
		toasts_box.remove_child(first)
		first.queue_free()
	get_tree().create_timer(maxf(0.5, ms / 1000.0)).timeout.connect(func():
		if is_instance_valid(p):
			p.queue_free())

# ------------------------------------------------------------ chat

func open_chat() -> void:
	if panel != "":
		return
	keys.clear()
	attack_held = false
	if stick != null:
		stick.cancel()
	chat_panel.visible = true
	chat_unread = 0
	_update_chat_badge()
	_render_chat_log()
	chat_input.grab_focus()

func close_chat() -> void:
	chat_panel.visible = false
	chat_input.release_focus()

func send_chat() -> void:
	var text: String = chat_input.text.strip_edges()
	if text == "":
		return
	send_msg({"t": "chat", "channel": chat_chan, "text": text})
	chat_input.text = ""

func _bb(text: String) -> String:
	return text.replace("[", "[lb]")

func _render_chat_log() -> void:
	if chat_log == null:
		return
	chat_log.clear()
	chat_log.clear()
	for m in chat:
		var is_sys2: bool = str(m.get("kind", "")) == "system"
		var is_party2: bool = str(m.get("channel", "")) == "party"
		var tag2: String = "[Party] " if is_party2 else ""
		var col2: String = "#9ff0a8" if is_sys2 else ("#ffe08a" if is_party2 else "#9fe1ff")
		chat_log.append_text("[color=%s][b]%s[/b][/color] %s\n" % [col2, _bb(tag2 + str(m.get("from", "System")) + ":"), _bb(str(m.get("text", "")))])
	chat_log.scroll_to_line(chat_log.get_line_count())
	chat_world_btn.modulate = Color(1, 1, 1) if chat_chan == "world" else Color(0.65, 0.7, 0.8)
	chat_party_btn.modulate = Color(1, 1, 1) if chat_chan == "party" else Color(0.65, 0.7, 0.8)

func _render_chat_mini() -> void:
	var lines: Array = []
	for i in range(maxi(0, chat.size() - 4), chat.size()):
		var m: Dictionary = chat[i]
		var tag: String = "[Party] " if str(m.get("channel", "")) == "party" else ""
		lines.append("%s%s: %s" % [tag, str(m.get("from", "System")), str(m.get("text", ""))])
	chat_mini.text = "\n".join(lines)

# ------------------------------------------------------------ panels

func open_panel(panel_name: String) -> void:
	if panel_name == "trade" and panel != "trade":
		trade_gold_draft = ""
	panel = panel_name
	if panel_name != "dialog":
		dialog = null
	panel_root.visible = true
	# Keep invite boxes from covering open panels. They come back when the panel closes.
	invite_box.visible = false
	trade_box.visible = false
	keys.clear()
	attack_held = false
	attack_mouse = false
	attack_touch = -1
	if stick != null:
		stick.cancel()
	panel_scroll.scroll_vertical = 0
	render_panel()

func close_panel(silent: bool = false) -> void:
	if panel == "trade" and trade != null and not silent:
		send_msg({"t": "trade", "action": "cancel"})
	if panel == "trade":
		trade = null
	panel = ""
	dialog = null
	profile = null
	trade_gold_draft = ""
	panel_root.visible = false
	_clear(panel_body)
	if invite != null:
		invite_box.visible = true
	if trade_invite != null and not self_dead:
		trade_box.visible = true

func render_panel() -> void:
	if panel == "" or self_data.is_empty() or panel_body == null:
		return
	_clear(panel_body)
	match panel:
		"bag": _build_bag()
		"quests": _build_quests()
		"party": _build_party()
		"skills": _build_skills()
		"help": _build_help()
		"profile": _build_profile()
		"trade": _build_trade()
		"dialog": _build_dialog()
	_fit_panel.call_deferred()

# Size the panel card to its content so short lists do not sit in a tall empty box.
func _fit_panel() -> void:
	if panel == "" or panel_card == null or panel_root == null or not panel_root.visible:
		return
	var vp: Vector2 = get_viewport().get_visible_rect().size
	var content_h: float = panel_body.get_combined_minimum_size().y
	var h: float = clampf(content_h + 92.0, 210.0, maxf(220.0, vp.y * 0.88))
	panel_card.offset_top = -h * 0.5
	panel_card.offset_bottom = h * 0.5
	panel_scroll.custom_minimum_size = Vector2(0.0, maxf(60.0, h - 96.0))

func _section_title(text: String) -> Label:
	return _label(text, 17, COLOR_GOLD)

# One quest step line. Talk steps and single goals do not show a count.
func _step_line(st: Dictionary, show_done: bool = true) -> String:
	var kind: String = str(st.get("type", ""))
	var need: int = int(st.get("need", 1))
	var cur: int = int(min(float(st.get("cur", 0)), float(need)))
	var prefix: String = ("[x] " if cur >= need else "- ") if show_done else ""
	if kind == "talk" or need <= 1:
		return "%s%s" % [prefix, str(st.get("text", ""))]
	return "%s%s (%d/%d)" % [prefix, str(st.get("text", "")), cur, need]

func _muted(text: String, size: int = 13) -> Label:
	return _label(text, size, COLOR_MUTED, true)

func _row_panel(bg: Color = Color("#1e2c40"), border: Color = Color(1, 1, 1, 0.07)) -> PanelContainer:
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _sb(bg, border, 1.0, 8, 8))
	p.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return p

func item_row(parent: Node, id: String, qty: int, desc_override: String = "", buttons: Array = []) -> void:
	var it: Dictionary = GameData.ITEMS.get(id, {})
	if it.is_empty():
		return
	var p := _row_panel()
	parent.add_child(p)
	var h := _box(false, 10)
	p.add_child(h)
	var dot := ColorRect.new()
	dot.color = GameData.col(it.get("color", "#888888"))
	dot.custom_minimum_size = Vector2(14, 14)
	dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	h.add_child(dot)
	var v := _box(true, 2)
	v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(v)
	var nm: String = str(it.get("name", id)) + ("  x%d" % qty if qty > 1 else "")
	v.add_child(_label(nm, 15, COLOR_TEXT))
	var desc: String = desc_override if desc_override != "" else str(it.get("desc", ""))
	if desc != "":
		v.add_child(_label(desc, 12, COLOR_MUTED, true))
	for bdef in buttons:
		var b := _btn(str(bdef[0]), bdef[1], Vector2(0, 34), 13)
		if bdef.size() > 2:
			match str(bdef[2]):
				"primary": _paint_btn(b, Color("#c9793a"))
				"danger": _paint_btn(b, Color("#9a3c33"))
				"good": _paint_btn(b, Color("#2f7a5a"))
		if bdef.size() > 3 and bool(bdef[3]):
			b.disabled = true
		b.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		h.add_child(b)

func _gear_desc(id: String, cls_only: bool = true) -> String:
	var it: Dictionary = GameData.ITEMS.get(id, {})
	var d: String = GameData.stat_text(it)
	if cls_only and it.has("cls"):
		d += " · %s only" % GameData.CLASSES[it["cls"]]["name"]
	return d

# ---- bag

func _build_bag() -> void:
	panel_title.text = "Bag"
	var s: Dictionary = self_data
	var eq: Dictionary = s.get("equipment", {})
	panel_body.add_child(_muted("Gold: %d · Attack %s · Defense %s · Crit %d%%" % [int(s.get("gold", 0)), GameData.fmt_num(s.get("atk", 0)), GameData.fmt_num(s.get("def", 0)), int(round(float(s.get("crit", 0.05)) * 100.0))], 14))
	panel_body.add_child(_section_title("Equipped"))
	var slots: Array = [["weapon", "Weapon"], ["armor", "Armor"], ["ring", "Ring"]]
	for sl in slots:
		var id = eq.get(sl[0], null)
		if id != null and GameData.ITEMS.has(str(id)):
			item_row(panel_body, str(id), 1, "%s · %s" % [sl[1], GameData.stat_text(GameData.ITEMS[str(id)])], [["Take off", _act_unequip.bind(sl[0])]])
		else:
			var p := _row_panel(Color("#1a2536"))
			panel_body.add_child(p)
			p.add_child(_label("%s: empty" % sl[1], 14, Color(0.65, 0.7, 0.78)))
	panel_body.add_child(_section_title("Items"))
	var inv: Array = s.get("inventory", []).duplicate()
	inv.sort_custom(func(a, b): return str(GameData.ITEMS.get(str(a["id"]), {}).get("type", "")) < str(GameData.ITEMS.get(str(b["id"]), {}).get("type", "")))
	if inv.is_empty():
		panel_body.add_child(_muted("Your bag is empty. Defeat monsters to find loot."))
	var mira: bool = _near_mira()
	for e in inv:
		var id2: String = str(e["id"])
		var it: Dictionary = GameData.ITEMS.get(id2, {})
		if it.is_empty():
			continue
		var btns: Array = []
		if str(it["type"]) == "consumable":
			var full_hp: bool = float(s.get("hp", 0)) >= float(s.get("maxHp", 1)) and float(it.get("heal", 0)) > 0.0
			var full_mp: bool = float(s.get("mp", 0)) >= float(s.get("maxMp", 1)) and float(it.get("mana", 0)) > 0.0
			if not full_hp and not full_mp:
				btns.append(["Use", _act_use.bind(id2), "primary"])
			else:
				btns.append(["Use", Callable(), "primary", true])
		if str(it["type"]) == "gear":
			if it.has("cls") and str(it["cls"]) != str(s.get("cls", "")):
				btns.append(["Equip", Callable(), "primary", true])
			else:
				btns.append(["Equip", _act_equip.bind(id2), "primary"])
		if mira:
			btns.append(["Store", _act_store.bind(id2)])
		var desc: String = ("%s%s" % [_gear_desc(id2), ""]) if str(it["type"]) == "gear" else str(it.get("desc", ""))
		item_row(panel_body, id2, int(e.get("qty", 0)), desc, btns)
	if not mira:
		panel_body.add_child(_muted("Stand next to Mira at the Storage in town to store items."))

# ---- quests

func _build_quests() -> void:
	panel_title.text = "Quests"
	var qs: Dictionary = self_data.get("quests", {})
	var active: Array = []
	var done: Array = []
	for qid in qs:
		if str(qs[qid].get("status", "")) == "done":
			done.append(qid)
		else:
			active.append(qid)
	if active.is_empty():
		panel_body.add_child(_muted("No quests yet. Look for a ! above people in town and tap them."))
	for qid in active:
		if not GameData.QUESTS.has(qid):
			continue
		var def: Dictionary = GameData.QUESTS[qid]
		var q: Dictionary = qs[qid]
		var boxp := _row_panel(Color("#1d2b3f"), Color(1, 1, 1, 0.09))
		panel_body.add_child(boxp)
		var v := _box(true, 4)
		boxp.add_child(v)
		var h := _box(false, 8)
		v.add_child(h)
		var nm := _label(str(def["name"]), 16, Color("#fff2d6"))
		nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(nm)
		var ready: bool = str(q.get("status", "")) == "ready"
		h.add_child(_label("Ready" if ready else str(GameData.NPCS[def["giver"]]["name"]), 12, COLOR_GOOD if ready else COLOR_MUTED))
		v.add_child(_muted(str(def["summary"])))
		for st in q.get("steps", []):
			var okst: bool = float(st.get("cur", 0)) >= float(st.get("need", 1))
			v.add_child(_label(_step_line(st), 13, COLOR_GOOD if okst else COLOR_TEXT))
		v.add_child(_muted("Reward: %s" % GameData.rewards_text(def["rewards"]), 13))
		if ready:
			v.add_child(_muted("Return to %s to finish." % str(GameData.NPCS[def["giver"]]["name"]), 13))
	if not done.is_empty():
		panel_body.add_child(_section_title("Completed"))
		for qid in done:
			if not GameData.QUESTS.has(qid):
				continue
			var p := _row_panel()
			panel_body.add_child(p)
			var h2 := _box(false, 8)
			p.add_child(h2)
			var nm2 := _label(str(GameData.QUESTS[qid]["name"]), 15)
			nm2.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			h2.add_child(nm2)
			h2.add_child(_label("Done", 12, COLOR_GOOD))

# ---- party

func _build_party() -> void:
	panel_title.text = "Party"
	var s: Dictionary = self_data
	if party == null:
		panel_body.add_child(_label("Play together to share experience, see each other's health and talk in party chat.", 15, COLOR_TEXT, true))
		var b := _btn("Create a party", _act_party_create, Vector2(200, 44), 16)
		_paint_btn(b, Color("#c9793a"))
		b.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		panel_body.add_child(b)
		panel_body.add_child(_muted("Friends join when you invite them by name (they must be online)."))
		return
	var me_leader := false
	var members: Array = party.get("members", [])
	for m in members:
		if int(m.get("id", -1)) == int(s.get("id", -2)) and bool(m.get("leader", false)):
			me_leader = true
	panel_body.add_child(_section_title("Members (%d/8)" % members.size()))
	for m in members:
		var p := _row_panel()
		panel_body.add_child(p)
		var h := _box(false, 8)
		p.add_child(h)
		var v := _box(true, 3)
		v.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(v)
		var away: String = ""
		if str(m.get("map", map_id)) != map_id:
			away = " · in %s" % str(GameData.MAPS.get(str(m.get("map", "")), {}).get("name", str(m.get("map", ""))))
		var cls_name: String = str(GameData.CLASSES.get(str(m.get("cls", "")), {}).get("name", str(m.get("cls", ""))))
		var line: String = "%s%s  (%s · Lv %d%s%s)" % ["[Leader] " if bool(m.get("leader", false)) else "", str(m.get("name", "")), cls_name, int(m.get("level", 1)), away, " · down" if bool(m.get("dead", false)) else ""]
		v.add_child(_label(line, 14))
		var bar := StatBar.new(Color("#6fd3a0"), 12)
		bar.custom_minimum_size = Vector2(0, 14)
		bar.set_values(float(m.get("hp", 0)), float(m.get("maxHp", 1)), "%d / %d" % [int(round(float(m.get("hp", 0)))), int(m.get("maxHp", 1))])
		v.add_child(bar)
		if me_leader and not bool(m.get("leader", false)):
			var kb := _btn("Remove", _act_party_kick.bind(str(m.get("name", ""))), Vector2(0, 34), 13)
			_paint_btn(kb, Color("#9a3c33"))
			kb.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			h.add_child(kb)
	panel_body.add_child(_section_title("Invite a player"))
	var ir := _box(false, 8)
	panel_body.add_child(ir)
	invite_name_edit = LineEdit.new()
	invite_name_edit.placeholder_text = "Player name"
	invite_name_edit.max_length = 14
	invite_name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ir.add_child(invite_name_edit)
	var ib := _btn("Invite", _act_party_invite, Vector2(96, 42), 15)
	_paint_btn(ib, Color("#c9793a"))
	ir.add_child(ib)
	var lr := _box(false, 8)
	panel_body.add_child(lr)
	var lb := _btn("Leave party", _act_party_leave, Vector2(140, 40), 15)
	_paint_btn(lb, Color("#9a3c33"))
	lr.add_child(lb)
	panel_body.add_child(_muted("Party members on the same map get full experience for each monster the party defeats."))

# ---- skills

func _build_skills() -> void:
	panel_title.text = "Skills"
	var s: Dictionary = self_data
	var c: Dictionary = GameData.CLASSES.get(str(s.get("cls", "warrior")), {})
	panel_body.add_child(_section_title("%s skills" % str(c.get("name", ""))))
	for sid in c.get("skills", []):
		var sk: Dictionary = GameData.SKILLS[sid]
		var unlocked: bool = int(s.get("level", 1)) >= int(sk["lvl"])
		var p := _row_panel(Color("#1d2b3f"), Color(1, 1, 1, 0.09))
		panel_body.add_child(p)
		var v := _box(true, 4)
		p.add_child(v)
		var h := _box(false, 8)
		v.add_child(h)
		var nm := _label(str(sk["name"]), 16, GameData.col(sk["color"]))
		nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		h.add_child(nm)
		h.add_child(_label("Unlocked" if unlocked else "Level %d" % int(sk["lvl"]), 12, COLOR_GOOD if unlocked else COLOR_MUTED))
		v.add_child(_muted(str(sk["desc"])))
		v.add_child(_label("Mana cost %d · Cooldown %ss · Unlocks at level %d" % [int(sk["mp"]), GameData.fmt_num(sk["cd"]), int(sk["lvl"])], 13, COLOR_MUTED))
	panel_body.add_child(_muted("Tap a skill button in the lower right corner, or press 1, 2 or 3."))

# ---- help

func _build_help() -> void:
	panel_title.text = "Help"
	var entries: Array = [
		["Move and fight", "Drag the stick in the lower left corner to walk. On a computer, use WASD or the arrow keys.\nTap the red Attack button (or Space) to hit the nearest monster. Tap a monster to pick a target.\nYour three class skills sit next to the Attack button. They unlock at levels 1, 5 and 10.\nHold Attack to keep attacking. While you hold it, slide your thumb onto a skill, a potion or Talk to use that instead.\nThe two small buttons use your health and mana potions."],
		["People and quests", "Tap a person in town (or the Talk button) when you stand near them. A ! means a new quest, a ? means a quest is ready to turn in.\nShopkeepers sell potions and gear for every class. Out of potions? Rest at the inn in the north-west of town: Tobias restores your health and mana for a few gold. Mira the Storage Keeper holds spare items for you."],
		["Playing together", "Open Party to create a party and invite online friends by name. The party list shows everyone's health.\nOpen Chat to talk in world chat or party chat. Party members share experience.\nTap another player to see their character sheet and gear. Press Trade there to swap items and gold with them. Add what you want to give, then both players press Ready.\nShopkeepers also buy spare gear and items from your bag for 40% of the shop price."],
		["Safety and saving", "The town is safe. Monsters live in the Glowmoss Wilds (east gate) and in the Hollow Deep dungeon in the far north-east. If you fall, you wake up at the entrance of the area.\nYour character, items, gold and quests save on the server automatically."]
	]
	for e in entries:
		panel_body.add_child(_section_title(str(e[0])))
		panel_body.add_child(_label(str(e[1]), 14, COLOR_TEXT, true))
	panel_body.add_child(_muted("Tip: press Esc to close windows. On Android, Back closes windows too."))
	panel_body.add_child(_section_title("Game"))
	var grow := _box(false, 10)
	panel_body.add_child(grow)
	var mute_btn := _btn("Sound: off" if muted else "Sound: on", _act_toggle_sound, Vector2(150, 42), 15)
	grow.add_child(mute_btn)
	var logout_btn := _btn("Log out", _act_logout, Vector2(130, 42), 15)
	_paint_btn(logout_btn, Color("#9a3c33"))
	grow.add_child(logout_btn)
	if not OS.has_feature("web"):
		var quit_btn := _btn("Quit game", _act_quit, Vector2(130, 42), 15)
		_paint_btn(quit_btn, Color("#22344d"))
		grow.add_child(quit_btn)

# ---- profile

func _act_toggle_sound() -> void:
	muted = not muted
	if sfx != null:
		sfx.set_muted(muted)
	_save_settings()
	render_panel()

func _act_logout() -> void:
	net.close()
	stop_game()
	show_screen("auth")
	auth_pass.text = ""
	saved_pass = ""
	pending_auth = false
	conn_banner.visible = false
	_auth_msg("Logged out. See you soon.", true)

func _act_quit() -> void:
	net.close()
	get_tree().quit()

# Clear all game state so a new login starts clean.
func stop_game() -> void:
	self_data = {}
	self_id = -1
	map_id = ""
	map_info = {}
	players.clear()
	monsters.clear()
	party = null
	dialog = null
	profile = null
	trade = null
	invite = null
	trade_invite = null
	fx.clear()
	floats.clear()
	chat.clear()
	chat_unread = 0
	target_id = null
	local_pos = Vector2.ZERO
	self_dead = false
	self_moving = false
	keys.clear()
	stick_moving = false
	attack_held = false
	panel = ""
	trade_gold_draft = ""
	if panel_root != null:
		panel_root.visible = false
		_clear(panel_body)
	if chat_panel != null:
		chat_panel.visible = false
	if invite_box != null:
		invite_box.visible = false
	if trade_box != null:
		trade_box.visible = false
	if chat_input != null:
		chat_input.release_focus()
	if stick != null:
		stick.cancel()
	if sfx != null:
		sfx.stop_music()
	_update_chat_badge()

# Android Back button: close the open window first, then open Help. Do not leave the game by accident.
func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_GO_BACK_REQUEST:
		if screen == "game":
			if panel != "":
				close_panel()
			elif chat_panel != null and chat_panel.visible:
				close_chat()
			else:
				open_panel("help")
			return
		if screen == "create":
			_on_create_back()
			return


func _build_profile() -> void:
	if profile == null:
		panel_title.text = "Player"
		panel_body.add_child(_muted("Loading..."))
		return
	var p: Dictionary = profile
	panel_title.text = str(p.get("name", "Player"))
	var cdef: Dictionary = GameData.CLASSES.get(str(p.get("cls", "")), {})
	var head := _box(false, 12)
	panel_body.add_child(head)
	var tex := TextureRect.new()
	tex.texture = CLASS_TEX.get(str(p.get("cls", "warrior")), ICON_TEX)
	tex.custom_minimum_size = Vector2(64, 64)
	tex.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	tex.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	tex.mouse_filter = Control.MOUSE_FILTER_IGNORE
	head.add_child(tex)
	var hv := _box(true, 2)
	hv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(hv)
	hv.add_child(_label(str(p.get("name", "")), 20, Color.WHITE))
	var sub: String = "%s · Level %d%s%s" % [str(cdef.get("name", p.get("cls", ""))), int(p.get("level", 1)), " · In a party" if bool(p.get("party", false)) else "", " · Down" if bool(p.get("dead", false)) else ""]
	hv.add_child(_label(sub, 14, COLOR_MUTED))
	var bhp := StatBar.new(Color("#e85555"), 12)
	bhp.custom_minimum_size = Vector2(0, 20)
	bhp.set_values(float(p.get("hp", 0)), float(p.get("maxHp", 1)), "%d / %d" % [int(p.get("hp", 0)), int(p.get("maxHp", 1))])
	panel_body.add_child(bhp)
	var bmp := StatBar.new(Color("#4f8fe8"), 12)
	bmp.custom_minimum_size = Vector2(0, 20)
	bmp.set_values(float(p.get("mp", 0)), float(p.get("maxMp", 1)), "%d / %d" % [int(p.get("mp", 0)), int(p.get("maxMp", 1))])
	panel_body.add_child(bmp)
	var grid := GridContainer.new()
	grid.columns = 3
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	panel_body.add_child(grid)
	var stats: Array = [["Attack", GameData.fmt_num(p.get("atk", 0))], ["Defense", GameData.fmt_num(p.get("def", 0))], ["Crit chance", "%d%%" % int(round(float(p.get("crit", 0)) * 100.0))], ["Move speed", str(int(p.get("speed", 0)))], ["Attack range", str(int(p.get("range", 0)))], ["Experience", "%d / %d" % [int(p.get("xp", 0)), int(p.get("xpNext", 1))]]]
	for st in stats:
		var cell := _row_panel(Color("#1a2638"))
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var cv := _box(true, 1)
		cell.add_child(cv)
		cv.add_child(_label(str(st[0]), 12, COLOR_MUTED))
		cv.add_child(_label(str(st[1]), 17, Color.WHITE))
		grid.add_child(cell)
	panel_body.add_child(_section_title("Gear"))
	var eq: Dictionary = p.get("equipment", {})
	for sl in [["weapon", "Weapon"], ["armor", "Armor"], ["ring", "Ring"]]:
		var id = eq.get(sl[0], null)
		if id != null and GameData.ITEMS.has(str(id)):
			var it: Dictionary = GameData.ITEMS[str(id)]
			var extra: String = ""
			if it.has("cls") and str(it["cls"]) != str(p.get("cls", "")):
				extra = " · %s" % GameData.CLASSES[it["cls"]]["name"]
			item_row(panel_body, str(id), 1, "%s · %s%s" % [sl[1], GameData.stat_text(it), extra])
		else:
			var ep := _row_panel(Color("#1a2536"))
			panel_body.add_child(ep)
			ep.add_child(_label("%s: Nothing equipped" % sl[1], 14, Color(0.65, 0.7, 0.78)))
	var pr := _box(false, 8)
	panel_body.add_child(pr)
	var pid: int = int(p.get("id", -1))
	if bool(p.get("sameMap", false)) and not bool(p.get("dead", false)) and not self_dead and pid != self_id:
		var tb := _btn("Trade", _act_trade_request.bind(pid), Vector2(120, 42), 16)
		_paint_btn(tb, Color("#c9793a"))
		pr.add_child(tb)
		pr.add_child(_btn("Refresh", _act_inspect.bind(pid), Vector2(110, 42), 15))
	else:
		if not bool(p.get("sameMap", false)):
			panel_body.add_child(_muted("%s is in another area. You can trade when you are both in the same area." % str(p.get("name", ""))))
		var rb := _btn("Refresh", _act_inspect.bind(pid), Vector2(110, 42), 15)
		rb.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		pr.add_child(rb)

# ---- trade

func _trade_items_into(parent: Node, items: Dictionary, editable: bool) -> void:
	if items.is_empty():
		parent.add_child(_muted("No items."))
		return
	for id in items:
		var iid: String = str(id)
		var btns: Array = []
		if editable:
			btns.append(["Remove", _act_t_remove.bind(iid), "danger"])
		item_row(parent, iid, int(items[id]), "", btns)

func _build_trade() -> void:
	if trade == null:
		panel_title.text = "Trade"
		panel_body.add_child(_muted("No trade in progress."))
		return
	var partner: Dictionary = trade.get("partner", {})
	panel_title.text = "Trade with %s" % str(partner.get("name", ""))
	var mine: Dictionary = trade.get("mine", {})
	var theirs: Dictionary = trade.get("theirs", {})
	var gold_have: int = int(self_data.get("gold", 0))
	var cols := _box(false, 16)
	panel_body.add_child(cols)
	# left: my offer
	var left := _box(true, 6)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cols.add_child(left)
	var mine_locked: bool = bool(mine.get("locked", false))
	var theirs_locked: bool = bool(theirs.get("locked", false))
	left.add_child(_section_title("You offer%s" % ("  (Ready)" if mine_locked else "")))
	_trade_items_into(left, mine.get("items", {}), not mine_locked)
	var grow := _box(false, 8)
	left.add_child(grow)
	grow.add_child(_label("%d gold" % int(mine.get("gold", 0)), 16, COLOR_GOLD))
	if not mine_locked:
		# Keep whatever the player is typing when the partner adds or removes something.
		trade_gold_edit = LineEdit.new()
		trade_gold_edit.text = trade_gold_draft if trade_gold_draft != "" else str(int(mine.get("gold", 0)))
		trade_gold_edit.placeholder_text = "0"
		trade_gold_edit.max_length = 7
		trade_gold_edit.custom_minimum_size = Vector2(96, 38)
		trade_gold_edit.text_changed.connect(func(t): trade_gold_draft = t)
		trade_gold_edit.text_submitted.connect(func(_s): _act_t_gold())
		grow.add_child(trade_gold_edit)
		grow.add_child(_btn("Set", _act_t_gold, Vector2(70, 38), 14))
	left.add_child(_muted("You have %d gold." % gold_have))
	if not mine_locked:
		left.add_child(_section_title("Add from your bag"))
		var offered: Dictionary = mine.get("items", {})
		var any := false
		for e in self_data.get("inventory", []):
			var iid: String = str(e["id"])
			if not GameData.ITEMS.has(iid):
				continue
			var already: int = int(offered.get(iid, 0))
			if int(e.get("qty", 0)) <= already:
				continue
			any = true
			item_row(left, iid, int(e.get("qty", 0)), "", [["Add", _act_t_add.bind(iid), "primary"]])
		if not any:
			left.add_child(_muted("No more items to add."))
	# right: partner offer
	var right := _box(true, 6)
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cols.add_child(right)
	right.add_child(_section_title("%s offers%s" % [str(partner.get("name", "")), "  (Ready)" if theirs_locked else ""]))
	_trade_items_into(right, theirs.get("items", {}), false)
	right.add_child(_label("%d gold" % int(theirs.get("gold", 0)), 16, COLOR_GOLD))
	var note: String = ""
	if mine_locked:
		note = "Trading..." if theirs_locked else "Waiting for %s to press Ready." % str(partner.get("name", ""))
	else:
		note = "Press Ready when your offer is final." + (" %s is ready." % str(partner.get("name", "")) if theirs_locked else "")
	panel_body.add_child(_muted(note, 14))
	var row := _box(false, 10)
	panel_body.add_child(row)
	var lb := _btn("Not ready" if mine_locked else "Ready", _act_t_lock.bind(not mine_locked), Vector2(140, 44), 16)
	_paint_btn(lb, Color("#c9793a") if not mine_locked else Color("#2c3e57"))
	row.add_child(lb)
	var cb := _btn("Cancel", _act_t_cancel, Vector2(120, 44), 16)
	_paint_btn(cb, Color("#9a3c33"))
	row.add_child(cb)

# ---- dialog (NPC talk)

func _dialog_tabs(msg: Dictionary) -> Array:
	var tabs: Array = ["quests"]
	var shop = msg.get("shop", null)
	if shop != null and typeof(shop) == TYPE_ARRAY and shop.size() > 0:
		tabs.append("shop")
	if bool(msg.get("storage", false)):
		tabs.append("storage")
	if bool(msg.get("inn", false)):
		tabs.append("inn")
	return tabs

func _sync_dialog_quests() -> void:
	if dialog == null or self_data.is_empty():
		return
	var qs: Dictionary = self_data.get("quests", {})
	var list: Array = dialog.get("quests", [])
	for q in list:
		var qid: String = str(q["id"])
		if qs.has(qid):
			q["state"] = str(qs[qid].get("status", q.get("state", "")))
	if panel == "dialog":
		render_panel()

func _build_dialog() -> void:
	if dialog == null or self_data.is_empty():
		return
	var npc_id: String = str(dialog.get("npcId", ""))
	var npc: Dictionary = GameData.NPCS.get(npc_id, {})
	panel_title.text = str(npc.get("name", "Talking"))
	var s: Dictionary = self_data
	for line in dialog.get("lines", []):
		var lp := _row_panel(Color("#1a2638"))
		lp.add_child(_label("\u201c%s\u201d" % str(line), 15, Color("#f6ead0"), true))
		panel_body.add_child(lp)
	var tabs: Array = _dialog_tabs(dialog)
	if tabs.size() > 1:
		var th := _box(false, 6)
		panel_body.add_child(th)
		for tname in tabs:
			var label: String = "Quests" if tname == "quests" else ("Shop" if tname == "shop" else ("Storage" if tname == "storage" else "Rest"))
			var tb := _btn(label, _act_tab.bind(tname), Vector2(100, 38), 15)
			if dialog_tab == tname:
				_paint_btn(tb, Color("#c9793a"))
			th.add_child(tb)
	var qs: Dictionary = s.get("quests", {})
	if dialog_tab == "quests":
		var list: Array = dialog.get("quests", [])
		if list.is_empty():
			panel_body.add_child(_muted("%s has no quests for you right now." % str(npc.get("name", ""))))
		for q in list:
			var qid: String = str(q["id"])
			if not GameData.QUESTS.has(qid):
				continue
			var def: Dictionary = GameData.QUESTS[qid]
			var st: String = str(q.get("state", ""))
			var mine_q = null
			if qs.has(qid):
				mine_q = qs[qid]
				st = str(mine_q.get("status", st))
			var boxp := _row_panel(Color("#1d2b3f"), Color(1, 1, 1, 0.09))
			panel_body.add_child(boxp)
			var v := _box(true, 4)
			boxp.add_child(v)
			var h := _box(false, 8)
			v.add_child(h)
			var nm := _label(str(def["name"]), 16, Color("#fff2d6"))
			nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			h.add_child(nm)
			var badge := ""
			var badge_col: Color = COLOR_MUTED
			match st:
				"available": badge = "New"
				"active": badge = "In progress"
				"ready":
					badge = "Ready"
					badge_col = COLOR_GOOD
				"done":
					badge = "Completed"
					badge_col = COLOR_GOOD
				"locked_level": badge = "Needs level %d" % int(def["minLvl"])
				"locked":
					badge = "Finish %s first" % str(GameData.QUESTS.get(str(def.get("requires", "")), {}).get("name", ""))
			h.add_child(_label(badge, 12, badge_col))
			v.add_child(_muted(str(def["summary"])))
			if mine_q != null:
				for step in mine_q.get("steps", []):
					var okst: bool = float(step.get("cur", 0)) >= float(step.get("need", 1))
					v.add_child(_label(_step_line(step), 13, COLOR_GOOD if okst else COLOR_TEXT))
			else:
				for step in def["steps"]:
					var suffix: String = " (%d)" % int(step["count"]) if step.has("count") else ""
					v.add_child(_label("- %s%s" % [str(step["text"]), suffix], 13, COLOR_TEXT))
			v.add_child(_muted("Reward: %s" % GameData.rewards_text(def["rewards"]), 13))
			if st == "available":
				var ab := _btn("Accept quest", _act_q_accept.bind(qid), Vector2(150, 38), 14)
				_paint_btn(ab, Color("#c9793a"))
				ab.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
				v.add_child(ab)
			elif st == "ready":
				var cb2 := _btn("Complete quest", _act_q_complete.bind(qid), Vector2(160, 38), 14)
				_paint_btn(cb2, Color("#2f9a68"))
				cb2.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
				v.add_child(cb2)
	elif dialog_tab == "shop":
		panel_body.add_child(_section_title("For sale"))
		var grid := GridContainer.new()
		grid.columns = 2
		grid.add_theme_constant_override("h_separation", 8)
		grid.add_theme_constant_override("v_separation", 8)
		panel_body.add_child(grid)
		var have_gold: int = int(s.get("gold", 0))
		var shop_list = dialog.get("shop", null)
		if shop_list != null and typeof(shop_list) == TYPE_ARRAY:
			for sid in shop_list:
				var it: Dictionary = GameData.ITEMS.get(str(sid), {})
				if it.is_empty():
					continue
				var desc: String = _gear_desc(str(sid), true) if str(it["type"]) == "gear" else str(it.get("desc", ""))
				var b := _btn("%s — %d gold\n%s" % [str(it["name"]), int(it["price"]), desc], _act_buy.bind(str(sid)), Vector2(0, 82), 13)
				b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
				b.disabled = have_gold < int(it["price"])
				grid.add_child(b)
		panel_body.add_child(_muted("You have %d gold." % have_gold, 14))
		panel_body.add_child(_section_title("Sell from your bag (40% of price)"))
		var sellables: Array = []
		for e in s.get("inventory", []):
			var iid: String = str(e["id"])
			if GameData.ITEMS.has(iid) and int(GameData.ITEMS[iid].get("price", 0)) > 0:
				sellables.append(e)
		if sellables.is_empty():
			panel_body.add_child(_muted("Nothing to sell."))
		for e in sellables:
			var iid2: String = str(e["id"])
			var it2: Dictionary = GameData.ITEMS[iid2]
			var price: int = maxi(1, int(floor(float(it2["price"]) * 0.4)))
			var desc2: String = _gear_desc(iid2, false) if str(it2["type"]) == "gear" else str(it2.get("desc", ""))
			item_row(panel_body, iid2, int(e.get("qty", 0)), desc2, [["Sell %dg" % price, _act_sell.bind(iid2), "good"]])
	elif dialog_tab == "inn":
		panel_body.add_child(_section_title("The Hearth and Horn"))
		panel_body.add_child(_label("A warm bed and a hot meal. Rest restores your health and mana to full.", 15, Color("#f6ead0"), true))
		var cost: int = int(dialog.get("restCost", 0))
		var have: int = int(s.get("gold", 0))
		var rest_txt: String = "You are fully rested." if cost <= 0 else "Rest for %d gold" % cost
		var rb := _btn(rest_txt, _act_rest, Vector2(200, 44), 15)
		if cost <= 0 or have < cost:
			rb.disabled = true
		else:
			_paint_btn(rb, Color("#c9793a"))
		rb.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
		panel_body.add_child(rb)
		if cost > 0 and have < cost:
			panel_body.add_child(_muted("You have %d gold. Rest costs %d gold." % [have, cost]))
		else:
			panel_body.add_child(_muted("You have %d gold. Potions are not used up at the inn." % have))
	elif dialog_tab == "storage":
		var cols := _box(false, 16)
		panel_body.add_child(cols)
		var lcol := _box(true, 6)
		lcol.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cols.add_child(lcol)
		lcol.add_child(_section_title("Your bag"))
		var bag: Array = s.get("inventory", [])
		if bag.is_empty():
			lcol.add_child(_muted("Bag is empty."))
		for e in bag:
			var bq: int = int(e.get("qty", 0))
			var bbtns: Array = [["Store", _act_store.bind(str(e["id"]), 1)]]
			if bq > 1:
				bbtns.append(["x5", _act_store.bind(str(e["id"]), mini(5, bq))])
				if bq > 5:
					bbtns.append(["All", _act_store.bind(str(e["id"]), mini(99, bq))])
			item_row(lcol, str(e["id"]), bq, "", bbtns)
		var rcol := _box(true, 6)
		rcol.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cols.add_child(rcol)
		rcol.add_child(_section_title("In storage"))
		var stored: Array = s.get("storage", [])
		if stored.is_empty():
			rcol.add_child(_muted("Storage is empty."))
		for e in stored:
			var sq: int = int(e.get("qty", 0))
			var sbtns: Array = [["Take", _act_withdraw.bind(str(e["id"]), 1)]]
			if sq > 1:
				sbtns.append(["x5", _act_withdraw.bind(str(e["id"]), mini(5, sq))])
				if sq > 5:
					sbtns.append(["All", _act_withdraw.bind(str(e["id"]), mini(99, sq))])
			item_row(rcol, str(e["id"]), sq, "", sbtns)

# ------------------------------------------------------------ panel actions

func _act_use(id: String) -> void:
	send_msg({"t": "useItem", "itemId": id})

func _act_equip(id: String) -> void:
	send_msg({"t": "equip", "itemId": id})

func _act_unequip(slot: String) -> void:
	send_msg({"t": "unequip", "slot": slot})

func _act_store(id: String, qty: int = 1) -> void:
	send_msg({"t": "storage", "action": "deposit", "itemId": id, "qty": maxi(1, qty)})

func _act_withdraw(id: String, qty: int = 1) -> void:
	send_msg({"t": "storage", "action": "withdraw", "itemId": id, "qty": maxi(1, qty)})

func _act_rest() -> void:
	if dialog != null:
		send_msg({"t": "rest", "npcId": dialog.get("npcId", "")})

func _act_buy(id: String) -> void:
	if dialog != null:
		send_msg({"t": "buy", "npcId": dialog.get("npcId", ""), "itemId": id, "qty": 1})

func _act_sell(id: String) -> void:
	if dialog != null:
		send_msg({"t": "sell", "npcId": dialog.get("npcId", ""), "itemId": id})

func _act_tab(tab: String) -> void:
	dialog_tab = tab
	render_panel()

func _act_q_accept(id: String) -> void:
	send_msg({"t": "questAccept", "questId": id})

func _act_q_complete(id: String) -> void:
	send_msg({"t": "questComplete", "questId": id})

func _act_party_create() -> void:
	send_msg({"t": "party", "action": "create"})

func _act_party_invite() -> void:
	if invite_name_edit != null:
		var nm: String = invite_name_edit.text.strip_edges()
		if nm != "":
			send_msg({"t": "party", "action": "invite", "name": nm})

func _act_party_leave() -> void:
	send_msg({"t": "party", "action": "leave"})

func _act_party_kick(nm: String) -> void:
	send_msg({"t": "party", "action": "kick", "name": nm})

func _act_trade_request(pid: int) -> void:
	send_msg({"t": "trade", "action": "request", "targetId": pid})

func _act_inspect(pid: int) -> void:
	if pid > 0:
		send_msg({"t": "inspect", "targetId": pid})

func _act_t_add(id: String) -> void:
	send_msg({"t": "trade", "action": "add", "itemId": id})

func _act_t_remove(id: String) -> void:
	send_msg({"t": "trade", "action": "remove", "itemId": id})

func _act_t_gold() -> void:
	var amount := 0
	if trade_gold_edit != null:
		var txt: String = trade_gold_edit.text.strip_edges()
		if txt.is_valid_int():
			amount = int(txt)
	trade_gold_draft = ""
	send_msg({"t": "trade", "action": "gold", "amount": amount})

func _act_t_lock(locked: bool) -> void:
	send_msg({"t": "trade", "action": "lock", "locked": locked})

func _act_t_cancel() -> void:
	send_msg({"t": "trade", "action": "cancel"})

func _on_invite_yes() -> void:
	if invite != null:
		send_msg({"t": "party", "action": "accept", "fromId": int(invite.get("fromId", 0))})
	invite = null
	invite_box.visible = false
	invite_seq += 1

func _on_invite_no() -> void:
	if invite != null:
		send_msg({"t": "party", "action": "decline"})
	invite = null
	invite_box.visible = false
	invite_seq += 1

func _on_trade_yes() -> void:
	if trade_invite != null:
		send_msg({"t": "trade", "action": "accept", "fromId": int(trade_invite.get("fromId", 0))})
	trade_invite = null
	trade_box.visible = false
	trade_invite_seq += 1

func _on_trade_no() -> void:
	if trade_invite != null:
		send_msg({"t": "trade", "action": "decline"})
	trade_invite = null
	trade_box.visible = false
	trade_invite_seq += 1

# ------------------------------------------------------------ actions

func _face_target() -> void:
	if target_id != null and monsters.has(target_id):
		var tm: Dictionary = monsters[target_id]
		var fdx: float = float(tm["x"]) - local_pos.x
		var fdy: float = float(tm["y"]) - local_pos.y
		var fl: float = sqrt(fdx * fdx + fdy * fdy)
		if fl > 0.01:
			self_dx = fdx / fl
			self_dy = fdy / fl

func do_attack() -> void:
	if self_data.is_empty() or self_dead or panel != "" or chat_panel.visible or map_id == "":
		return
	var now: int = now_ms
	if now < attack_ready_ms:
		return
	var c: Dictionary = GameData.CLASSES.get(str(self_data.get("cls", "warrior")), {})
	attack_ready_ms = now + int(float(c.get("attackCd", 0.8)) * 1000.0)
	_face_target()
	if sfx != null:
		sfx.play("swing", 0.0, randf_range(0.92, 1.1))
	anim_until = now + 280
	anim_kind = "attack"
	anim_dur = 280
	anim_color = Color("#ffe2a8")
	var m := {"t": "attack"}
	if target_id != null:
		m["targetId"] = target_id
	send_msg(m)

func do_skill(skill_id: String) -> void:
	if self_data.is_empty() or self_dead or skill_id == "":
		return
	var sk: Dictionary = GameData.SKILLS.get(skill_id, {})
	if sk.is_empty():
		return
	if int(self_data.get("level", 1)) < int(sk["lvl"]):
		toast("%s unlocks at level %d." % [str(sk["name"]), int(sk["lvl"])], "warn", 2200)
		return
	var now: int = now_ms
	if int(skill_ready_ms.get(skill_id, 0)) > now:
		return
	if float(self_data.get("mp", 0)) < float(sk["mp"]):
		toast("Not enough mana.", "warn", 1800)
		return
	skill_ready_ms[skill_id] = now + int(float(sk["cd"]) * 1000.0)
	if sk.get("type", "") in ["bolt", "aoe_target", "strike"]:
		_face_target()
	if sfx != null:
		sfx.play("cast", 0.0, randf_range(0.95, 1.08))
	anim_until = now + 480
	anim_kind = "cast"
	anim_dur = 480
	anim_color = GameData.col(sk.get("color", "#ffffff"))
	var m := {"t": "skill", "skill": skill_id}
	if target_id != null:
		m["targetId"] = target_id
	send_msg(m)

func _use_best_potion(ids: Array) -> void:
	if self_data.is_empty() or self_dead:
		return
	var found := ""
	for x in ids:
		for inv in self_data.get("inventory", []):
			if str(inv["id"]) == str(x) and int(inv.get("qty", 0)) > 0:
				found = str(x)
				break
		if found != "":
			break
	if found == "":
		toast("You have no potions left.", "warn", 1800)
		return
	send_msg({"t": "useItem", "itemId": found})

func interact_npc(npc_id: String) -> void:
	if self_data.is_empty() or self_dead:
		return
	send_msg({"t": "interact", "npcId": npc_id})

func _on_interact_btn() -> void:
	if near_npc != "":
		interact_npc(near_npc)

func _nearest_npc() -> String:
	if self_data.is_empty() or self_dead or map_id == "":
		return ""
	var best := ""
	var best_d := 125.0
	for npc_id in GameData.NPC_ORDER:
		var npc: Dictionary = GameData.NPCS[npc_id]
		if str(npc["map"]) != map_id:
			continue
		var d: float = GameData.dist(float(npc["x"]), float(npc["y"]), local_pos.x, local_pos.y)
		if d < best_d:
			best_d = d
			best = npc_id
	return best

func _near_mira() -> bool:
	var mira: Dictionary = GameData.NPCS["mira"]
	return map_id == "town" and GameData.dist(float(mira["x"]), float(mira["y"]), local_pos.x, local_pos.y) <= 125.0

func _on_stick_moved(dx: float, dy: float) -> void:
	stick_dx = dx
	stick_dy = dy
	stick_moving = absf(dx) > 0.001 or absf(dy) > 0.001

func _update_skill_buttons(now: int) -> void:
	if self_data.is_empty():
		return
	var c: Dictionary = GameData.CLASSES.get(str(self_data.get("cls", "warrior")), {})
	var sks: Array = c.get("skills", [])
	for i in skill_btns.size():
		var b: Button = skill_btns[i]
		if i >= sks.size():
			continue
		var sid: String = str(sks[i])
		var sk: Dictionary = GameData.SKILLS[sid]
		var locked: bool = int(self_data.get("level", 1)) < int(sk["lvl"])
		var rem: int = maxi(0, int(skill_ready_ms.get(sid, 0)) - now)
		var nomana: bool = (not locked) and float(self_data.get("mp", 0)) < float(sk["mp"])
		var state_txt: String = "Ready"
		if locked:
			state_txt = "Lv %d" % int(sk["lvl"])
		elif nomana:
			state_txt = "No mana"
		elif rem > 0:
			state_txt = "%.1fs" % (rem / 1000.0)
		b.text = "%s\n%s" % [str(sk["name"]), state_txt]
		b.disabled = locked or nomana or rem > 0 or self_dead
		if not locked:
			b.add_theme_color_override("font_color", GameData.col(sk["color"]).lightened(0.25))
			b.add_theme_color_override("font_hover_color", GameData.col(sk["color"]).lightened(0.25))
			b.add_theme_color_override("font_pressed_color", GameData.col(sk["color"]).lightened(0.25))
		else:
			b.remove_theme_color_override("font_color")
			b.remove_theme_color_override("font_hover_color")
			b.remove_theme_color_override("font_pressed_color")
	attack_btn.disabled = self_dead

# ------------------------------------------------------------ input: world taps, keyboard, attack slide

func _is_typing() -> bool:
	var f := get_viewport().gui_get_focus_owner()
	return f is LineEdit

func _is_mobile_touch() -> bool:
	return OS.has_feature("mobile") or DisplayServer.is_touchscreen_available()

func _input(event: InputEvent) -> void:
	if screen != "game":
		return
	# No attack while a panel or chat is open. The event still reaches the panel buttons and chat box.
	if panel != "" or chat_panel.visible:
		return
	# --- hold Attack + slide onto skill / potion / Talk
	if event is InputEventScreenTouch:
		var t: InputEventScreenTouch = event
		if t.pressed and attack_touch == -1 and attack_btn.get_global_rect().has_point(t.position):
			attack_touch = t.index
			slide_target = "attack"
			attack_held = true
			do_attack()
			get_viewport().set_input_as_handled()
		elif not t.pressed and t.index == attack_touch:
			attack_held = false
			attack_touch = -1
			slide_target = ""
	elif event is InputEventScreenDrag:
		var d: InputEventScreenDrag = event
		if d.index == attack_touch:
			_attack_slide(d.position)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not _is_mobile_touch():
		if event.pressed and not attack_mouse and attack_btn.get_global_rect().has_point(event.position):
			attack_mouse = true
			slide_target = "attack"
			attack_held = true
			do_attack()
			get_viewport().set_input_as_handled()
		elif not event.pressed and attack_mouse:
			attack_held = false
			attack_mouse = false
			slide_target = ""
	elif event is InputEventMouseMotion and attack_mouse:
		_attack_slide(event.position)

func _attack_slide(pos: Vector2) -> void:
	if attack_btn.get_global_rect().has_point(pos):
		if slide_target != "attack":
			slide_target = "attack"
			attack_held = true
		return
	attack_held = false
	var target := ""
	for i in skill_btns.size():
		var b: Button = skill_btns[i]
		if b.visible and b.get_global_rect().has_point(pos):
			target = "skill%d" % i
			if slide_target != target:
				slide_target = target
				_on_skill_btn(i)
			return
	if heal_btn.get_global_rect().has_point(pos):
		target = "heal"
		if slide_target != target:
			slide_target = target
			_use_best_potion(["small_hp", "large_hp"])
		return
	if mana_btn.get_global_rect().has_point(pos):
		target = "mana"
		if slide_target != target:
			slide_target = target
			_use_best_potion(["small_mp", "large_mp"])
		return
	if btn_interact.visible and btn_interact.get_global_rect().has_point(pos):
		target = "talk"
		if slide_target != target:
			slide_target = target
			_on_interact_btn()
		return
	slide_target = ""

func _unhandled_input(event: InputEvent) -> void:
	if screen != "game":
		return
	# ---- keyboard
	if event is InputEventKey:
		var k: InputEventKey = event
		var kc: int = k.keycode
		if kc == 0:
			kc = k.physical_keycode
		if k.pressed and not k.echo:
			if kc == KEY_ESCAPE:
				if chat_panel.visible:
					close_chat()
				elif panel != "":
					close_panel()
				get_viewport().set_input_as_handled()
				return
			if _is_typing():
				return
			if chat_panel.visible or panel != "":
				return
			match kc:
				KEY_W, KEY_A, KEY_S, KEY_D, KEY_UP, KEY_DOWN, KEY_LEFT, KEY_RIGHT:
					keys[kc] = true
					get_viewport().set_input_as_handled()
				KEY_SPACE, KEY_J:
					keys[KEY_SPACE] = true
					do_attack()
					get_viewport().set_input_as_handled()
				KEY_1, KEY_2, KEY_3:
					_on_skill_btn(kc - KEY_1)
				KEY_E:
					if near_npc != "":
						interact_npc(near_npc)
				KEY_C, KEY_ENTER:
					open_chat()
					get_viewport().set_input_as_handled()
				KEY_B:
					open_panel("bag")
				KEY_Q:
					open_panel("quests")
				KEY_H:
					open_panel("help")
		elif not k.pressed:
			keys.erase(kc)
			if kc == KEY_SPACE:
				keys.erase(KEY_SPACE)
		return
	# ---- world taps (touch on phones, mouse on computers)
	if event is InputEventScreenTouch and _is_mobile_touch():
		var t: InputEventScreenTouch = event
		if attack_touch == t.index:
			return
		if t.pressed:
			tap_start = t.position
		else:
			if tap_start != null and (t.position as Vector2).distance_to(tap_start) <= 16.0 and not _is_typing():
				_tap_world(t.position)
			tap_start = null
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not _is_mobile_touch():
		if attack_mouse:
			return
		if event.pressed:
			tap_start = event.position
		else:
			if tap_start != null and (event.position as Vector2).distance_to(tap_start) <= 14.0 and not _is_typing():
				_tap_world(event.position)
			tap_start = null

func _tap_world(screen_pos: Vector2) -> void:
	if self_data.is_empty() or view == null or map_id == "":
		return
	var wp: Vector2 = view.screen_to_world(screen_pos)
	# monsters first
	var best_id = null
	var best_d := INF
	for mid in monsters:
		var m: Dictionary = monsters[mid]
		if bool(m.get("dead", false)):
			continue
		var def: Dictionary = GameData.MONSTERS.get(str(m.get("type", "")), {})
		var msize: float = float(def.get("size", 20))
		var body_y: float = float(m["y"]) - msize * (1.3 if str(m.get("type", "")) == "hollow_king" else 1.0)
		var d: float = sqrt(pow(wp.x - float(m["x"]), 2.0) + pow((wp.y - body_y) * 0.9, 2.0))
		var hit_r: float = maxf(26.0, msize * 1.5)
		if d < hit_r and GameData.dist(float(m["x"]), float(m["y"]), local_pos.x, local_pos.y) < 420.0 and d < best_d:
			best_d = d
			best_id = mid
	if best_id != null:
		target_id = best_id
		return
	# other players: tap one to open their character sheet
	for pid in players:
		var p: Dictionary = players[pid]
		if int(pid) == self_id:
			continue
		var d2: float = sqrt(pow(wp.x - float(p["x"]), 2.0) + pow((wp.y - (float(p["y"]) - 34.0)) * 0.85, 2.0))
		if d2 < 34.0 and GameData.dist(float(p["x"]), float(p["y"]), local_pos.x, local_pos.y) < 620.0:
			send_msg({"t": "inspect", "targetId": int(pid)})
			return
	# NPCs
	for npc_id in GameData.NPC_ORDER:
		var npc: Dictionary = GameData.NPCS[npc_id]
		if str(npc["map"]) != map_id:
			continue
		var d3: float = sqrt(pow(wp.x - float(npc["x"]), 2.0) + pow(wp.y - (float(npc["y"]) - 26.0), 2.0))
		if d3 < 36.0:
			if GameData.dist(float(npc["x"]), float(npc["y"]), local_pos.x, local_pos.y) <= 125.0:
				interact_npc(npc_id)
			else:
				toast("Walk closer to %s." % str(npc["name"]), "info", 2200)
			return
	target_id = null

# ------------------------------------------------------------ main loop

func _process(delta: float) -> void:
	now_ms = Time.get_ticks_msec()
	var vp_sz: Vector2 = get_viewport().get_visible_rect().size
	rotate_layer.visible = vp_sz.x > 0.0 and vp_sz.y > vp_sz.x * 1.05
	var dt: float = minf(0.1, maxf(0.0, delta))
	if screen != "game" or self_data.is_empty():
		return
	var now: int = now_ms

	var can_act: bool = panel == "" and not chat_panel.visible
	# hold Attack to keep attacking
	if not self_dead and can_act and (attack_held or keys.has(KEY_SPACE)):
		do_attack()

	# movement
	var ix := 0.0
	var iy := 0.0
	if stick_moving and not self_dead and can_act:
		ix = stick_dx
		iy = stick_dy
	elif not self_dead and can_act:
		if keys.has(KEY_A) or keys.has(KEY_LEFT): ix -= 1.0
		if keys.has(KEY_D) or keys.has(KEY_RIGHT): ix += 1.0
		if keys.has(KEY_W) or keys.has(KEY_UP): iy -= 1.0
		if keys.has(KEY_S) or keys.has(KEY_DOWN): iy += 1.0
	var mag: float = sqrt(ix * ix + iy * iy)
	if mag > 1.0:
		ix /= mag
		iy /= mag
		mag = 1.0
	var moved := false
	if mag > 0.08:
		var sp: float = float(self_data.get("speed", 150)) * mag * dt
		var nx: float = local_pos.x + ix * sp
		var ny: float = local_pos.y + iy * sp
		if not GameData.is_blocked(map_id, nx, ny, 14.0):
			local_pos = Vector2(nx, ny)
			moved = true
		elif not GameData.is_blocked(map_id, nx, local_pos.y, 14.0):
			local_pos.x = nx
			moved = true
		elif not GameData.is_blocked(map_id, local_pos.x, ny, 14.0):
			local_pos.y = ny
			moved = true
		self_dx = ix / mag
		self_dy = iy / mag
	self_moving = moved
	if now - last_send_ms > 80:
		var changed: bool = local_pos.distance_to(last_sent_pos) > 0.4
		if moved or changed or was_moving:
			send_msg({"t": "move", "x": snappedf(local_pos.x, 0.1), "y": snappedf(local_pos.y, 0.1), "dx": snappedf(self_dx, 0.01), "dy": snappedf(self_dy, 0.01), "moving": moved})
			last_sent_pos = local_pos
			last_send_ms = now
			was_moving = moved

	# smooth remote players and monsters
	var k: float = minf(1.0, dt * 14.0)
	for pid in players:
		var p: Dictionary = players[pid]
		p["x"] = float(p["x"]) + (float(p["tx"]) - float(p["x"])) * k
		p["y"] = float(p["y"]) + (float(p["ty"]) - float(p["y"])) * k
		var p_au: int = int(p.get("anim_until", 0))
		if p_au > now:
			p["anim_ap"] = 1.0 - float(p_au - now) / float(maxi(1, int(p.get("anim_dur", 320))))
		else:
			p["anim_kind"] = ""
	for mid in monsters.keys():
		var m: Dictionary = monsters[mid]
		if not bool(m.get("dead", false)):
			m["x"] = float(m["x"]) + (float(m["tx"]) - float(m["x"])) * k
			m["y"] = float(m["y"]) + (float(m["ty"]) - float(m["y"])) * k
		elif int(m.get("dead_at", 0)) > 0 and now - int(m["dead_at"]) > 2200:
			monsters.erase(mid)
	if target_id != null:
		if not monsters.has(target_id) or bool(monsters[target_id].get("dead", false)):
			target_id = null

	# expire fx and floats
	var keep_fx: Array = []
	for e in fx:
		if now - int(e.get("t0", 0)) < int(e.get("dur", 1)):
			keep_fx.append(e)
	fx = keep_fx
	var keep_fl: Array = []
	for f in floats:
		if now - int(f.get("t0", 0)) < int(f.get("dur", 1)):
			keep_fl.append(f)
	floats = keep_fl

	# hud updates
	_update_hud()
	_update_skill_buttons(now)
	death_overlay.visible = self_dead
	bar_hp.set_values(float(self_data.get("hp", 0)), float(self_data.get("maxHp", 1)), "%d / %d" % [int(round(float(self_data.get("hp", 0)))), int(self_data.get("maxHp", 1))])
	bar_mp.set_values(float(self_data.get("mp", 0)), float(self_data.get("maxMp", 1)), "%d / %d" % [int(round(float(self_data.get("mp", 0)))), int(self_data.get("maxMp", 1))])

	# draw world
	var anim_state := ""
	var anim_progress := 0.0
	if anim_until > now:
		anim_state = anim_kind
		anim_progress = 1.0 - float(anim_until - now) / float(maxi(1, anim_dur))
	var state := {
		"now_ms": now, "local_pos": local_pos, "self": self_data, "self_id": self_id,
		"players": players, "monsters": monsters, "self_moving": self_moving, "self_dx": self_dx, "self_dy": self_dy,
		"self_dead": self_dead, "shield_until": shield_until, "target_id": target_id,
		"fx": fx, "floats": floats, "npc_marks": npc_marks,
		"anim_kind": anim_state, "anim_progress": anim_progress, "anim_color": anim_color,
		"my_party_id": party.get("id", null) if party != null else null
	}
	view.update_view(state, dt)

class CreatePreview extends Control:
	var main = null
	func _process(_dt: float) -> void:
		if is_visible_in_tree():
			queue_redraw()
	func _draw() -> void:
		if main == null:
			return
		var def: Dictionary = main.preview_def()
		var t: float = float(Time.get_ticks_msec()) * 0.001
		var ang: float = t * 1.1
		var c: Vector2 = size * 0.5
		# Round pedestal under the hero.
		WorldView._oval(self, c.x, c.y + 56.0, 86.0, 22.0, Color(0.11, 0.14, 0.2, 1.0), 30)
		WorldView._oval(self, c.x, c.y + 52.0, 74.0, 18.0, Color(0.26, 0.32, 0.42, 1.0), 30)
		WorldView._oval(self, c.x, c.y + 49.0, 60.0, 13.0, Color(0.34, 0.41, 0.53, 1.0), 28)
		# Turntable: the hero walks in place and turns through front, side, back and side.
		var sq: float = 1.0 - 0.3 * absf(sin(ang * 2.0))
		WorldView.draw_hero(self, c.x, c.y + 46.0, def, t, true, sin(ang), false, 1.0, "", 0.0, Color.WHITE, cos(ang), sq, 2.6)
