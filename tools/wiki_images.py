"""Download the card image of every grade 0-4 card of a clan from the Cardfight!! Vanguard Fandom wiki

python tools/wiki_images.py "Dark Irregulars"          # into .temp/cards/dark-irregulars/
python tools/wiki_images.py "Dark Irregulars" --jp     # the Japanese image where a card has one
python tools/wiki_images.py "Dark Irregulars" --out D  # into folder D

Cards come from the clan page's "List of <clan> cards" (Grade 0 to Grade 4); each card's image is the one its page shows
first (the English printing, else the Japanese one). Files already downloaded are skipped, so a run can be repeated.
Cards that could not be downloaded are listed in _failed.txt in the same folder (removed once none are left).
"""
import json, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://cardfight.fandom.com/api.php"
HEADERS = {"User-Agent": "card-image-fetch/1.0"}
BATCH = 50


def get(url, tries=3):
    for i in range(tries):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=60).read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def api(**params):
    return json.loads(get(API + "?" + urllib.parse.urlencode({**params, "format": "json"})))


def card_names(clan):
    r = api(action="parse", page=clan, prop="wikitext", redirects=1)
    if "error" in r:
        sys.exit(f"No wiki page named {clan!r}")
    names = []
    for grade, body in re.findall(r"===\s*Grade\s*([0-4])\s*===(.*?)(?====|\Z)", r["parse"]["wikitext"]["*"], re.S):
        names += [n.strip() for n in re.findall(r"\{\{GradeList(?:MultipleRace)?\|([^|}]+)", body)]
    return list(dict.fromkeys(names))


def image_field(wikitext, prefer):
    for key in prefer:
        m = re.search(r"\|\s*" + key + r"\d*\s*=\s*([^\n|}]+)", wikitext)
        if m and m.group(1).strip():
            return m.group(1).replace("‎", "").replace("‏", "").strip()
    return None


# card name -> image file name, read from each card page's CardTable
def image_files(names, jp):
    prefer = ("jpimage", "enimage", "image") if jp else ("enimage", "jpimage", "image")
    files, missing = {}, []
    for i in range(0, len(names), BATCH):
        chunk = names[i:i + BATCH]
        r = api(action="query", titles="|".join(chunk), prop="revisions", rvprop="content", rvslots="main", redirects=1)
        q = r["query"]
        alias = {n["from"]: n["to"] for n in q.get("normalized", []) + q.get("redirects", [])}
        pages = {p["title"]: p for p in q["pages"].values()}
        for name in chunk:
            title = alias.get(name, name)
            page = pages.get(alias.get(title, title), {})
            text = page.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("*", "")
            f = image_field(text, prefer)
            if f:
                files[name] = f
            else:
                missing.append(name)
    return files, missing


def image_urls(files):
    titles = sorted({"File:" + f for f in files})
    urls = {}
    for i in range(0, len(titles), BATCH):
        r = api(action="query", titles="|".join(titles[i:i + BATCH]), prop="imageinfo", iiprop="url")
        q = r["query"]
        back = {n["to"]: n["from"] for n in q.get("normalized", [])}
        for p in q["pages"].values():
            if p.get("imageinfo"):
                urls[back.get(p["title"], p["title"])[5:]] = p["imageinfo"][0]["url"]
    return urls


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    clan, jp = args[0], "--jp" in args
    out = args[args.index("--out") + 1] if "--out" in args else os.path.join(
        ROOT, ".temp", "cards", re.sub(r"[^a-z0-9]+", "-", clan.lower()).strip("-"))
    names = card_names(clan)
    print(f"{len(names)} cards of grade 0-4 in {clan}")
    if not names:
        return
    os.makedirs(out, exist_ok=True)
    files, no_image = image_files(names, jp)
    urls = image_urls(files.values())

    done = skipped = 0
    failed = [n for n in names if n in files and files[n] not in urls]
    for name in names:
        f = files.get(name)
        if f not in urls:
            continue
        path = os.path.join(out, f.replace(" ", "_"))
        if os.path.exists(path):
            skipped += 1
            continue
        try:
            data = get(urls[f])
        except Exception:
            # the CDN sometimes can't serve an original but serves its resized copy (cards are narrower than 800)
            try:
                data = get(urls[f].replace("/revision/latest", "/revision/latest/scale-to-width-down/800"))
            except Exception as e:
                failed.append(f"{name} ({e})")
                continue
        open(path, "wb").write(data)
        done += 1
        print(f"  {f}  {name}")

    print(f"{done} downloaded, {skipped} already there -> {out}")
    lines = [f"no image on the page: {n}" for n in no_image] + [f"not downloaded: {n}" for n in failed]
    for line in lines:
        print("  " + line)
    report = os.path.join(out, "_failed.txt")
    if lines:
        open(report, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    elif os.path.exists(report):
        os.remove(report)


if __name__ == "__main__":
    main()
