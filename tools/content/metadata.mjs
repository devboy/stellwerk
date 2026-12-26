/** What cameras and editors write into a picture besides the picture: places, names, programs, folders. */

function* jpegParts(data) {
  for (
    let at = 2;
    at + 4 <= data.length && data[at] === 0xff && data[at + 1] !== 0xda;
    at += 2 + data.readUInt16BE(at + 2)
  ) {
    if (data[at + 1] === 0xe1) yield 'Exif or XMP';
    if (data[at + 1] === 0xed) yield 'IPTC';
    if (data[at + 1] === 0xfe) yield 'a comment';
  }
}

function* pngParts(data) {
  for (let at = 8; at + 8 <= data.length; at += 12 + data.readUInt32BE(at)) {
    const chunk = data.toString('latin1', at + 4, at + 8);
    if (['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME'].includes(chunk)) yield chunk;
  }
}

function* webpParts(data) {
  for (let at = 12; at + 8 <= data.length; at += 8 + data.readUInt32LE(at + 4) + (data.readUInt32LE(at + 4) % 2)) {
    const chunk = data.toString('latin1', at, at + 4);
    if (chunk === 'EXIF' || chunk === 'XMP ') yield chunk.trim();
  }
}

function* svgParts(data) {
  if (/<metadata[\s>]|\b(?:sodipodi|inkscape):/.test(data.toString('utf8'))) yield 'editor data';
}

const PARTS = { jpg: jpegParts, jpeg: jpegParts, png: pngParts, webp: webpParts, svg: svgParts };

export const pictureMetadata = ({ files, bytes }) =>
  files.flatMap(file => {
    const parts = PARTS[file.slice(file.lastIndexOf('.') + 1).toLowerCase()];
    return parts
      ? [...new Set(parts(bytes(file)))].map(part => ({
          file,
          message: `picture carries ${part}; save it without metadata`,
        }))
      : [];
  });
