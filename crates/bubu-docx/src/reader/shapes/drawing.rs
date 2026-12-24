//! Shapes as Word writes them since 2010.

use bubu_docx_model::{Dash, Drawing, Shape, ShapeKind, Stroke, TextAnchor};

use super::{free, text, Area, Context, Space};
use crate::float;
use crate::reader::props::int;
use crate::xml::Element;

/// Left and right, then top and bottom.
const INSETS: (i32, i32) = (91_440, 45_720);

pub fn read(drawing: &Element, context: &Context) -> Option<Drawing> {
    let frame = float::frame_of(drawing)?;
    let float = float::position_of(frame)?;
    let extent = frame.child("wp:extent")?;
    let size = |name| extent.attr(name)?.parse::<u32>().ok();
    let (width, height) = (size("cx")?, size("cy")?);
    let whole = Area {
        width: width.into(),
        height: height.into(),
        ..Area::default()
    };
    let content = frame.child("a:graphic")?.child("a:graphicData")?;
    let mut shapes = Vec::new();
    if let Some(shape) = content.child("wps:wsp") {
        let area = own_area(shape.child("wps:spPr")).map_or(whole, |own| Area {
            // When it is turned, the drawing has another size than the shape.
            x: (whole.width - own.width) / 2.0,
            y: (whole.height - own.height) / 2.0,
            ..own
        });
        shapes.push(read_shape(shape, area, context)?);
    } else {
        read_group(content.child("wpg:wgp")?, whole, context, &mut shapes)?;
    }
    let wrapped = frame.name == "wp:anchor" && frame.child("wp:wrapNone").is_none();
    Some(Drawing {
        width,
        height,
        float: free(float, wrapped, &shapes),
        shapes,
    })
}

fn pair(e: Option<&Element>, x: &str, y: &str) -> Option<(f64, f64)> {
    let number = |name| int(e?.attr(name)).map(f64::from);
    Some((number(x)?, number(y)?))
}

fn own_area(props: Option<&Element>) -> Option<Area> {
    let transform = props?.child("a:xfrm")?;
    let (x, y) = pair(transform.child("a:off"), "x", "y")?;
    let (width, height) = pair(transform.child("a:ext"), "cx", "cy")?;
    Some(Area {
        x,
        y,
        width,
        height,
    })
}

fn read_group(group: &Element, area: Area, context: &Context, out: &mut Vec<Shape>) -> Option<()> {
    let transform = group.child("wpg:grpSpPr").and_then(|p| p.child("a:xfrm"));
    let turned = |name| {
        !matches!(
            transform.and_then(|t| t.attr(name)),
            None | Some("0" | "false")
        )
    };
    if turned("rot") || turned("flipH") || turned("flipV") {
        return None;
    }
    let from = pair(transform.and_then(|t| t.child("a:chOff")), "x", "y");
    let size = pair(transform.and_then(|t| t.child("a:chExt")), "cx", "cy");
    let space = Space::new(
        area,
        from.unwrap_or((0.0, 0.0)),
        size.unwrap_or((area.width, area.height)),
    );
    for e in group.elements() {
        match e.name.as_str() {
            "wps:wsp" => {
                let area = space.area(own_area(e.child("wps:spPr"))?);
                out.push(read_shape(e, area, context)?);
            }
            "wpg:grpSp" => {
                let area = space.area(own_area(e.child("wpg:grpSpPr"))?);
                read_group(e, area, context, out)?;
            }
            "wpg:cNvPr" | "wpg:cNvGrpSpPr" | "wpg:grpSpPr" | "wpg:extLst" => {}
            _ => return None,
        }
    }
    (!out.is_empty()).then_some(())
}

