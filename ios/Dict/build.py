"""Builds Kotoba/Resources/dict.sqlite, the dictionary inside the app.

    python3 Dict/build.py /path/to/data/dict

The folder holds the same raw files DictImportRunner reads (JMdict, Chinese Wiktionary, JLPT lists, OpenCC
tables); they are not in the repository. Words that have a Chinese meaning, are common, or are on a JLPT
list go in; the rest stay on the server. basic.tsv holds short Chinese meanings, written by AI, for basic
words the Wiktionary has nothing or something wrong for.
"""
import glob, json, os, re, sqlite3, subprocess, sys, tempfile

here = os.path.dirname(os.path.abspath(__file__))
java = os.path.join(here, "../../backend/src/main/java/com/keshi/kotoba/dict/")
out = os.path.join(here, "../Kotoba/Resources/dict.sqlite")


def jar(pattern):
    found = sorted(glob.glob(os.path.expanduser("~/.m2/repository/" + pattern)))
    return [f for f in found if "sources" not in f][-1]


libs = ":".join([
    jar("tools/jackson/core/jackson-databind/3.*/*.jar"), jar("tools/jackson/core/jackson-core/3.*/*.jar"),
    jar("com/fasterxml/jackson/core/jackson-annotations/2.2*/*.jar")])

with tempfile.TemporaryDirectory() as tmp:
    sources = [java + "DictImport.java", java + "DictText.java", java + "DictViews.java", here + "/Dump.java"]
    subprocess.run(["javac", "-nowarn", "-encoding", "UTF-8", "-cp", libs, "-d", tmp, *sources], check=True)
    dump = tmp + "/words.jsonl"
    subprocess.run(["java", "-Xmx3g", "-Dfile.encoding=UTF-8", "-cp", tmp + ":" + libs,
                    "com.keshi.kotoba.dict.Dump", sys.argv[1], dump], check=True)
    words = [json.loads(line) for line in open(dump, encoding="utf-8")]

basic = {}
for line in open(here + "/basic.tsv", encoding="utf-8"):
    if not line.startswith("#") and line.strip():
        number, meaning = line.rstrip("\n").split("\t")
        basic[int(number)] = meaning.split("／")
# だんだん as a dialect "thank you" carries the JLPT level meant for 段々 and would hide it.
words = [w for w in words if w["id"] != 2546180]
for w in words:
    if w["id"] in basic:
        w["senses"] = basic.pop(w["id"])
        w["terms"] = {t: i for t, i in w["terms"].items() if t.isascii()}
        for i, sense in enumerate(w["senses"]):
            for t in re.split("[，；、]", re.sub("（[^）]*）", "", sense)):
                if t.strip():
                    w["terms"].setdefault(t.strip(), i)
print("basic meanings without a word:", sorted(basic))

if os.path.exists(out):
    os.remove(out)
db = sqlite3.connect(out)
# Lists are kept as lines of text; an example is its two halves with a tab between.
db.executescript("""
    pragma journal_mode = off;
    create table word (id integer primary key, headword text, reading text, spellings text, pos text,
      conjugation text, transitivity text, level int, rank int, senses text, english text, examples text);
    create table form (key text, id int, primary key (key, id)) without rowid;
    create table hanzi (key text, id int, primary key (key, id)) without rowid;
    create table gloss (term text, id int, sense int, primary key (term, id)) without rowid;
""")


def lines(items):
    return "\n".join(" ".join(i.split()) for i in items) or None


for w in words:
    db.execute("insert into word values (?,?,?,?,?,?,?,?,?,?,?,?)", (
        w["id"], w["headword"], w["reading"], lines(w["spellings"]), w["pos"], w["conjugation"], w["transitivity"],
        w["level"], w["rank"], lines(w["senses"]), lines(w["english"]),
        "\n".join("\t".join(" ".join(s.split()) for s in e) for e in w["examples"]) or None))
    db.executemany("insert into form values (?,?)", [(k, w["id"]) for k in w["keys"]])
    db.executemany("insert into hanzi values (?,?)", [(k, w["id"]) for k in w["hanzi"]])
    db.executemany("insert into gloss values (?,?,?)", [(t, w["id"], i) for t, i in w["terms"].items()])
db.commit()
db.execute("vacuum")
count = lambda sql: db.execute(sql).fetchone()[0]
print(f"{len(words)} words, {count('select count(*) from word where senses is not null')} with Chinese, "
      f"{count('select count(*) from form')} forms, {count('select count(*) from gloss')} meanings, "
      f"{os.path.getsize(out) / 1e6:.1f} MB")
