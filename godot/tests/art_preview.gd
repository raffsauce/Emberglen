extends SceneTree
## Renders the hero walk frames, attack frames and cast frame for an art check (needs a display, not --headless).
## Run: godot --path godot -s res://tests/art_preview.gd -- --out=C:/tmp/emberglen_art
## Writes walk_a.png, walk_b.png, attack_a.png and attack_b.png (2400x600 each).

var out_dir := "user://art"
var board: Node2D

class Board extends Node2D:
	var title := ""
	const CLS := ["warrior", "mage", "thief", "priest"]
	const LOOKS := {
		"warrior": {"gender": "m", "hair": "short", "color": "brown"},
		"mage": {"gender": "f", "hair": "long", "color": "black"},
		"thief": {"gender": "m", "hair": "spiky", "color": "red"},
		"priest": {"gender": "f", "hair": "pony", "color": "blonde"},
	}
	const DIRS := {"down": Vector2(0.0, 1.0), "side": Vector2(1.0, 0.0), "up": Vector2(0.0, -1.0)}

	func _ready() -> void:
		texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		scale = Vector2(2.0, 2.0)

	func _def(cls_id: String, armor: String = "") -> Dictionary:
		var d: Dictionary = GameData.CLASSES[cls_id].duplicate()
		var lk: Dictionary = LOOKS[cls_id]
		d["cls"] = cls_id
		d["look"] = {"gender": lk["gender"], "hair": lk["hair"], "color": lk["color"]}
		var eq := {"weapon": _best_weapon(cls_id)}
		if armor != "":
			eq["armor"] = armor
		d["equipment"] = eq
		return d

	func _best_weapon(cls_id: String) -> String:
		var best := ""
		var best_t := -1
		for iid in GameData.ITEMS:
			var it: Dictionary = GameData.ITEMS[iid]
			if str(it.get("slot", "")) != "weapon" or str(it.get("cls", "")) != cls_id:
				continue
			var t: int = int(it.get("look", {}).get("tier", 1))
			if t > best_t:
				best_t = t
				best = iid
		return best

	# Time value that makes draw_hero show walk frame k (0..3 = step left, passing, step right, passing).
	func _t_for(x: float, y: float, k: int) -> float:
		return (float(k) + 0.5 + 400.0 - (x * WorldView.PX_WALK_PHASE.x + y * WorldView.PX_WALK_PHASE.y)) / WorldView.PX_WALK_FPS

	func _draw() -> void:
		draw_rect(Rect2(0, 0, 1200, 300), Color("#5f9a55"))
		draw_rect(Rect2(0, 0, 1200, 14), Color("#3d6b3f"))
		for i in _rows().size():
			var y: float = 122.0 + i * 150.0
			draw_line(Vector2(0, y + 4), Vector2(1200, y + 4), Color(0, 0, 0, 0.16), 1.0)
			_row(i, y)

	func _rows() -> Array:
		return []

	func _row(_i: int, _y: float) -> void:
		pass

class WalkBoard extends Board:
	var classes: Array = []
	var armors: Array = []

	func _rows() -> Array:
		return classes

	func _row(i: int, y: float) -> void:
		var cls_id: String = str(classes[i])
		var def := _def(cls_id, str(armors[i]))
		var col := 0
		for mode in ["down", "side", "up"]:
			var dir: Vector2 = DIRS[mode]
			var x: float = 33.0 + col * 58.0
			WorldView.draw_hero(self, x, y, def, 0.0, false, dir.x, false, 1.0, "", 0.0, Color.WHITE, dir.y)
			col += 1
			for k in 4:
				var wx: float = 33.0 + col * 58.0
				var t: float = _t_for(wx, y, k)
				WorldView.draw_hero(self, wx, y, def, t, true, dir.x, false, 1.0, "", 0.0, Color.WHITE, dir.y)
				col += 1

class AttackBoard extends Board:
	var classes: Array = []

	func _rows() -> Array:
		return classes

	func _row(i: int, y: float) -> void:
		var cls_id: String = str(classes[i])
		var armors := {"warrior": "embersteel_plate", "mage": "starmoth_robe", "thief": "wolfhide_vest", "priest": ""}
		var def := _def(cls_id, str(armors.get(cls_id, "")))
		var col := 0
		for mode in ["down", "side", "up"]:
			var dir: Vector2 = DIRS[mode]
			var x0: float = 23.0 + col * 48.5
			WorldView.draw_hero(self, x0, y, def, 0.0, false, dir.x, false, 1.0, "", 0.0, Color.WHITE, dir.y)
			col += 1
			# windup, swing, strike, recover
			for ap in [0.12, 0.30, 0.52, 0.86]:
				var wx: float = 23.0 + col * 48.5
				WorldView.draw_hero(self, wx, y, def, 0.0, false, dir.x, false, 1.0, "attack", float(ap), Color("#ffe2a8"), dir.y)
				col += 1
			var cx: float = 23.0 + col * 48.5
			WorldView.draw_hero(self, cx, y, def, 0.0, false, dir.x, false, 1.0, "cast", 0.5, Color("#9fd8ff"), dir.y)
			col += 1

func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if str(a).begins_with("--out="):
			out_dir = str(a).substr(6)
	DirAccess.make_dir_recursive_absolute(out_dir)
	_run.call_deferred()

func _save(name_text: String) -> void:
	await process_frame
	await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	var path: String = out_dir + "/" + name_text + ".png"
	img.save_png(path)
	print("preview ", path, " ", img.get_width(), "x", img.get_height())

func _run() -> void:
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	root.size = Vector2i(2400, 600)
	var jobs: Array = [
		["walk_a", "walk", ["warrior", "mage"], ["", ""]],
		["walk_b", "walk", ["thief", "priest"], ["", ""]],
		["attack_a", "attack", ["warrior", "mage"], []],
		["attack_b", "attack", ["thief", "priest"], []],
	]
	for job in jobs:
		if board != null:
			board.queue_free()
			await process_frame
		if str(job[1]) == "attack":
			var ab := AttackBoard.new()
			ab.classes = job[2]
			board = ab
		else:
			var wb := WalkBoard.new()
			wb.classes = job[2]
			wb.armors = job[3]
			board = wb
		root.add_child(board)
		await create_timer(0.15).timeout
		await _save(str(job[0]))
	quit(0)
