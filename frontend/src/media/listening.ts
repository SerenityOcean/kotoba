import { stripFurigana } from '../reading'

/**
 * 聴く的材料。都是站里自己写的短对话和广播稿，一句一句放。
 *
 * 两个来源：
 * - 下面 BUILT_IN 里写死的几段，没有录音，用浏览器的日语声音读；
 * - `listening/*.json`，一个文件一段，格式见 docs/listening-content-spec.md。
 *   每句带 `audio`（frontend/public/audio/ 下的路径）就放录音，取不到再退回浏览器朗读。
 *
 * 文字用站里的方括号注音记法：`温[あたた]める`。读的时候把注音去掉。
 * 说话的人各有一个音高（合成语音用），免得两个人听起来是同一个人。
 */

export interface Speaker {
  name: string
  /** 0.5 ~ 1.5，1 是默认 */
  pitch: number
}

export interface Line {
  /** speakers 里的下标；广播只有一个人 */
  who: number
  text: string
  /** 这一句的中文，看字那一档点开才显示 */
  zh: string
  /** 录音，相对 frontend/public/audio/，如 `listen/kissaten/01.mp3`；没有就用合成语音 */
  audio?: string
  /** 录音有几秒，估总时长用 */
  seconds?: number
}

export interface ListenPiece {
  slug: string
  title: string
  /** 体裁：会話、電話、放送、案内、天気、ニュース、スピーチ……（列表上按它筛选） */
  kind: string
  level: number
  /** 一句话说明在哪、谁和谁 */
  scene: string
  speakers: Speaker[]
  lines: Line[]
  /** 话题：吃饭、交通、看病……（列表卡片上显示，没有就不显示） */
  topic?: string
  /** 录音用的声音要求署名时写在这里（如「VOICEVOX:四国めたん」），播放页上显示 */
  credit?: string
}

