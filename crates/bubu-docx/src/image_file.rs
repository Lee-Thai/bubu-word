//! Looks at picture files without decoding them.

const EMU_PER_INCH: f64 = 914_400.0;
const DEFAULT_DPI: f64 = 96.0;

/// Formats that Word and both webviews can show.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImageFormat {
    Png,
    Jpeg,
    Gif,
    Bmp,
}

impl ImageFormat {
    pub fn detect(data: &[u8]) -> Option<Self> {
        match data {
            [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A, ..] => Some(ImageFormat::Png),
            [0xFF, 0xD8, 0xFF, ..] => Some(ImageFormat::Jpeg),
            [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => Some(ImageFormat::Gif),
            [b'B', b'M', ..] => Some(ImageFormat::Bmp),
            _ => None,
        }
    }

    pub fn mime(self) -> &'static str {
        match self {
            ImageFormat::Png => "image/png",
            ImageFormat::Jpeg => "image/jpeg",
            ImageFormat::Gif => "image/gif",
            ImageFormat::Bmp => "image/bmp",
        }
    }

    pub fn extension(self) -> &'static str {
        match self {
            ImageFormat::Png => "png",
            ImageFormat::Jpeg => "jpeg",
            ImageFormat::Gif => "gif",
            ImageFormat::Bmp => "bmp",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ImageInfo {
    pub format: ImageFormat,
    /// Natural size in EMU, from the pixels and the resolution in the file.
    pub width: u32,
    pub height: u32,
    /// A photo stored lying on its side, with a note for the viewer to turn it. Word
    /// ignores the note.
    pub turned: bool,
}

/// Pixels, dots per inch and whether the picture is stored turned.
type Raw = ((u32, u32), Option<(f64, f64)>, bool);

impl ImageInfo {
    /// Nothing for other formats and for broken files.
    pub fn read(data: &[u8]) -> Option<Self> {
        let format = ImageFormat::detect(data)?;
        let ((width, height), dpi, turned) = match format {
            ImageFormat::Png => png(data),
            ImageFormat::Jpeg => jpeg(data),
            ImageFormat::Gif => Some(((le16(data, 6)?, le16(data, 8)?), None, false)),
            ImageFormat::Bmp => bmp(data),
        }?;
        if width == 0 || height == 0 {
            return None;
        }
        let sane = |dpi: f64| (30.0..=2400.0).contains(&dpi);
        let (x, y) = dpi
            .filter(|(x, y)| sane(*x) && sane(*y))
            .unwrap_or((DEFAULT_DPI, DEFAULT_DPI));
        let emu = |pixels: u32, dpi: f64| {
            let size = f64::from(pixels) * EMU_PER_INCH / dpi;
            size.round().clamp(1.0, f64::from(i32::MAX)) as u32
        };
        Some(ImageInfo {
            format,
            width: emu(width, x),
            height: emu(height, y),
            turned,
        })
    }
}

fn bytes<const N: usize>(data: &[u8], at: usize) -> Option<[u8; N]> {
    data.get(at..at.checked_add(N)?)?.try_into().ok()
}

fn be16(data: &[u8], at: usize) -> Option<u32> {
    bytes(data, at).map(|b| u32::from(u16::from_be_bytes(b)))
}

fn be32(data: &[u8], at: usize) -> Option<u32> {
    bytes(data, at).map(u32::from_be_bytes)
}

fn le16(data: &[u8], at: usize) -> Option<u32> {
    bytes(data, at).map(|b| u32::from(u16::from_le_bytes(b)))
}

fn le32(data: &[u8], at: usize) -> Option<u32> {
    bytes(data, at).map(u32::from_le_bytes)
}

const INCHES_PER_METER: f64 = 39.370_078_74;

fn per_meter(x: u32, y: u32) -> Option<(f64, f64)> {
    Some((
        f64::from(x) / INCHES_PER_METER,
        f64::from(y) / INCHES_PER_METER,
    ))
}

fn png(data: &[u8]) -> Option<Raw> {
    let size = (be32(data, 16)?, be32(data, 20)?);
    let mut dpi = None;
    let mut at = 8;
    while let (Some(length), Some(kind)) = (be32(data, at), bytes::<4>(data, at + 4)) {
        match &kind {
            b"pHYs" if data.get(at + 16) == Some(&1) => {
                dpi = per_meter(be32(data, at + 8)?, be32(data, at + 12)?);
            }
            b"IDAT" => break,
            _ => {}
        }
        at = at.checked_add(length as usize)?.checked_add(12)?;
    }
    Some((size, dpi, false))
}

fn bmp(data: &[u8]) -> Option<Raw> {
    // Very old files have a shorter header with small numbers.
    if le32(data, 14)? == 12 {
        return Some(((le16(data, 18)?, le16(data, 20)?), None, false));
    }
    // A negative height only tells that the rows run from the top.
    let side = |at| Some((le32(data, at)? as i32).unsigned_abs());
    let dpi = match (le32(data, 38), le32(data, 42)) {
        (Some(x), Some(y)) => per_meter(x, y),
        _ => None,
    };
    Some(((side(18)?, side(22)?), dpi, false))
}

fn jpeg(data: &[u8]) -> Option<Raw> {
    let mut dpi = None;
    let mut turned = false;
    let mut at = 2;
    loop {
        // Any number of 0xFF may stand before a marker.
        while data.get(at)? == &0xFF && data.get(at + 1)? == &0xFF {
            at += 1;
        }
        if data.get(at)? != &0xFF {
            return None;
        }
        let marker = *data.get(at + 1)?;
        if matches!(marker, 0x01 | 0xD0..=0xD8) {
            at += 2;
            continue;
        }
        let length = be16(data, at + 2)? as usize;
        let body = data.get(at + 4..at + 2 + length)?;
        match marker {
            0xC0..=0xCF if !matches!(marker, 0xC4 | 0xC8 | 0xCC) => {
                return Some(((be16(body, 3)?, be16(body, 1)?), dpi, turned));
            }
            0xE0 if body.starts_with(b"JFIF\0") => {
                let (x, y) = (f64::from(be16(body, 8)?), f64::from(be16(body, 10)?));
                dpi = match body.get(7) {
                    Some(1) => Some((x, y)),
                    Some(2) => Some((x * 2.54, y * 2.54)),
                    _ => dpi,
                };
            }
            0xE1 if body.starts_with(b"Exif\0\0") => {
                turned = orientation(&body[6..]).is_some_and(|o| (2..=8).contains(&o));
            }
            0xD9 | 0xDA => return None,
            _ => {}
        }
        at += 2 + length;
    }
}

/// The orientation noted in Exif data, which is laid out like a TIFF file.
fn orientation(tiff: &[u8]) -> Option<u32> {
    let little = tiff.starts_with(b"II");
    let short = |at| {
        if little {
            le16(tiff, at)
        } else {
            be16(tiff, at)
        }
    };
    let long = |at| {
        if little {
            le32(tiff, at)
        } else {
            be32(tiff, at)
        }
    };
    let directory = long(4)? as usize;
    (0..short(directory)? as usize)
        .map(|i| directory + 2 + i * 12)
        .find(|&entry| short(entry) == Some(0x0112))
        .and_then(|entry| short(entry + 8))
}

#[cfg(test)]
mod tests {
    use super::*;

    const INCH: u32 = EMU_PER_INCH as u32;

    fn png(width: u32, height: u32, per_meter: Option<u32>) -> Vec<u8> {
        let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
        let mut chunk = |kind: &[u8; 4], body: &[u8]| {
            out.extend((body.len() as u32).to_be_bytes());
            out.extend(kind);
            out.extend(body);
            out.extend([0; 4]);
        };
        let size = [width.to_be_bytes(), height.to_be_bytes()].concat();
        chunk(b"IHDR", &[&size[..], &[8, 6, 0, 0, 0]].concat());
        if let Some(n) = per_meter {
            chunk(
                b"pHYs",
                &[&n.to_be_bytes()[..], &n.to_be_bytes(), &[1]].concat(),
            );
        }
        chunk(b"IDAT", &[]);
        out
    }

    fn jpeg(app: &[u8], marker: u8) -> Vec<u8> {
        let mut out = vec![0xFF, 0xD8, 0xFF, marker];
        out.extend((app.len() as u16 + 2).to_be_bytes());
        out.extend(app);
        // 300 wide, 200 high.
        out.extend([0xFF, 0xC2, 0, 11, 8, 0, 200, 1, 44, 1, 1, 0x11, 0]);
        out
    }

    fn size(data: &[u8]) -> (u32, u32) {
        let info = ImageInfo::read(data).unwrap();
        (info.width, info.height)
    }

    #[test]
    fn reads_png_size_and_resolution() {
        assert_eq!(size(&png(96, 192, None)), (INCH, 2 * INCH));
        // A screenshot of a sharp display: 144 dots per inch.
        let (width, _) = size(&png(288, 144, Some(5669)));
        assert!(width.abs_diff(2 * INCH) < 500);
        assert_eq!(size(&png(96, 96, Some(0))), (INCH, INCH));
    }

    #[test]
    fn reads_jpeg_size_resolution_and_orientation() {
        let jfif = b"JFIF\0\x01\x01\x01\x00\x64\x00\x64\0\0";
        assert_eq!(size(&jpeg(jfif, 0xE0)), (3 * INCH, 2 * INCH));
        let exif = |o: u8| {
            let mut app = b"Exif\0\0MM\0\x2A\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0".to_vec();
            app.extend([o, 0, 0]);
            ImageInfo::read(&jpeg(&app, 0xE1)).unwrap().turned
        };
        assert!(exif(6));
        assert!(!exif(1));
    }

    #[test]
    fn reads_gif_and_bmp_size() {
        assert_eq!(size(b"GIF89a\x60\0\x60\0\0"), (INCH, INCH));
        let mut bmp = vec![0; 54];
        bmp[..2].copy_from_slice(b"BM");
        bmp[14] = 40;
        bmp[18] = 96;
        bmp[22..26].copy_from_slice(&(-96i32).to_le_bytes());
        assert_eq!(size(&bmp), (INCH, INCH));
    }

    #[test]
    fn survives_broken_files() {
        let good = [png(9, 9, Some(5669)), jpeg(b"Exif\0\0II", 0xE1)];
        for file in &good {
            for end in 0..file.len() {
                ImageInfo::read(&file[..end]);
            }
        }
        assert_eq!(ImageInfo::read(&png(0, 5, None)), None);
        assert_eq!(ImageInfo::read(b"<svg/>"), None);
    }
}
