# FitDrop

Shrink photos and screenshots to fit an upload limit. FitDrop runs in your browser, including offline. Your images stay on your device.

## Open FitDrop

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

<details>
<summary>About the sample photo</summary>

The built-in image generation tool created the sample with this prompt.

> Landscape 3:2 travel photograph. A bright red vintage alpine cable car floating above a turquoise lake, evergreen slopes and snowcapped mountains under a clear blue sky. Center the gondola prominently on a diagonal cable, quite large, photographed in crisp summer light with vivid, natural color. No text, people, logos or borders.

The app stores a compact WebP copy and makes a PNG locally for the sample compression.
</details>
