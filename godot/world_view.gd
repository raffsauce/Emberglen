class_name WorldView
extends Node2D
## Draws the Emberglen world in pixel art: pixel tiles, props, pixel heroes, monsters, NPCs, effects and floating text.
## All art uses nearest-neighbour filtering (see _ready). One art pixel is PX world units.

var camera: Camera2D
var map_layer: Node2D
var map_id := ""
var map: Dictionary = {}
var cam_pos := Vector2.ZERO
var zoom := 1.0
var view_size := Vector2(1280, 720)
var st: Dictionary = {}
var now_ms := 0

const PX := 1.5
const PX_FW := 32
const PX_FH := 65
const PX_VIEW := {"down": 0, "side": 1, "up": 2}
const PX_HAND := {"down": Vector2(26.5, 45.5), "side": Vector2(25.5, 45.5), "up": Vector2(3.5, 45.5)}
const WEAPON_GRIP := {"sword": 0.16, "staff": 0.44, "crook": 0.44, "daggers": 0.5}
const MONSTER_SCALE := {"slime": 1.0, "imp": 1.1, "wolf": 1.25, "bat": 1.1, "warden": 1.0, "hollow_king": 1.15}
const SIGN_Y := {"Hall": 66.0, "Herbs": 55.0, "Forge": 55.0, "Storage": 53.0, "Inn": 55.0}
# Which class body each NPC uses (the NPC look comes from data.json).
const NPC_SPRITE := {"elder": "mage", "bram": "warrior", "hana": "priest", "torin": "warrior", "mira": "mage", "pip": "thief", "tobias": "warrior"}

class MapLayer extends Node2D:
	var map_id := ""
	var map: Dictionary = {}
	func _draw() -> void:
		if not map.is_empty():
			WorldView.draw_static(self, map_id, map)

static var _tex_cache: Dictionary = {}

static func _tex(rel: String) -> Texture2D:
	if _tex_cache.has(rel):
		return _tex_cache[rel]
	var path: String = "res://assets/px/%s.png" % rel
	var tex: Texture2D = null
	if ResourceLoader.exists(path):
		tex = load(path) as Texture2D
	_tex_cache[rel] = tex
	return tex

func _ready() -> void:
	texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	camera = Camera2D.new()
	add_child(camera)
	camera.enabled = true
	camera.position_smoothing_enabled = false
	map_layer = MapLayer.new()
	# The map must be drawn behind this node's own drawing (heroes, NPCs, monsters, effects).
	# A child node normally draws after its parent, which hid every character and effect under the map.
	map_layer.show_behind_parent = true
	map_layer.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
	add_child(map_layer)

func set_map(id: String) -> void:
	if id == map_id and not map.is_empty():
		return
	map_id = id
	map = GameData.MAPS.get(id, {})
	if map_layer != null:
		map_layer.map_id = id
		map_layer.map = map
		map_layer.queue_redraw()
	queue_redraw()

func screen_to_world(pos: Vector2) -> Vector2:
	return cam_pos + (pos - view_size * 0.5) / zoom

func update_view(state: Dictionary, dt: float) -> void:
	st = state
	now_ms = int(state.get("now_ms", Time.get_ticks_msec()))
	if map.is_empty():
		return
	view_size = Vector2(get_viewport_rect().size)
	var mw: float = float(map["w"])
	var mh: float = float(map["h"])
	zoom = clampf(maxf(minf(view_size.x, view_size.y) / 560.0, view_size.y / 945.0), 0.7, 1.45)
	var view_w: float = view_size.x / zoom
	var view_h: float = view_size.y / zoom
	var lp: Vector2 = state.get("local_pos", Vector2.ZERO)
	var cx: float = clampf(lp.x - view_w * 0.5, 0.0, maxf(0.0, mw - view_w))
	var cy: float = clampf(lp.y - view_h * 0.5, 0.0, maxf(0.0, mh - view_h))
	cam_pos = Vector2(cx + view_w * 0.5, cy + view_h * 0.5)
	camera.position = cam_pos
	camera.zoom = Vector2(zoom, zoom)
	queue_redraw()

# ============================================================ helpers

static func _ellipse(n: CanvasItem, center: Vector2, rx: float, ry: float, c: Color) -> void:
	n.draw_set_transform(center, 0.0, Vector2(1.0, ry / maxf(rx, 0.001)))
	n.draw_circle(Vector2.ZERO, rx, c)
	n.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

static func _oval(n: CanvasItem, cx: float, cy: float, rx: float, ry: float, col: Color, segs: int = 16, rot: float = 0.0) -> void:
	var pts := PackedVector2Array()
	for i in segs:
		var ang: float = TAU * float(i) / float(segs)
		var p := Vector2(cos(ang) * rx, sin(ang) * ry)
		if rot != 0.0:
			p = p.rotated(rot)
		pts.append(Vector2(cx, cy) + p)
	n.draw_colored_polygon(pts, col)

static func text_c(n: CanvasItem, text: String, pos: Vector2, size: int, c: Color, outline: int = 3, outline_col: Color = Color(0.06, 0.05, 0.1, 0.9)) -> void:
	var font: Font = ThemeDB.fallback_font
	var ts: Vector2 = font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size)
	var p := Vector2(pos.x - ts.x * 0.5, pos.y)
	if outline > 0:
		n.draw_string_outline(font, p, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, outline, outline_col)
	n.draw_string(font, p, text, HORIZONTAL_ALIGNMENT_LEFT, -1, size, c)

static func _text_w(text: String, size: int) -> float:
	return ThemeDB.fallback_font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, size).x

static func _a(c: Color, alpha: float) -> Color:
	return Color(c.r, c.g, c.b, alpha)

# Fill a rect with a repeating pixel texture. Each texture pixel is PX world units.
static func _fill_tex(n: CanvasItem, tex: Texture2D, x: float, y: float, w: float, h: float) -> void:
	if tex == null:
		return
	_fill_tex_frame(n, tex, 0, float(tex.get_width()), x, y, w, h)

# Same, but draws one frame of a horizontal frame strip (frame_w pixels wide).
static func _fill_tex_frame(n: CanvasItem, tex: Texture2D, frame: int, frame_w: float, x: float, y: float, w: float, h: float) -> void:
	if tex == null:
		return
	var tw: float = frame_w * PX
	var th: float = float(tex.get_height()) * PX
	var gx := 0.0
	while gx < w - 0.01:
		var cw: float = minf(tw, w - gx)
		var sx: float = float(frame) * frame_w
		var gy := 0.0
		while gy < h - 0.01:
			var ch: float = minf(th, h - gy)
			n.draw_texture_rect_region(tex, Rect2(x + gx, y + gy, cw, ch), Rect2(sx, 0.0, cw / PX, ch / PX))
			gy += th
		gx += tw

static func _snap(v: float) -> float:
	return roundf(v / PX) * PX

# ============================================================ static map

