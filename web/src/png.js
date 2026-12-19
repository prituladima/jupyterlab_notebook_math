// Copyright (c) 2026 Dmytro Prytula
// SPDX-License-Identifier: MIT

// A PNG file can have parts of any kind; programs pass over those that they do not know. The picture of a 3D graph has one
// with the same picture for dark themes, as a JPEG: drawn with the colours of dark.js, and to be turned around like every other
// picture. GitHub and others show the PNG itself. Picture.java reads it too. Files are in Base64.

const NAME = "daRk";  // the cases mean: not needed to show the picture, private, and to be kept by editors
const HEADER = 8;
/** Length, name and checksum around the data of a part. */
const AROUND = 12;

export const toBytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

export function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

function checksum(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? crc >>> 1 ^ 0xEDB88320 : crc >>> 1;
  }
  return ~crc >>> 0;
}

/** Where each part begins: [name, from, length of its data]. */
function* partsOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = HEADER; at + AROUND <= bytes.length;) {
    const length = view.getUint32(at);
    yield [String.fromCharCode(...bytes.subarray(at + 4, at + 8)), at, length];
    at += length + AROUND;
  }
}

/** png with the picture for dark themes in it. */
export function withDarkPicture(png, dark) {
  const [file, data] = [toBytes(png), toBytes(dark)];
  const part = new Uint8Array(data.length + AROUND);
  const view = new DataView(part.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) part[4 + i] = NAME.charCodeAt(i);
  part.set(data, 8);
  view.setUint32(8 + data.length, checksum(part.subarray(4, 8 + data.length)));
  const [, end] = [...partsOf(file)].find(([name]) => name === "IEND");
  const result = new Uint8Array(file.length + part.length);
  result.set(file.subarray(0, end));
  result.set(part, end);
  result.set(file.subarray(end), end + part.length);
  return toBase64(result);
}

/** The picture for dark themes in a PNG, or null. */
export function darkPictureIn(png) {
  const bytes = toBytes(png);
  for (const [name, at, length] of partsOf(bytes)) if (name === NAME && at + AROUND + length <= bytes.length) return toBase64(bytes.subarray(at + 8, at + 8 + length));
  return null;
}
