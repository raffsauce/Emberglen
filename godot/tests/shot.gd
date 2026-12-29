extends SceneTree
## Renders the Godot client against a local server and saves screenshots (needs a display, e.g. Xvfb).
## Run: godot --path godot -s res://tests/shot.gd -- --server=ws://127.0.0.1:3100/ws --out=/tmp/gshots

var main: Node
var main_b: Node
var out_dir := "/tmp/gshots"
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

func wait_until(cond: Callable, timeout: float = 8.0) -> bool:
	var t0: int = Time.get_ticks_msec()
	while Time.get_ticks_msec() - t0 < int(timeout * 1000.0):
		if cond.call():
			return true
		await create_timer(0.05).timeout
	return false

func shot(name_text: String) -> void:
	await process_frame
	await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	var path: String = out_dir + "/" + name_text + ".png"
	img.save_png(path)
	print("shot ", path, " ", img.get_width(), "x", img.get_height())

func _run() -> void:
	var server := OS.get_environment("EMBER_SERVER")
	if server == "":
		server = "ws://127.0.0.1:3100/ws"
	for a in OS.get_cmdline_user_args():
		if str(a).begins_with("--server="):
			server = str(a).substr(9)
		elif str(a).begins_with("--out="):
			out_dir = str(a).substr(6)
	DirAccess.make_dir_recursive_absolute(out_dir)
	suffix = str(Time.get_ticks_usec() % 100000)
	main = load("res://main.tscn").instantiate()
	main.server_url = server
	root.add_child(main)
	await create_timer(0.4).timeout
	await shot("g01-login")

	main.auth_user.text = "ga" + suffix
	main.auth_pass.text = "pass1234"
	main.do_auth("register")
	await wait_until(func(): return main.screen == "create", 10.0)
	await create_timer(0.2).timeout
	main._select_class("mage")
	main.char_name.text = "Ana" + suffix
	await create_timer(0.2).timeout
	await shot("g02-create")
	main.do_create()
	await wait_until(func(): return main.screen == "game" and not main.self_data.is_empty(), 10.0)
	await create_timer(1.2).timeout
	await shot("g03-town")

	# walk near the elder by teleporting the local position and telling the server
	main.local_pos = Vector2(640, 505)
	main.send_msg({"t": "move", "x": 640, "y": 505, "dx": 0, "dy": -1, "moving": false})
	await create_timer(0.8).timeout
	main.interact_npc("elder")
	await wait_until(func(): return main.panel == "dialog" and main.dialog != null, 5.0)
	await create_timer(0.3).timeout
	await shot("g04-dialog")
	main._act_q_accept("q_letter")
	await create_timer(0.5).timeout
	await shot("g05-quest")
	main.close_panel()

	# shop at Torin
	main.local_pos = Vector2(955, 500)
	main.send_msg({"t": "move", "x": 955, "y": 500, "dx": 0, "dy": 1, "moving": false})
	await create_timer(0.8).timeout
	main.interact_npc("torin")
	await wait_until(func(): return main.panel == "dialog" and main.dialog != null and str(main.dialog.get("npcId", "")) == "torin", 5.0)
	await create_timer(0.2).timeout
	main._act_tab("shop")
	await create_timer(0.3).timeout
	await shot("g06-shop")

	# bag panel
	main.open_panel("bag")
	await create_timer(0.3).timeout
	await shot("g07-bag")
	main.close_panel()

	# second player for profile + trade
	main_b = load("res://main.tscn").instantiate()
	main_b.server_url = server
	root.add_child(main_b)
	main_b.view.visible = false
	main_b.view.camera.enabled = false
	main_b.game_ui.visible = false
	await create_timer(0.2).timeout
	main_b.auth_user.text = "gb" + suffix
	main_b.auth_pass.text = "pass1234"
	main_b.do_auth("register")
	await wait_until(func(): return main_b.screen == "create", 10.0)
	main_b._select_class("thief")
	main_b.char_name.text = "Ben" + suffix
	main_b.do_create()
	await wait_until(func(): return main_b.screen == "game" and not main_b.self_data.is_empty(), 10.0)
	await wait_until(func(): return main.players.has(main_b.self_id), 5.0)
	var b_id: int = main_b.self_id
	main.local_pos = Vector2(640, 520)
	main_b.local_pos = Vector2(660, 520)
	main.send_msg({"t": "move", "x": 640, "y": 520, "dx": 1, "dy": 0, "moving": false})
	main_b.send_msg({"t": "move", "x": 660, "y": 520, "dx": -1, "dy": 0, "moving": false})
	await create_timer(1.0).timeout
	await shot("g08-plaza")

	main.send_msg({"t": "inspect", "targetId": b_id})
	await wait_until(func(): return main.profile != null and main.panel == "profile", 5.0)
	await create_timer(0.3).timeout
	await shot("g09-profile")

	main._act_trade_request(b_id)
	await wait_until(func(): return main_b.trade_invite != null, 5.0)
	main_b._on_trade_yes()
	await wait_until(func(): return main.trade != null and main.panel == "trade", 5.0)
	main._act_t_add("small_hp")
	await create_timer(0.3).timeout
	main.trade_gold_edit.text = "5"
	main._act_t_gold()
	await create_timer(0.3).timeout
	main_b._act_t_add("small_mp")
	await create_timer(0.5).timeout
	await shot("g10-trade")
	main._act_t_lock(true)
	await create_timer(0.3).timeout
	await shot("g11-trade-ready")
	main_b._act_t_lock(true)
	await create_timer(0.6).timeout

	# chat panel
	main.open_chat()
	main.chat_input.text = "Hello from the Godot client!"
	main.send_chat()
	await create_timer(0.5).timeout
	await shot("g12-chat")

	print("shot: done")
	quit(0)
