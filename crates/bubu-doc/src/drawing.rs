//! Writes pictures and shapes.

use crate::art::Shape;
use crate::bytes::Bytes;

const EMU: i64 = 635;
const DRAWING: &str = "http://schemas.openxmlformats.org/drawingml/2006";
/// Word counts the order of drawings from here on.
const ORDER: u32 = 251_658_240;

/// Shapes behind the text have negative numbers. This far below, they keep their order.
const BEHIND: i64 = 503_316_480;
pub const PICTURE_FRAME: u16 = 75;
const LINES: [u16; 2] = [20, 32];

/// Where a shape stands, from the list next to the text.
pub struct Place {
    /// Left, top, right and bottom, in twips.
    sides: [i32; 4],
    flags: u16,
}

impl Place {
    pub fn read(record: &[u8]) -> Option<(u32, Place)> {
        let side = |i: usize| record.i32(4 + i * 4);
        let place = Place {
            sides: [side(0)?, side(1)?, side(2)?, side(3)?],
            flags: record.u16(20)?,
        };
        Some((record.u32(0)?, place))
    }

    /// The place of the shape before it was turned.
    fn upright(&self, shape: &Shape) -> Place {
        Place {
            sides: shape.upright(self.sides),
            flags: self.flags,
        }
    }

    fn size(&self) -> (i64, i64) {
        let [left, top, right, bottom] = self.sides.map(i64::from);
        ((right - left).max(1), (bottom - top).max(1))
    }

    fn is_behind(&self, shape: &Shape) -> bool {
        self.flags & 0x4000 != 0 || shape.switch(0x3BF, 5) == Some(true)
    }

    fn across(&self, shape: &Shape) -> Axis {
        let align = ["left", "center", "right", "inside", "outside"];
        let own = ["margin", "page", "column", "character"];
        Axis::new(
            shape,
            (0x38F, align),
            (0x390, own),
            ["margin", "page", "column"][usize::from(self.flags >> 1 & 3).min(2)],
            self.sides[0],
        )
    }

    fn down(&self, shape: &Shape) -> Axis {
        let align = ["top", "center", "bottom", "inside", "outside"];
        let own = ["margin", "page", "paragraph", "line"];
        Axis::new(
            shape,
            (0x391, align),
            (0x392, own),
            ["margin", "page", "paragraph"][usize::from(self.flags >> 3 & 3).min(2)],
            self.sides[1],
        )
    }
}

struct Axis {
    from: &'static str,
    align: Option<&'static str>,
    offset: i32,
}

