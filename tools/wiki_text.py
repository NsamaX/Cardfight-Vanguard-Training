"""Compare each card file with its page on the Cardfight!! Vanguard Fandom wiki: the stats and the effect text

python tools/wiki_text.py <clan>              # fetches missing pages into .temp/wiki/<clan>/, then compares
python tools/wiki_text.py <clan> --refetch    # fetch every page again
python tools/wiki_text.py <clan> --selftest   # plant errors in the card files that match, report how many are caught

Stats: name, card code, type, grade, power, shield, trigger and its power, race; skill against grade.
Text: the wiki expands its own templates; reminder text in parentheses and STRIDE / G GUARDIAN rule text are dropped. Each
ability of the card file is paired with the wiki ability it shares most words with, and each pair is compared as a bag of
words plus each number with the words around it ("grade 1 or greater"), so wording order doesn't matter but a changed,
missing or moved word or number does.
A difference is a lead, not a verdict: the wiki can be wrong or show another printing (pages with several versions are
marked), so read the card image before changing a card.
"""
import glob, json, os, re, sys, time, urllib.parse, urllib.request
from collections import Counter
import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://cardfight.fandom.com/api.php"
ABBR = [(r"counter ?blast ?\(?(\d+)\)?", r"cb \1"), (r"soul ?blast ?\(?(\d+)\)?", r"sb \1"),
        (r"counter ?charge ?\(?(\d+)\)?", r"cc \1"), (r"soul ?charge ?\(?(\d+)\)?", r"sc \1"),
        (r"limit ?break ?\(?(\d+)\)?", r"lb \1"), (r"generation ?break ?\(?(\d+)\)?", r"gb \1"),
        (r"\b(cb|sb|cc|sc|lb|gb)(\d+)", r"\1 \2"), (r"\brearguard", "rear-guard")]
# the card file's layout labels and words that change with phrasing, not meaning
IGNORED = set("auto act cont zone timing cost effect condition the a an and of to it its is this your you".split())
NUMBER_WORDS = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
                "nine": "9", "ten": "10", "fifteen": "15", "twenty": "20", "thirty": "30"}
# words that belong to a number: "1 or greater", "2 cards"
QUALIFIERS = {"or", "greater", "less", "more", "fewer", "card", "cards", "unit", "units", "times"}
SKILL_BY_GRADE = {0: "boost", 1: "boost", 2: "intercept", 3: "twin-drive", 4: "triple-drive"}
TYPES = {"g unit": "g-unit", "gunit": "g-unit", "gunit-gg": "g-guardian"}


# ---- wiki

def api(**params):
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json"})
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "card-text-check/1.0"}), timeout=30))


def field(wikitext, name):
    m = re.search(r"\|\s*" + name + r"\s*=\s*(.*?)\n\s*(?:\||\}\})", wikitext, re.S)
    return m.group(1).strip() if m else ""


# the page's title and wikitext, and its effect with every template expanded ({{Perfect Guard}} → the ability's text)
def fetch(name, path):
    r = api(action="parse", page=name, prop="wikitext", redirects=1)
    if "error" in r:
        return False
    title, wikitext = r["parse"]["title"], r["parse"]["wikitext"]["*"]
    effect = field(wikitext, "effect")
    if effect:
        effect = api(action="expandtemplates", text=effect, title=title, prop="wikitext")["expandtemplates"]["wikitext"]
    json.dump({"name": name, "title": title, "wikitext": wikitext, "effect": effect}, open(path, "w", encoding="utf-8"),
              ensure_ascii=False)
    return True


def plain(t):
    t = re.sub(r"\[\[(Category|File):[^\]]*\]\]", " ", t)
    t = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", t)
    t = re.sub(r"<br\s*/?>", "\n", t)
    t = re.sub(r"</?[a-z]+[^>]*>", "", t).replace("'''", "").replace("''", "")
    return t.replace("-COST", " ")


def wiki_abilities(page):
    t = plain(page.get("effect", field(page["wikitext"], "effect")))
    t = re.sub(r"\b(Legion)(\d)", r"\1 \2", t)
    return [line for line in t.split("\n") if words(line)]