static func draw_static(n: CanvasItem, map_id: String, m: Dictionary) -> void:
	var mw: float = float(m["w"])
	var mh: float = float(m["h"])
	var theme: String = str(m["theme"])
	# ---- ground
	var bg := Color("#487a4a")
	var ground_name := "world/grass_town"
	if theme == "wilds":
		bg = Color("#38684c")
		ground_name = "world/grass_wilds"
	elif theme == "dungeon":
		bg = Color("#3d3759")
		ground_name = "world/dungeon_floor"
	n.draw_rect(Rect2(0, 0, mw, mh), bg)
	_fill_tex(n, _tex(ground_name), 0.0, 0.0, mw, mh)

	# ---- paths (stone brick in town, packed dirt in the wilds)
	if theme != "dungeon":
		var path_tex: Texture2D = _tex("world/dirt_wilds" if theme == "wilds" else "world/stone")
		for p in m["paths"]:
			var px0: float = _snap(float(p[0]))
			var py0: float = _snap(float(p[1]))
			var pw: float = _snap(float(p[2]))
			var ph: float = _snap(float(p[3]))
			_fill_tex(n, path_tex, px0, py0, pw, ph)
			if theme == "wilds":
				# crisp pixel edges: light top/left lip, dark bottom/right lip
				n.draw_rect(Rect2(px0, py0, pw, PX), Color(0.27, 0.2, 0.11, 0.30))
				n.draw_rect(Rect2(px0, py0, PX, ph), Color(0.27, 0.2, 0.11, 0.30))
				n.draw_rect(Rect2(px0, py0 + ph - PX, pw, PX), Color(0.2, 0.13, 0.07, 0.42))
				n.draw_rect(Rect2(px0 + pw - PX, py0, PX, ph), Color(0.2, 0.13, 0.07, 0.42))
			else:
				n.draw_rect(Rect2(px0, py0, pw, PX), Color(0.17, 0.15, 0.12, 0.55))
				n.draw_rect(Rect2(px0, py0, PX, ph), Color(0.17, 0.15, 0.12, 0.55))
				n.draw_rect(Rect2(px0, py0 + ph - PX, pw, PX), Color(0.17, 0.15, 0.12, 0.55))
				n.draw_rect(Rect2(px0 + pw - PX, py0, PX, ph), Color(0.17, 0.15, 0.12, 0.55))
				n.draw_rect(Rect2(px0 + PX, py0 + PX, pw - 2.0 * PX, PX), Color(0.84, 0.77, 0.63, 0.35))
				n.draw_rect(Rect2(px0 + PX, py0 + ph - 2.0 * PX, pw - 2.0 * PX, PX), Color(0.19, 0.16, 0.13, 0.35))

	# ---- town plaza + fountain
	if theme == "town":
		var plaza: Texture2D = _tex("world/plaza")
		if plaza != null:
			n.draw_texture_rect(plaza, Rect2(640.0 - 80.0 * PX, 560.0 - 80.0 * PX, 160.0 * PX, 160.0 * PX), false)
		var fountain: Texture2D = _tex("world/fountain")
		for d in m.get("decor", []):
			if str(d[0]) == "fountain" and fountain != null:
				n.draw_texture_rect(fountain, Rect2(float(d[1]) - 52.0 * PX, float(d[2]) - 52.0 * PX, 104.0 * PX, 80.0 * PX), false)

	# ---- dungeon walls and pillars
	if theme == "dungeon":
		var wall: Texture2D = _tex("world/dungeon_wall")
		for s in m["solids"]:
			var is_border: bool = float(s[2]) >= mw - 70.0 or float(s[3]) >= mh - 70.0 or float(s[0]) == 0.0 or float(s[1]) == 0.0
			var sx0: float = _snap(float(s[0]))
			var sy0: float = _snap(float(s[1]))
			var sw0: float = _snap(float(s[2]))
			var sh0: float = _snap(float(s[3]))
			_fill_tex(n, wall, sx0, sy0, sw0, sh0)
			n.draw_rect(Rect2(sx0, sy0, sw0, PX), Color(0.05, 0.035, 0.1, 0.85))
			n.draw_rect(Rect2(sx0, sy0 + sh0 - PX, sw0, PX), Color(0.05, 0.035, 0.1, 0.85))
			n.draw_rect(Rect2(sx0, sy0, PX, sh0), Color(0.05, 0.035, 0.1, 0.85))
			n.draw_rect(Rect2(sx0 + sw0 - PX, sy0, PX, sh0), Color(0.05, 0.035, 0.1, 0.85))
			var hi_col := Color(0.43, 0.38, 0.67, 0.28) if is_border else Color(0.57, 0.5, 0.86, 0.5)
			n.draw_rect(Rect2(sx0 + PX, sy0 + PX, sw0 - 2.0 * PX, PX), hi_col)
			if not is_border:
				n.draw_rect(Rect2(sx0 + PX, sy0 + sh0 - 3.0 * PX, sw0 - 2.0 * PX, 2.0 * PX), Color(0, 0, 0, 0.34))

	# ---- wilds rocks
	if map_id == "wilds":
		var ri := 0
		for s in m["solids"]:
			if float(s[0]) <= 4.0 or float(s[1]) <= 4.0 or float(s[0]) + float(s[2]) >= mw - 4.0 or float(s[1]) + float(s[3]) >= mh - 4.0:
				continue
			var rock: Texture2D = _tex("world/rock_%d" % (1 + (ri % 3)))
			ri += 1
			if rock == null:
				continue
			var dh: float = float(s[3]) + 8.0
			var k: float = dh / float(rock.get_height())
			var dw: float = float(rock.get_width()) * k
			var rcx: float = float(s[0]) + float(s[2]) * 0.5
			_ellipse(n, Vector2(rcx, float(s[1]) + float(s[3]) - 2.0), float(s[2]) * 0.54, 9.0, Color(0, 0, 0, 0.22))
			n.draw_texture_rect(rock, Rect2(roundf(rcx - dw * 0.5), roundf(float(s[1]) + float(s[3]) - dh), roundf(dw), roundf(dh)), false)

	# ---- buildings
	for b in m["buildings"]:
		_draw_building(n, b)

	# ---- trees
	var trees: Array = m.get("trees", [])
	for i in trees.size():
		var t: Array = trees[i]
		var v: int = 1 + ((i * 7 + map_id.length()) % 3)
		var tree_tex: Texture2D = _tex("world/tree_%d" % v)
		if tree_tex == null:
			continue
		var tx: float = float(t[0])
		var ty: float = float(t[1])
		_ellipse(n, Vector2(tx + 2.0, ty + 7.0), 23.0, 9.0, Color(0, 0, 0, 0.2))
		n.draw_texture_rect(tree_tex, Rect2(roundf(tx - 24.0 * PX), roundf(ty + 8.0 - 62.0 * PX), roundf(48.0 * PX), roundf(64.0 * PX)), false)

	# ---- props: flower bushes, flower patches and lantern posts
	_draw_props(n, map_id, m)

static var _props_cache: Dictionary = {}

static func _in_rect(x: float, y: float, rx: float, ry: float, rw: float, rh: float, pad: float) -> bool:
	return x > rx - pad and x < rx + rw + pad and y > ry - pad and y < ry + rh + pad