impl Axis {
    fn new(
        shape: &Shape,
        align: (u16, [&'static str; 5]),
        own: (u16, [&'static str; 4]),
        from: &'static str,
        offset: i32,
    ) -> Axis {
        let value = shape.option(align.0).unwrap_or(0) as usize;
        let align = value.checked_sub(1).and_then(|i| align.1.get(i)).copied();
        let own = shape
            .option(own.0)
            .and_then(|v| own.1.get(v as usize))
            .copied();
        Axis {
            from: own.unwrap_or(from),
            align,
            offset,
        }
    }

    fn drawing(&self, name: &str) -> String {
        let value = match self.align {
            Some(align) => format!("<wp:align>{align}</wp:align>"),
            None => {
                let offset = i64::from(self.offset) * EMU;
                format!("<wp:posOffset>{offset}</wp:posOffset>")
            }
        };
        format!(
            r#"<wp:{name} relativeFrom="{}">{value}</wp:{name}>"#,
            self.from
        )
    }

    fn style(&self, name: &str) -> String {
        let from = match self.from {
            "column" | "paragraph" => "text",
            "character" => "char",
            other => other,
        };
        let align = match self.align {
            Some(align) => format!("mso-position-{name}:{align};"),
            None => String::new(),
        };
        format!("{align}mso-position-{name}-relative:{from};")
    }
}

/// A run with a picture, in the text unless it has a place of its own. `size` is in EMU and
/// for those in the text.
pub fn picture(
    link: &str,
    number: u32,
    size: (i64, i64),
    shape: &Shape,
    place: Option<&Place>,
) -> String {
    let place = place.map(|place| place.upright(shape));
    let (width, height) = match &place {
        Some(place) => {
            let (width, height) = place.size();
            (width * EMU, height * EMU)
        }
        None => (size.0.max(1), size.1.max(1)),
    };
    let part = |id: u16| {
        let fraction = f64::from(shape.option(id).unwrap_or(0) as i32) / 65536.0;
        (fraction * 100_000.0).round() as i64
    };
    let crop: String = [("l", 0x102), ("t", 0x100), ("r", 0x103), ("b", 0x101)]
        .iter()
        .map(|(name, id)| (name, part(*id)))
        .filter(|(_, value)| *value != 0)
        .map(|(name, value)| format!(r#" {name}="{value}""#))
        .collect();
    let mut turn = String::new();
    let degrees = (shape.turn() * 60_000.0) as i64;
    if degrees != 0 {
        turn.push_str(&format!(r#" rot="{}""#, degrees.rem_euclid(21_600_000)));
    }
    if shape.is_flipped_across() {
        turn.push_str(r#" flipH="1""#);
    }
    if shape.is_flipped_down() {
        turn.push_str(r#" flipV="1""#);
    }
    let graphic = format!(
        r#"<wp:docPr id="{number}" name="Picture {number}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="{DRAWING}/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="{number}" name="Picture {number}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{link}"/><a:srcRect{crop}/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm{turn}><a:off x="0" y="0"/><a:ext cx="{width}" cy="{height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>"#
    );
    let extent = format!(
        r#"<wp:extent cx="{width}" cy="{height}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>"#
    );
    let Some(place) = place else {
        return format!(
            r#"<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">{extent}{graphic}</wp:inline></w:drawing>"#
        );
    };
    let distance = |id: u16, default: u32| shape.option(id).unwrap_or(default);
    let side = match place.flags >> 9 & 15 {
        1 => "left",
        2 => "right",
        3 => "largest",
        _ => "bothSides",
    };
    let wrap = match place.flags >> 5 & 15 {
        1 => "<wp:wrapTopAndBottom/>".to_string(),
        3 => "<wp:wrapNone/>".to_string(),
        _ => format!(r#"<wp:wrapSquare wrapText="{side}"/>"#),
    };
    format!(
        r#"<w:drawing><wp:anchor distT="{top}" distB="{bottom}" distL="{left}" distR="{right}" simplePos="0" relativeHeight="{order}" behindDoc="{behind}" locked="{locked}" layoutInCell="{in_cell}" allowOverlap="{overlap}"><wp:simplePos x="0" y="0"/>{across}{down}{extent}{wrap}{graphic}</wp:anchor></w:drawing>"#,
        left = distance(0x384, 114_300),
        top = distance(0x385, 0),
        right = distance(0x386, 114_300),
        bottom = distance(0x387, 0),
        order = ORDER + shape.order * 1024,
        behind = u8::from(place.is_behind(shape)),
        locked = place.flags >> 15,
        in_cell = u8::from(shape.switch(0x3BF, 15) != Some(false)),
        overlap = u8::from(shape.switch(0x3BF, 9) != Some(false)),
        across = place.across(shape).drawing("positionH"),
        down = place.down(shape).drawing("positionV"),
    )
}

/// Whether [`shape`] can show it: simple forms, and all that have text or parts.
pub fn is_known(shape: &Shape) -> bool {
    matches!(shape.kind, 1 | 2 | 3 | 20 | 32 | 202)
        || shape.text().is_some()
        || !shape.children.is_empty()
}

fn points(twips: i64) -> String {
    format!("{}pt", twips as f64 / 20.0)
}

/// A run with a shape. `text` gives the content of its box, and `link` the id of the
/// picture it shows.
pub fn shape(
    shape: &Shape,
    place: &Place,
    text: &mut dyn FnMut(u32) -> String,
    link: &mut dyn FnMut(u32) -> Option<String>,
) -> String {
    let place = place.upright(shape);
    let (width, height) = place.size();
    let order = i64::from(ORDER + shape.order * 1024);
    let order = if place.is_behind(shape) {
        order - BEHIND
    } else {
        order
    };
    let wrap = match place.flags >> 5 & 15 {
        1 => r#"<w10:wrap type="topAndBottom"/>"#,
        3 => "",
        _ => r#"<w10:wrap type="square"/>"#,
    };
    let style = format!(
        "position:absolute;z-index:{order};{}{}",
        place.across(shape).style("horizontal"),
        place.down(shape).style("vertical"),
    );
    let [left, top, right, bottom] = place.sides.map(i64::from);
    let frame = Frame {
        style,
        size: (points(width), points(height)),
        start: ("margin-left", points(left), "margin-top", points(top)),
        corners: [left, top, right, bottom].map(points),
    };
    let content = write(shape, &frame, wrap, text, link);
    format!("<w:pict>{content}</w:pict>")
}

struct Frame {
    style: String,
    size: (String, String),
    start: (&'static str, String, &'static str, String),
    corners: [String; 4],
}

fn write(
    shape: &Shape,
    frame: &Frame,
    wrap: &str,
    text: &mut dyn FnMut(u32) -> String,
    link: &mut dyn FnMut(u32) -> Option<String>,
) -> String {
    const NS: &str = r#"xmlns:w10="urn:schemas-microsoft-com:office:word""#;
    let id = format!(r#"id="_x0000_s{}" {NS}"#, shape.id);
    let [left, top, right, bottom] = &frame.corners;
    let look = look(shape);
    if LINES.contains(&shape.kind) {
        let (from, to) = match shape.is_flipped_across() != shape.is_flipped_down() {
            true => ((left, bottom), (right, top)),
            false => ((left, top), (right, bottom)),
        };
        let arrow = |id: u16, name: &str| match shape.option(id) {
            Some(1..) => format!(r#" {name}="block""#),
            _ => String::new(),
        };
        return format!(
            r#"<v:line {id} style="{}" from="{},{}" to="{},{}"{look}><v:stroke{}{}/>{wrap}</v:line>"#,
            frame.style,
            from.0,
            from.1,
            to.0,
            to.1,
            arrow(0x1D0, "startarrow"),
            arrow(0x1D1, "endarrow"),
        );
    }
    let (x, left, y, top) = &frame.start;
    let mut style = format!(
        "{}{x}:{left};{y}:{top};width:{};height:{};",
        frame.style, frame.size.0, frame.size.1
    );
    let degrees = shape.turn();
    if degrees != 0.0 {
        style.push_str(&format!("rotation:{degrees};"));
    }
    if !shape.children.is_empty() {
        let [left, top, right, bottom] = shape.own_frame.map(i64::from);
        let children: String = shape
            .children
            .iter()
            .map(|child| {
                let [left, top, right, bottom] = child.upright(child.frame).map(i64::from);
                let frame = Frame {
                    style: "position:absolute;".into(),
                    size: ((right - left).to_string(), (bottom - top).to_string()),
                    start: ("left", left.to_string(), "top", top.to_string()),
                    corners: [left, top, right, bottom].map(|v| v.to_string()),
                };
                write(child, &frame, "", text, link)
            })
            .collect();
        return format!(
            r#"<v:group {id} style="{style}" coordorigin="{left},{top}" coordsize="{},{}">{children}{wrap}</v:group>"#,
            right - left,
            bottom - top
        );
    }
    let image = shape.picture().and_then(&mut *link);
    let image = image.map(|id| format!(r#"<v:imagedata r:id="{id}" o:title=""/>"#));
    let look = if shape.kind == PICTURE_FRAME {
        r#" stroked="f""#.to_string()
    } else {
        look
    };
    let name = match shape.kind {
        2 => "v:roundrect",
        3 => "v:oval",
        _ => "v:rect",
    };
    let content = match shape.text() {
        Some(number) => format!(
            "<v:textbox{}><w:txbxContent>{}</w:txbxContent></v:textbox>",
            insets(shape),
            text(number)
        ),
        None => String::new(),
    };
    format!(
        r#"<{name} {id} style="{style}"{look}>{}{content}{wrap}</{name}>"#,
        image.unwrap_or_default()
    )
}

/// Space between the border of a box and its text.
fn insets(shape: &Shape) -> String {
    let ids = [0x81, 0x82, 0x83, 0x84];
    if ids.iter().all(|id| shape.option(*id).is_none()) {
        return String::new();
    }
    let defaults = [91_440, 45_720, 91_440, 45_720];
    let sides: Vec<String> = ids
        .iter()
        .zip(defaults)
        .map(|(id, default)| {
            let emu = shape.option(*id).unwrap_or(default);
            format!("{}pt", f64::from(emu) / 12_700.0)
        })
        .collect();
    format!(r#" inset="{}""#, sides.join(","))
}

/// Attributes for the line and the background.
fn look(shape: &Shape) -> String {
    let color = |id: u16, default: u32| {
        let value = shape.option(id).unwrap_or(default);
        // Values with a mark refer to the colors of the system.
        let value = if value >> 24 == 0 { value } else { default };
        let [red, green, blue, _] = value.to_le_bytes();
        format!("#{red:02x}{green:02x}{blue:02x}")
    };
    let mut out = String::new();
    match shape.switch(0x1BF, 4) {
        Some(false) => out.push_str(r#" filled="f""#),
        _ => out.push_str(&format!(r#" fillcolor="{}""#, color(0x181, 0xFF_FFFF))),
    }
    match shape.switch(0x1FF, 3) {
        Some(false) => out.push_str(r#" stroked="f""#),
        _ => {
            let width = f64::from(shape.option(0x1CB).unwrap_or(9525)) / 12_700.0;
            out.push_str(&format!(
                r#" strokecolor="{}" strokeweight="{width}pt""#,
                color(0x1C0, 0)
            ));
        }
    }
    out
}
