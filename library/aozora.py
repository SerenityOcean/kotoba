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
# 挑的是适合可理解性输入的：短、情节清楚、用新字新仮名（旧仮名的「いつて」「ゐる」会误导初学者），
# 从易到难大致排成 N4 的短童话 → N3 的昔话和童话 → N2 的短篇 → N1 的名作。
A = "https://www.aozora.gr.jp/cards/"
WORKS = [
    # N4：新美南吉的短童话，一两千字以内，句子短、重复多
    (A + "000121/card4719.html", "kyonen-no-ki", "童話", "N4", "cover", "take", "木"),
    (A + "000121/card4723.html", "amedama", "童話", "N4", "plain", None, None),
    (A + "000121/card4718.html", "nihiki-no-kaeru", "童話", "N4", "plain", None, None),
    (A + "000121/card4676.html", "sato-no-haru-yama-no-haru", "童話", "N4", "cover", "sakura", "春"),
    (A + "000121/card4724.html", "ki-no-matsuri", "童話", "N4", "plain", None, None),
    (A + "000121/card4717.html", "ichinensei-tachi-to-hiyome", "童話", "N4", "plain", None, None),
    # N3：楠山正雄重写的昔话，大家知道情节，正好用来猜词
    (A + "000329/card18376.html", "momotaro", "昔話", "N3", "cover", "kin", "桃"),
    (A + "000329/card3390.html", "urashima-taro", "昔話", "N3", "cover", "ai", "亀"),
    (A + "000329/card43457.html", "issun-boshi", "昔話", "N3", "plain", None, None),
    (A + "000329/card3391.html", "hanasaka-jijii", "昔話", "N3", "cover", "sakura", "花"),
    (A + "000329/card18378.html", "shitakiri-suzume", "昔話", "N3", "plain", None, None),
    (A + "000329/card18334.html", "saru-kani-gassen", "昔話", "N3", "plain", None, None),
    (A + "000329/card18377.html", "kachikachi-yama", "昔話", "N3", "plain", None, None),
    (A + "000329/card18337.html", "kintaro", "昔話", "N3", "plain", None, None),
    (A + "000329/card18336.html", "bunbuku-chagama", "昔話", "N3", "plain", None, None),
    # N3：新美南吉、小川未明、宫泽贤治里情节简单的童话
    (A + "000121/card628.html", "gongitsune", "童話", "N3", "plain", None, None),
    (A + "000121/card637.html", "tebukuro-wo-kaini", "童話", "N3", "cover", "ai", "雪"),
    (A + "000121/card627.html", "akai-rousoku", "童話", "N3", "plain", None, None),
    (A + "000121/card632.html", "kitsune", "童話", "N3", "plain", None, None),
    (A + "000121/card56254.html", "chiisai-taro-no-kanashimi", "童話", "N3", "plain", None, None),
    (A + "000121/card636.html", "masabou-to-kuro", "童話", "N3", "plain", None, None),
    (A + "000121/card3313.html", "oootoko-no-hanashi", "童話", "N3", "plain", None, None),
    (A + "000121/card630.html", "hananoki-mura", "童話", "N3", "cover", "take", "村"),
    (A + "000121/card635.html", "ojiisan-no-ranpu", "童話", "N3", "cover", "kin", "灯"),
    (A + "001475/card51034.html", "nobara", "童話", "N3", "cover", "sakura", "薔"),
    (A + "001475/card51005.html", "akai-rousoku-to-ningyo", "童話", "N3", "cover", "ai", "魚"),
    (A + "001475/card50999.html", "kin-no-wa", "童話", "N3", "plain", None, None),
    (A + "001475/card51089.html", "tsukiyo-to-megane", "童話", "N3", "plain", None, None),
    (A + "000081/card43752.html", "donguri-to-yamaneko", "童話", "N3", "cover", "take", "猫"),
    (A + "000081/card45679.html", "yukiwatari", "童話", "N3", "plain", None, None),
    (A + "000081/card473.html", "yodaka-no-hoshi", "童話", "N3", "cover", "ai", "星"),
    (A + "000081/card46605.html", "yamanashi", "童話", "N3", "plain", None, None),
    (A + "000081/card51156.html", "icho-no-mi", "童話", "N3", "plain", None, None),
    # 写给孩子的科学随笔：茶碗里的热气讲到云和风
    (A + "000042/card2363.html", "chawan-no-yu", "随筆", "N3", "cover", "kin", "湯"),
    # N2：短篇小说、情节好跟的名作
    (A + "000879/card92.html", "kumo-no-ito", "文学", "N2", "cover", "sakura", "糸"),
    (A + "000081/card43754.html", "chumon-no-oi-ryoriten", "童話", "N2", "cover", "take", "森"),
    (A + "000879/card43015.html", "toshishun", "文学", "N2", "cover", "kin", "仙"),
    (A + "000879/card43016.html", "torokko", "文学", "N2", "cover", "take", "線"),
    (A + "000879/card43017.html", "mikan", "文学", "N2", "cover", "kin", "柑"),
    (A + "000879/card149.html", "shiro", "文学", "N2", "plain", None, None),
    (A + "000879/card95.html", "majutsu", "文学", "N2", "plain", None, None),
    (A + "000879/card56.html", "inu-to-fue", "童話", "N2", "plain", None, None),
    (A + "000081/card470.html", "sero-hiki-no-goshu", "童話", "N2", "cover", "ai", "弓"),
    (A + "000121/card638.html", "ushi-wo-tsunaida-tsubaki", "童話", "N2", "plain", None, None),
    (A + "000025/card211.html", "hitofusa-no-budou", "文学", "N2", "cover", "sakura", "葡"),
    (A + "000035/card2257.html", "ougon-fukei", "文学", "N2", "plain", None, None),
    (A + "000035/card42376.html", "hazakura-to-mateki", "文学", "N2", "plain", None, None),
    (A + "000035/card1573.html", "yuki-no-yoru-no-hanashi", "文学", "N2", "plain", None, None),
    # N1：语言更硬、但值得读的名作
    (A + "000879/card42.html", "hana", "文学", "N1", "plain", None, None),
    (A + "000035/card1567.html", "hashire-merosu", "文学", "N1", "plain", None, None),
    (A + "000148/card799.html", "yume-juya", "文学", "N1", "cover", "ai", "夢"),
    (A + "000148/card753.html", "buncho", "随筆", "N1", "plain", None, None),
    (A + "000879/card127.html", "rashomon", "文学", "N1", "cover", "kin", "門"),
    (A + "000129/card45245.html", "takasebune", "文学", "N1", "plain", None, None),
    (A + "000119/card624.html", "sangetsuki", "文学", "N1", "cover", "take", "虎"),
    (A + "000119/card621.html", "meijinden", "文学", "N1", "plain", None, None),
    (A + "000074/card424.html", "remon", "文学", "N1", "cover", "kin", "檸"),
    (A + "000879/card179.html", "yabu-no-naka", "文学", "N1", "plain", None, None),
]

