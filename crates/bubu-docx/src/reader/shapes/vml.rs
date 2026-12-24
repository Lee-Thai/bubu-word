//! Shapes of older versions of Word, and of files that were .doc before.

use std::collections::HashMap;

use bubu_docx_model::{
    Dash, Drawing, Float, FloatAlign, Position, Reference, Shape, ShapeKind, Stroke, TextAnchor,
};

use super::color::named;
use super::{free, text, Area, Context, Space};
use crate::reader::props::hex_color;
use crate::xml::Element;

const EMU_PER_POINT: f64 = 12_700.0;

/// Word counts shapes behind the text from here, and the others from 0.
const BEHIND: i64 = 503_316_480;

type Style<'a> = HashMap<&'a str, &'a str>;

pub fn read(pict: &Element, context: &Context) -> Option<Drawing> {
    let mut content = pict.elements().filter(|e| e.name != "v:shapetype");
    let (Some(e), None) = (content.next(), content.next()) else {
        return None;
    };
    let style = style_of(e);
    let area = match e.name.as_str() {
        "v:line" => line_area(e, true)?,
        _ => Area {
            x: length(style.get("margin-left").or(style.get("left"))).unwrap_or(0.0),
            y: length(style.get("margin-top").or(style.get("top"))).unwrap_or(0.0),
            width: length(style.get("width"))?,
            height: length(style.get("height"))?,
        },
    };
    let own = Area {
        x: if area.width < 0.0 { -area.width } else { 0.0 },
        y: if area.height < 0.0 { -area.height } else { 0.0 },
        ..area
    };
    let mut shapes = Vec::new();
    if e.name == "v:group" {
        read_group(e, own, context, &mut shapes)?;
    } else {
        shapes.push(read_shape(e, own, context)?);
    }
    let wrap = e.child("w10:wrap");
    let wrapped = !matches!(wrap.and_then(|w| w.attr("type")), None | Some("none"));
    let float = match style.get("position") {
        Some(&"absolute") => Some(place(&style, wrap, area)?),
        _ => None,
    };
    Some(Drawing {
        width: area.width.abs().round() as u32,
        height: area.height.abs().round() as u32,
        float: free(float, wrapped, &shapes),
        shapes,
    })
}

fn style_of(e: &Element) -> Style<'_> {
    let rules = e.attr("style").unwrap_or("").split(';');
    rules
        .filter_map(|rule| rule.split_once(':'))
        .map(|(name, value)| (name.trim(), value.trim()))
        .collect()
}

/// A length in EMU. Without a unit, it is in pixels.
fn length(value: Option<impl AsRef<str>>) -> Option<f64> {
    let value = value?;
    let value = value.as_ref().trim();
    let digits = value.trim_end_matches(|c: char| c.is_ascii_alphabetic());
    let number: f64 = digits.trim().parse().ok().filter(|n: &f64| n.is_finite())?;
    let unit = match value[digits.len()..].trim() {
        "pt" => EMU_PER_POINT,
        "in" => 914_400.0,
        "cm" => 360_000.0,
        "mm" => 36_000.0,
        "pc" => 12.0 * EMU_PER_POINT,
        "emu" => 1.0,
        "px" | "" => 9_525.0,
        _ => return None,
    };
    Some(number * unit)
}

fn points<'a>(e: &'a Element, name: &str) -> Option<(&'a str, &'a str)> {
    e.attr(name)?.split_once(',')
}

/// From the start of a line to its end. Inside a group, the numbers have no unit.
fn line_area(e: &Element, outside: bool) -> Option<Area> {
    let number = |value: &str| match outside {
        true => length(Some(value)),
        false => value.trim().parse().ok(),
    };
    let (from, to) = (points(e, "from")?, points(e, "to")?);
    let (x, y) = (number(from.0)?, number(from.1)?);
    Some(Area {
        x,
        y,
        width: number(to.0)? - x,
        height: number(to.1)? - y,
    })
}

