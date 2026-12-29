class_name GameData
extends RefCounted
## Emberglen game data for the Godot client.
## The data is NOT kept here: it is loaded from public/shared/data.json.
## A copy is placed at res://shared/data.json before every build (see godot/build-apk.sh, godot/build-web.sh)
## and by the test scripts. Server and both clients read the same JSON file.

static var APP_VERSION := "0.1.0"

static var GAME_NAME := "Emberglen"
static var VERSION := "0.1.0"
static var TILE := 32
static var MAX_LEVEL := 15
static var LOOK: Dictionary = {}
static var CLASSES: Dictionary = {}
static var CLASS_ORDER: Array = []
static var SKILLS: Dictionary = {}
static var ITEMS: Dictionary = {}
static var MONSTERS: Dictionary = {}
static var NPCS: Dictionary = {}
static var NPC_ORDER: Array = []
static var QUESTS: Dictionary = {}
static var QUEST_ORDER: Array = []
static var MAPS: Dictionary = {}

static func _static_init() -> void:
	var path := "res://shared/data.json"
	var txt: String = FileAccess.get_file_as_string(path)
	if txt == "":
		push_error("Missing %s. Copy public/shared/data.json to godot/shared/data.json before running." % path)
		return
	var d = JSON.parse_string(txt)
	if typeof(d) != TYPE_DICTIONARY:
		push_error("Could not parse %s." % path)
		return
	GAME_NAME = str(d.get("gameName", GAME_NAME))
	VERSION = str(d.get("version", VERSION))
	APP_VERSION = str(d.get("appVersion", APP_VERSION))
	TILE = int(d.get("tile", TILE))
	MAX_LEVEL = int(d.get("maxLevel", MAX_LEVEL))
	LOOK = d.get("look", {})
	CLASSES = d.get("classes", {})
	CLASS_ORDER = d.get("classOrder", ["warrior", "mage", "thief", "priest"])
	SKILLS = d.get("skills", {})
	ITEMS = d.get("items", {})
	MONSTERS = d.get("monsters", {})
	NPCS = d.get("npcs", {})
	NPC_ORDER = d.get("npcOrder", NPCS.keys())
	QUESTS = d.get("quests", {})
	QUEST_ORDER = d.get("questOrder", QUESTS.keys())
	var raw_maps: Dictionary = d.get("maps", {})
	for mid in raw_maps:
		MAPS[mid] = _convert_map(raw_maps[mid])

# JSON maps use objects; the Godot renderer and collision checks use compact arrays.
# Buildings [x,y,w,h,roof,wall,label], water/paths/solids [x,y,w,h],
# portals [x,y,w,h,to,tx,ty,label], spawns [type,x,y,radius,count], decor [type,x,y,r], spawn [x,y].
static func _convert_map(raw: Dictionary) -> Dictionary:
	var m: Dictionary = {"id": str(raw.get("id", "")), "name": str(raw.get("name", "")), "theme": str(raw.get("theme", "town")), "safe": bool(raw.get("safe", false)), "w": float(raw.get("w", 0)), "h": float(raw.get("h", 0))}
	var sp: Dictionary = raw.get("spawn", {"x": 0, "y": 0})
	m["spawn"] = [float(sp.get("x", 0)), float(sp.get("y", 0))]
	var list: Array = []
	for b in raw.get("buildings", []):
		list.append([float(b["x"]), float(b["y"]), float(b["w"]), float(b["h"]), str(b["roof"]), str(b["wall"]), str(b["label"])])
	m["buildings"] = list
	for key in ["water", "paths", "solids"]:
		list = []
		for r in raw.get(key, []):
			list.append([float(r["x"]), float(r["y"]), float(r["w"]), float(r["h"])])
		m[key] = list
	m["trees"] = raw.get("trees", [])
	list = []
	for p in raw.get("portals", []):
		list.append([float(p["x"]), float(p["y"]), float(p["w"]), float(p["h"]), str(p["to"]), float(p["tx"]), float(p["ty"]), str(p["label"])])
	m["portals"] = list
	list = []
	for s in raw.get("monsterSpawns", []):
		list.append([str(s["type"]), float(s["x"]), float(s["y"]), float(s["radius"]), int(s["count"])])
	m["spawns"] = list
	list = []
	for dec in raw.get("decor", []):
		list.append([str(dec["type"]), float(dec["x"]), float(dec["y"]), float(dec["r"])])
	m["decor"] = list
	return m

static func xp_to_next(level: int) -> int:
	return int(round(55.0 * pow(float(level), 1.55)))

static func col(c) -> Color:
	if c is Color:
		return c
	return Color(str(c))

static func dist(ax: float, ay: float, bx: float, by: float) -> float:
	return sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by))

static func look_options(field: String) -> Array:
	return LOOK.get(field, [])

static func look_hex(color_id: String) -> String:
	for c in look_options("colors"):
		if str(c.get("id", "")) == color_id:
			return str(c.get("hex", "#7a4a2b"))
	return "#7a4a2b"

