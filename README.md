# abhignay.com

Source for [abhignay.com](https://www.abhignay.com): plain HTML and CSS, served by GitHub Pages from the `docs/` folder.

## Layout

```
src/              page content, one file per page (edit these)
src/post/         the old dev logs (closed series)
src/hopper-build-log/   the hopper build log: index.html plus one file per entry
build.py          wraps each page in the shared header and footer -> docs/
assets.json       list of photos, videos and PDFs to copy from the old Wix site
fetch_assets.py   downloads everything in assets.json into docs/assets/
tools/shrink_images.py  shrinks big photos and removes their location data; run after adding photos
docs/             the built site that GitHub Pages serves
  assets/style.css
  assets/img/     photos
  assets/img/share/  1200x630 pictures shown when a page is shared (named after the page)
  assets/video/   videos
  assets/docs/    PDFs
```
