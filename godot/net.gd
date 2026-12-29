class_name GameNet
extends Node
## WebSocket connection to the Emberglen server. Sends and receives JSON text messages.

signal msg(type: String, data: Dictionary)
signal opened
signal closed

var ws := WebSocketPeer.new()
var connected := false
var connecting := false
var had_error := false
var queue: Array = []

func connect_to(url: String) -> void:
	close_peer()
	ws = WebSocketPeer.new()
	ws.inbound_buffer_size = 1 << 20
	ws.outbound_buffer_size = 1 << 20
	var err: int = ws.connect_to_url(url)
	if err != OK:
		connected = false
		connecting = false
		had_error = true
		call_deferred("emit_signal", "closed")
		return
	connecting = true
	had_error = false

func close_peer() -> void:
	if ws != null:
		ws.close()
	ws = WebSocketPeer.new()
	connected = false
	connecting = false
	queue.clear()

func close() -> void:
	close_peer()

func send(obj: Dictionary) -> void:
	if connected and ws.get_ready_state() == WebSocketPeer.STATE_OPEN:
		ws.send_text(JSON.stringify(obj))
	elif connecting:
		queue.append(obj)

func _process(_dt: float) -> void:
	if ws == null:
		return
	ws.poll()
	var st: int = ws.get_ready_state()
	if st == WebSocketPeer.STATE_OPEN:
		if not connected:
			connected = true
			connecting = false
			for m in queue:
				ws.send_text(JSON.stringify(m))
			queue.clear()
			opened.emit()
		while ws.get_available_packet_count() > 0:
			var raw: String = ws.get_packet().get_string_from_utf8()
			var parsed = JSON.parse_string(raw)
			if typeof(parsed) == TYPE_DICTIONARY and parsed.has("t"):
				msg.emit(str(parsed["t"]), parsed)
	elif st == WebSocketPeer.STATE_CLOSED:
		if connected:
			connected = false
			closed.emit()
		elif connecting:
			connecting = false
			closed.emit()