# ---- card file

def card_abilities(card):
    t = re.sub(r"^### (AUTO|ACT|CONT)$", "", card.get("text") or "", flags=re.M).replace("### ", "- ")
    t = re.sub(r"\((a card [^()]*)\)", r"\1", t)
    return [c for c in re.split(r"\n(?=- )", "\n" + t) if words(c)]


# ---- comparison

def without_reminders(t):
    t = re.sub(r"\(([A-Za-z/ ]{1,9})\)", r"<\1>", t)
    while True:
        s = re.sub(r"\([^()]{12,}\)", " ", t)
        if s == t:
            return t
        t = s


def tokens(t):
    t = without_reminders(t).lower().replace("’", "'").replace("“", '"').replace("”", '"')
    for a, b in ABBR:
        t = re.sub(a, b, t)
    t = re.sub(r"([a-z])([+-]\d)", r"\1 \2", t)
    ws = (w.strip("'-") for w in re.findall(r"[+-]?\d+|[a-z0-9'\-/]+", t))
    return [NUMBER_WORDS.get(w, w) for w in ws if w and w not in IGNORED]


def words(t):
    return Counter(tokens(t))


# each number with the word before it and the qualifiers after it: "grade 1 or greater", "cb 1"
def number_contexts(ts):
    out = Counter()
    for i, w in enumerate(ts):
        if re.fullmatch(r"[+-]?\d+", w):
            after = []
            for x in ts[i + 1:i + 3]:
                if x not in QUALIFIERS:
                    break
                after.append(x)
            out[" ".join([ts[i - 1] if i else ""] + [w] + after).strip()] += 1
    return out


# [(wiki ability or None, card-file-only words, wiki-only words)] for each pair that differs
def compare_text(card, page):
    wiki = wiki_abilities(page)
    mine = card_abilities(card)
    wiki_bags = [words(w) for w in wiki]
    groups = {i: [] for i in range(len(wiki))}
    unpaired = []
    for ab in mine:
        bag = words(ab)
        scores = [sum((bag & wb).values()) / max(1, sum(bag.values())) for wb in wiki_bags]
        if scores and max(scores) > 0.3:
            groups[scores.index(max(scores))].append(ab)
        else:
            unpaired.append(ab)
    out = []
    for i, w in enumerate(wiki):
        # one printed ability the card file splits in two repeats its zone and condition labels
        labels = r"\*\*(?:Zone|Condition):\*\*[^|\n]*\|?"
        first = re.findall(labels, groups[i][0]) if groups[i] else []
        parts = groups[i][:1] + [re.sub(labels, "", g) if re.findall(labels, g) == first else g for g in groups[i][1:]]
        a, b = tokens("\n".join(parts)), tokens(w)
        only_mine = (Counter(a) - Counter(b)) + (number_contexts(a) - number_contexts(b))
        only_wiki = (Counter(b) - Counter(a)) + (number_contexts(b) - number_contexts(a))
        changes_a, changes_b = [x for x in a if re.fullmatch(r"[+-]\d+", x)], [x for x in b if re.fullmatch(r"[+-]\d+", x)]
        if not only_mine and not only_wiki and changes_a != changes_b:
            only_mine, only_wiki = Counter({"order: " + " ".join(changes_a): 1}), Counter({"order: " + " ".join(changes_b): 1})
        if only_mine or only_wiki:
            out.append((w, only_mine, only_wiki))
    for ab in unpaired:
        out.append((None, words(ab), Counter()))
    return out


def norm(v):
    if v is None:
        return ""
    return re.sub(r"\s+", " ", plain(str(v))).strip().lower()


# "BT17e/130EN" and "BT17/130" are the same printing: set and number, without the language and the "e" of an English set
def printing(code):
    m = re.match(r"(.+?)e?/([a-z]*\d+)", code)
    return (m[1], m[2]) if m else code