static func default_look(cls: String) -> Dictionary:
	var l: Dictionary = CLASSES.get(cls, {}).get("look", {})
	var out: Dictionary = {}
	for pair in [["gender", "genders"], ["hair", "hairs"], ["color", "colors"]]:
		var key: String = pair[0]
		var field: String = pair[1]
		var opts: Array = look_options(field)
		var picked: String = ""
		for o in opts:
			if str(o.get("id", "")) == str(l.get(key, "")):
				picked = str(o.get("id", ""))
				break
		if picked == "" and opts.size() > 0:
			picked = str(opts[0].get("id", ""))
		out[key] = picked
	return out

static func clean_look(raw, cls: String) -> Dictionary:
	var def: Dictionary = default_look(cls)
	var l: Dictionary = raw if raw is Dictionary else {}
	var out: Dictionary = {}
	for pair in [["gender", "genders"], ["hair", "hairs"], ["color", "colors"]]:
		var key: String = pair[0]
		var want: String = str(l.get(key, ""))
		var picked: String = str(def.get(key, ""))
		for o in look_options(str(pair[1])):
			if str(o.get("id", "")) == want:
				picked = want
				break
		out[key] = picked
	return out

static func class_weapon(cls: String, tier: String = "basic") -> String:
	var map := {
		"warrior": {"starter": "novice_blade", "basic": "iron_sword", "rare": "vowkeeper_blade"},
		"mage": {"starter": "apprentice_staff", "basic": "oak_staff", "rare": "starweaver_staff"},
		"thief": {"starter": "twin_daggers", "basic": "shadow_daggers", "rare": "nightpiercer"},
		"priest": {"starter": "novice_crook", "basic": "dawn_crook", "rare": "sunlit_crook"}
	}
	return map.get(cls, {}).get(tier, "")

# ---------------------------------------------------------------- collision

static var _solids_cache: Dictionary = {}

static func shop_for(cls: String, shop: Array) -> Array:
	var out: Array = []
	for id in shop:
		var it: Dictionary = ITEMS.get(str(id), {})
		if it.is_empty():
			continue
		if it.has("cls") and str(it["cls"]) != cls:
			continue
		out.append(str(id))
	return out

static func _tree_rect(tx: float, ty: float) -> Array:
	return [tx - 14.0, ty - 12.0, 30.0, 26.0]

static func _circle_hits_rect(cx: float, cy: float, r: float, rc: Array) -> bool:
	var nx: float = clampf(cx, rc[0], rc[0] + rc[2])
	var ny: float = clampf(cy, rc[1], rc[1] + rc[3])
	var dx: float = cx - nx
	var dy: float = cy - ny
	return dx * dx + dy * dy < r * r

static func map_solids(map_ref: Dictionary) -> Array:
	var key: String = str(map_ref.get("id", ""))
	if _solids_cache.has(key):
		return _solids_cache[key]
	var list: Array = []
	for s in map_ref["solids"]:
		list.append(s)
	for b in map_ref["buildings"]:
		list.append([b[0], b[1], b[2], b[3]])
	for w in map_ref["water"]:
		list.append(w)
	for t in map_ref["trees"]:
		list.append(_tree_rect(float(t[0]), float(t[1])))
	_solids_cache[key] = list
	return list

static func is_blocked(map_id: String, x: float, y: float, radius: float = 14.0) -> bool:
	if not MAPS.has(map_id):
		return true
	var m: Dictionary = MAPS[map_id]
	if x < radius or y < radius or x > float(m["w"]) - radius or y > float(m["h"]) - radius:
		return true
	for rc in map_solids(m):
		if _circle_hits_rect(x, y, radius, rc):
			return true
	return false

# ---------------------------------------------------------------- text helpers

static func _num(v) -> String:
	var f: float = float(v)
	if absf(f - round(f)) < 0.05:
		return str(int(round(f)))
	return "%.1f" % f

static func stat_text(it: Dictionary) -> String:
	if not it.has("stats"):
		return ""
	var parts: Array = []
	for k in it["stats"]:
		var v = it["stats"][k]
		if k == "hp":
			parts.append("Health +%s" % _num(v))
		elif k == "mp":
			parts.append("Mana +%s" % _num(v))
		elif k == "atk":
			parts.append("Attack +%s" % _num(v))
		elif k == "def":
			parts.append("Defense +%s" % _num(v))
		elif k == "crit":
			parts.append("Crit +%d%%" % int(round(float(v) * 100.0)))
		else:
			parts.append("%s +%s" % [k, _num(v)])
	return ", ".join(parts)

static func fmt_num(n) -> String:
	return _num(n)

static func rewards_text(r: Dictionary) -> String:
	var parts: Array = []
	if r.has("xp"):
		parts.append("%d XP" % int(r["xp"]))
	if r.has("gold"):
		parts.append("%d gold" % int(r["gold"]))
	for it in r.get("items", []):
		var d: Dictionary = ITEMS.get(str(it[0]), {})
		var nm: String = str(d.get("name", it[0]))
		parts.append(nm + (" x%d" % int(it[1]) if int(it[1]) > 1 else ""))
	if r.has("classWeapon"):
		parts.append("Rare class weapon" if str(r["classWeapon"]) == "rare" else "Class weapon")
	return ", ".join(parts)