const BUILT_IN: ListenPiece[] = [
  {
    slug: 'konbini',
    title: 'コンビニで温[あたた]めますか',
    kind: '会話',
    level: 4,
    scene: '便利店收银台 · 店员和客人',
    speakers: [
      { name: '店員', pitch: 1.2 },
      { name: '客', pitch: 0.85 },
    ],
    lines: [
      { who: 0, text: 'いらっしゃいませ。', zh: '欢迎光临。' },
      { who: 1, text: 'これと、あと肉[にく]まんを一[ひと]つください。', zh: '这个，再要一个肉包子。' },
      { who: 0, text: 'はい。お弁当[べんとう]、温[あたた]めますか。', zh: '好的。便当要加热吗？' },
      { who: 1, text: 'あ、お願[ねが]いします。', zh: '啊，麻烦了。' },
      { who: 0, text: '袋[ふくろ]はご利用[りよう]になりますか。', zh: '需要袋子吗？' },
      { who: 1, text: 'いえ、大丈夫[だいじょうぶ]です。お箸[はし]だけもらえますか。', zh: '不用了。能给我一双筷子吗？' },
      { who: 0, text: 'かしこまりました。合計[ごうけい]で八百六十円[はっぴゃくろくじゅうえん]になります。', zh: '好的。一共 860 日元。' },
      { who: 1, text: 'カードでお願[ねが]いします。', zh: '刷卡。' },
      { who: 0, text: 'はい、こちらにタッチしてください。', zh: '好，请在这里碰一下。' },
      { who: 0, text: 'ありがとうございました。', zh: '谢谢惠顾。' },
    ],
  },
  {
    slug: 'michi',
    title: '駅[えき]はどこですか',
    kind: '会話',
    level: 5,
    scene: '街上问路 · 游客和路人',
    speakers: [
      { name: '旅行者', pitch: 1.15 },
      { name: '通行人', pitch: 0.8 },
    ],
    lines: [
      { who: 0, text: 'すみません、駅[えき]はどこですか。', zh: '不好意思，车站在哪里？' },
      { who: 1, text: '駅[えき]ですか。この道[みち]をまっすぐ行[い]ってください。', zh: '车站吗？沿着这条路一直走。' },
      { who: 1, text: '二[ふた]つ目[め]の信号[しんごう]を右[みぎ]です。', zh: '第二个红绿灯右转。' },
      { who: 0, text: '二[ふた]つ目[め]を右[みぎ]ですね。遠[とお]いですか。', zh: '第二个右转是吧。远吗？' },
      { who: 1, text: 'いいえ、歩[ある]いて五分[ごふん]ぐらいですよ。', zh: '不远，走路五分钟左右。' },
      { who: 0, text: 'ありがとうございます。', zh: '谢谢。' },
      { who: 1, text: 'いいえ、気[き]をつけて。', zh: '不客气，路上小心。' },
    ],
  },
  {
    slug: 'densha',
    title: '次[つぎ]は、新宿[しんじゅく]',
    kind: '放送',
    level: 4,
    scene: '电车里的广播',
    speakers: [{ name: '車内放送', pitch: 1.1 }],
    lines: [
      { who: 0, text: '本日[ほんじつ]もご利用[りよう]いただき、ありがとうございます。', zh: '感谢您今天也乘坐本线。' },
      { who: 0, text: 'この電車[でんしゃ]は、快速[かいそく]、東京[とうきょう]行[ゆ]きです。', zh: '本次列车是开往东京的快速列车。' },
      { who: 0, text: '次[つぎ]は、新宿[しんじゅく]、新宿[しんじゅく]。お出口[でぐち]は右側[みぎがわ]です。', zh: '下一站，新宿。请从右侧下车。' },
      { who: 0, text: '中央線[ちゅうおうせん]、山手線[やまのてせん]はお乗[の]り換[か]えです。', zh: '可换乘中央线、山手线。' },
      { who: 0, text: '電車[でんしゃ]とホームの間[あいだ]が空[あ]いているところがありますので、足元[あしもと]にご注意[ちゅうい]ください。', zh: '部分车门与站台之间有空隙，请注意脚下。' },
    ],
  },
  {
    slug: 'tenki',
    title: '明日[あした]の天気[てんき]',
    kind: '天気',
    level: 3,
    scene: '电视上的天气预报',
    speakers: [{ name: '気象予報士', pitch: 1.05 }],
    lines: [
      { who: 0, text: '明日[あした]の天気[てんき]です。', zh: '下面是明天的天气。' },
      { who: 0, text: '関東[かんとう]地方[ちほう]は、朝[あさ]のうちは晴[は]れますが、昼過[ひるす]ぎから雲[くも]が広[ひろ]がるでしょう。', zh: '关东地区早上晴，午后云量增多。' },
      { who: 0, text: '夕方[ゆうがた]からは、ところにより雨[あめ]が降[ふ]る見込[みこ]みです。', zh: '傍晚起局部地区预计有雨。' },
      { who: 0, text: 'お出[で]かけの際[さい]は、折[お]りたたみの傘[かさ]があると安心[あんしん]です。', zh: '出门时带上折叠伞会比较放心。' },
      { who: 0, text: '最高[さいこう]気温[きおん]は十二度[じゅうにど]、昨日[きのう]より三度[さんど]ほど低[ひく]くなりそうです。', zh: '最高气温 12 度，比昨天低 3 度左右。' },
    ],
  },
  {
    slug: 'byouin',
    title: '病院[びょういん]の受付[うけつけ]で',
    kind: '会話',
    level: 3,
    scene: '诊所前台 · 第一次去看病',
    speakers: [
      { name: '受付', pitch: 1.25 },
      { name: '患者', pitch: 0.9 },
    ],
    lines: [
      { who: 0, text: 'こんにちは。今日[きょう]はどうされましたか。', zh: '您好，今天哪里不舒服？' },
      { who: 1, text: '昨日[きのう]から熱[ねつ]があって、のども痛[いた]いんです。', zh: '从昨天开始发烧，嗓子也疼。' },
      { who: 0, text: 'こちらは初[はじ]めてですか。', zh: '您是第一次来吗？' },
      { who: 1, text: 'はい、初[はじ]めてです。', zh: '是的，第一次。' },
      { who: 0, text: 'では、保険証[ほけんしょう]をお願[ねが]いします。それから、この問診票[もんしんひょう]にご記入[きにゅう]ください。', zh: '那请出示保险证。然后请填写这张问诊单。' },
      { who: 1, text: 'わかりました。どのくらい待[ま]ちますか。', zh: '好的。大概要等多久？' },
      { who: 0, text: '今[いま]、三人[さんにん]お待[ま]ちなので、三十分[さんじゅっぷん]ほどだと思[おも]います。', zh: '现在有三位在等，大概三十分钟。' },
      { who: 1, text: 'そうですか。じゃあ、ここで待[ま]っています。', zh: '这样啊，那我在这儿等。' },
    ],
  },
  {
    slug: 'rusuden',
    title: '留守番[るすばん]電話[でんわ]のメッセージ',
    kind: '会話',
    level: 3,
    scene: '朋友留在语音信箱里的话 · 口语多',
    speakers: [{ name: 'ゆき', pitch: 1.3 }],
    lines: [
      { who: 0, text: 'もしもし、ゆきだけど。今[いま]、大丈夫[だいじょうぶ]かな。', zh: '喂，是我由纪。现在方便吗？' },
      { who: 0, text: 'あのさ、土曜日[どようび]の約束[やくそく]なんだけど、ちょっと遅[おく]れちゃいそうで。', zh: '那个，周六的约，我好像要迟到一点。' },
      { who: 0, text: 'バイトが四時[よじ]までになっちゃったの。', zh: '打工延到四点了。' },
      { who: 0, text: 'だから、待[ま]ち合[あ]わせ、五時[ごじ]にしてもらえないかな。', zh: '所以碰头能不能改到五点？' },
      { who: 0, text: '場所[ばしょ]はいつものカフェで大丈夫[だいじょうぶ]。', zh: '地点还是老地方那家咖啡店。' },
      { who: 0, text: '聞[き]いたら、ラインちょうだいね。じゃあね。', zh: '听到了给我发个 LINE。拜拜。' },
    ],
  },
]

