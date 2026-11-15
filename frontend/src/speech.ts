/**
 * 朗读一段日语，用浏览器自带的语音合成（不花模型额度、不走服务器）。
 * 声音好不好看系统：macOS、iOS 的日语声音不错，有的 Android、Linux 上没有日语声音，
 * 那就读不出来 —— 所以只是读文章时听个大概，卡片上的录音不走这里。
 */

export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

let listeners: (() => void)[] = []
let current: string | null = null

function set(next: string | null) {
  current = next
  listeners.forEach((listener) => listener())
}

/** 正在读的那段；没在读是 null */
export function speaking(): string | null {
  return current
}

export function subscribeSpeech(listener: () => void): () => void {
  listeners.push(listener)
  return () => {
    listeners = listeners.filter((l) => l !== listener)
  }
}

export function stopSpeaking() {
  if (!canSpeak) return
  window.speechSynthesis.cancel()
  set(null)
}

/** 读这一段；正在读的就是它，就停下 */
export function speak(text: string) {
  if (!canSpeak) return
  const synth = window.speechSynthesis
  if (current === text) {
    stopSpeaking()
    return
  }
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'ja-JP'
  // 学习者听的：比默认慢一点
  utterance.rate = 0.9
  const voice = synth.getVoices().find((v) => v.lang.replace('_', '-').startsWith('ja'))
  if (voice) utterance.voice = voice
  const finish = () => {
    if (current === text) set(null)
  }
  utterance.onend = finish
  utterance.onerror = finish
  set(text)
  synth.speak(utterance)
}