# Props placed with a fixed seed so the layout is stable between runs.
static func _props_for(map_id: String, m: Dictionary) -> Dictionary:
	if _props_cache.has(map_id):
		return _props_cache[map_id]
	var theme: String = str(m["theme"])
	var mw: float = float(m["w"])
	var mh: float = float(m["h"])
	var lamps: Array = []
	var bushes: Array = []
	var flowers: Array = []
	var flies: Array = []
	if theme == "town":
		for b in m["buildings"]:
			lamps.append(Vector2(float(b[0]) + 4.0, float(b[1]) + float(b[3]) + 22.0))
			lamps.append(Vector2(float(b[0]) + float(b[2]) - 4.0, float(b[1]) + float(b[3]) + 22.0))
		for o in [Vector2(-104, -86), Vector2(104, -86), Vector2(-104, 84), Vector2(104, 84)]:
			lamps.append(Vector2(640.0, 560.0) + o)
	if theme == "town" or theme == "wilds":
		var rng := RandomNumberGenerator.new()
		rng.seed = hash(map_id + ":props")
		var want_b: int = 34 if theme == "town" else 18
		var want_f: int = 42 if theme == "town" else 24
		var guard := 0
		while (bushes.size() < want_b or flowers.size() < want_f) and guard < 4000:
			guard += 1
			var x: float = 50.0 + rng.randf() * (mw - 100.0)
			var y: float = 70.0 + rng.randf() * (mh - 120.0)
			var bad := false
			for b in m["buildings"]:
				if _in_rect(x, y, float(b[0]) - 30.0, float(b[1]) - 44.0, float(b[2]) + 60.0, float(b[3]) + 70.0, 6.0):
					bad = true
			for p in m["paths"]:
				if _in_rect(x, y, float(p[0]) - 16.0, float(p[1]) - 16.0, float(p[2]) + 32.0, float(p[3]) + 32.0, 6.0):
					bad = true
			for w in m["water"]:
				if _in_rect(x, y, float(w[0]) - 22.0, float(w[1]) - 22.0, float(w[2]) + 44.0, float(w[3]) + 44.0, 6.0):
					bad = true
			for p in m["portals"]:
				if _in_rect(x, y, float(p[0]) - 40.0, float(p[1]) - 40.0, float(p[2]) + 80.0, float(p[3]) + 80.0, 6.0):
					bad = true
			for so in m["solids"]:
				if _in_rect(x, y, float(so[0]) - 20.0, float(so[1]) - 20.0, float(so[2]) + 40.0, float(so[3]) + 40.0, 6.0):
					bad = true
			if Vector2(x, y).distance_to(Vector2(640.0, 560.0)) < 166.0:
				bad = true
			for t in m.get("trees", []):
				if absf(x - float(t[0])) < 64.0 and absf(y - float(t[1])) < 48.0:
					bad = true
			for l in lamps:
				if absf(l.x - x) < 30.0 and absf(l.y - y) < 24.0:
					bad = true
			if bad:
				continue
			if bushes.size() < want_b:
				bushes.append({"x": x, "y": y, "v": 1 + rng.randi_range(0, 1)})
			else:
				flowers.append({"x": x, "y": y, "v": 1 + rng.randi_range(0, 2)})
		for i in (26 if theme == "town" else 30):
			flies.append([40.0 + rng.randf() * (mw - 80.0), 60.0 + rng.randf() * (mh - 120.0), rng.randf() * 6.28])
	var out := {"lamps": lamps, "bushes": bushes, "flowers": flowers, "flies": flies}
	_props_cache[map_id] = out
	return out

static func _draw_props(n: CanvasItem, map_id: String, m: Dictionary) -> void:
	var pr: Dictionary = _props_for(map_id, m)
	var under: Array = []
	for b in pr["bushes"]:
		under.append({"x": b["x"], "y": b["y"], "kind": "bush", "v": b["v"]})
	for f in pr["flowers"]:
		under.append({"x": f["x"], "y": f["y"], "kind": "flowers", "v": f["v"]})
	under.sort_custom(func(a, b): return float(a["y"]) < float(b["y"]))
	for u in under:
		var img: Texture2D = _tex("world/%s_%d" % [u["kind"], u["v"]])
		if img == null:
			continue
		var dw: float = float(img.get_width()) * PX
		var dh: float = float(img.get_height()) * PX
		if str(u["kind"]) == "bush":
			_ellipse(n, Vector2(u["x"], u["y"] - 2.0), dw * 0.34, 4.0, Color(0, 0, 0, 0.2))
		n.draw_texture_rect(img, Rect2(roundf(u["x"] - dw * 0.5), roundf(u["y"] - dh), roundf(dw), roundf(dh)), false)
	var lamp_tex: Texture2D = _tex("world/lamp")
	if lamp_tex != null:
		for l in pr["lamps"]:
			_ellipse(n, Vector2(l.x, l.y - 2.0), 10.0, 5.0, Color(0, 0, 0, 0.28))
			n.draw_texture_rect(lamp_tex, Rect2(roundf(l.x - 16.0), roundf(l.y - 46.0 * PX), 32.0, roundf(46.0 * PX)), false)

# Warm lantern light and drifting fireflies.
func _draw_lights(time: float, cam_x: float, cam_y: float, view_w: float, view_h: float) -> void:
	var pr: Dictionary = _props_for(map_id, map)
	var mrg := 90.0
	for l in pr["lamps"]:
		if l.x < cam_x - mrg or l.x > cam_x + view_w + mrg or l.y < cam_y - mrg or l.y > cam_y + view_h + mrg + 60.0:
			continue
		var fl: float = 0.88 + 0.12 * sin(time * 3.1 + l.x * 0.05)
		var hc := Vector2(l.x, l.y - 25.0 * PX)
		for i in 5:
			var f: float = float(i) / 4.0
			draw_circle(hc, 80.0 * fl * (1.0 - f * 0.78), Color(1.0, 0.76, 0.44, 0.05))
	for fl2 in pr["flies"]:
		var t: float = time * 0.9 + float(fl2[2])
		var fx: float = float(fl2[0]) + sin(t) * 26.0
		var fy: float = float(fl2[1]) + cos(t * 0.8) * 18.0
		if fx < cam_x - 20.0 or fx > cam_x + view_w + 20.0 or fy < cam_y - 20.0 or fy > cam_y + view_h + 20.0:
			continue
		var tw: float = 0.3 + 0.7 * maxf(0.0, sin(time * 2.3 + float(fl2[2]) * 3.0))
		for i in 3:
			draw_circle(Vector2(fx, fy), 10.0 - float(i) * 3.0, Color(1.0, 0.92, 0.62, 0.16 * tw))

# Soft dark edges so the forest falls into shadow.
func _draw_vignette(cam_x: float, cam_y: float, view_w: float, view_h: float) -> void:
	var edge: float = minf(view_w, view_h) * 0.24
	for i in 6:
		var e: float = edge * (1.0 - float(i) / 6.0)
		var col := Color(0.03, 0.08, 0.07, 0.055 + float(i) * 0.025)
		draw_rect(Rect2(cam_x, cam_y, view_w, e), col)
		draw_rect(Rect2(cam_x, cam_y + view_h - e, view_w, e), col)
		draw_rect(Rect2(cam_x, cam_y, e, view_h), col)
		draw_rect(Rect2(cam_x + view_w - e, cam_y, e, view_h), col)

static func _draw_building(n: CanvasItem, b: Array) -> void:
	var label: String = str(b[6])
	var x: float = float(b[0])
	var y: float = float(b[1])
	var tex: Texture2D = _tex("world/building_" + label.to_lower())
	if tex != null:
		n.draw_texture_rect(tex, Rect2(roundf(x - 12.0 * PX), roundf(y - 14.0 * PX), roundf(float(tex.get_width()) * PX), roundf(float(tex.get_height()) * PX)), false)
	# label on the sign board of the sprite
	var sy: float = float(SIGN_Y.get(label, 55.0))
	text_c(n, label, Vector2(x + float(b[2]) * 0.5, (y - 14.0 * PX) + sy * PX + 4.0), 11, Color("#ffe2b0"), 2, Color(0.16, 0.094, 0.047, 0.9))

