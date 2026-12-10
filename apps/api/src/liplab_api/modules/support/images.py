"""Content-based image validation (PNG/JPEG/WebP, max 5 MB) and EXIF/metadata stripping.

Never trusts file extensions or Content-Type headers alone: inspects binary signatures, validates container
chunks/CRCs/dimensions, parses JPEG entropy scans (no rfind(EOI) polyglot bypass), uses WebP chunk whitelisting,
and strips EXIF/XMP/GPS/text comments before storage.
"""
from __future__ import annotations

import struct
import zlib

from ...errors import AppError

MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_IMAGE_DIM = 8192
MAX_ATTACHMENTS_PER_TICKET = 3

_PNG_SIG = b"\x89PNG\r\n\x1a\n"
_PNG_KEEP_CHUNKS = frozenset({b"IHDR", b"PLTE", b"tRNS", b"gAMA", b"sRGB", b"IDAT", b"IEND"})
_WEBP_KEEP_CHUNKS = frozenset({b"VP8 ", b"VP8L", b"VP8X", b"ALPH", b"ANIM", b"ANMF", b"ICCP"})


def _strip_png(raw: bytes) -> bytes:
    if not raw.startswith(_PNG_SIG) or len(raw) < 33:
        raise AppError(400, "INVALID_IMAGE")
    out = bytearray(_PNG_SIG)
    pos = len(_PNG_SIG)
    has_ihdr = False
    has_idat = False
    has_iend = False
    while pos + 12 <= len(raw):
        length = struct.unpack(">I", raw[pos : pos + 4])[0]
        ctype = raw[pos + 4 : pos + 8]
        end = pos + 12 + length
        if end > len(raw):
            raise AppError(400, "INVALID_IMAGE")
        chunk_data = raw[pos + 8 : pos + 8 + length]
        expected_crc = struct.unpack(">I", raw[pos + 8 + length : end])[0]
        actual_crc = zlib.crc32(ctype + chunk_data) & 0xFFFFFFFF
        if actual_crc != expected_crc:
            raise AppError(400, "INVALID_IMAGE")
        if ctype == b"IHDR":
            if length != 13:
                raise AppError(400, "INVALID_IMAGE")
            w, h = struct.unpack(">II", chunk_data[:8])
            if not (1 <= w <= MAX_IMAGE_DIM and 1 <= h <= MAX_IMAGE_DIM):
                raise AppError(400, "INVALID_IMAGE")
            has_ihdr = True
        elif ctype == b"IDAT":
            has_idat = True
        elif ctype == b"IEND":
            has_iend = True
        if ctype in _PNG_KEEP_CHUNKS:
            out.extend(raw[pos:end])
        pos = end
        if ctype == b"IEND":
            break
    if not (has_ihdr and has_idat and has_iend):
        raise AppError(400, "INVALID_IMAGE")
    return bytes(out)


