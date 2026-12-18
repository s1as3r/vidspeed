# vidspeed

lightweight chrome & firefox web extension for adjusting html5 `<video>` `playbackRate`.

## install & test locally

### chrome
1. open `chrome://extensions`.
2. enable **Developer mode**.
3. click **Load unpacked** and select this repository folder (`vidspeed`).

### firefox
1. open `about:debugging#/runtime/this-firefox`.
2. click **Load Temporary Add-on…**.
3. select `manifest.json` inside this folder.

## package for distribution

build chrome & firefox `.zip` bundles into `dist/`:

```bash
python scripts/pack.py
# optional custom firefox add-on id:
python scripts/pack.py --gecko-id vidspeed@yourdomain.com
```
