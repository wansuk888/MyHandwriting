from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
from pathlib import Path
from typing import Any

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString

NAME_PATTERN = re.compile(r"^[A-Za-z_][A-Za-z0-9_.]*$")


def require_number(value: Any, field: str, minimum: float | None = None) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    result = float(value)
    if minimum is not None and result < minimum:
        raise ValueError(f"{field} must be at least {minimum}")
    return result


def validate_dataset(dataset: dict[str, Any]) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if dataset.get("formatVersion") != 1:
        raise ValueError("formatVersion must be 1")
    font = dataset.get("font")
    glyphs = dataset.get("glyphs")
    if not isinstance(font, dict) or not isinstance(glyphs, list) or not glyphs:
        raise ValueError("Dataset must include font metadata and a non-empty glyphs array")
    units = int(require_number(font.get("unitsPerEm", 1000), "font.unitsPerEm", 16))
    if units > 16384:
        raise ValueError("font.unitsPerEm must not exceed 16384")
    names: set[str] = set()
    codepoints: set[int] = set()
    for index, glyph in enumerate(glyphs):
        if not isinstance(glyph, dict):
            raise ValueError(f"glyphs[{index}] must be an object")
        name = glyph.get("glyphName")
        if not isinstance(name, str) or not NAME_PATTERN.fullmatch(name):
            raise ValueError(f"glyphs[{index}].glyphName is invalid")
        if name in names or name in {".notdef", "space"}:
            raise ValueError(f"Duplicate or reserved glyph name: {name}")
        names.add(name)
        code = glyph.get("unicode")
        if code is not None:
            if isinstance(code, str) and code.upper().startswith("U+"):
                codepoint = int(code[2:], 16)
            elif isinstance(code, int) and not isinstance(code, bool):
                codepoint = code
            else:
                raise ValueError(f"glyphs[{index}].unicode must be an integer or U+XXXX string")
            if codepoint < 0 or codepoint > 0x10FFFF or 0xD800 <= codepoint <= 0xDFFF:
                raise ValueError(f"glyphs[{index}].unicode is not a Unicode scalar value")
            if codepoint in codepoints:
                raise ValueError(f"Duplicate Unicode mapping: U+{codepoint:04X}")
            codepoints.add(codepoint)
        role = glyph.get("role", "base")
        if role not in {"base", "mark", "standalone", "variant"}:
            raise ValueError(f"glyphs[{index}].role is invalid")
        payload = glyph.get("strokePayload")
        if not isinstance(payload, dict):
            raise ValueError(f"glyphs[{index}].strokePayload is required")
        require_number(payload.get("canvasWidth"), f"glyphs[{index}].strokePayload.canvasWidth", 1)
        require_number(payload.get("canvasHeight"), f"glyphs[{index}].strokePayload.canvasHeight", 1)
        strokes = payload.get("strokes")
        if not isinstance(strokes, list) or not strokes:
            raise ValueError(f"glyphs[{index}].strokePayload.strokes must be a non-empty array")
        for stroke_index, stroke in enumerate(strokes):
            if not isinstance(stroke, dict):
                raise ValueError(f"glyphs[{index}].strokePayload.strokes[{stroke_index}] must be an object")
            require_number(stroke.get("width"), "stroke.width", 0.1)
            points = stroke.get("points")
            if not isinstance(points, list) or not points:
                raise ValueError("Every stroke must contain at least one point")
            for point in points:
                if not isinstance(point, dict):
                    raise ValueError("Stroke points must be objects")
                x = require_number(point.get("x"), "point.x")
                y = require_number(point.get("y"), "point.y")
                if not 0 <= x <= 1 or not 0 <= y <= 1:
                    raise ValueError("Stroke coordinates must be normalized to 0..1")
                if "p" in point:
                    pressure = require_number(point["p"], "point.p")
                    if not 0 <= pressure <= 1:
                        raise ValueError("point.p must be within 0..1")
        require_number(glyph.get("advanceWidth", units * 0.6), "glyph.advanceWidth", 0)
        require_number(glyph.get("leftSideBearing", units * 0.05), "glyph.leftSideBearing", 0)
        require_number(glyph.get("baseline", units * 0.18), "glyph.baseline")
        require_number(glyph.get("outlineHeight", units * 0.65), "glyph.outlineHeight", 1)
        if role == "mark" and glyph.get("markClass") not in {"top", "bottom"}:
            raise ValueError("Mark glyphs require markClass 'top' or 'bottom'")
        if role == "mark":
            if not isinstance(glyph.get("markAnchor"), list) or len(glyph["markAnchor"]) != 2:
                raise ValueError("Mark glyphs require a normalized markAnchor [x, y]")
            if any(not 0 <= require_number(value, "markAnchor coordinate") <= 1 for value in glyph["markAnchor"]):
                raise ValueError("markAnchor coordinates must be within 0..1")
        if not isinstance(glyph.get("anchors", {}), dict):
            raise ValueError("Glyph anchors must be an object")
        for anchor_name, anchor in glyph.get("anchors", {}).items():
            if not isinstance(anchor, list) or len(anchor) != 2:
                raise ValueError(f"Anchor {anchor_name} must contain [x, y]")
            if any(not 0 <= require_number(value, f"anchor {anchor_name}") <= 1 for value in anchor):
                raise ValueError(f"Anchor {anchor_name} coordinates must be within 0..1")
        if "glyphWidth" in glyph:
            require_number(glyph["glyphWidth"], f"glyphs[{index}].glyphWidth", 1)
    known_names = names | {".notdef", "space"}
    features = dataset.get("features", {})
    for rule in features.get("singleSubstitutions", []):
        if rule.get("from") not in known_names or rule.get("to") not in known_names:
            raise ValueError("Single substitution references an unknown glyph name")
    for rule in features.get("contextualSubstitutions", []):
        for key in ("target", "replacement"):
            if rule.get(key) not in known_names:
                raise ValueError(f"Contextual substitution references unknown {key} glyph")
        for key in ("backtrack", "lookahead"):
            if rule.get(key) is not None and rule[key] not in known_names:
                raise ValueError(f"Contextual substitution references unknown {key} glyph")
    return font, glyphs