def compare_stats(card, page):
    w, out = page["wikitext"], []

    def check(label, mine, theirs):
        if norm(mine) != norm(theirs):
            out.append(f"{label}: card file {mine or '-'}, wiki {theirs or '-'}")

    if page.get("title") and page["title"] != card["name"]:
        check("name", card["name"], page["title"])
    sets = " ".join(re.findall(r"\|\s*set\d\s*=([^\n]*)", w))
    printed = {printing(c) for c in re.findall(r"[\w-]+/[a-z]*\d+\w*", norm(sets))}
    for i in card.get("ids", []):
        if printing(i.split()[0].lower()) not in printed:
            out.append(f"card code: {i.split()[0]} not among the wiki's printings")
    kind = TYPES.get(norm(field(w, "style")) or norm(field(w, "unittype")), "trigger" if field(w, "trig") else "normal")
    check("type", card.get("type"), kind)
    check("grade", card.get("grade"), field(w, "grade"))
    check("power", card.get("power"), field(w, "power"))
    shield = norm(field(w, "shield"))
    check("shield", card.get("shield") or "", "" if shield in ("none", "0") else shield)
    check("trigger", card.get("trigger"), field(w, "trig"))
    if card.get("trigger"):
        check("trigger power", card.get("trigger_power"), field(w, "trigpower") or "5000")
    check("race", card.get("race"), field(w, "race"))
    if card.get("skill") and card.get("grade") in SKILL_BY_GRADE and card.get("skill") != SKILL_BY_GRADE[card["grade"]]:
        out.append(f"skill: {card.get('skill')} for a grade {card['grade']} (usually {SKILL_BY_GRADE[card['grade']]})")
    return out


# ---- run

def load(clan, refetch):
    cache = os.path.join(ROOT, ".temp", "wiki", clan)
    os.makedirs(cache, exist_ok=True)
    files = sorted(glob.glob(os.path.join(ROOT, "content", "cards", clan, "**", "*.yaml"), recursive=True))
    if not files:
        sys.exit(f"No card files in content/cards/{clan}/")
    for f in files:
        card = yaml.safe_load(open(f, encoding="utf-8"))
        path = os.path.join(cache, os.path.splitext(os.path.basename(f))[0] + ".json")
        if refetch or not os.path.exists(path) or "title" not in json.load(open(path, encoding="utf-8")):
            if not fetch(card["name"], path):
                yield f, card, None
                continue
            time.sleep(0.3)
        yield f, card, json.load(open(path, encoding="utf-8"))


def fmt(c):
    return " ".join(sorted(c.elements())) or "-"


def report(clan, refetch):
    differ = total = 0
    for f, card, page in load(clan, refetch):
        total += 1
        if page is None:
            print(f"{card['name']}  ({os.path.relpath(f, ROOT)})\n  no wiki page\n")
            differ += 1
            continue
        stats, text = compare_stats(card, page), compare_text(card, page)
        if not stats and not text:
            continue
        differ += 1
        print(f"{card['name']}  ({os.path.relpath(f, ROOT)})" + ("  [wiki page has several versions]" if "<tabber>" in page["wikitext"] else ""))
        for s in stats:
            print(f"  {s}")
        for w, mine, theirs in text:
            print(f"  ability: {(w or '(no matching wiki ability)')[:90].strip()}")
            print(f"    card file only: {fmt(mine)}\n    wiki only:      {fmt(theirs)}")
        print()
    print(f"{differ} of {total} cards differ from the wiki")


