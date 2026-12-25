"""FitDrop: fit a folder of photos to a per-file size limit.

Example: python fitdrop.py photos --limit 200KB --max-edge 1280 -o ready
Requires Python 3.10+ and Pillow (python -m pip install Pillow).
"""

import argparse
from decimal import Decimal
from io import BytesIO
from itertools import count
from math import sqrt
import os
from pathlib import Path
import re
import sys

try:
    from PIL import Image, ImageOps, features
except ImportError:
    sys.exit("FitDrop needs Pillow. Run: python -m pip install Pillow")


EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}


def parse_limit(text: str) -> int:
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(KB|MB)", text.strip(), re.I)
    if not match:
        raise argparse.ArgumentTypeError("use a size like 200KB or 1.5MB")
    multiplier = 1000 if match[2].upper() == "KB" else 1_000_000
    size = Decimal(match[1]) * multiplier
    if not 5000 <= size <= 25_000_000:
        raise argparse.ArgumentTypeError("choose a size between 5KB and 25MB")
    return int(size)


def arguments():
    parser = argparse.ArgumentParser(description="Compress photos to a per-file upload limit.")
    parser.add_argument("inputs", nargs="+", type=Path, help="image files or folders")
    parser.add_argument("-o", "--output", type=Path, default=Path("fitdrop-output"),
                        help="destination folder (default: fitdrop-output)")
    parser.add_argument("-l", "--limit", type=parse_limit, default="500KB",
                        help="maximum per file, e.g. 100KB or 2MB (default: 500KB)")
    parser.add_argument("--format", choices=["jpg", "webp"], default="jpg", type=str.lower)
    parser.add_argument("--max-edge", type=int, help="maximum length of the longer side in pixels")
    parser.add_argument("-r", "--recursive", action="store_true", help="include subfolders")
    args = parser.parse_args()
    if args.max_edge is not None and not 16 <= args.max_edge <= 8192:
        parser.error("--max-edge must be between 16 and 8192 pixels")
    if args.format == "webp" and not features.check("webp"):
        parser.error("this Pillow installation lacks WebP support")
    return args


def collect(inputs: list[Path], output: Path, recursive: bool) -> tuple[list[Path], list[str]]:
    """Snapshot the inputs before writing so the batch cannot consume its own output."""
    files = {}
    problems = []

    def report(error):
        problems.append(str(error))

    for source in inputs:
        if source.is_file():
            files[source.resolve()] = source
            continue
        if not source.is_dir():
            problems.append(f"{source}: file or directory not found")
            continue
        if source.resolve() == output:
            problems.append(f"{source}: choose a separate output folder")
            continue
        for folder, dirs, names in os.walk(source, onerror=report):
            root = Path(folder)
            if recursive:
                dirs[:] = sorted(d for d in dirs if (root / d).resolve() != output)
            else:
                dirs.clear()
            for name in sorted(names):
                path = root / name
                if path.suffix.lower() in EXTENSIONS and path.is_file():
                    files[path.resolve()] = path
    return list(files.values()), problems


def encode(image: Image.Image, codec: str, limit: int, max_edge: int | None) -> bytes:
    """Try quality settings at each resolution, always scaling from the original."""
    longest = max(image.size)
    pixels = image.width * image.height
    edge = min(longest, max_edge or 8192, int(longest * sqrt(16_000_000 / pixels)))
    while edge:
        scale = edge / longest
        dimensions = tuple(max(1, round(side * scale)) for side in image.size)
        frame = image if dimensions == image.size else image.resize(dimensions, Image.Resampling.LANCZOS)
        best = None
        low, high = 60, 95
        quality = low
        while low <= high:
            buffer = BytesIO()
            frame.save(buffer, format=codec, quality=quality)
            size = buffer.tell()
            if size <= limit:
                best = buffer.getvalue()
                if size >= limit * 0.98:
                    break
                low = quality + 1
            elif best is None:
                # Even the lowest allowed quality is too large. Estimate a smaller area.
                edge = int(edge * 0.95 * sqrt(limit / size))
                break
            else:
                high = quality - 1
            quality = (low + high) // 2
        if best is not None:
            return best
    raise ValueError("could not fit this file into the requested limit")


def compress(path: Path, codec: str, limit: int, max_edge: int | None) -> bytes:
    with path.open("rb") as stream, Image.open(stream, formats=("JPEG", "PNG", "WEBP")) as source:
        if source.width * source.height > 64_000_000 or max(source.size) > 32768:
            raise ValueError("image exceeds 64 MP or 32,768 pixels per side")
        source.load()
        if source.format == codec and (not max_edge or max(source.size) <= max_edge):
            stream.seek(0)
            original = stream.read(limit + 1)
            if len(original) <= limit:
                return original

        oriented = ImageOps.exif_transpose(source)
        if "A" in oriented.getbands() or "transparency" in oriented.info:
            image = oriented.convert("RGBA")
            if codec == "JPEG":
                background = Image.new("RGB", image.size, "white")
                background.paste(image, mask=image.getchannel("A"))
                image = background
        else:
            image = oriented.convert("RGB")
        image.info.clear()
    return encode(image, codec, limit, max_edge)


def write_result(output: Path, stem: str, extension: str, data: bytes) -> Path:
    for number in count(1):
        suffix = "" if number == 1 else f" ({number})"
        destination = output / f"{stem}-fit{suffix}.{extension}"
        try:
            handle = destination.open("xb")
        except FileExistsError:
            continue
        try:
            with handle:
                handle.write(data)
        except BaseException:
            destination.unlink(missing_ok=True)
            raise
        return destination


def main() -> int:
    args = arguments()
    output = args.output.resolve()
    files, problems = collect(args.inputs, output, args.recursive)
    for message in problems:
        print(message, file=sys.stderr)
    if not files:
        print("No JPG, PNG or WebP images found.", file=sys.stderr)
        return 1
    try:
        output.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        print(f"Cannot create output folder: {error}", file=sys.stderr)
        return 1

    codec = "JPEG" if args.format == "jpg" else "WEBP"
    saved = 0
    for path in files:
        try:
            original_size = path.stat().st_size
            data = compress(path, codec, args.limit, args.max_edge)
            destination = write_result(output, path.stem, args.format, data)
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as error:
            print(f"{path}: {error}", file=sys.stderr)
            continue
        saved += 1
        print(f"{path.name} -> {destination.name}  ({original_size:,} to {len(data):,} bytes)")
    print(f"Saved {saved} of {len(files)} images to {output}")
    return int(bool(problems) or saved != len(files))


if __name__ == "__main__":
    sys.exit(main())