# ============================================================ dynamic layer

func _draw() -> void:
	if map.is_empty():
		return
	var time: float = float(now_ms) / 1000.0
	var theme: String = str(map["theme"])
	var view_w: float = view_size.x / zoom
	var view_h: float = view_size.y / zoom
	var cam_x: float = cam_pos.x - view_w * 0.5
	var cam_y: float = cam_pos.y - view_h * 0.5

	# water (animated, 2 pixel frames)
	var water_tex: Texture2D = _tex("world/water")
	var wframe: int = int(floor(time * 2.2)) % 2
	for w in map["water"]:
		var wx0: float = _snap(float(w[0]))
		var wy0: float = _snap(float(w[1]))
		var ww0: float = _snap(float(w[2]))
		var wh0: float = _snap(float(w[3]))
		_fill_tex_frame(self, water_tex, wframe, 32.0, wx0, wy0, ww0, wh0)
		# crisp shore edge: dark rim and a light lip on the top
		var rim := Color(0.1, 0.26, 0.36, 0.92)
		draw_rect(Rect2(wx0, wy0, ww0, PX), rim)
		draw_rect(Rect2(wx0, wy0 + wh0 - PX, ww0, PX), rim)
		draw_rect(Rect2(wx0, wy0, PX, wh0), rim)
		draw_rect(Rect2(wx0 + ww0 - PX, wy0, PX, wh0), rim)
		draw_rect(Rect2(wx0 + 2.0 * PX, wy0 + PX, ww0 - 4.0 * PX, PX), Color(0.81, 0.95, 0.99, 0.42))

	# lantern glow and fireflies
	_draw_lights(time, cam_x, cam_y, view_w, view_h)

	# dungeon sigil
	for d in map["decor"]:
		if str(d[0]) == "sigil":
			var pulse: float = 0.5 + 0.5 * sin(time * 1.6)
			var c := Vector2(d[1], d[2])
			draw_arc(c, float(d[3]), 0, TAU, 64, Color(0.71, 0.54, 1.0, 0.35 + pulse * 0.35), 4.0, true)
			draw_arc(c, float(d[3]) * 0.72, 0, TAU, 48, Color(0.71, 0.54, 1.0, 0.35 + pulse * 0.35), 2.0, true)
			for i in 8:
				var a: float = (i / 8.0) * TAU + time * 0.15
				draw_circle(c + Vector2(cos(a), sin(a)) * float(d[3]) * 0.86, 6.0, Color(1, 0.84, 0.42, 0.35 + pulse * 0.3))

	# portals
	for p in map["portals"]:
		var cx: float = float(p[0]) + float(p[2]) * 0.5
		var cy: float = float(p[1]) + float(p[3]) * 0.5
		var pulse2: float = 0.5 + 0.5 * sin(time * 2.5 + cx * 0.01)
		var pcol: Color = Color("#f0c15a") if theme == "town" else (Color("#9fe1ff") if theme == "wilds" else Color("#c58aff"))
		_ellipse(self, Vector2(cx, cy), 40, 34, _a(pcol, 0.55))
		_ellipse(self, Vector2(cx, cy), 20, 16, Color(1, 1, 1, 0.45))
		draw_set_transform(Vector2(cx, cy), 0.0, Vector2(1.0, (22.0 + pulse2 * 5.0) / (26.0 + pulse2 * 6.0)))
		draw_arc(Vector2.ZERO, 26.0 + pulse2 * 6.0, 0, TAU, 40, Color(1, 1, 1, 0.8), 2.5, true)
		draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
		var label: String = str(p[7])
		var tw: float = _text_w(label, 11) + 16.0
		draw_rect(Rect2(cx - tw * 0.5, float(p[1]) - 24.0, tw, 19), Color(0.05, 0.09, 0.13, 0.78))
		text_c(self, label, Vector2(cx, float(p[1]) - 10.0), 11, Color("#ffe2a8"), 1, Color(0, 0, 0, 0))

	var npc_marks: Dictionary = st.get("npc_marks", {})
	var target_id = st.get("target_id", null)
	var self_id = st.get("self_id", null)
	var my_party_id = st.get("my_party_id", null)

	# NPCs
	for npc_id in GameData.NPC_ORDER:
		var npc: Dictionary = GameData.NPCS[npc_id]
		if str(npc["map"]) != map_id:
			continue
		var nx: float = float(npc["x"])
		var ny: float = float(npc["y"])
		var ndef := _npc_def(npc_id, npc)
		draw_hero(self, nx, ny, ndef, time, false, 0.0, false, 1.0, "", 0.0, Color.WHITE, 0.6)
		text_c(self, str(npc["name"]), Vector2(nx, ny + 18.0), 11, Color("#fff6dd"), 3)
		if npc_marks.has(npc_id):
			var mark: String = str(npc_marks[npc_id])
			var my: float = ny - 100.0 + sin(time * 3.0 + nx) * 3.0
			text_c(self, mark, Vector2(nx, my), 22, Color("#ffe08a") if mark == "!" else Color("#9ff0a8"), 5, Color(0.12, 0.08, 0.04, 0.95))

	# target ring
	var monsters: Dictionary = st.get("monsters", {})
	if target_id != null and monsters.has(target_id):
		var tm: Dictionary = monsters[target_id]
		if not bool(tm.get("dead", false)):
			var mdef: Dictionary = GameData.MONSTERS.get(str(tm.get("type", "")), {})
			var r: float = float(mdef.get("size", 20)) + 8.0
			draw_set_transform(Vector2(float(tm["x"]), float(tm["y"])), 0.0, Vector2(1.0, 0.48))
			draw_arc(Vector2.ZERO, r * 1.15, 0, TAU, 36, Color(1.0, 0.47, 0.35, 0.9), 2.5, true)
			draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# monsters
	for mid in monsters:
		var m: Dictionary = monsters[mid]
		var def: Dictionary = GameData.MONSTERS.get(str(m.get("type", "")), {})
		if def.is_empty():
			continue
		var mx: float = float(m["x"])
		var my2: float = float(m["y"])
		if mx < cam_x - 80 or mx > cam_x + view_w + 80 or my2 < cam_y - 80 or my2 > cam_y + view_h + 80:
			continue
		var dead: bool = bool(m.get("dead", false))
		if dead and now_ms > int(m.get("dead_at", 0)) + 2000:
			continue
		draw_monster(self, mx, my2, def, time, dead)
		if not dead and (float(m.get("hp", 0)) < float(m.get("max_hp", 1)) or target_id == mid):
			var msize: float = float(def.get("size", 20))
			var wbar: float = maxf(34.0, msize * 1.8)
			var hx: float = mx - wbar * 0.5
			var hy: float = my2 - msize * (3.2 if str(def["id"]) == "hollow_king" else 2.55) - 8.0
			draw_rect(Rect2(hx, hy, wbar, 6), Color(0, 0, 0, 0.55))
			draw_rect(Rect2(hx + 1, hy + 1, maxf(0.0, (wbar - 2) * clampf(float(m.get("hp", 0)) / maxf(1.0, float(m.get("max_hp", 1))), 0.0, 1.0)), 4), Color("#c58aff") if def.get("boss", false) else Color("#ff7a6a"))
			if target_id == mid or def.get("boss", false):
				text_c(self, str(def["name"]), Vector2(mx, hy - 9), 11, Color("#e6d4ff") if def.get("boss", false) else Color("#ffffff"), 3)
		if bool(m.get("slowed", false)):
			_ellipse(self, Vector2(mx, my2 - 10), float(def.get("size", 20)) * 1.2, float(def.get("size", 20)) * 1.5, Color(0.5, 0.85, 1.0, 0.22))
		if bool(m.get("poison", false)):
			for i in 3:
				var a2: float = time * 3.0 + i * 2.1
				draw_circle(Vector2(mx + cos(a2) * float(def.get("size", 20)) * 0.9, my2 - float(def.get("size", 20)) * 1.4 + sin(a2) * 6.0), 2.2, Color(0.55, 0.88, 0.42, 0.8))

	# other players
	var players: Dictionary = st.get("players", {})
	for pid in players:
		if pid == self_id:
			continue
		var p: Dictionary = players[pid]
		var cdef: Dictionary = GameData.CLASSES.get(str(p.get("cls", "")), {})
		if cdef.is_empty():
			continue
		var px: float = float(p["x"])
		var py: float = float(p["y"])
		if px < cam_x - 80 or px > cam_x + view_w + 80 or py < cam_y - 100 or py > cam_y + view_h + 80:
			continue
		var pdef: Dictionary = cdef.duplicate()
		pdef["cls"] = str(p.get("cls", "warrior"))
		pdef["look"] = p.get("look", {})
		pdef["equipment"] = p.get("equipment", {})
		draw_hero(self, px, py, pdef, time, bool(p.get("moving", false)), float(p.get("dx", 0.0)), bool(p.get("dead", false)), 1.0, str(p.get("anim_kind", "")), float(p.get("anim_ap", 0.0)), p.get("anim_color", Color.WHITE), float(p.get("dy", 0.0)))
		if bool(p.get("shield", false)) and not bool(p.get("dead", false)):
			draw_arc(Vector2(px, py - 28), 30, 0, TAU, 32, Color(1.0, 0.91, 0.66, 0.75), 2.0, true)
		var pname: String = str(p.get("name", ""))
		var in_party: bool = my_party_id != null and p.get("party_id", null) == my_party_id
		text_c(self, pname, Vector2(px, py + 18.0), 11, Color("#ffe08a") if in_party else Color("#f4efe2"), 3)
		if not bool(p.get("dead", false)):
			var wbar2: float = 40.0
			var hx2: float = px - wbar2 * 0.5
			var hy2: float = py - 104.0
			draw_rect(Rect2(hx2, hy2, wbar2, 5), Color(0, 0, 0, 0.55))
			draw_rect(Rect2(hx2 + 0.5, hy2 + 0.5, maxf(0.0, (wbar2 - 1) * clampf(float(p.get("hp", 0)) / maxf(1.0, float(p.get("max_hp", 1))), 0.0, 1.0)), 4), Color("#6fd3a0"))
			text_c(self, "Lv %d" % int(p.get("level", 1)), Vector2(px, py + 30.0), 9, Color("#cfe4ff"), 3)

	# self
	var self_data: Dictionary = st.get("self", {})
	if not self_data.is_empty():
		var sdef: Dictionary = GameData.CLASSES.get(str(self_data.get("cls", "")), {})
		var lp: Vector2 = st.get("local_pos", Vector2.ZERO)
		if not sdef.is_empty():
			var self_def: Dictionary = sdef.duplicate()
			self_def["cls"] = str(self_data.get("cls", "warrior"))
			self_def["look"] = self_data.get("look", {})
			self_def["equipment"] = self_data.get("equipment", {})
			draw_hero(self, lp.x, lp.y, self_def, time, bool(st.get("self_moving", false)), float(st.get("self_dx", 1.0)), bool(st.get("self_dead", false)), 1.0, str(st.get("anim_kind", "")), float(st.get("anim_progress", 0.0)), st.get("anim_color", Color.WHITE), float(st.get("self_dy", 0.0)))
		if int(st.get("shield_until", 0)) > now_ms:
			draw_arc(Vector2(lp.x, lp.y - 28), 32, 0, TAU, 32, Color(1.0, 0.91, 0.66, 0.8), 2.2, true)
		if bool(st.get("self_dead", false)):
			text_c(self, str(self_data.get("name", "")), Vector2(lp.x, lp.y + 18.0), 11, Color("#ffb3a6"), 3)

	# fx
	for e in st.get("fx", []):
		var k: float = float(now_ms - int(e.get("t0", 0))) / maxf(1.0, float(e.get("dur", 1)))
		if k >= 1.0 or k < 0.0:
			continue
		draw_fx(self, e, k, time)

	# floating text
	for f in st.get("floats", []):
		var k2: float = float(now_ms - int(f.get("t0", 0))) / maxf(1.0, float(f.get("dur", 1)))
		if k2 >= 1.0 or k2 < 0.0:
			continue
		var yy2: float = float(f["y"]) - k2 * 34.0
		var fc: Color = f.get("color", Color.WHITE)
		var alpha: float = (1.0 - k2) / 0.3 if k2 > 0.7 else 1.0
		var fs: int = int(f.get("size", 13))
		text_c(self, str(f["text"]), Vector2(float(f["x"]), yy2), fs, _a(fc, alpha), 4 if fs > 13 else 3, Color(0.06, 0.05, 0.1, 0.9 * alpha))

	if theme != "dungeon":
		_draw_vignette(cam_x, cam_y, view_w, view_h)

