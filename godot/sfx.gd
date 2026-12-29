class_name Sfx
extends Node
## Plays the game's music and sound effects.
## All audio is original and synthesized by tools/e2e/make-audio.py into res://assets/audio.

const SFX_NAMES := ["click", "swing", "hit", "crit", "hurt", "miss", "cast", "heal", "potion", "loot", "levelup", "death", "portal", "quest", "deny", "notify"]
const MUSIC := {
	"town": "res://assets/audio/music_town.ogg",
	"wilds": "res://assets/audio/music_wilds.ogg",
	"dungeon": "res://assets/audio/music_dungeon.ogg"
}
const POOL_SIZE := 10
const MUSIC_VOLUME_DB := -16.0
const SFX_VOLUME_DB := -5.0

var streams: Dictionary = {}
var players: Array = []
var next_player := 0
var music_player: AudioStreamPlayer
var music_id := ""
var muted := false
var last_play_ms: Dictionary = {}

func _ready() -> void:
	for n in SFX_NAMES:
		var path := "res://assets/audio/%s.wav" % n
		if ResourceLoader.exists(path):
			streams[n] = load(path)
	for i in POOL_SIZE:
		var p := AudioStreamPlayer.new()
		add_child(p)
		players.append(p)
	music_player = AudioStreamPlayer.new()
	add_child(music_player)
	music_player.volume_db = MUSIC_VOLUME_DB

func play(sfx_name: String, volume_db: float = 0.0, pitch: float = 1.0) -> void:
	if muted or not streams.has(sfx_name):
		return
	var now: int = Time.get_ticks_msec()
	if now - int(last_play_ms.get(sfx_name, -1000)) < 35:
		return
	last_play_ms[sfx_name] = now
	var p: AudioStreamPlayer = players[next_player]
	next_player = (next_player + 1) % players.size()
	p.stream = streams[sfx_name]
	p.volume_db = SFX_VOLUME_DB + volume_db
	p.pitch_scale = pitch
	p.play()

func music(map_id: String) -> void:
	var theme: String = "town" if map_id == "town" else ("wilds" if map_id == "wilds" else "dungeon")
	if theme == music_id:
		return
	music_id = theme
	if muted:
		music_player.stop()
		return
	var path: String = MUSIC.get(theme, "")
	if path == "" or not ResourceLoader.exists(path):
		return
	var stream = load(path)
	if stream is AudioStreamOggVorbis:
		stream.loop = true
	music_player.stream = stream
	music_player.play()

func stop_music() -> void:
	music_id = ""
	music_player.stop()

func set_muted(value: bool) -> void:
	muted = value
	if muted:
		music_player.stop()
		for p in players:
			p.stop()
	else:
		var id := music_id
		music_id = ""
		if id != "":
			music(id)