def transform_point(point: dict[str, Any], glyph: dict[str, Any]) -> tuple[float, float]:
    advance = float(glyph.get("advanceWidth", 600))
    lsb = float(glyph.get("leftSideBearing", 50))
    width = float(glyph.get("glyphWidth", max(1.0, advance - lsb - 50)))
    baseline = float(glyph.get("baseline", 180))
    height = float(glyph.get("outlineHeight", 650))
    x = lsb + float(point["x"]) * width
    y = baseline + (1.0 - float(point["y"])) * height
    return x, y


def polygon_area(points: list[tuple[float, float]]) -> float:
    return sum(
        points[index][0] * points[(index + 1) % len(points)][1]
        - points[(index + 1) % len(points)][0] * points[index][1]
        for index in range(len(points))
    ) / 2


def circle_contour(center: tuple[float, float], radius: float, steps: int = 12) -> list[tuple[float, float]]:
    return [
        (center[0] + radius * math.cos(2 * math.pi * index / steps),
         center[1] + radius * math.sin(2 * math.pi * index / steps))
        for index in range(steps)
    ]


def tapered_capsule(
    start: tuple[float, float],
    end: tuple[float, float],
    start_radius: float,
    end_radius: float,
    steps: int = 8,
) -> list[tuple[float, float]]:
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    length = math.hypot(dx, dy)
    if length < 1e-6:
        return circle_contour(start, max(start_radius, end_radius), steps * 2)
    angle = math.atan2(dy, dx)
    points: list[tuple[float, float]] = []
    for index in range(steps + 1):
        theta = angle - math.pi / 2 + math.pi * index / steps
        points.append((end[0] + end_radius * math.cos(theta), end[1] + end_radius * math.sin(theta)))
    for index in range(steps + 1):
        theta = angle + math.pi / 2 + math.pi * index / steps
        points.append((start[0] + start_radius * math.cos(theta), start[1] + start_radius * math.sin(theta)))
    if polygon_area(points) > 0:
        points.reverse()
    return points


def add_contour(pen: TTGlyphPen, points: list[tuple[float, float]]) -> None:
    if len(points) < 3:
        return
    pen.moveTo((round(points[0][0]), round(points[0][1])))
    for point in points[1:]:
        pen.lineTo((round(point[0]), round(point[1])))
    pen.closePath()


