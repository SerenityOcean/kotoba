"""把青空文庫的作品转成多読文章（library/content/tadoku/*.md），再用 upload.py 传上去。

    python3 library/aozora.py                    # 把下面 WORKS 里的都转一遍
    python3 library/upload.py library/content    # 传到本地后端

青空文庫收的是著作权过期的作品，可以整篇放进来；每篇都带上原文链接（图书卡片页）。

转换：
    ｜底字《よみ》 / 漢字《よみ》   → 漢字[よみ]（网站的注音记法）。底字不全是汉字的（｜あの人《ひと》）
                                    记法表示不了，只留底字
    ［＃…］                         排版注记（字下げ、傍点……）删掉
    ※［＃…］                       外字：注记里写了对应的 Unicode 就换成那个字，没写就删掉
    ／＼ ／″＼                     踊り字（くの字点）换成 〳〵 〴〵
文件头（标题、作者、记号说明）和文末的「底本：」那一大段都去掉。
"""

import io
import re
import sys
import urllib.request
import zipfile
from pathlib import Path

# 卡片页地址、slug、题材、难度、卡片样式（cover 要配 tint 和 glyph）
WORKS = [
    ("https://www.aozora.gr.jp/cards/000879/card92.html", "kumo-no-ito", "文学", "N2", "cover", "sakura", "糸"),
    ("https://www.aozora.gr.jp/cards/000121/card637.html", "tebukuro-wo-kaini", "童話", "N3", "cover", "ai", "雪"),
    ("https://www.aozora.gr.jp/cards/000121/card628.html", "gongitsune", "童話", "N3", "plain", None, None),
    ("https://www.aozora.gr.jp/cards/000081/card43754.html", "chumon-no-oi-ryoriten", "童話", "N2", "cover", "take", "森"),
    ("https://www.aozora.gr.jp/cards/000879/card42.html", "hana", "文学", "N1", "plain", None, None),
    ("https://www.aozora.gr.jp/cards/000879/card170.html", "toshishun", "文学", "N2", "cover", "kin", "仙"),
    ("https://www.aozora.gr.jp/cards/000035/card1567.html", "hashire-merosu", "文学", "N1", "plain", None, None),
]

# 标题的读音。青空文庫的标题不带ルビ，上传时由词典补，人名、专名常猜错（杜子春 → もりこはる），
# 这里写上的照这个注
TITLE_READINGS = {
    "toshishun": "杜子春[とししゅん]",
}

OUT = Path(__file__).parent / "content" / "tadoku"

KANJI = r"[一-鿿々〆ヶ〇]"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "kotoba-tadoku-import"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def text_of(card_url):
    """卡片页上找「テキストファイル(ルビあり)」那个 zip，解出里面的 txt（Shift_JIS）"""
    html = fetch(card_url).decode("utf-8", errors="replace")
    match = re.search(r'href="\./files/([^"]+\.zip)"', html)
    if not match:
        raise ValueError("卡片页上没找到 zip")
    zipped = fetch(card_url.rsplit("/", 1)[0] + "/files/" + match.group(1))
    with zipfile.ZipFile(io.BytesIO(zipped)) as z:
        name = next(n for n in z.namelist() if n.lower().endswith(".txt"))
        return z.read(name).decode("cp932")


def convert(raw):
    """返回 (标题, 作者, 正文)"""
    lines = raw.replace("\r\n", "\n").split("\n")
    title, author = lines[0].strip(), lines[1].strip()
    text = "\n".join(lines)
    # 文件头：标题、作者之后，两行 ------ 之间是记号说明；没有说明的作品正文从第三行起
    parts = re.split(r"\n-{20,}\n", text, maxsplit=2)
    body = parts[2] if len(parts) == 3 else "\n".join(lines[2:])
    body = re.split(r"\n\s*底本：", body, maxsplit=1)[0]

    # 外字：注记里给了 Unicode 的换成那个字（※［＃「…」、U+XXXX、…］）
    def gaiji(m):
        code = re.search(r"U\+([0-9A-Fa-f]{4,5})", m.group(0))
        return chr(int(code.group(1), 16)) if code else ""
    body = re.sub(r"※［＃[^］]*］", gaiji, body)
    body = re.sub(r"［＃[^］]*］", "", body)
    body = body.replace("／″＼", "〴〵").replace("／＼", "〳〵")

    # ｜ 指明了底字从哪儿起
    def explicit(m):
        base, reading = m.group(1), m.group(2)
        return f"{base}[{reading}]" if re.fullmatch(KANJI + "+", base) else base
    body = re.sub(r"｜([^｜《]+)《([^》]+)》", explicit, body)
    # 没有 ｜ 的：读音管前面连着的一串汉字
    body = re.sub(rf"({KANJI}+)《([^》]+)》", r"\1[\2]", body)
    # 剩下的（底字是假名、记号的）读音丢掉
    body = re.sub(r"《[^》]*》", "", body)

    body = re.sub(r"[ \t]+\n", "\n", body)
    body = re.sub(r"\n{3,}", "\n\n", body).strip()
    return title, author, body


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    only = set(sys.argv[1:])
    for url, slug, kind, level, style, tint, glyph in WORKS:
        if only and slug not in only:
            continue
        try:
            title, author, body = convert(text_of(url))
        except Exception as e:  # 一篇失败不耽误别的
            print(f"  ✗ {slug}：{e}")
            continue
        head = [f"slug: {slug}", f"title: {TITLE_READINGS.get(slug, title)}", f"kind: {kind}", f"level: {level}",
                f"author: {author}", "source: 青空文庫", f"source_url: {url}", f"style: {style}"]
        if tint:
            head += [f"tint: {tint}", f"glyph: {glyph}"]
        (OUT / f"{slug}.md").write_text("---\n" + "\n".join(head) + "\n---\n" + body + "\n", encoding="utf-8")
        length = len(re.sub(r"\s", "", re.sub(r"\[[^\]]*\]", "", body)))
        print(f"  ✓ {slug:<24} {title}（{author}）{length} 字")


if __name__ == "__main__":
    main()
