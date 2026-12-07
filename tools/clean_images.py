"""Clean up card images: crop to the card, equal size, similar brightness/color, transparent rounded corners, named after the card code in the library
and sleeve images: crop to the sleeve, equal size (no color adjustment, no rounded corners)

python tools/clean_images.py                # cards: .temp/ → content/images/<clan>/  sleeves: .temp/sleeves/ → content/sleeves/
Source files are never modified; add new images by adding a line to SOURCES or SLEEVES
"""
import glob, os, re, sys
import numpy as np
import yaml
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, ".temp")
OUT = os.path.join(ROOT, "content", "images")
SIZE = (544, 793)          # same ratio as most source images (~0.686)
RADIUS = 26                # corner radius at SIZE
TARGET_LUMA = 128          # target average brightness (0-255)
TARGET_SAT = 0.46          # target average saturation (0-1)
SLEEVE_SRC = os.path.join(SRC, "sleeves")
SLEEVE_OUT = os.path.join(ROOT, "content", "sleeves")
SLEEVE_SIZE = (440, 640)   # same as the first sleeve set; if the ratio differs, crop the overflow from the center (no stretching)

# Source file in .temp/sleeves/ → sleeve file name (no extension, saved as .jpg)
SLEEVES = {
}

# Folder in .temp/ → image folder (the card files' folder, e.g. magallanica/granblue): every image in it (any depth) is saved as content/images/<folder>/<card code>.png,
# the code read from the file name ("G-BT08-S29EN-SP.webp" -> "G-BT08_S29EN"), so it needs no card file yet
FOLDERS = {
    "cards/cray-elemental": "cray-elemental",
    "cards/united-sanctuary/genesis": "united-sanctuary/genesis",
    "new": "magallanica/granblue",
}

# Raw file name → card corners (top-left, top-right, bottom-right, bottom-left) for photos and scans the automatic crop misses;
# the card is straightened from these points instead
CORNERS = {
    "PR-0065EN.JPG.webp": [(7, 7), (339, 7), (339, 491), (7, 491)],
    "PR-0373EN.jpg": [(18, 18), (278, 20), (274, 397), (17, 396)],
}

# Source file → card name (matching name in the card file)
SOURCES = {
    "D-PV01-028EN-RR_(Sample).webp": "Light Elemental, Honoly",
    "G-FC03-049EN-RR.webp": "Air Element, Sebreeze",
    "G-RC02-002EN-ZR.webp": "Zeroth Dragon of Zenith Peak, Ultima",
    "G-RC02-006EN-ZR_(Sample).webp": "Zeroth Dragon of Distant Sea, Megiddo",
    "PR-0255EN.webp": "Light Element, Agleam",
    # Wiki files whose code isn't the one printed on the card, or two faces of one code
    "cards/cray-elemental/G-RC02-001EN-ZR-A.webp": "Neon Gyze",
    "cards/cray-elemental/G-RC02-001EN-ZR-B.webp": "Dragon Deity of Destruction, Gyze",
    "cards/cray-elemental/PR-0411EN.jpg": "Dark Element, Dizmel",
    "cards/cray-elemental/PR-0437EN.jpg": "Air Element, Sebreeze",
}


def card_ids():
    """Card name -> (first id, image folder): the card file's folder under content/cards without the type folder
    (content/cards/magallanica/granblue/g/x.yaml -> magallanica/granblue)"""
    ids = {}
    cards = os.path.join(ROOT, "content", "cards")
    for f in glob.glob(os.path.join(cards, "**", "*.yaml"), recursive=True):
        fm = yaml.safe_load(open(f, encoding="utf-8"))
        folder = os.path.relpath(os.path.dirname(f), cards)
        if os.path.basename(folder) in ("g", "normal", "trigger"):
            folder = os.path.dirname(folder)
        ids[fm["name"]] = (fm["ids"][0], folder)
    return ids


def file_code(card_id):
    """'G-CHB03/S11TH SP' -> 'G-CHB03_S11TH'"""
    return card_id.split()[0].replace("/", "_")


def code_from_filename(name):
    """'VGE_BT02-014EN.webp' -> 'BT02_014EN', 'G-BT08-S29EN-SP.webp' -> 'G-BT08_S29EN', 'PR-0663.jpg' -> 'PR_0663'"""
    stem = re.sub(r"^VGE_", "", name.split(".")[0])
    m = re.match(r"^(.+)-((?:[A-Z][A-Za-z]*:?)?\d+EN)(?:[-_].*)?$", stem) or re.match(r"^(.+)-(\d{3,})$", stem)
    return f"{m.group(1)}_{m.group(2).replace(':', '')}" if m else None