# ============================================================ heroes

# NPC look: class body, the NPC's own cloth color and look, plus the starter weapon of that class.
static func _npc_def(npc_id: String, npc: Dictionary) -> Dictionary:
	var cls_id: String = str(NPC_SPRITE.get(npc_id, "warrior"))
	var d: Dictionary = GameData.CLASSES.get(cls_id, {}).duplicate()
	d["id"] = "npc"
	d["cls"] = cls_id
	d["npc"] = true
	d["cloth"] = str(npc.get("color", d.get("cloth", "#888888")))
	d["look"] = npc.get("look", {})
	d["equipment"] = {"weapon": GameData.class_weapon(cls_id, "starter")}
	return d

static func _weapon_kind_for(cls_id: String) -> String:
	match cls_id:
		"mage": return "staff"
		"thief": return "daggers"
		"priest": return "crook"
	return "sword"

# Pixel hero sheets: res://assets/px/heroes/*.png, 3 frames of 32x65 (down, side, up), foot at (16, 64).
# Bodies are full sprites, hair sheets are silver (tinted with the hair color), armor sheets replace the body.
static func _px_for(def: Dictionary, walking: bool) -> Dictionary:
	var cls_id: String = str(def.get("cls", def.get("id", "warrior")))
	var look: Dictionary = GameData.clean_look(def.get("look", {}), cls_id)
	var equip: Dictionary = {}
	if def.get("equipment", null) is Dictionary:
		equip = def["equipment"]
	var armor_kind := ""
	if equip.get("armor", null) != null and str(equip.get("armor", "")) != "":
		armor_kind = str(GameData.ITEMS.get(str(equip.get("armor", "")), {}).get("look", {}).get("kind", ""))
	var w: String = "" # the old _w stride sheets were removed; the walk moves the legs in draw_hero
	var gender_id: String = str(look.get("gender", "m"))
	var body: Texture2D = null
	if armor_kind != "":
		body = _tex("heroes/armor_" + armor_kind + w)
		if body == null:
			body = _tex("heroes/armor_" + armor_kind)
	if body == null:
		body = _tex("heroes/body_%s_%s%s" % [cls_id, gender_id, w])
		if body == null:
			body = _tex("heroes/body_%s_%s" % [cls_id, gender_id])
	if body == null:
		body = _tex("heroes/body_%s_m" % cls_id)
	if body == null:
		return {}
	var hair_id: String = str(look.get("hair", "short"))
	var hair: Texture2D = _tex("heroes/hair_" + hair_id)
	if hair == null:
		var fb: Dictionary = {"twin": "pony", "spiky": "short"}
		if fb.has(hair_id):
			hair = _tex("heroes/hair_" + str(fb[hair_id]))
	var hair_col: Color = GameData.col(GameData.look_hex(str(look.get("color", "brown"))))
	return {"body": body, "hair": hair, "hair_col": hair_col, "equip": equip, "cls": cls_id}