# one planted error each: (name, pattern, replacement); applied to the first match in the card file's text
MUTATIONS = [
    ("power number", r"(Power ?\+)(\d)000", lambda m: f"{m[1]}{int(m[2]) % 9 + 1}000"),
    ("shield number", r"(Shield ?\+)(\d+)", lambda m: f"{m[1]}{int(m[2]) + 5000}"),
    ("CB amount", r"\bCB(\d)", lambda m: f"CB{int(m[1]) + 1}"),
    ("CB to SB", r"\bCB(\d)", lambda m: f"SB{m[1]}"),
    ("SB to CB", r"\bSB(\d)", lambda m: f"CB{m[1]}"),
    ("GB/LB number", r"\b(GB|LB)(\d)", lambda m: f"{m[1]}{int(m[2]) + 1}"),
    ("grade", r"\bgrade (\d)", lambda m: f"grade {(int(m[1]) + 1) % 4}"),
    ("number word", r"\b(one|two|three|four|five)\b", lambda m: {"one": "two", "two": "three", "three": "one", "four": "five", "five": "four"}[m[1]]),
    ("greater/less", r"\bor (greater|less)\b", lambda m: "or " + ("less" if m[1] == "greater" else "greater")),
    ("drop 'other'", r"\bother ", lambda m: ""),
    ("drop 'up to'", r"\bup to ", lambda m: ""),
    ("rest/stand", r"\b(Rest|Stand)\b", lambda m: "Stand" if m[1] == "Rest" else "Rest"),
    ("opponent's", r"\byour (rear-guard|vanguard|unit)", lambda m: f"your opponent's {m[1]}"),
    ("end of turn/battle", r"end of (that battle|turn)", lambda m: "end of turn" if m[1] != "turn" else "end of that battle"),
    ("zone", r"\b(drop zone|soul|hand)\b", lambda m: {"drop zone": "soul", "soul": "hand", "hand": "drop zone"}[m[1]]),
    ("circle", r"\((RC|VC)\)", lambda m: "(VC)" if m[1] == "RC" else "(RC)"),
    ("drop a sentence", r"\. ([A-Z][^.]*\.)", lambda m: "."),
    ("swap numbers across abilities", None, None),
]


# every text with two Power / Shield values of different abilities swapped
def swaps_across(text):
    nums = list(re.finditer(r"(?:Power|Shield) ?\+(\d+)", text))
    for a in nums:
        for b in nums:
            if a.start() < b.start() and a[1] != b[1] and "\n- " in text[a.end():b.start()]:
                yield text[:a.start(1)] + b[1] + text[a.end(1):b.start(1)] + a[1] + text[b.end(1):]


def variants(text, pattern, repl):
    if pattern is None:
        yield from swaps_across(text)
        return
    for m in re.finditer(pattern, text):
        new = text[:m.start()] + repl(m) + text[m.end():]
        if new != text:
            yield new


# a wrong value for each stat the card has
def stat_errors(card):
    for key in ("grade", "power", "shield", "trigger_power"):
        if isinstance(card.get(key), int):
            yield key, card[key] + (1 if key == "grade" else 1000)
    if card.get("trigger"):
        yield "trigger", "draw" if card["trigger"] != "draw" else "stand"
    yield "race", "Human"
    yield "name", card["name"] + "x"
    yield "type", "normal" if card.get("type") != "normal" else "trigger"
    yield "ids", ["ZZ01/001EN"]


def selftest(clan):
    clean = [(card, page) for _, card, page in load(clan, False) if page and not compare_stats(card, page) and not compare_text(card, page)]
    print(f"{len(clean)} cards match the wiki; planting one error at a time, at every place it fits\n")
    misses = []
    for name, pattern, repl in MUTATIONS:
        tried = caught = 0
        for card, page in clean:
            for new in variants(card.get("text") or "", pattern, repl):
                tried += 1
                if compare_text({**card, "text": new}, page):
                    caught += 1
                else:
                    misses.append(f"{name}: {card['name']}")
        print(f"  {name:32} {caught}/{tried}" if tried else f"  {name:32} (no card to plant it in)")
    tried = caught = 0
    for card, page in clean:
        for key, value in stat_errors(card):
            tried += 1
            if compare_stats({**card, key: value}, page):
                caught += 1
            else:
                misses.append(f"stat {key}: {card['name']}")
    print(f"  {'stats':32} {caught}/{tried}")
    if misses:
        print("\nMissed:\n  " + "\n  ".join(misses))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        sys.exit(__doc__)
    if "--selftest" in sys.argv:
        selftest(args[0])
    else:
        report(args[0], "--refetch" in sys.argv)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