fn read_group(group: &Element, area: Area, context: &Context, out: &mut Vec<Shape>) -> Option<()> {
    let style = style_of(group);
    if style.contains_key("rotation") || style.contains_key("flip") {
        return None;
    }
    let numbers = |name, default: f64| match points(group, name) {
        Some((x, y)) => Some((x.trim().parse().ok()?, y.trim().parse().ok()?)),
        None => Some((default, default)),
    };
    let space = Space::new(
        area,
        numbers("coordorigin", 0.0)?,
        numbers("coordsize", 1000.0)?,
    );
    for e in group.elements() {
        if matches!(
            e.name.as_str(),
            "v:shapetype" | "o:lock" | "w10:wrap" | "w10:anchorlock"
        ) {
            continue;
        }
        let inner = match e.name.as_str() {
            "v:line" => line_area(e, false)?,
            _ => {
                let style = style_of(e);
                let number = |name| style.get(name).map_or(Some(0.0), |v| v.parse().ok());
                Area {
                    x: number("left")?,
                    y: number("top")?,
                    width: number("width")?,
                    height: number("height")?,
                }
            }
        };
        match e.name.as_str() {
            "v:group" => read_group(e, space.area(inner), context, out)?,
            _ => out.push(read_shape(e, space.area(inner), context)?),
        }
    }
    (!out.is_empty()).then_some(())
}

fn read_shape(e: &Element, area: Area, context: &Context) -> Option<Shape> {
    if e.child("v:imagedata").is_some() || e.child("v:textpath").is_some() {
        return None;
    }
    let style = style_of(e);
    let textbox = e.child("v:textbox");
    let content = textbox.and_then(|t| t.child("w:txbxContent"));
    let number = e.attr("type").and_then(|t| t.rsplit_once("_t"));
    let kind = match (e.name.as_str(), number.map(|(_, n)| n)) {
        ("v:line", _) | ("v:shape", Some("20" | "32")) => ShapeKind::Line,
        ("v:rect", _) | ("v:shape", Some("1" | "202")) => ShapeKind::Rect,
        ("v:roundrect", _) | ("v:shape", Some("2")) => ShapeKind::RoundRect,
        ("v:oval", _) | ("v:shape", Some("3")) => ShapeKind::Ellipse,
        ("v:shape", _) if content.is_some() => ShapeKind::Rect,
        _ => return None,
    };
    let area = match (kind, style.get("flip")) {
        (ShapeKind::Line, Some(flip)) => area.flipped(flip.contains('x'), flip.contains('y')),
        _ => area,
    };
    let degrees = style
        .get("rotation")
        .map_or(0.0, |r| match r.strip_suffix("fd") {
            Some(parts) => parts.parse().map_or(0.0, |n: f64| n / 65_536.0),
            None => r.parse().unwrap_or(0.0),
        });
    let anchor = match style.get("v-text-anchor") {
        Some(&"middle") => TextAnchor::Center,
        Some(&"bottom") => TextAnchor::Bottom,
        _ => TextAnchor::Top,
    };
    let is_filled = kind != ShapeKind::Line && is_on(e.attr("filled")) && part_on(e, "v:fill");
    Some(Shape {
        rotation: (degrees * 60_000.0).round() as i32,
        fill: is_filled.then(|| color(e.attr("fillcolor"), "FFFFFF")),
        stroke: read_stroke(e),
        text: content.map(|c| text(c, insets(textbox), anchor, context)),
        ..area.shape(kind)
    })
}

/// On unless it is switched off.
fn is_on(value: Option<&str>) -> bool {
    !matches!(value, Some("f" | "false" | "0"))
}

fn part_on(e: &Element, name: &str) -> bool {
    e.child(name).is_none_or(|part| is_on(part.attr("on")))
}

fn insets(textbox: Option<&Element>) -> [i32; 4] {
    let mut insets = [91_440, 45_720, 91_440, 45_720];
    let values = textbox.and_then(|t| t.attr("inset")).unwrap_or("");
    for (inset, value) in insets.iter_mut().zip(values.split(',')) {
        if let Some(own) = length(Some(value)) {
            *inset = own.round() as i32;
        }
    }
    insets
}

