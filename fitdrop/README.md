# FitDrop

Shrink photos and screenshots to fit an upload limit. Use the offline browser app for previews or the Python command line for folders. Both process images on your device.

## Open the browser app

1. Open [index.html](./index.html) on GitHub and click **Download raw file** in the file toolbar.
2. Open the downloaded HTML file in a browser. You can rename it `FitDrop.html`.
3. Choose **Try a sample photo** or drop, paste, or select up to 30 images.

## Fit a 200 KB upload limit

Select **200 KB** and choose **JPG** for a photo or **WebP** to keep transparency. If the form also has a dimension limit, set **Longest side**. Click a thumbnail to compare the result with the original, then download your file. For a batch, choose **Download ZIP** to collect the successful results.

- FitDrop accepts JPG, PNG and WebP. Each file has its own limit, from 5 KB to 25 MB. One KB is 1,000 bytes.
- Quality is adjusted first. The image is scaled down proportionally when necessary. Changing settings starts from the original.
- A file that already meets the format, size and dimension requirements keeps its original bytes, including metadata. Re-encoding creates a still image and discards the source metadata. JPG turns transparent areas white.
- Inputs can be up to 64 megapixels with a maximum side of 32,768 pixels. To limit memory use, re-encoded images are capped at 16 megapixels and 8,192 pixels per side.
- The file list lives in the current tab. Save the results before refreshing or closing it.

## Compress a folder with Python

Download [fitdrop.py](./fitdrop.py) and use Python 3.10 or newer. From the directory containing the script, install Pillow once and run the tool on a folder named `photos`.

```sh
python -m pip install Pillow
python fitdrop.py photos --limit 200KB --output ready
```

For a folder with subfolders, WebP output and a maximum long edge of 1,280 pixels, run the following command.

```sh
python fitdrop.py photos --recursive --format webp --max-edge 1280 --limit 0.5MB -o ready
```

You can also pass individual files or several input paths. The defaults are JPG, 500 KB per image and the `fitdrop-output` folder. Run `python fitdrop.py --help` for all options.

The script puts the results in a single directory, adds `-fit` to the source name and numbers any collisions. It skips the output folder during recursive scans. It continues past unreadable files, reports their names and exits with a nonzero status if any failed.

## Develop the browser app

The editable HTML, CSS, JavaScript and sample image are in [src](./src). Run these commands from the `fitdrop` directory. The builder uses only the Python standard library.

```sh
python build.py
python build.py --check
```

The first command writes the standalone [index.html](./index.html). The second verifies that it matches the source files. For a live preview of the separate sources, run `python -m http.server 8000 --bind 127.0.0.1 --directory src` and open [the local preview](http://127.0.0.1:8000/). This lets the browser read the sample image from the same origin as the scripts.

<details>
<summary>About the sample photo</summary>

The built-in image generation tool created the sample with this prompt.

> Landscape 3:2 travel photograph. A bright red vintage alpine cable car floating above a turquoise lake, evergreen slopes and snowcapped mountains under a clear blue sky. Center the gondola prominently on a diagonal cable, quite large, photographed in crisp summer light with vivid, natural color. No text, people, logos or borders.

The app stores a compact WebP copy and makes a PNG locally for the sample compression.
</details>
