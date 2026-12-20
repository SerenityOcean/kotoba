"""检查聴く的材料（frontend/src/media/listening/*.json）和录音是不是都对得上。

    python3 library/check_listening.py            # 检查全部
    python3 library/check_listening.py kissaten   # 只看几段（按 slug）

格式见 docs/listening-content-spec.md。有错的打出来、退出码 1；只是提醒的打 「注意」，不算错。
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PIECES = ROOT / "frontend" / "src" / "media" / "listening"
AUDIO = ROOT / "frontend" / "public" / "audio"

KANJI = r"[一-鿿々〆ヶ〇]"
# 和前端 reading.ts 的 RUBY 一样：底字是连着的汉字，读音是括号里的
RUBY = re.compile(rf"({KANJI}+)\[([^\[\]]+)\]")
SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
FILE = re.compile(r"\d{3}-[a-z0-9-]+\.json")
HIRAGANA = re.compile(r"[ぁ-ゖー]+")
KINDS = {"会話", "電話", "放送", "案内", "天気", "ニュース", "スピーチ", "ラジオ", "解説", "留守電"}


def check(path, seen):
    errors, notes = [], []
    err, note = errors.append, notes.append
    if not FILE.fullmatch(path.name):
        err("文件名要像 012-kissaten.json：三位序号、连字符、slug")
    try:
        piece = json.loads(path.read_text(encoding="utf-8"))
    except ValueError as e:
        return [f"不是合法的 JSON：{e}"], []

    for key, kind in (("slug", str), ("title", str), ("kind", str), ("level", int), ("scene", str),
                      ("topic", str), ("speakers", list), ("lines", list)):
        if not isinstance(piece.get(key), kind):
            err(f"缺 {key}，或类型不对（要 {kind.__name__}）")
    if errors:
        return errors, notes

    slug = piece["slug"]
    if not SLUG.fullmatch(slug):
        err(f"slug「{slug}」只能用小写字母、数字、连字符")
    if not path.stem.endswith(slug):
        err(f"文件名里的 slug 和 JSON 里的「{slug}」不一致")
    if slug in seen:
        err(f"slug「{slug}」和 {seen[slug]} 重了")
    seen[slug] = path.name
    if piece["level"] not in (1, 2, 3, 4, 5):
        err("level 要是 1–5（5 = N5）")
    if piece["kind"] not in KINDS:
        note(f"kind「{piece['kind']}」不在常用的几种里（{'、'.join(sorted(KINDS))}）")
    extra = set(piece) - {"slug", "title", "kind", "level", "scene", "topic", "speakers", "lines", "credit"}
    if extra:
        err(f"多出来的字段：{', '.join(sorted(extra))}")

    speakers = piece["speakers"]
    for i, s in enumerate(speakers):
        if not isinstance(s.get("name"), str) or not isinstance(s.get("pitch"), (int, float)):
            err(f"speakers[{i}] 要有 name 和 pitch")
        elif not 0.5 <= s["pitch"] <= 1.5:
            err(f"speakers[{i}].pitch 要在 0.5–1.5")
    if len(speakers) > 1 and len({s.get("pitch") for s in speakers}) < len(speakers):
        note("几个人的 pitch 一样：没有录音时合成语音会听不出谁是谁")

    lines = piece["lines"]
    if not 4 <= len(lines) <= 30:
        note(f"{len(lines)} 句：建议 6–20 句")
    used = set()
    for n, line in enumerate(lines, 1):
        where = f"第 {n} 句"
        for key in ("who", "text", "zh", "audio", "seconds"):
            if key not in line:
                err(f"{where} 缺 {key}")
        extra = set(line) - {"who", "text", "zh", "audio", "seconds"}
        if extra:
            err(f"{where} 多出来的字段：{', '.join(sorted(extra))}")
        if not isinstance(line.get("who"), int) or not 0 <= line["who"] < len(speakers):
            err(f"{where} 的 who 要是 speakers 的下标（0–{len(speakers) - 1}）")
        else:
            used.add(line["who"])
        text = line.get("text", "")
        if text.count("[") != text.count("]"):
            err(f"{where} 方括号不成对：{text}")
        for m in re.finditer(r"\[[^\[\]]*\]", text):
            before = text[: m.start()]
            if not before or not re.match(KANJI, before[-1]):
                err(f"{where} 注音前面不是汉字（底字只认汉字）：…{text[max(0, m.start() - 6):m.end()]}")
        for base, reading in RUBY.findall(text):
            if not HIRAGANA.fullmatch(reading):
                err(f"{where} 读音要用平假名：{base}[{reading}]")
        bare = RUBY.sub("", text)
        if re.search(KANJI, bare):
            note(f"{where} 有没注音的汉字：{''.join(re.findall(KANJI, bare))}")
        if len(RUBY.sub(r"\1", text)) > 70:
            note(f"{where} 一句超过 70 字，跟读时太长，考虑拆开")
        audio = line.get("audio")
        expected = f"listen/{slug}/{n:02d}.mp3"
        if audio != expected:
            err(f"{where} 的 audio 要写 {expected}（现在是 {audio}）")
        elif not (AUDIO / audio).is_file():
            err(f"{where} 的录音文件不在：frontend/public/audio/{audio}")
        sec = line.get("seconds")
        if not isinstance(sec, (int, float)) or not 0.3 <= sec <= 40:
            err(f"{where} 的 seconds 要是录音的秒数（0.3–40）")
    if len(used) < len(speakers):
        err("有的说话人一句都没说")

    title = piece["title"]
    if re.search(KANJI, RUBY.sub("", title)):
        note(f"标题里有没注音的汉字：{title}")

    folder = AUDIO / "listen" / slug
    if folder.is_dir():
        wanted = {f"{n:02d}.mp3" for n in range(1, len(lines) + 1)}
        stray = sorted(p.name for p in folder.iterdir() if p.name not in wanted)
        if stray:
            note(f"录音目录里多出来的文件：{', '.join(stray)}")
    return errors, notes


def main():
    only = set(sys.argv[1:])
    paths = sorted(PIECES.glob("*.json"))
    if not paths:
        print(f"{PIECES} 下面还没有 .json")
        return
    seen, bad = {}, 0
    for path in paths:
        errors, notes = check(path, seen)
        if only and not any(path.stem.endswith(s) for s in only):
            continue
        if errors or notes:
            print(f"\n{path.name}")
        for e in errors:
            print(f"  ✗ {e}")
        for n in notes:
            print(f"  注意 {n}")
        bad += bool(errors)
    print(f"\n{len(paths)} 段，{bad} 段有错" if bad else f"\n{len(paths)} 段都没问题")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