# Weapon swing angle (degrees) for the 3 attack frames: windup, strike sweep, recover.
static func _atk_angle(frames: Array, ap: float) -> float:
	if frames.is_empty():
		return 0.0
	var a0: float = float(frames[0])
	var a1: float = float(frames[1]) if frames.size() > 1 else a0
	var a2: float = float(frames[2]) if frames.size() > 2 else a1
	if ap < 0.30:
		return a0
	if ap < 0.55:
		var u: float = (ap - 0.30) / 0.25
		var e: float = 1.0 - (1.0 - u) * (1.0 - u)
		return lerpf(a0, a1, e)
	if ap < 0.72:
		return a1
	var u2: float = (ap - 0.72) / 0.28
	var e2: float = u2 * u2 * (3.0 - 2.0 * u2)
	return lerpf(a1, a2, e2)

static func _draw_weapon(n: CanvasItem, wtex: Texture2D, wkind: String, wx: float, wy: float, face: float, ang: float, wtier: int, wcol: Color, a: float, sc: float) -> void:
	var tier_k: float = 1.0 + float(mini(wtier - 1, 4)) * 0.05
	var dw2: float = roundf(float(wtex.get_width()) * PX * sc * tier_k)
	var dh2: float = roundf(float(wtex.get_height()) * PX * sc * tier_k)
	var grip: float = float(PxAnim.DATA["grip"].get(wkind, 0.2))
	var wmod := Color(1, 1, 1, a)
	var rot: float = ang if face >= 0.0 else -ang
	if wtier >= 4:
		var tmix: float = 0.62 if wtier >= 5 else 0.45
		wmod = Color(1.0 + (wcol.r - 1.0) * tmix, 1.0 + (wcol.g - 1.0) * tmix, 1.0 + (wcol.b - 1.0) * tmix, a)
		var goff := Vector2(0.0, -dh2 * (1.0 - grip) * 0.55).rotated(rot)
		for gi in 3:
			var gr: float = dh2 * 0.55 * (1.0 - float(gi) * 0.3)
			n.draw_circle(Vector2(wx, wy) + goff, gr, Color(wcol.r, wcol.g, wcol.b, 0.09 * a))
	n.draw_set_transform(Vector2(wx, wy), rot, Vector2(face, 1.0))
	n.draw_texture_rect(wtex, Rect2(-dw2 * 0.5, -dh2 * (1.0 - grip), dw2, dh2), false, wmod)
	n.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

