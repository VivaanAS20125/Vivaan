# Duplicate file finder

Find matching files across subfolders using Python 3.11 or newer. The scanner reads files locally and leaves them in place.

Run from the repository folder with a directory to scan.

```sh
python duplicates.py "path/to/photos"
```

Example output

```text
Group 1
  beach.jpg
  backup/beach-copy.jpg
Duplicate groups found: 1
```

The scanner compares file sizes first, then streams SHA-256 hashes for files with matching sizes. It skips symbolic links and .git directories. Empty files count as matches. Multiple paths can point to the same physical file.

Run the tests with `python -m unittest -v`.