fn read_shape(e: &Element, area: Area, context: &Context) -> Option<Shape> {
    let props = e.child("wps:spPr")?;
    let content = e.child("wps:txbx").and_then(|t| t.child("w:txbxContent"));
    let geometry = props.child("a:prstGeom").and_then(|g| g.attr("prst"));
    let kind = match geometry {
        Some("line" | "straightConnector1") => ShapeKind::Line,
        Some("rect" | "flowChartProcess") => ShapeKind::Rect,
        Some("roundRect" | "flowChartAlternateProcess") => ShapeKind::RoundRect,
        Some("ellipse" | "flowChartConnector") => ShapeKind::Ellipse,
        // Better to read the text in another frame than not at all.
        _ if content.is_some() => ShapeKind::Rect,
        _ => return None,
    };
    let transform = props.child("a:xfrm");
    let is_on = |name| matches!(transform.and_then(|t| t.attr(name)), Some("1" | "true"));
    let area = match kind {
        ShapeKind::Line => area.flipped(is_on("flipH"), is_on("flipV")),
        _ => area,
    };
    let style = e.child("wps:style");
    Some(Shape {
        rotation: int(transform.and_then(|t| t.attr("rot"))).unwrap_or(0),
        fill: read_fill(props, style, context).filter(|_| kind != ShapeKind::Line),
        stroke: read_stroke(props.child("a:ln"), style, context),
        text: content.map(|content| {
            let body = e.child("wps:bodyPr");
            let inset = |name, default| int(body.and_then(|b| b.attr(name))).unwrap_or(default);
            let (side, end) = INSETS;
            let insets = [
                inset("lIns", side),
                inset("tIns", end),
                inset("rIns", side),
                inset("bIns", end),
            ];
            let anchor = match body.and_then(|b| b.attr("anchor")) {
                Some("ctr") => TextAnchor::Center,
                Some("b") => TextAnchor::Bottom,
                _ => TextAnchor::Top,
            };
            text(content, insets, anchor, context)
        }),
        ..area.shape(kind)
    })
}

/// What a style of the theme says, as (number, color). Number 0 is nothing at all.
fn from_style(style: Option<&Element>, name: &str, context: &Context) -> Option<(usize, String)> {
    let reference = style?.child(name)?;
    let index = reference.attr("idx")?.parse().ok().filter(|i| *i > 0)?;
    Some((index, context.theme.palette.color(reference)?))
}

fn read_fill(props: &Element, style: Option<&Element>, context: &Context) -> Option<String> {
    let palette = &context.theme.palette;
    for e in props.elements() {
        match e.name.as_str() {
            "a:solidFill" => return palette.color(e),
            "a:gradFill" => return palette.color(e.child("a:gsLst")?.child("a:gs")?),
            "a:noFill" | "a:blipFill" | "a:pattFill" => return None,
            _ => {}
        }
    }
    from_style(style, "a:fillRef", context).map(|(_, color)| color)
}

fn read_stroke(
    line: Option<&Element>,
    style: Option<&Element>,
    context: &Context,
) -> Option<Stroke> {
    let palette = &context.theme.palette;
    if line.is_some_and(|l| l.child("a:noFill").is_some()) {
        return None;
    }
    let by_style = from_style(style, "a:lnRef", context);
    let own = line.and_then(|l| l.child("a:solidFill"));
    let color = own.and_then(|f| palette.color(f));
    let color = color.or_else(|| by_style.as_ref().map(|(_, color)| color.clone()))?;
    let width = line.and_then(|l| l.attr("w")?.parse().ok());
    let arrow = |name| {
        let end = line.and_then(|l| l.child(name));
        !matches!(end.and_then(|e| e.attr("type")), None | Some("none"))
    };
    let dash = line
        .and_then(|l| l.child("a:prstDash"))
        .and_then(|d| d.attr("val"));
    Some(Stroke {
        color,
        width: width.unwrap_or_else(|| palette.line(by_style.map_or(0, |(index, _)| index))),
        dash: match dash {
            None | Some("solid") => Dash::Solid,
            Some("dot" | "sysDot") => Dash::Dot,
            Some(name) if name.contains("Dot") => Dash::DashDot,
            Some(_) => Dash::Dash,
        },
        start_arrow: arrow("a:headEnd"),
        end_arrow: arrow("a:tailEnd"),
    })
}