# 标题的读音。青空文庫的标题不带ルビ，上传时由词典补，人名、专名常猜错（杜子春 → もりこはる），
# 这里写上的照这个注
TITLE_READINGS = {
    "toshishun": "杜子春[とししゅん]",
    "kyonen-no-ki": "去年[きょねん]の木[き]",
    "amedama": "飴[あめ]だま",
    "nihiki-no-kaeru": "二[に]ひきの蛙[かえる]",
    "sato-no-haru-yama-no-haru": "里[さと]の春[はる]、山[やま]の春[はる]",
    "ki-no-matsuri": "木[き]の祭[まつ]り",
    "ichinensei-tachi-to-hiyome": "一年生[いちねんせい]たちとひよめ",
    "momotaro": "桃太郎[ももたろう]",
    "urashima-taro": "浦島太郎[うらしまたろう]",
    "issun-boshi": "一寸法師[いっすんぼうし]",
    "hanasaka-jijii": "花咲[はなさ]かじじい",
    "shitakiri-suzume": "舌切[したき]りすずめ",
    "saru-kani-gassen": "猿[さる]かに合戦[がっせん]",
    "kachikachi-yama": "かちかち山[やま]",
    "kintaro": "金太郎[きんたろう]",
    "bunbuku-chagama": "文福[ぶんぶく]茶[ちゃ]がま",
    "gongitsune": "ごん狐[ぎつね]",
    "tebukuro-wo-kaini": "手袋[てぶくろ]を買[か]いに",
    "akai-rousoku": "赤[あか]い蝋燭[ろうそく]",
    "kitsune": "狐[きつね]",
    "chiisai-taro-no-kanashimi": "小[ちい]さい太郎[たろう]の悲[かな]しみ",
    "masabou-to-kuro": "正坊[まさぼう]とクロ",
    "oootoko-no-hanashi": "巨男[おおおとこ]の話[はなし]",
    "hananoki-mura": "花[はな]のき村[むら]と盗人[ぬすびと]たち",
    "nobara": "野[の]ばら",
    "akai-rousoku-to-ningyo": "赤[あか]いろうそくと人魚[にんぎょ]",
    "kin-no-wa": "金[きん]の輪[わ]",
    "tsukiyo-to-megane": "月夜[つきよ]と眼鏡[めがね]",
    "donguri-to-yamaneko": "どんぐりと山猫[やまねこ]",
    "yukiwatari": "雪渡[ゆきわた]り",
    "yodaka-no-hoshi": "よだかの星[ほし]",
    "icho-no-mi": "いちょうの実[み]",
    "chawan-no-yu": "茶[ちゃ]わんの湯[ゆ]",
    "kumo-no-ito": "蜘蛛[くも]の糸[いと]",
    "chumon-no-oi-ryoriten": "注文[ちゅうもん]の多[おお]い料理店[りょうりてん]",
    "mikan": "蜜柑[みかん]",
    "shiro": "白[しろ]",
    "majutsu": "魔術[まじゅつ]",
    "inu-to-fue": "犬[いぬ]と笛[ふえ]",
    "sero-hiki-no-goshu": "セロ弾[ひ]きのゴーシュ",
    "ushi-wo-tsunaida-tsubaki": "牛[うし]をつないだ椿[つばき]の木[き]",
    "hitofusa-no-budou": "一房[ひとふさ]の葡萄[ぶどう]",
    "ougon-fukei": "黄金[おうごん]風景[ふうけい]",
    "hazakura-to-mateki": "葉桜[はざくら]と魔笛[まてき]",
    "yuki-no-yoru-no-hanashi": "雪[ゆき]の夜[よる]の話[はなし]",
    "hana": "鼻[はな]",
    "hashire-merosu": "走[はし]れメロス",
    "yume-juya": "夢[ゆめ]十夜[じゅうや]",
    "buncho": "文鳥[ぶんちょう]",
    "rashomon": "羅生門[らしょうもん]",
    "takasebune": "高瀬舟[たかせぶね]",
    "sangetsuki": "山月記[さんげつき]",
    "meijinden": "名人伝[めいじんでん]",
    "remon": "檸檬[れもん]",
    "yabu-no-naka": "藪[やぶ]の中[なか]",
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
