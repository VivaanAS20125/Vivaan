"""Report duplicate files without changing them."""

import argparse
import hashlib
import os
import sys
from collections import defaultdict
from pathlib import Path


def find_duplicates(root):
    sizes = defaultdict(list)
    errors = []

    for folder, dirs, names in os.walk(root, onerror=errors.append):
        dirs[:] = sorted(name for name in dirs if name != ".git")
        for name in sorted(names):
            path = Path(folder) / name
            try:
                if not path.is_symlink() and path.is_file():
                    sizes[path.stat().st_size].append(path)
            except OSError as error:
                errors.append(error)

    groups = []
    for paths in sizes.values():
        if len(paths) < 2:
            continue
        hashes = defaultdict(list)
        for path in paths:
            try:
                with path.open("rb") as stream:
                    digest = hashlib.file_digest(stream, "sha256")
                hashes[digest.digest()].append(path)
            except OSError as error:
                errors.append(error)
        groups.extend(group for group in hashes.values() if len(group) > 1)
    return groups, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    if not args.folder.is_dir():
        parser.error("expected an existing directory")
    groups, errors = find_duplicates(args.folder)
    for number, paths in enumerate(groups, 1):
        print(f"Group {number}")
        for path in paths:
            print(f"  {path.relative_to(args.folder)}")
    for error in errors:
        print(error, file=sys.stderr)
    print(f"Duplicate groups found: {len(groups)}")
    return int(bool(errors))


if __name__ == "__main__":
    sys.exit(main())