static func draw_hero(n: CanvasItem, x: float, y: float, def: Dictionary, t: float, moving: bool, dx: float, dead: bool, alpha: float, anim_kind: String = "", anim_progress: float = 0.0, anim_col: Color = Color.WHITE, dy: float = 0.0, sx: float = 1.0, sc: float = 1.0) -> void:
	var face: float = 1.0 if dx >= 0.0 else -1.0
	var a: float = alpha * (0.45 if dead else 1.0)
	var ap: float = clampf(anim_progress, 0.0, 1.0)
	var dir := Vector2(dx, dy)
	if dir.length() < 0.01:
		dir = Vector2(0.0, 1.0)
	var mode: String = "down"
	if dy < -0.01 and absf(dy) > absf(dx) * 0.6:
		mode = "up"
	elif absf(dx) >= absf(dy) * 0.85 and absf(dx) > 0.01:
		mode = "side"
	if mode != "side":
		face = 1.0
	var anim_attack: bool = anim_kind == "attack" and not dead
	var anim_cast: bool = anim_kind == "cast" and not dead
	var walking: bool = moving and not anim_attack and not anim_cast
	var lunge := Vector2.ZERO
	var lift_anim: float = 0.0
	if anim_attack:
		lunge = dir.normalized() * 10.0 * sin(ap * PI)
	elif anim_cast:
		lift_anim = -7.0 * sin(ap * PI)
	var draw_y: float = roundf(y + lift_anim + lunge.y)
	var draw_x: float = roundf(x + lunge.x)
	_oval(n, x, y + 1.0, 13.0 * sc * maxf(0.5, sx), 5.0 * sc, Color(0, 0, 0, 0.26 * a))
	var p: Dictionary = _px_for(def, false)
	if p.is_empty():
		return
	var view: int = int(PX_VIEW.get(mode, 0))
	var k: float = PX * sc
	var dw: float = roundf(32.0 * k * sx)
	var dh: float = roundf(65.0 * k)
	var ox: float = -roundf(16.0 * k * sx)
	var oy: float = -roundf(64.0 * k)
	var body_col := Color(1, 1, 1, a)
	var hair_col: Color = Color(1, 1, 1, a)
	if p["hair"] != null:
		var hc: Color = p["hair_col"]
		hair_col = Color(hc.r, hc.g, hc.b, a)

	# Aetherwild-style cut-out motion: the sprite is split at the hip line. The legs
	# step under the body while the upper body bobs and leans a little. One stride is
	# two steps; side leg taps alternate with the left and right leg. Feet stay on the
	# ground line. Idle uses slow breathing, a tiny weight shift and a settle beat.
	var leg_row: float = 45.0
	var striding: float = 0.0
	var bob: float = 0.0
	var tilt: float = 0.0
	var scale_y: float = 1.0
	var shift_l: float = 0.0
	var shift_r: float = 0.0
	var lift_l: float = 0.0
	var lift_r: float = 0.0
	if walking:
		var ph: float = t * 14.0 + x * 0.01
		striding = sin(ph)
		var lift: float = absf(striding)
		if mode == "side":
			# side view: legs swing forward and back; the stepping leg lifts off the ground
			shift_l = -striding * 2.6
			shift_r = striding * 2.6
			lift_l = maxf(0.0, striding) * 2.6
			lift_r = maxf(0.0, -striding) * 2.6
			bob = -lift * 1.3
			tilt = striding * 0.030
		elif mode == "down":
			# front view: legs step in place, the body sways side to side
			shift_l = striding * 0.6
			shift_r = striding * 0.6
			lift_l = maxf(0.0, striding) * 2.4
			lift_r = maxf(0.0, -striding) * 2.4
			bob = -lift * 1.7
			tilt = striding * 0.034
		else:
			shift_l = striding * 0.6
			shift_r = striding * 0.6
			lift_l = maxf(0.0, striding) * 2.2
			lift_r = maxf(0.0, -striding) * 2.2
			bob = -lift * 1.6
			tilt = striding * 0.028
	else:
		var breath: float = sin(t * 2.4 + x * 0.013)
		scale_y = 1.0 + breath * 0.018
		tilt = sin(t * 1.15 + y * 0.01) * 0.016
		var beat: float = fmod(t + x * 0.031, 5.5)
		if beat > 4.75 and beat < 5.35:
			var u: float = (beat - 4.75) / 0.6
			scale_y -= absf(sin(u * PI * 2.0)) * (1.0 - u) * 0.03

	# Local space: origin at the feet, mirrored for the left-facing side view, tilted and scaled there.
	n.draw_set_transform(Vector2(draw_x, draw_y), tilt, Vector2(face * sx, scale_y))
	var leg_src_h: float = 65.0 - leg_row
	var leg_dh: float = leg_src_h * k
	var leg_dy: float = oy + leg_row * k
	var mid: int = 16
	var hw_l: float = roundf(float(mid) * k * sx)
	var hw_r: float = dw - hw_l
	var col_l := Color(body_col.r, body_col.g, body_col.b, body_col.a)
	# Legs first (trailing leg then stepping leg), body over the hip line after.
	if striding >= 0.0:
		n.draw_texture_rect_region(p["body"], Rect2(ox + shift_l * k, leg_dy - lift_l * k, hw_l, leg_dh), Rect2(float(view * PX_FW), leg_row, float(mid), leg_src_h), col_l)
		n.draw_texture_rect_region(p["body"], Rect2(ox + hw_l + shift_r * k, leg_dy - lift_r * k, hw_r, leg_dh), Rect2(float(view * PX_FW + mid), leg_row, float(PX_FW - mid), leg_src_h), col_l)
	else:
		n.draw_texture_rect_region(p["body"], Rect2(ox + hw_l + shift_r * k, leg_dy - lift_r * k, hw_r, leg_dh), Rect2(float(view * PX_FW + mid), leg_row, float(PX_FW - mid), leg_src_h), col_l)
		n.draw_texture_rect_region(p["body"], Rect2(ox + shift_l * k, leg_dy - lift_l * k, hw_l, leg_dh), Rect2(float(view * PX_FW), leg_row, float(mid), leg_src_h), col_l)
	var body_h: float = leg_row * k
	var body_dst := Rect2(ox, oy + bob * k, dw, body_h)
	var body_src := Rect2(float(view * PX_FW), 0.0, float(PX_FW), leg_row)
	n.draw_texture_rect_region(p["body"], body_dst, body_src, body_col)
	if p["hair"] != null:
		n.draw_texture_rect_region(p["hair"], body_dst, body_src, hair_col)
	n.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

	# weapon and ring in the weapon hand
	var equip: Dictionary = p["equip"]
	var cls_id: String = str(p["cls"])
	var weapon_id: String = str(equip.get("weapon", "")) if equip.get("weapon", null) != null else ""
	var weapon_item: Dictionary = GameData.ITEMS.get(weapon_id, {})
	var wlook: Dictionary = weapon_item.get("look", {})
	var wkind: String = str(wlook.get("kind", _weapon_kind_for(cls_id)))
	var wtier: int = int(wlook.get("tier", 1))
	var wcol: Color = GameData.col(str(weapon_item.get("color", "#dfe6ee")))
	var ring_id: String = str(equip.get("ring", "")) if equip.get("ring", null) != null else ""
	var ring_col: Color = GameData.col(str(GameData.ITEMS.get(ring_id, {}).get("color", "#ffe08a")))
	var hand: Vector2 = PX_HAND.get(mode, Vector2(26.5, 45.5))
	var wx: float = roundf(draw_x + face * (hand.x - 16.0) * k * sx)
	var wy: float = roundf(draw_y + (hand.y - 64.0 + bob) * k * scale_y)
	var wtex: Texture2D = _tex("heroes/weapon_" + wkind)
	if wtex != null:
		var wang: float = 0.0
		if anim_attack:
			var tbl: Dictionary = PxAnim.DATA["attack"]
			if tbl.has(wkind):
				wang = deg_to_rad(_atk_angle(tbl[wkind][mode], ap))
		_draw_weapon(n, wtex, wkind, wx, wy, face, wang, wtier, wcol, a, sc)
		if ring_id != "":
			var gs: float = PX * sc
			n.draw_rect(Rect2(wx + face * 2.2 * sc - gs, wy - 2.2 * sc - gs, gs * 2.0, gs * 2.0), Color(ring_col.r, ring_col.g, ring_col.b, a))
			n.draw_rect(Rect2(wx + face * 2.2 * sc - gs, wy - 2.2 * sc - gs, gs, gs), Color(1, 1, 1, 0.85 * a))

	if anim_kind == "cast" and ap < 1.0:
		_oval(n, x, y - 4.0, 28.0 + 22.0 * ap, 13.0 + 10.0 * ap, Color(anim_col.r, anim_col.g, anim_col.b, 0.34 * (1.0 - ap)))
		n.draw_arc(Vector2(x, y - 30.0), 32.0 + 16.0 * ap, 0, TAU, 36, Color(anim_col.r, anim_col.g, anim_col.b, 0.85 * (1.0 - ap)), 4.0, true)
		for i in 6:
			var ang0: float = TAU * float(i) / 6.0 + t * 2.0
			var rad0: float = 20.0 + ap * 34.0
			n.draw_circle(Vector2(x + cos(ang0) * rad0, y - 26.0 + sin(ang0) * rad0 * 0.55 - ap * 14.0), 4.5 * (1.0 - ap) + 1.0, Color(anim_col.r, anim_col.g, anim_col.b, 0.8 * (1.0 - ap)))
	elif anim_kind == "attack" and ap < 1.0:
		var ang: float = atan2(dir.y, dir.x)
		var a0: float = ang - 0.95 + ap * 1.9
		var cpos := Vector2(x, y - 26.0)
		n.draw_arc(cpos, 40.0, a0, a0 + 1.15, 20, Color(1.0, 0.95, 0.8, 0.95 * (1.0 - ap)), 9.0 * (1.0 - ap) + 2.0, true)
		n.draw_arc(cpos, 29.0, a0 + 0.12, a0 + 1.05, 16, Color(anim_col.r, anim_col.g, anim_col.b, 0.8 * (1.0 - ap)), 5.0 * (1.0 - ap) + 1.0, true)
		var endp: Vector2 = cpos + Vector2(cos(a0 + 1.0), sin(a0 + 1.0)) * 41.0
		n.draw_circle(endp, 6.0 * (1.0 - ap) + 1.0, Color(1, 1, 1, 0.85 * (1.0 - ap)))
		var spark: float = 11.0 * (1.0 - ap)
		n.draw_line(endp - Vector2(spark, 0), endp + Vector2(spark, 0), Color(1, 0.98, 0.85, 0.7 * (1.0 - ap)), 2.0, true)
		n.draw_line(endp - Vector2(0, spark), endp + Vector2(0, spark), Color(1, 0.98, 0.85, 0.7 * (1.0 - ap)), 2.0, true)

