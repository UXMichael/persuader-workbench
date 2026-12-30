//! Pictures at work items for agents: small enough that they fit into an answer and into the context.

use anyhow::{Context, Result};
use image::{ImageFormat, ImageReader, Limits, codecs::jpeg::JpegEncoder, imageops::FilterType};
use std::io::Cursor;

/// Models see no more than about this many pixels on the longer side.
const MAX_EDGE: u32 = 1_568;
/// Bytes that a picture can have as it is. Clients of MCP cut answers of about one megabyte.
const MAX_BYTES: usize = 500_000;
/// Pixels on one side that are still opened; a small file can claim to be huge.
const MAX_OPENED: u32 = 20_000;
const QUALITY: u8 = 85;

/// The picture and its MIME type; None when this is no picture that agents can see.
pub fn for_agent(content: Vec<u8>) -> Result<Option<(Vec<u8>, &'static str)>> {
    let Ok(format) = image::guess_format(&content) else {
        return Ok(None);
    };
    let kind = match format {
        ImageFormat::Png => "image/png",
        ImageFormat::Jpeg => "image/jpeg",
        ImageFormat::Gif => "image/gif",
        ImageFormat::WebP => "image/webp",
        _ => return Ok(None),
    };
    let mut reader = ImageReader::with_format(Cursor::new(&content), format);
    let mut limits = Limits::default();
    (limits.max_image_width, limits.max_image_height) = (Some(MAX_OPENED), Some(MAX_OPENED));
    reader.limits(limits);
    let picture = reader.decode().context("the picture is damaged")?;
    let is_small = picture.width().max(picture.height()) <= MAX_EDGE;
    if is_small && content.len() <= MAX_BYTES {
        return Ok(Some((content, kind)));
    }
    let picture = match is_small {
        true => picture,
        false => picture.resize(MAX_EDGE, MAX_EDGE, FilterType::Triangle),
    };
    // JPEG knows no transparency: what is behind it becomes white, as on a page.
    let mut plain = image::RgbaImage::from_pixel(
        picture.width(),
        picture.height(),
        image::Rgba([255, 255, 255, 255]),
    );
    image::imageops::overlay(&mut plain, &picture.to_rgba8(), 0, 0);
    let mut small = Vec::new();
    image::DynamicImage::from(plain)
        .to_rgb8()
        .write_with_encoder(JpegEncoder::new_with_quality(&mut small, QUALITY))
        .context("could not make the picture smaller")?;
    Ok(Some((small, "image/jpeg")))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn png(width: u32, height: u32) -> Vec<u8> {
        let mut content = Vec::new();
        image::RgbaImage::new(width, height)
            .write_to(&mut Cursor::new(&mut content), ImageFormat::Png)
            .unwrap();
        content
    }

    #[test]
    fn only_large_pictures_are_changed() {
        let small = png(40, 30);
        let (same, kind) = for_agent(small.clone()).unwrap().unwrap();
        assert_eq!((same, kind), (small, "image/png"));

        let (changed, kind) = for_agent(png(3_136, 1_000)).unwrap().unwrap();
        assert_eq!(kind, "image/jpeg");
        let changed = image::load_from_memory(&changed).unwrap().to_rgb8();
        assert_eq!(changed.dimensions(), (1_568, 500));
        // It was transparent.
        assert!(changed.get_pixel(5, 5).0.iter().all(|&part| part > 250));
    }

    #[test]
    fn other_files_are_no_pictures() {
        assert!(
            for_agent(b"PK\x03\x04 a letter".to_vec())
                .unwrap()
                .is_none()
        );
        let mut broken = png(40, 30);
        broken.truncate(60);
        assert!(for_agent(broken).is_err());
    }
}
