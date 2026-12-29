class_name TouchStick
extends Control
## Virtual joystick. Drag the thumb inside this zone to walk.

signal moved(dx: float, dy: float)
signal released

const DEADZONE := 0.22

var touch_idx := -1
var center := Vector2.ZERO
var knob := Vector2.ZERO
var radius := 74.0
var max_pull := 62.0

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP

func _gui_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		var t: InputEventScreenTouch = event
		if t.pressed and touch_idx == -1:
			touch_idx = t.index
			center = t.position
			knob = Vector2.ZERO
			queue_redraw()
			accept_event()
		elif not t.pressed and t.index == touch_idx:
			_end()
			accept_event()
	elif event is InputEventScreenDrag:
		var d: InputEventScreenDrag = event
		if d.index == touch_idx:
			_update(d.position)
			accept_event()
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed and touch_idx == -1 and not OS.has_feature("mobile"):
			touch_idx = -2
			center = event.position
			knob = Vector2.ZERO
			queue_redraw()
			accept_event()
		elif not event.pressed and touch_idx == -2:
			_end()
			accept_event()
	elif event is InputEventMouseMotion and touch_idx == -2:
		_update(event.position)

func _update(pos: Vector2) -> void:
	var v: Vector2 = pos - center
	if v.length() > max_pull:
		v = v.normalized() * max_pull
	knob = v
	queue_redraw()
	var n: Vector2 = v / max_pull
	var m: float = n.length()
	if m < DEADZONE:
		moved.emit(0.0, 0.0)
	else:
		moved.emit(n.x / m, n.y / m)

func _end() -> void:
	touch_idx = -1
	knob = Vector2.ZERO
	queue_redraw()
	moved.emit(0.0, 0.0)
	released.emit()

func cancel() -> void:
	if touch_idx != -1:
		_end()

func _draw() -> void:
	var c: Vector2 = size * Vector2(0.5, 0.72)
	draw_circle(c, radius, Color(0.12, 0.16, 0.24, 0.45))
	draw_arc(c, radius, 0.0, TAU, 48, Color(1, 1, 1, 0.28), 2.0, true)
	draw_arc(c, radius * 0.55, 0.0, TAU, 40, Color(1, 1, 1, 0.12), 1.5, true)
	var kc: Vector2 = (center + knob) if touch_idx != -1 else c
	if touch_idx != -1:
		draw_circle(center, radius, Color(1, 1, 1, 0.06))
		draw_arc(center, radius, 0.0, TAU, 48, Color(1, 1, 1, 0.35), 2.0, true)
	draw_circle(kc, 26.0, Color(0.86, 0.9, 0.96, 0.92))
	draw_arc(kc, 26.0, 0.0, TAU, 32, Color(0.25, 0.3, 0.42, 0.9), 2.0, true)