def _strip_jpeg(raw: bytes) -> bytes:
    """Parse all JPEG segments & byte-stuffed entropy scans, stripping APP1..13/APP15/COM and stopping at first EOI."""
    if len(raw) < 4 or raw[:2] != b"\xff\xd8":
        raise AppError(400, "INVALID_IMAGE")
    out = bytearray(b"\xff\xd8")
    pos = 2
    n = len(raw)
    saw_sos = False
    saw_eoi = False
    while pos < n:
        if raw[pos] != 0xFF:
            raise AppError(400, "INVALID_IMAGE")
        while pos < n and raw[pos] == 0xFF:
            pos += 1
        if pos >= n:
            break
        marker = raw[pos]
        pos += 1
        if marker == 0xD9:  # EOI — stop immediately (drops any trailing polyglot/EXIF data)
            out.extend(b"\xff\xd9")
            saw_eoi = True
            break
        if marker == 0x00 or (0xD0 <= marker <= 0xD7) or marker == 0x01:
            out.extend(bytes((0xFF, marker)))
            continue
        if pos + 2 > n:
            raise AppError(400, "INVALID_IMAGE")
        seg_len = struct.unpack(">H", raw[pos : pos + 2])[0]
        if seg_len < 2 or pos + seg_len > n:
            raise AppError(400, "INVALID_IMAGE")
        seg_end = pos + seg_len
        # Check SOF dimensions
        if marker in (0xC0, 0xC1, 0xC2, 0xC3) and seg_len >= 7:
            h, w = struct.unpack(">HH", raw[pos + 3 : pos + 7])
            if not (1 <= w <= MAX_IMAGE_DIM and 1 <= h <= MAX_IMAGE_DIM):
                raise AppError(400, "INVALID_IMAGE")
        # Drop APP1 (EXIF/XMP/GPS), APP2..APP13, APP15, and COM (0xFE). Keep APP0 (JFIF) & APP14 (Adobe).
        drop = (0xE1 <= marker <= 0xED) or marker == 0xEF or marker == 0xFE
        if not drop:
            out.extend(bytes((0xFF, marker)))
            out.extend(raw[pos:seg_end])
        pos = seg_end
        if marker == 0xDA:  # SOS: scan byte-stuffed entropy data until next non-stuffed/non-RST marker
            saw_sos = True
            scan_start = pos
            while pos < n:
                if raw[pos] != 0xFF:
                    pos += 1
                    continue
                if pos + 1 >= n:
                    raise AppError(400, "INVALID_IMAGE")
                nxt = raw[pos + 1]
                if nxt == 0x00 or (0xD0 <= nxt <= 0xD7):  # byte-stuffed 0xFF or RSTm
                    pos += 2
                    continue
                if nxt == 0xFF:  # fill byte before marker
                    pos += 1
                    continue
                # Next marker reached (could be another scan/APP/COM or EOI)
                break
            out.extend(raw[scan_start:pos])
    if not (saw_sos and saw_eoi):
        raise AppError(400, "INVALID_IMAGE")
    return bytes(out)


def _strip_webp(raw: bytes) -> bytes:
    """Strict chunk-whitelist WebP sanitizer (keeps only image/animation/ICC chunks; drops EXIF/XMP/unknown)."""
    if len(raw) < 20 or raw[:4] != b"RIFF" or raw[8:12] != b"WEBP":
        raise AppError(400, "INVALID_IMAGE")
    riff_size = struct.unpack("<I", raw[4:8])[0]
    if riff_size + 8 > len(raw) + 1:
        raise AppError(400, "INVALID_IMAGE")
    limit = min(len(raw), riff_size + 8)
    chunks: list[tuple[bytes, bytes]] = []
    pos = 12
    saw_image = False
    while pos + 8 <= limit:
        fourcc = raw[pos : pos + 4]
        csize = struct.unpack("<I", raw[pos + 4 : pos + 8])[0]
        data_start = pos + 8
        data_end = data_start + csize
        if data_end > limit:
            raise AppError(400, "INVALID_IMAGE")
        payload = raw[data_start:data_end]
        if fourcc in (b"VP8 ", b"VP8L", b"ANIM"):
            saw_image = True
        if fourcc in _WEBP_KEEP_CHUNKS:
            if fourcc == b"VP8X" and len(payload) >= 1:
                # Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags in VP8X header.
                b0 = payload[0] & ~0x0C
                payload = bytes((b0,)) + payload[1:]
            chunks.append((fourcc, payload))
        pos = data_end + (csize & 1)
    if not saw_image:
        raise AppError(400, "INVALID_IMAGE")
    body = bytearray(b"WEBP")
    for fourcc, payload in chunks:
        body.extend(fourcc)
        body.extend(struct.pack("<I", len(payload)))
        body.extend(payload)
        if len(payload) & 1:
            body.append(0)
    return b"RIFF" + struct.pack("<I", len(body)) + bytes(body)


def validate_and_strip_image(raw: bytes) -> tuple[str, bytes]:
    """Inspect magic bytes, validate container structure, strip EXIF/XMP/comments, return (mime, clean_bytes)."""
    if not raw or len(raw) > MAX_IMAGE_BYTES:
        raise AppError(413 if len(raw) > MAX_IMAGE_BYTES else 400, "INVALID_IMAGE")
    if raw.startswith(_PNG_SIG):
        return "image/png", _strip_png(raw)
    if raw.startswith(b"\xff\xd8"):
        return "image/jpeg", _strip_jpeg(raw)
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp", _strip_webp(raw)
    raise AppError(415, "INVALID_IMAGE")
