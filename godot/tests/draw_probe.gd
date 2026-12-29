extends SceneTree
## Headless draw probe: exercises every drawing branch (maps, monster kinds, fx kinds, floats, portals)
## so script errors in _draw show up in the output. Run: godot --headless --path godot -s res://tests/draw_probe.gd

func _sync_data() -> void:
	# The one game data file lives at public/shared/data.json; copy it in for local test runs.
	var src: String = ProjectSettings.globalize_path("res://").path_join("../public/shared/data.json").simplify_path()
	var dst: String = ProjectSettings.globalize_path("res://shared/data.json").simplify_path()
	DirAccess.make_dir_recursive_absolute(dst.get_base_dir())
	if FileAccess.file_exists(src):
		DirAccess.copy_absolute(src, dst)

func _initialize() -> void:
	_sync_data()
	_run.call_deferred()

func _run() -> void:
	var wv := WorldView.new()
	root.add_child(wv)
	await process_frame
	var now: int = Time.get_ticks_msec()
	var fx_kinds: Array = [["slash", {"tx": 200, "ty": 200}], ["miss", {"range": 90}], ["bolt", {"tx": 220, "ty": 190, "color": "#ff7b3d"}], ["aoe", {"r": 100, "color": "#7fd8ff"}], ["death", {"color": "#8a6fc9", "boss": true}], ["heal", {"color": "#9ff0a8"}], ["mana", {}], ["buff", {"color": "#c9d4e0"}], ["shield", {"color": "#ffe9a8"}], ["dash", {}], ["respawn", {}], ["levelup", {}], ["playerDeath", {}]]
	for map_id in ["town", "wilds", "dungeon"]:
		wv.visible = true
		wv.set_map(map_id)
		var m: Dictionary = GameData.MAPS[map_id]
		var center := Vector2(float(m["w"]) * 0.5, float(m["h"]) * 0.5)
		var monsters := {}
		var i := 0
		for mtype in GameData.MONSTERS:
			monsters["m%d" % i] = {"id": "m%d" % i, "type": mtype, "x": center.x + i * 40.0 - 80.0, "y": center.y, "hp": 10.0, "max_hp": 20.0, "dead": false, "dead_at": 0, "slowed": i % 2 == 0, "poison": i % 3 == 0}
			i += 1
		monsters["mdead"] = {"id": "mdead", "type": "slime", "x": center.x, "y": center.y + 40.0, "hp": 0.0, "max_hp": 20.0, "dead": true, "dead_at": now, "slowed": false, "poison": false}
		var players := {}
		var j := 0
		var hair_ids: Array = ["short", "bob", "long", "pony", "twin", "spiky"]
		var color_ids: Array = ["brown", "black", "blonde", "red", "white", "blue", "green", "pink"]
		var armor_ids: Array = ["", "traveler_tunic", "padded_jerkin", "wolfhide_vest", "embersteel_plate", "starmoth_robe", "nightweave_jerkin"]
		for cid in GameData.CLASSES:
			var wi: int = 100 + j + (0 if map_id == "town" else (4 if map_id == "wilds" else 8))
			var w_id: String = ""
			for iid in GameData.ITEMS:
				if str(GameData.ITEMS[iid].get("slot", "")) == "weapon" and str(GameData.ITEMS[iid].get("cls", "")) == cid:
					wi -= 1
					if wi < 0:
						w_id = iid
						break
			players[100 + j] = {"id": 100 + j, "name": "P" + cid, "cls": cid, "level": 5, "x": center.x - 120.0 + j * 50.0, "y": center.y - 60.0, "hp": 40.0, "max_hp": 100.0, "dead": j == 3, "moving": j == 1, "dx": -1.0, "dy": 0.0, "shield": j == 2, "party_id": 1,
				"look": {"gender": "f" if j % 2 == 0 else "m", "hair": hair_ids[(j + map_id.length()) % hair_ids.size()], "color": color_ids[(j * 2 + map_id.length()) % color_ids.size()]},
				"equipment": {"weapon": w_id, "armor": armor_ids[(j + map_id.length()) % armor_ids.size()], "ring": "ember_ring"}}
			j += 1
		var fx: Array = []
		for f in fx_kinds:
			var e: Dictionary = (f[1] as Dictionary).duplicate()
			e["kind"] = f[0]
			e["x"] = center.x - 200.0 + fx.size() * 30.0
			e["y"] = center.y + 80.0
			e["t0"] = now
			e["dur"] = 600
			fx.append(e)
		var floats: Array = [{"x": center.x, "y": center.y - 90.0, "text": "+42", "color": Color("#ffe08a"), "t0": now, "dur": 900, "size": 16}]
		var st := {
			"now_ms": now, "local_pos": center, "self": {"id": 1, "name": "Me", "cls": "priest", "level": 9, "dead": false, "look": {"gender": "f", "hair": "twin", "color": "pink"}, "equipment": {"weapon": "sunlit_crook", "armor": "dawncloth_vestment", "ring": "hollow_signet"}},
			"self_id": 1, "players": players, "monsters": monsters, "self_moving": true, "self_dx": 1.0, "self_dy": 0.0,
			"self_dead": false, "shield_until": now + 5000, "target_id": "m0", "fx": fx, "floats": floats,
			"npc_marks": {"elder": "!", "bram": "?", "hana": "!", "torin": "?", "mira": "", "pip": ""}, "my_party_id": 1
		}
		for f in 8:
			wv.update_view(st, 0.016)
			st["now_ms"] = now + 200 + f * 60
			st["local_pos"] = center + Vector2(f * 5.0, 0)
			await create_timer(0.05).timeout
		print("draw_probe map ok: ", map_id)
	await create_timer(0.2).timeout
	print("draw_probe: done")
	quit(0)