def build_glyph(glyph: dict[str, Any]) -> Any:
    pen = TTGlyphPen(None)
    payload = glyph["strokePayload"]
    canvas_height = float(payload["canvasHeight"])
    output_height = float(glyph.get("outlineHeight", 650))
    width_scale = output_height / canvas_height
    for stroke in payload["strokes"]:
        points = [transform_point(point, glyph) for point in stroke["points"]]
        raw_width = float(stroke["width"])
        default_radius = max(1.0, raw_width * width_scale / 2)
        if len(points) == 1:
            add_contour(pen, circle_contour(points[0], default_radius))
            continue
        source_points = stroke["points"]
        for index in range(len(points) - 1):
            p0 = source_points[index].get("p")
            p1 = source_points[index + 1].get("p")
            factor0 = max(0.12, float(p0)) if p0 is not None else 1.0
            factor1 = max(0.12, float(p1)) if p1 is not None else 1.0
            contour = tapered_capsule(
                points[index],
                points[index + 1],
                default_radius * factor0,
                default_radius * factor1,
            )
            add_contour(pen, contour)
    return pen.glyph()


def transformed_anchor(anchor: list[float], glyph: dict[str, Any]) -> tuple[int, int]:
    if len(anchor) != 2:
        raise ValueError("Anchor coordinates must contain [x, y]")
    point = transform_point({"x": anchor[0], "y": anchor[1]}, glyph)
    return round(point[0]), round(point[1])


def create_feature_text(glyphs: list[dict[str, Any]], feature_data: dict[str, Any]) -> str:
    lines = ["languagesystem DFLT dflt;", "languagesystem thai dflt;"]
    marks: dict[str, list[str]] = {"top": [], "bottom": []}
    for glyph in glyphs:
        if glyph.get("role") == "mark":
            x, y = transformed_anchor(glyph["markAnchor"], glyph)
            group = "TOP_MARKS" if glyph["markClass"] == "top" else "BOTTOM_MARKS"
            lines.append(f"markClass {glyph['glyphName']} <anchor {x} {y}> @{group};")
            marks[glyph["markClass"]].append(glyph["glyphName"])
    for side, mark_names in marks.items():
        if not mark_names:
            continue
        anchor_name = "top" if side == "top" else "bottom"
        group = "TOP_MARKS" if side == "top" else "BOTTOM_MARKS"
        bases: list[str] = []
        for glyph in glyphs:
            if glyph.get("role") != "base":
                continue
            anchor = glyph.get("anchors", {}).get(anchor_name)
            if anchor is not None:
                x, y = transformed_anchor(anchor, glyph)
                bases.append(f"pos base {glyph['glyphName']} <anchor {x} {y}> mark @{group};")
        if bases:
            lines.append("feature mark {")
            lines.extend(bases)
            lines.append("} mark;")
        mark_bases: list[str] = []
        for glyph in glyphs:
            if glyph.get("role") != "mark":
                continue
            anchor = glyph.get("anchors", {}).get(anchor_name)
            if anchor is not None:
                x, y = transformed_anchor(anchor, glyph)
                mark_bases.append(f"pos mark {glyph['glyphName']} <anchor {x} {y}> mark @{group};")
        if mark_bases:
            lines.append("feature mkmk {")
            lines.extend(mark_bases)
            lines.append("} mkmk;")
    single_by_feature: dict[str, list[tuple[str, str]]] = {}
    for rule in feature_data.get("singleSubstitutions", []):
        feature = rule.get("feature", "ss01")
        if feature not in {"salt", "ss01", "ss02", "ss03", "ss04", "ss05"}:
            raise ValueError(f"Unsupported single substitution feature: {feature}")
        single_by_feature.setdefault(feature, []).append((rule["from"], rule["to"]))
    for feature, rules in single_by_feature.items():
        lines.append(f"feature {feature} {{")
        lines.extend(f"sub {source} by {target};" for source, target in rules)
        lines.append(f"}} {feature};")
    contextual = feature_data.get("contextualSubstitutions", [])
    if contextual:
        lines.append("feature calt {")
        for rule in contextual:
            backtrack = rule.get("backtrack")
            lookahead = rule.get("lookahead")
            target = rule["target"]
            replacement = rule["replacement"]
            sequence = " ".join(part for part in [backtrack, f"{target}'", lookahead] if part)
            lines.append(f"sub {sequence} by {replacement};")
        lines.append("} calt;")
    return "\n".join(lines) + "\n"