# ============================================================ monsters

static func draw_monster(n: CanvasItem, x: float, y: float, def: Dictionary, t: float, dead: bool) -> void:
	var s: float = float(def.get("size", 20))
	var a: float = 0.35 if dead else 1.0
	_ellipse(n, Vector2(x, y + 2), s * 0.95, s * 0.42, Color(0, 0, 0, 0.28 * a))
	var id: String = str(def["id"])
	var tex: Texture2D = _tex("monsters/" + id)
	if tex == null:
		return
	# 2 frames side by side: frame 1 is the squash / hop frame
	var fw: float = float(tex.get_width()) * 0.5
	var fh: float = float(tex.get_height())
	var k: float = PX * float(MONSTER_SCALE.get(id, 1.0))
	var dw: float = roundf(fw * k)
	var dh: float = roundf(fh * k)
	var speed: float = 9.0 if id == "bat" else (6.0 if id == "wolf" else 4.2)
	var frame: int = 0
	if not dead and sin(t * speed + x * 0.02) > 0.0:
		frame = 1
	n.draw_texture_rect_region(tex, Rect2(roundf(x - dw * 0.5), roundf(y - dh + 4.0), dw, dh), Rect2(float(frame) * fw, 0.0, fw, fh), Color(1, 1, 1, a))

# ============================================================ effects

static func draw_fx(n: CanvasItem, e: Dictionary, k: float, _time: float) -> void:
	var fade: float = 1.0 - k
	var kind: String = str(e.get("kind", ""))
	var ex: float = float(e.get("x", 0.0))
	var ey: float = float(e.get("y", 0.0))
	match kind:
		"slash", "miss":
			var ang: float = atan2(float(e.get("ty", ey)) - ey, float(e.get("tx", ex)) - ex)
			var r: float = float(e.get("range", 60.0)) * 0.8 if kind == "miss" else 52.0
			var colr: Color = Color(1, 1, 1, 0.8) if kind == "miss" else _a(GameData.col(e.get("color", "#ffe2a8")), 1.0)
			var a0: float = ang - 0.75 + k * 0.4
			var cp := Vector2(ex, ey - 24)
			n.draw_arc(cp, r, a0, a0 + 1.5, 22, _a(colr, fade), 10.0 * fade + 2.0, true)
			n.draw_arc(cp, r * 0.72, a0 + 0.15, a0 + 1.35, 16, _a(colr, fade * 0.6), 6.0 * fade + 1.0, true)
			n.draw_arc(cp, r * 1.12, a0 + 0.35, a0 + 1.2, 12, _a(Color(1, 1, 1, 1), fade * 0.55), 3.5 * fade + 1.0, true)
			var endp: Vector2 = cp + Vector2(cos(a0 + 1.3), sin(a0 + 1.3)) * r
			n.draw_circle(endp, 6.0 * fade + 1.0, _a(Color(1, 1, 1, 1), fade * 0.8))
			var sp: float = 9.0 * fade
			n.draw_line(endp - Vector2(sp, 0), endp + Vector2(sp, 0), _a(Color(1, 0.97, 0.85, 1), fade * 0.7), 2.0, true)
			n.draw_line(endp - Vector2(0, sp), endp + Vector2(0, sp), _a(Color(1, 0.97, 0.85, 1), fade * 0.7), 2.0, true)
			if kind == "slash":
				var tx2: float = float(e.get("tx", ex))
				var ty2: float = float(e.get("ty", ey)) - 22.0
				var hit_k: float = clampf(k * 1.6, 0.0, 1.0)
				n.draw_arc(Vector2(tx2, ty2), 12.0 + hit_k * 24.0, 0, TAU, 24, _a(colr, (1.0 - hit_k) * 0.9), 4.0 * (1.0 - hit_k) + 1.0, true)
				for i in 5:
					var ha: float = TAU * float(i) / 5.0 + 0.4
					n.draw_line(Vector2(tx2, ty2) + Vector2(cos(ha), sin(ha)) * (8.0 + hit_k * 14.0), Vector2(tx2, ty2) + Vector2(cos(ha), sin(ha)) * (18.0 + hit_k * 26.0), _a(Color(1, 0.96, 0.82, 1), (1.0 - hit_k) * 0.85), 2.5, true)
		"bolt":
			var sx: float = ex
			var sy: float = ey - 26.0
			var tx: float = float(e.get("tx", ex))
			var ty: float = float(e.get("ty", ey)) - 22.0
			var hx: float = sx + (tx - sx) * k
			var hy: float = sy + (ty - sy) * k
			var k0: float = maxf(0.0, k - 0.3)
			var bx: float = sx + (tx - sx) * k0
			var by: float = sy + (ty - sy) * k0
			var bc: Color = GameData.col(e.get("color", "#ffb14a"))
			var big: bool = bool(e.get("big", false))
			n.draw_line(Vector2(bx, by), Vector2(hx, hy), _a(bc, fade * 0.95 + 0.05), 10.0 if big else 6.0, true)
			n.draw_line(Vector2(bx, by), Vector2(hx, hy), _a(Color(1, 1, 1, 1), fade * 0.7), 3.0 if big else 2.0, true)
			n.draw_circle(Vector2(hx, hy), 9.0 if big else 6.0, _a(bc, fade * 0.5))
			n.draw_circle(Vector2(hx, hy), 6.0 if big else 4.0, Color(1, 1, 1, fade))
		"aoe":
			var rad: float = float(e.get("r", 80.0)) * (0.55 + k * 0.45)
			var ac: Color = GameData.col(e.get("color", "#ffd76b"))
			n.draw_circle(Vector2(ex, ey), rad, _a(ac, fade * 0.26))
			n.draw_circle(Vector2(ex, ey), rad * 0.55, _a(ac, fade * 0.22))
			n.draw_arc(Vector2(ex, ey), rad, 0, TAU, 44, _a(ac, fade * 0.95), 6.0 * fade + 1.5, true)
			n.draw_arc(Vector2(ex, ey), rad * 0.62, 0, TAU, 32, _a(Color(1, 1, 1, 1), fade * 0.6), 3.0 * fade + 1.0, true)
		"death":
			var boss: bool = bool(e.get("boss", false))
			var dc: Color = GameData.col(e.get("color", "#cccccc"))
			for i in 7:
				var a1: float = (i / 7.0) * TAU + ex
				var rr: float = (46.0 if boss else 22.0) * k
				n.draw_circle(Vector2(ex + cos(a1) * rr, ey - 16 + sin(a1) * rr * 0.7), (1.0 - k) * (9.0 if boss else 5.0) + 2.0, _a(dc, fade * 0.85))
		"heal", "mana", "buff", "shield", "dash", "respawn", "levelup":
			var cc: Color = GameData.col(e.get("color", "#7fc2ff" if kind == "mana" else "#9ff0a8"))
			var r2: float = 20.0 + k * (60.0 if kind == "levelup" else 30.0)
			n.draw_arc(Vector2(ex, ey - 20), r2, 0, TAU, 36, _a(cc, fade), 3.0, true)
			if kind == "levelup":
				n.draw_arc(Vector2(ex, ey - 20), r2 * 0.65, 0, TAU, 28, Color(1.0, 0.95, 0.69, fade), 2.0, true)
