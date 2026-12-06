import { describe, expect, it } from 'vitest'
import { pickVoice } from './speech'

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService }) as SpeechSynthesisVoice

describe('pickVoice', () => {
  it('prefers a mainland Mandarin voice over Cantonese or Taiwanese ones', () => {
    const voices = [voice('Sinji', 'zh-HK'), voice('Meijia', 'zh-TW'), voice('Tingting', 'zh-CN')]
    expect(pickVoice(voices, 'zh-CN')?.name).toBe('Tingting')
  })

  it('prefers premium, then enhanced, then the default voice', () => {
    const voices = [voice('Tingting', 'zh-CN'), voice('Lilian (Premium)', 'zh-CN'), voice('Tingting (Enhanced)', 'zh-CN')]
    expect(pickVoice(voices, 'zh-CN')?.name).toBe('Lilian (Premium)')
    expect(pickVoice(voices.slice(0, 1).concat(voices[2]), 'zh-CN')?.name).toBe('Tingting (Enhanced)')
  })

  it("puts Apple's robotic Eloquence voices behind a natural one", () => {
    const voices = [voice('Eddy (Chinese (China mainland))', 'zh-CN'), voice('Grandma (Chinese (China mainland))', 'zh-CN'), voice('Tingting', 'zh-CN')]
    expect(pickVoice(voices, 'zh-CN')?.name).toBe('Tingting')
    expect(pickVoice(voices.slice(0, 1), 'zh-CN')?.name).toBe('Eddy (Chinese (China mainland))')
  })

  it('prefers a voice on the phone, which works offline, to a network one', () => {
    const voices = [voice('Google 普通话（中国大陆）', 'zh-CN', false), voice('Tingting', 'zh-CN')]
    expect(pickVoice(voices, 'zh-CN')?.name).toBe('Tingting')
  })

  it('reads languages written with underscores or in other cases', () => {
    expect(pickVoice([voice('Tingting', 'zh_CN')], 'zh-CN')?.name).toBe('Tingting')
    expect(pickVoice([voice('Daniel', 'EN-gb'), voice('Samantha', 'en-US')], 'en-GB')?.name).toBe('Daniel')
  })

  it('falls back to the same language elsewhere, and to none for another language', () => {
    expect(pickVoice([voice('Samantha', 'en-US')], 'en-GB')?.name).toBe('Samantha')
    expect(pickVoice([voice('Samantha', 'en-US')], 'zh-CN')).toBeNull()
    expect(pickVoice([], 'zh-CN')).toBeNull()
  })

  it('never reads Mandarin with a Cantonese voice, though a Taiwanese one will do', () => {
    expect(pickVoice([voice('Sinji', 'zh-HK'), voice('Meijia', 'zh-TW')], 'zh-CN')?.name).toBe('Meijia')
    expect(pickVoice([voice('Sinji', 'zh-HK'), voice('Aasing', 'yue-HK')], 'zh-CN')).toBeNull()
  })
})