/** listening/*.json，按文件名排（用 `001-kissaten.json` 这样带序号的名字排好） */
const FILES = import.meta.glob<ListenPiece>('./listening/*.json', { eager: true, import: 'default' })

const fromFiles = Object.keys(FILES)
  .sort()
  .map((path) => FILES[path])

/** 文件里的同 slug 覆盖写死的那段（给老的六段配上录音时不用改这里） */
export const LISTENING: ListenPiece[] = [...BUILT_IN.filter((piece) => !fromFiles.some((f) => f.slug === piece.slug)), ...fromFiles]

/** 每句都有录音 */
export function hasAudio(piece: ListenPiece): boolean {
  return piece.lines.every((line) => !!line.audio)
}

/** 录音的完整地址 */
export function audioUrl(line: Line): string | undefined {
  return line.audio ? `/audio/${line.audio.replace(/^\/+/, '')}` : undefined
}

export function findPiece(slug: string): ListenPiece | undefined {
  return LISTENING.find((piece) => piece.slug === slug)
}

/** 去掉注音，给语音合成读 */
export const spoken = stripFurigana

/** 大概几秒：有录音时长就加起来，没有按放慢一点的朗读一秒五个字上下算；句子之间停一下 */
export function secondsOf(piece: ListenPiece): number {
  const talk = piece.lines.reduce((n, line) => n + (line.seconds ?? spoken(line.text).length / 5), 0)
  return Math.round(talk + piece.lines.length * (hasAudio(piece) ? 0.35 : 0.8))
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