def clean(path):
    corners = CORNERS.get(os.path.basename(path))
    if corners:
        tl, tr, br, bl = corners
        im = Image.open(path).convert("RGB").transform(SIZE, Image.QUAD, (*tl, *bl, *br, *tr), Image.BICUBIC)
    else:
        im = crop_to_card(Image.open(path))
    im = flatten(im).resize(SIZE, Image.LANCZOS)
    return round_corners(normalize(im))


def crop_to_card(im):
    """Trim the transparent or white area around the card"""
    a = np.asarray(im.convert("RGBA")).astype(int)
    alpha = a[..., 3]
    content = alpha > 128
    near_white = (a[..., :3] > 235).all(axis=2)
    content &= ~near_white
    rows = np.where(content.mean(axis=1) > 0.5)[0]
    cols = np.where(content.mean(axis=0) > 0.5)[0]
    return im.crop((cols.min(), rows.min(), cols.max() + 1, rows.max() + 1))


def flatten(im):
    """Fill transparent corners with the nearby card edge color, so edges don't turn black/white when adjusting brightness"""
    rgba = im.convert("RGBA")
    base = rgba.convert("RGB").filter(ImageFilter.MaxFilter(9))
    out = base.copy()
    out.paste(rgba.convert("RGB"), mask=rgba.split()[3])
    return out


def normalize(im):
    a = np.asarray(im).astype(np.float32) / 255
    luma = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
    lo, hi = np.percentile(luma, [0.5, 99.5])
    a = np.clip((a - lo) / max(hi - lo, 1e-3), 0, 1)
    mean = float((a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)).mean())
    gamma = np.log(TARGET_LUMA / 255) / np.log(max(min(mean, 0.95), 0.05))
    a = a ** float(np.clip(gamma, 0.6, 1.6))
    im = Image.fromarray((a * 255).round().astype(np.uint8))
    sat = np.asarray(im.convert("HSV"))[..., 1].mean() / 255
    factor = float(np.clip(TARGET_SAT / max(sat, 1e-3), 1.0, 1.6))
    im = ImageEnhance.Color(im).enhance(factor)
    return im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))


def round_corners(im):
    mask = Image.new("L", (im.width * 4, im.height * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, mask.width - 1, mask.height - 1), RADIUS * 4, fill=255)
    out = im.convert("RGBA")
    out.putalpha(mask.resize(im.size, Image.LANCZOS))
    return out


def main():
    ids = card_ids()
    missing = [n for n in SOURCES.values() if n not in ids]
    if missing:
        sys.exit(f"Card not found in the library: {missing}")
    for src, name in SOURCES.items():
        path = os.path.join(SRC, src)
        if not os.path.exists(path):
            print(f"Skipped (no file): {src}")
            continue
        im = clean(path)
        card_id, clan = ids[name]
        dst = os.path.join(clan, file_code(card_id) + ".png")
        os.makedirs(os.path.join(OUT, clan), exist_ok=True)
        im.save(os.path.join(OUT, dst), optimize=True)
        print(f"{src:34} -> content/images/{dst.replace(os.sep, '/')}")

    for folder, clan in FOLDERS.items():
        os.makedirs(os.path.join(OUT, clan), exist_ok=True)
        files = sorted(f for f in glob.glob(os.path.join(SRC, folder, "**", "*"), recursive=True) if os.path.isfile(f))
        for path in files:
            code = code_from_filename(os.path.basename(path))
            if not code:
                print(f"Skipped (no card code in the name): {os.path.relpath(path, SRC)}")
                continue
            clean(path).save(os.path.join(OUT, clan, code + ".png"), optimize=True)
            print(f"{os.path.relpath(path, SRC):40} -> content/images/{clan}/{code}.png")

    os.makedirs(SLEEVE_OUT, exist_ok=True)
    for src, name in SLEEVES.items():
        path = os.path.join(SLEEVE_SRC, src)
        if not os.path.exists(path):
            print(f"Skipped (no file): sleeves/{src}")
            continue
        im = crop_to_card(Image.open(path)).convert("RGB")
        im = ImageOps.fit(im, SLEEVE_SIZE, Image.LANCZOS)
        im.save(os.path.join(SLEEVE_OUT, name + ".jpg"), quality=90, optimize=True)
        print(f"sleeves/{src:26} -> content/sleeves/{name}.jpg")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