/// Word adds the number of a theme color, as in `#4472c4 [3204]`.
fn color(value: Option<&str>, default: &str) -> String {
    let value = value
        .and_then(|v| v.split_whitespace().next())
        .unwrap_or("");
    let own = match value.strip_prefix('#') {
        Some(short) if short.len() == 3 && short.is_ascii() => hex_color(Some(
            &short.chars().flat_map(|c| [c, c]).collect::<String>(),
        )),
        Some(hex) => hex_color(Some(hex)),
        None => named(value).map(str::to_string),
    };
    own.unwrap_or_else(|| default.to_string())
}

fn read_stroke(e: &Element) -> Option<Stroke> {
    if !is_on(e.attr("stroked")) || !part_on(e, "v:stroke") {
        return None;
    }
    let details = e.child("v:stroke");
    let detail = |name| details.and_then(|d| d.attr(name));
    let weight = e.attr("strokeweight").or(detail("weight"));
    let weight = match weight {
        Some(plain) if plain.parse::<f64>().is_ok() => length(Some(format!("{plain}pt"))),
        other => length(other),
    };
    let arrow = |name| !matches!(detail(name), None | Some("none"));
    Some(Stroke {
        color: color(e.attr("strokecolor").or(detail("color")), "000000"),
        width: weight.unwrap_or(9_525.0).max(0.0).round() as u32,
        dash: match detail("dashstyle").map(str::to_ascii_lowercase).as_deref() {
            None | Some("solid") => Dash::Solid,
            Some("dot" | "1 1" | "shortdot") => Dash::Dot,
            Some(name) if name.contains("dot") => Dash::DashDot,
            Some(_) => Dash::Dash,
        },
        start_arrow: arrow("startarrow"),
        end_arrow: arrow("endarrow"),
    })
}

/// Where a shape is that does not stand in the text.
fn place(style: &Style, wrap: Option<&Element>, area: Area) -> Option<Float> {
    let order: i64 = style
        .get("z-index")
        .and_then(|z| z.parse().ok())
        .unwrap_or(0);
    let anchor = |name| wrap.and_then(|w| w.attr(name));
    let across = *style
        .get("mso-position-horizontal-relative")
        .or(anchor("anchorx").as_ref())
        .unwrap_or(&"text");
    let down = *style
        .get("mso-position-vertical-relative")
        .or(anchor("anchory").as_ref())
        .unwrap_or(&"text");
    let align = |name| match style.get(name) {
        None | Some(&"absolute") => Some(None),
        Some(value) => FloatAlign::from_name(value).map(Some),
    };
    let start = |from: f64, size: f64| from.min(from + size).round() as i32;
    Some(Float {
        behind: order < 0,
        order: if order < 0 { order + BEHIND } else { order }.clamp(0, u32::MAX.into()) as u32,
        x: Position {
            from: match across {
                "text" => Reference::Column,
                "char" => Reference::Character,
                name => from_area(name)?,
            },
            offset: start(area.x, area.width),
            align: align("mso-position-horizontal")?,
        },
        y: Position {
            from: match down {
                "text" => Reference::Paragraph,
                name => from_area(name)?,
            },
            offset: start(area.y, area.height),
            align: align("mso-position-vertical")?,
        },
    })
}

fn from_area(name: &str) -> Option<Reference> {
    Some(match name {
        "left-margin-area" => Reference::LeftMargin,
        "right-margin-area" => Reference::RightMargin,
        "top-margin-area" => Reference::TopMargin,
        "bottom-margin-area" => Reference::BottomMargin,
        "inner-margin-area" => Reference::InsideMargin,
        "outer-margin-area" => Reference::OutsideMargin,
        "page" | "margin" | "line" => Reference::from_name(name)?,
        _ => return None,
    })
}
