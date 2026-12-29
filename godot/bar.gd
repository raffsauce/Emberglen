class_name StatBar
extends Control
## Small colored bar with a centered value text.

var value := 1.0
var max_value := 1.0
var color := Color("#e85555")
var text := ""
var font_size := 11

func _init(c: Color, fs: int = 11) -> void:
	color = c
	font_size = fs
	mouse_filter = Control.MOUSE_FILTER_IGNORE

func set_values(v: float, m: float, t: String = "") -> void:
	value = v
	max_value = maxf(1.0, m)
	text = t
	queue_redraw()

func _draw() -> void:
	var w: float = size.x
	var h: float = size.y
	if w <= 0.0 or h <= 0.0:
		return
	draw_rect(Rect2(0, 0, w, h), Color(0, 0, 0, 0.55))
	var pct: float = clampf(value / maxf(1.0, max_value), 0.0, 1.0)
	if pct > 0.0:
		draw_rect(Rect2(1, 1, maxf(0.0, (w - 2) * pct), h - 2), color)
	draw_rect(Rect2(0, 0, w, h), Color(1, 1, 1, 0.12), false, 1.0)
	if text != "":
		var font: Font = ThemeDB.fallback_font
		var ts: Vector2 = font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size)
		draw_string_outline(font, Vector2((w - ts.x) * 0.5, h * 0.5 + ts.y * 0.32), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, 4, Color(0, 0, 0, 0.9))
		draw_string(font, Vector2((w - ts.x) * 0.5, h * 0.5 + ts.y * 0.32), text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, Color(1, 1, 1))