def build_font(dataset: dict[str, Any], output_path: Path) -> dict[str, Any]:
    font_meta, glyph_specs = validate_dataset(dataset)
    units = int(font_meta.get("unitsPerEm", 1000))
    ascender = int(font_meta.get("ascender", 850))
    descender = int(font_meta.get("descender", -250))
    glyph_order = [".notdef", "space"] + [glyph["glyphName"] for glyph in glyph_specs]
    glyph_order = list(dict.fromkeys(glyph_order))
    if len(glyph_order) != len(glyph_specs) + 2:
        raise ValueError("Glyph names must be unique")
    notdef_pen = TTGlyphPen(None)
    add_contour(notdef_pen, [(40, 0), (40, 700), (560, 700), (560, 0)])
    glyphs: dict[str, Any] = {".notdef": notdef_pen.glyph(), "space": TTGlyphPen(None).glyph()}
    metrics: dict[str, tuple[int, int]] = {
        ".notdef": (units * 3 // 5, 40),
        "space": (units // 3, 0),
    }
    cmap: dict[int, str] = {0x20: "space"}
    for spec in glyph_specs:
        name = spec["glyphName"]
        glyphs[name] = build_glyph(spec)
        advance = 0 if spec.get("role") == "mark" else round(float(spec.get("advanceWidth", units * 0.6)))
        lsb = 0 if spec.get("role") == "mark" else round(float(spec.get("leftSideBearing", units * 0.05)))
        metrics[name] = (advance, lsb)
        code = spec.get("unicode")
        if code is not None:
            codepoint = int(code[2:], 16) if isinstance(code, str) else int(code)
            cmap[codepoint] = name
    builder = FontBuilder(units, isTTF=True)
    builder.setupGlyphOrder(glyph_order)
    builder.setupCharacterMap(cmap)
    builder.setupGlyf(glyphs)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=ascender, descent=descender)
    family = str(font_meta.get("familyName", "MyHandwriting Font Spike"))
    style = str(font_meta.get("styleName", "Regular"))
    builder.setupNameTable({
        "familyName": family,
        "styleName": style,
        "uniqueFontIdentifier": f"{family}-{style}-Spike",
        "fullName": f"{family} {style}",
        "psName": re.sub(r"[^A-Za-z0-9-]", "", f"{family}-{style}"),
        "version": "Version 0.1",
    })
    builder.setupOS2(
        sTypoAscender=ascender,
        sTypoDescender=descender,
        usWinAscent=max(ascender, 0),
        usWinDescent=max(-descender, 0),
        sxHeight=500,
        sCapHeight=700,
    )
    builder.setupPost()
    builder.setupMaxp()
    font = builder.font
    features = create_feature_text(glyph_specs, dataset.get("features", {}))
    if len(features.strip().splitlines()) > 2:
        addOpenTypeFeaturesFromString(font, features)
    fixed_mac_timestamp = 3850070400
    font["head"].created = fixed_mac_timestamp
    font["head"].modified = fixed_mac_timestamp
    output_path.parent.mkdir(parents=True, exist_ok=True)
    font.save(output_path)
    reopened = TTFont(output_path)
    glyph_count = len(reopened.getGlyphOrder())
    outline_contour_count = sum(
        len(getattr(reopened["glyf"][name], "endPtsOfContours", []))
        for name in reopened.getGlyphOrder()
    )
    glyphs_with_contours = sum(
        bool(getattr(reopened["glyf"][name], "endPtsOfContours", []))
        for name in reopened.getGlyphOrder()
    )
    gsub_tags = [record.FeatureTag for record in reopened["GSUB"].table.FeatureList.FeatureRecord] if "GSUB" in reopened else []
    gpos_tags = [record.FeatureTag for record in reopened["GPOS"].table.FeatureList.FeatureRecord] if "GPOS" in reopened else []
    return {
        "output": str(output_path),
        "bytes": output_path.stat().st_size,
        "glyphCount": glyph_count,
        "mappedCodepoints": len(cmap),
        "glyphsWithContours": glyphs_with_contours,
        "outlineContourCount": outline_contour_count,
        "gsubFeatures": sorted(set(gsub_tags)),
        "gposFeatures": sorted(set(gpos_tags)),
        "fontToolsVersion": __import__("fontTools").version,
        "sha256": hashlib.sha256(output_path.read_bytes()).hexdigest(),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    result = build_font(dataset, args.output)
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
