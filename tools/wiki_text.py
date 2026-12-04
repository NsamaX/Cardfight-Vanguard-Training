"""Look up a card on the Cardfight!! Vanguard Fandom wiki: its stats, printings and effect text

python tools/wiki_text.py "Gust Jinn"                 # by card name
python tools/wiki_text.py BT02/014EN                  # by card code
python tools/wiki_text.py G-BT08-029EN-R.webp         # by an image file name from wiki_images.py
python tools/wiki_text.py "Gust Jinn" BT02/015EN ...  # several cards

For a word, number or icon on a card image that can't be read for sure. The image wins: the wiki can be wrong or show
another printing (pages with several versions are marked), so a wiki answer that doesn't fit what the image shows is
reported to the user, not copied.
"""
import json, re, sys, time, urllib.parse, urllib.request

API = "https://cardfight.fandom.com/api.php"
HEADERS = {"User-Agent": "card-text-lookup/1.0"}
STATS = [("grade", "Grade"), ("power", "Power"), ("shield", "Shield"), ("skill", "Skill"), ("trig", "Trigger"),
         ("trigpower", "Trigger Power"), ("race", "Race"), ("clan", "Clan"), ("nation", "Nation")]


def api(**params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json"})
    for i in range(3):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=30))
        except Exception:
            if i == 2:
                raise
            time.sleep(2 * (i + 1))


def field(wikitext, name):
    m = re.search(r"\|\s*" + name + r"\s*=\s*(.*?)\n\s*(?:\||\}\})", wikitext, re.S)
    return m.group(1).strip() if m else ""


def plain(t):
    t = re.sub(r"\[\[(Category|File):[^\]]*\]\]", " ", t)
    t = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", t)
    t = re.sub(r"<br\s*/?>", "\n", t)
    t = re.sub(r"</?[a-z]+[^>]*>", "", t).replace("'''", "").replace("''", "")
    return t.replace("-COST", " ").replace("‎", "").replace("‏", "").strip()


# "G-BT08-029EN-R.webp", "G-BT08/029EN" -> "G-BT08/029EN"; None for a card name
def card_code(arg):
    m = re.fullmatch(r"(?:VGE_)?([A-Z0-9]+(?:-[A-Z0-9]+)*?)[-_/]([A-Z]*\d+[A-Z]*?EN)(?:[-_ ].*)?(?:\.\w+)?", arg.strip())
    return f"{m[1]}/{m[2]}" if m else None


def page_for(arg):
    code = card_code(arg)
    if not code:
        return arg
    hits = api(action="query", list="search", srsearch=f'"{code}"', srlimit=10)["query"]["search"]
    titles = list(dict.fromkeys(h["title"].removeprefix("Card Gallery:") for h in hits))
    if not titles:
        return None
    # the search also finds codes it is part of ("BT02/026EN" in "G-BT02/026EN"); keep the page that prints this one
    r = api(action="query", titles="|".join(titles), prop="revisions", rvprop="content", rvslots="main", redirects=1)
    exact = re.compile(r"(?<![\w-])" + re.escape(code) + r"(?!\w)")
    for p in r["query"]["pages"].values():
        if exact.search(p.get("revisions", [{}])[0].get("slots", {}).get("main", {}).get("*", "")):
            return p["title"]
    return None


def show(arg):
    title = page_for(arg)
    r = api(action="parse", page=title, prop="wikitext", redirects=1) if title else {"error": 1}
    if "error" in r:
        print(f"{arg}\n  no wiki page found\n")
        return
    title, wikitext = r["parse"]["title"], r["parse"]["wikitext"]["*"]
    effect = field(wikitext, "effect")
    if effect:
        effect = api(action="expandtemplates", text=effect, title=title, prop="wikitext")["expandtemplates"]["wikitext"]
    print(title + ("  [the page has several versions]" if "<tabber>" in wikitext else "")
          + (f"  (looked up as {arg})" if arg != title else ""))
    print("  " + "https://cardfight.fandom.com/wiki/" + urllib.parse.quote(title.replace(" ", "_")))
    for key, label in STATS:
        v = plain(field(wikitext, key))
        if v:
            print(f"  {label}: {v}")
    sets = [line.strip() for key in dict.fromkeys(re.findall(r"\|\s*(set\d*)\s*=", wikitext))
            for line in plain(field(wikitext, key)).split("\n") if line.strip()]
    if sets:
        print("  Printings: " + ", ".join(sets))
    print("  Effect:")
    for line in plain(effect).split("\n"):
        if line.strip():
            print("    " + line.strip())
    print()


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    for a in args:
        show(a)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
