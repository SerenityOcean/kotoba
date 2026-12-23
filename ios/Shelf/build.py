"""把 texts/*.md 打包进 App：Resources/shelf.json（书目）和 Resources/Shelf/<slug>.txt（正文）。

    python3 ios/Shelf/build.py

加一本书：在 texts/ 里放一个 md（头信息和网站 library/content/tadoku 的一样，可以原样传到网站），
正文里的汉字都写成 漢字[よみ]，再到 Kotoba/Resources/stories.json 里写一条介绍，然后跑这个脚本。
书架从易到难排，同一级里短的在前。
"""

import json
import re
from pathlib import Path

HERE = Path(__file__).parent
OUT = HERE.parent / "Kotoba" / "Resources"
RUBY = re.compile(r"([一-鿿々〆ヶ]+)\[([^\]]+)\]")


def excerpt(body, room=150):
    """开头几行：去掉「一」这样的章节号，凑够 150 个字，断在行尾。"""
    out, n = [], 0
    for line in body.split("\n"):
        plain = RUBY.sub(r"\1", line).strip("　 ")
        if len(plain) < 3 and not out:
            continue
        if plain:
            out.append(line)
            n += len(plain)
        if n >= room:
            break
    return "\n".join(out)


def main():
    folder = OUT / "Shelf"
    folder.mkdir(exist_ok=True)
    notes = {n["title"] for n in json.loads((OUT / "stories.json").read_text(encoding="utf-8"))}
    books = []
    for path in sorted((HERE / "texts").glob("*.md")):
        _, head, body = path.read_text(encoding="utf-8").split("---\n", 2)
        meta = dict(line.split(": ", 1) for line in head.strip().split("\n"))
        body = body.strip("\n")
        plain = RUBY.sub(r"\1", body)
        if RUBY.sub(r"\1", meta["title"]) not in notes:
            raise SystemExit(f"{path.name}：stories.json 里还没有介绍")
        unread = set(re.findall(r"[一-鿿々]+", RUBY.sub("", body)))
        if unread:
            print(f"  {path.stem}：没有注音 {unread}")
        (folder / f"{meta['slug']}.txt").write_text(body, encoding="utf-8")
        books.append({
            "slug": meta["slug"], "title": meta["title"], "kind": meta["kind"], "level": int(meta["level"][1]),
            "author": meta["author"], "source": meta["source"], "sourceUrl": meta.get("source_url"),
            "length": len(re.sub(r"\s", "", plain)), "excerpt": excerpt(body),
        })
    books.sort(key=lambda b: (-b["level"], b["length"]))
    (OUT / "shelf.json").write_text(json.dumps(books, ensure_ascii=False, indent=1), encoding="utf-8")
    kept = {b["slug"] for b in books}
    for old in folder.glob("*.txt"):
        if old.stem not in kept:
            print("  多出来的正文：", old.name)
    print(len(books), "本；", {l: sum(b["level"] == l for b in books) for l in (5, 4, 3)})


if __name__ == "__main__":
    main()
