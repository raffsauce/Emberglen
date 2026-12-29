extends SceneTree
## Headless smoke test for the Godot client against a real running Emberglen server.
## Run: godot --headless --path godot -s res://tests/smoke.gd -- --server=ws://127.0.0.1:3100/ws

var main: Node
var main_b: Node
var fails: Array = []
var checks := 0
var suffix := ""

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

func check(cond: bool, name_text: String) -> void:
	checks += 1
	if cond:
		print("ok   ", name_text)
	else:
		fails.append(name_text)
		print("FAIL ", name_text)

func wait_until(cond: Callable, timeout: float = 8.0) -> bool:
	var t0: int = Time.get_ticks_msec()
	while Time.get_ticks_msec() - t0 < int(timeout * 1000.0):
		if cond.call():
			return true
		await create_timer(0.04).timeout
	return false

func qty(s: Dictionary, id: String) -> int:
	for e in s.get("inventory", []):
		if str(e["id"]) == id:
			return int(e.get("qty", 0))
	return 0

func _run() -> void:
	var server := OS.get_environment("EMBER_SERVER")
	if server == "":
		server = "ws://127.0.0.1:3100/ws"
	for a in OS.get_cmdline_user_args():
		if str(a).begins_with("--server="):
			server = str(a).substr(9)
	suffix = str(Time.get_ticks_usec() % 100000)
	main = load("res://main.tscn").instantiate()
	main.server_url = server
	root.add_child(main)
	await process_frame

	# ---- single client: register, create character, enter town
	main.auth_user.text = "ga" + suffix
	main.auth_pass.text = "pass1234"
	main.do_auth("register")
	var ok: bool = await wait_until(func(): return main.screen == "create", 10.0)
	check(ok, "register opens the create screen")
	check(main.class_buttons.size() == 4, "four classes shown")
	main._select_class("warrior")
	main.char_name.text = "Ana" + suffix
	main.do_create()
	ok = await wait_until(func(): return main.screen == "game" and not main.self_data.is_empty(), 10.0)
	check(ok, "creating a character enters the game")
	if not ok:
		await _finish()
		return
	await wait_until(func(): return main.monsters.size() > 0 or main.players.size() >= 0, 1.0)
	await create_timer(0.6).timeout
	check(main.map_id == "town", "starts in town")
	check(main.map_tag.text.begins_with("Emberglen Town"), "map tag shows town")
	check(int(main.self_data.get("gold", 0)) == 20, "new character has 20 gold")
	check(qty(main.self_data, "small_hp") == 3 and qty(main.self_data, "small_mp") == 2, "new character has potions")
	check(str(main.self_data.get("equipment", {}).get("weapon", "")) == "novice_blade", "new warrior starts with a basic weapon")
	check(main.bar_hp.text == "170 / 170", "HP bar shows 170 / 170")
	check(main.heal_btn.text == "Health 3" and main.mana_btn.text == "Mana 2", "potion buttons show counts")
	check(main.skill_btns.size() == 3 and main.skill_btns[0].text.begins_with("Cleave"), "skill buttons built from class")

	# ---- panels open and close
	main.open_panel("bag")
	check(main.panel == "bag" and main.panel_root.visible and main.panel_body.get_child_count() > 0, "bag panel opens with content")
	main.close_panel()
	check(main.panel == "" and not main.panel_root.visible, "bag panel closes")
	main.open_panel("help")
	check(main.panel_body.get_child_count() >= 8, "help panel builds")
	main.close_panel()
	main.open_panel("skills")
	check(main.panel == "skills" and main.panel_body.get_child_count() > 0, "skills panel builds")
	main.close_panel()

	# ---- walk up to Elder Maribel, talk, accept a quest
	var start_y: float = main.local_pos.y
	main.keys[KEY_W] = true
	await create_timer(0.5).timeout
	main.keys.erase(KEY_W)
	check(main.local_pos.y < start_y - 20.0, "walking up moves the player")
	main.keys[KEY_W] = true
	ok = await wait_until(func(): return main.near_npc == "elder", 6.0)
	main.keys.erase(KEY_W)
	check(ok, "walking to the elder shows the Talk prompt")
	check(main.btn_interact.visible and main.btn_interact.text == "Talk to Elder Maribel", "Talk button names the elder")
	main._on_interact_btn()
	ok = await wait_until(func(): return main.panel == "dialog" and main.dialog != null, 5.0)
	check(ok, "talking opens the dialog panel")
	if ok:
		check(main.panel_title.text == "Elder Maribel", "dialog title is the NPC name")
		check(main.dialog_tab == "quests", "dialog opens on Quests tab")
	main._act_q_accept("q_letter")
	ok = await wait_until(func(): return main.self_data.get("quests", {}).has("q_letter"), 5.0)
	check(ok, "accepting a quest updates self")
	await create_timer(0.2).timeout
	check(main.quest_tracker.text.contains("A Strange Letter"), "quest tracker shows the new quest")
	main.close_panel()

	# ---- walk over to Tobias the Innkeeper: the inn dialog opens on the Rest tab
	for target in [Vector2(640.0, 470.0), Vector2(540.0, 470.0), Vector2(440.0, 470.0), Vector2(340.0, 470.0), Vector2(250.0, 470.0), Vector2(190.0, 460.0), Vector2(185.0, 390.0), Vector2(185.0, 330.0)]:
		for tries in 8:
			var cur: Vector2 = main.local_pos
			var gap: Vector2 = target - cur
			if gap.length() < 12.0:
				break
			var stepv: Vector2 = cur + gap.limit_length(90.0)
			main.local_pos = stepv
			main.send_msg({"t": "move", "x": snappedf(stepv.x, 0.1), "y": snappedf(stepv.y, 0.1), "dx": -1.0, "dy": 0.0, "moving": true})
			await create_timer(0.35).timeout
	main.send_msg({"t": "interact", "npcId": "tobias"})
	ok = await wait_until(func(): return main.panel == "dialog" and main.dialog != null and str(main.dialog.get("npcId", "")) == "tobias", 5.0)
	check(ok, "talking to Tobias opens the inn dialog")
	if ok:
		check(main.panel_title.text == "Tobias the Innkeeper", "inn dialog title is Tobias")
		check(main.dialog_tab == "inn", "inn dialog opens on the Rest tab")
		check(bool(main.dialog.get("inn", false)), "inn dialog has the inn flag")
		check(main.dialog.has("restCost"), "inn dialog shows the rest cost")
	main.close_panel()

	# ---- chat
	main.open_chat()
	check(main.chat_panel.visible, "chat panel opens")
	main.chat_input.text = "hello from godot"
	main.send_chat()
	ok = await wait_until(func():
		for m in main.chat:
			if str(m.get("text", "")) == "hello from godot":
				return true
		return false, 5.0)
	check(ok, "chat message comes back from the server")
	main.close_chat()
	check(not main.chat_panel.visible, "chat panel closes")

	# ---- second player
	main_b = load("res://main.tscn").instantiate()
	main_b.server_url = server
	root.add_child(main_b)
	await process_frame
	main_b.auth_user.text = "gb" + suffix
	main_b.auth_pass.text = "pass1234"
	main_b.do_auth("register")
	ok = await wait_until(func(): return main_b.screen == "create", 10.0)
	check(ok, "second player registers")
	main_b._select_class("thief")
	main_b.char_name.text = "Ben" + suffix
	main_b.do_create()
	ok = await wait_until(func(): return main_b.screen == "game" and not main_b.self_data.is_empty(), 10.0)
	check(ok, "second player enters the game")
	ok = await wait_until(func(): return main.players.has(main_b.self_id), 5.0)
	check(ok, "first player sees the second player in the world")
	var b_id: int = main_b.self_id
	var b_name: String = str(main_b.self_data.get("name", ""))
	await create_timer(0.3).timeout

	# ---- tap the other player: character sheet
	main.send_msg({"t": "inspect", "targetId": b_id})
	ok = await wait_until(func(): return main.profile != null and main.panel == "profile", 5.0)
	check(ok, "inspect opens the character sheet panel")
	if ok:
		check(str(main.profile.get("name", "")) == b_name, "character sheet shows the other player's name")
		check(str(main.profile.get("cls", "")) == "thief" and int(main.profile.get("level", 0)) == 1, "character sheet shows class and level")
		check(float(main.profile.get("atk", 0)) > 0.0 and float(main.profile.get("crit", 0)) > 0.0, "character sheet shows combat stats")
		check(main.profile.get("equipment", {}).has("weapon") and main.profile.get("equipment", {}).has("armor"), "character sheet shows gear slots")
		check(main.panel_body.get_child_count() > 5, "character sheet has content")

	# ---- trade: request, accept, offer item + gold, ready, swap
	main._act_trade_request(b_id)
	ok = await wait_until(func(): return main_b.trade_invite != null and main_b.trade_box.visible, 5.0)
	check(ok, "trade request shows the invite box on the other player")
	check(main_b.trade_text.text.contains(str(main.self_data.get("name", ""))), "invite box names the requester")
	main_b._on_trade_yes()
	ok = await wait_until(func(): return main.trade != null and main.panel == "trade" and main_b.panel == "trade", 5.0)
	check(ok, "both players get the trade window")
	if not ok:
		await _finish()
		return
	check(main.panel_title.text == "Trade with " + b_name, "trade title names the partner")
	main._act_t_add("small_hp")
	ok = await wait_until(func(): return main.trade != null and int(main.trade.get("mine", {}).get("items", {}).get("small_hp", 0)) == 1, 5.0)
	check(ok, "offering an item updates my trade window")
	ok = await wait_until(func(): return main_b.trade != null and int(main_b.trade.get("theirs", {}).get("items", {}).get("small_hp", 0)) == 1, 5.0)
	check(ok, "the offered item shows on the partner's window")
	main.trade_gold_edit.text = "5"
	main._act_t_gold()
	ok = await wait_until(func(): return main.trade != null and int(main.trade.get("mine", {}).get("gold", 0)) == 5, 5.0)
	check(ok, "setting gold updates the offer")
	main_b._act_t_add("small_mp")
	ok = await wait_until(func(): return main.trade != null and int(main.trade.get("theirs", {}).get("items", {}).get("small_mp", 0)) == 1, 5.0)
	check(ok, "partner item shows in my window")
	main._act_t_lock(true)
	ok = await wait_until(func(): return main.trade != null and bool(main.trade.get("mine", {}).get("locked", false)), 5.0)
	check(ok, "Ready locks my offer")
	await create_timer(0.15).timeout
	main_b._act_t_lock(true)
	ok = await wait_until(func(): return main.trade == null and main.panel == "" and qty(main.self_data, "small_hp") == 2 and qty(main.self_data, "small_mp") == 3, 6.0)
	check(ok, "after both press Ready the pots swap on the first player")
	ok = await wait_until(func(): return main_b.trade == null and main_b.panel == "" and qty(main_b.self_data, "small_hp") == 4 and qty(main_b.self_data, "small_mp") == 1, 6.0)
	check(ok, "after both press Ready the pots swap on the second player")
	check(int(main.self_data.get("gold", 0)) == 15, "trade moves gold out of the first player's purse")
	check(int(main_b.self_data.get("gold", 25)) == 25, "trade moves gold into the second player's purse")

	await _finish()

func _finish() -> void:
	for cl in [main, main_b]:
		if cl != null and is_instance_valid(cl):
			cl.net.close()
	await create_timer(0.2).timeout
	print("---- smoke result: %d checks, %d failed" % [checks, fails.size()])
	if fails.size() > 0:
		print("failed: ", fails)
	quit(1 if fails.size() > 0 else 0)
