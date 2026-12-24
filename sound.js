// Game sounds, synthesized with Web Audio: no audio files, nothing to license.
// Browsers only allow audio after a tap/click, so the first sound comes from the Start button.
// The mute choice is remembered in localStorage ('sound' = 'off').
(function (root) {
  'use strict'

  let ctx = null, master = null
  let on = true
  try { on = localStorage.getItem('sound') !== 'off' } catch (_) {}

  function audio() {
    if (!on) return null
    if (!ctx) {
      const AC = root.AudioContext || root.webkitAudioContext
      if (!AC) return null
      ctx = new AC()
      // Louder master into a compressor, so stacked chimes don't clip.
      master = ctx.createGain()
      master.gain.value = 0.9
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -10
      comp.ratio.value = 4
      master.connect(comp).connect(ctx.destination)
    }
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  }

  function tone({ type = 'sine', freq, to = null, start = 0, dur = 0.2, vol = 0.25, attack = 0.006 }) {
    const c = audio()
    if (!c) return
    const t = c.currentTime + start
    const o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(vol, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(master)
    o.start(t)
    o.stop(t + dur + 0.05)
  }

  // iPhones mute Web Audio when the ringer switch is on silent. Marking the page's audio as
  // 'playback' (Safari 16.4+) keeps it audible, like a video would be. Older iOS: playing an
  // <audio> element once in a tap has the same effect.
  let silentDone = false
  function playThroughSilentSwitch() {
    if (silentDone || !on) return
    silentDone = true
    try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return } } catch (_) {}
    try {
      const rate = 8000, n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf)
      const str = (o, t) => [...t].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)))
      str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ')
      v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
      v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true)
      str(36, 'data'); v.setUint32(40, n, true)
      for (let k = 0; k < n; k++) v.setUint8(44 + k, 128)
      const el = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })))
      el.setAttribute('playsinline', '')
      const p = el.play()
      if (p && p.catch) p.catch(() => {})
    } catch (_) {}
  }

  // C major pentatonic, two octaves: every combination sounds pleasant.
  const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98]

  const Sound = {
    isOn: () => on,
    toggle() {
      on = !on
      try { localStorage.setItem('sound', on ? 'on' : 'off') } catch (_) {}
      if (!on && ctx) ctx.suspend()
      if (on) Sound.unlock()
      return on
    },
    // Call from a click handler so mobile browsers allow audio later.
    unlock() { playThroughSilentSwitch(); audio() },

    go() { tone({ type: 'triangle', freq: 784, dur: 0.12, vol: 0.18 }) },
    tick(last) { tone({ type: 'square', freq: last ? 1046 : 880, dur: 0.05, vol: 0.05 }) },
    nope() {
      tone({ type: 'square', freq: 150, to: 110, dur: 0.14, vol: 0.06 })
      tone({ type: 'sine', freq: 120, to: 70, dur: 0.22, vol: 0.25 })
    },
    maybe() {
      tone({ type: 'triangle', freq: 523.25, dur: 0.12, vol: 0.16 })
      tone({ type: 'triangle', freq: 659.25, start: 0.1, dur: 0.16, vol: 0.16 })
    },
    plant() { tone({ type: 'sine', freq: 180, to: 90, dur: 0.18, vol: 0.3 }) },

    // Rising tone that follows the stalk: `curve` is height fractions (0..1) over `ms`.
    grow(ms, curve) {
      const c = audio()
      if (!c || ms <= 0) return
      const t = c.currentTime
      const freqs = Float32Array.from(curve, f => 196 * Math.pow(2, 2.6 * f))
      for (const [type, mult, vol] of [['triangle', 1, 0.11], ['sine', 2, 0.04]]) {
        const o = c.createOscillator(), g = c.createGain()
        o.type = type
        o.frequency.setValueCurveAtTime(freqs.map(f => f * mult), t, ms / 1000)
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(vol, t + 0.08)
        g.gain.setValueAtTime(vol, t + ms / 1000 - 0.12)
        g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000 + 0.05)
        o.connect(g).connect(master)
        o.start(t)
        o.stop(t + ms / 1000 + 0.1)
      }
    },

    // Chime that gets fuller with each tier; the Golden Ear gets a fanfare.
    reveal(tier) {
      if (!tier) return Sound.nope()
      if (tier === 'krillion') {
        ;[0, 2, 3, 5, 7, 8].forEach((n, k) => tone({ type: 'triangle', freq: SCALE[n], start: k * 0.085, dur: 0.3, vol: 0.2 }))
        ;[5, 7, 8].forEach(n => tone({ type: 'sine', freq: SCALE[n], start: 0.55, dur: 1.4, vol: 0.13 }))
        ;[0, 1, 2, 3, 4, 5].forEach(k => tone({ type: 'sine', freq: 2093 + k * 260, start: 0.6 + k * 0.06, dur: 0.25, vol: 0.04 }))
        return
      }
      const notes = { plankton: [0], schooler: [0, 2], rare: [0, 2, 3], deep_cut: [0, 2, 3, 5] }[tier] || [0]
      notes.forEach((n, k) => tone({ type: 'triangle', freq: SCALE[n], start: k * 0.09, dur: 0.45, vol: 0.18 }))
    },
    // The ear evolves into the next tier (game.js grow): a quick rising sparkle, higher each stage.
    evolve(n) {
      const base = SCALE[[0, 2, 4, 5, 7][n] || 0] * 2
      tone({ type: 'triangle', freq: base, start: 0, dur: 0.12, vol: 0.12 })
      tone({ type: 'sine', freq: base * 1.5, start: 0.06, dur: 0.18, vol: 0.07 })
    },
    // The Bell Tower stage rings the bell.
    bell() {
      ;[[1318.5, 0], [1046.5, 0.34]].forEach(([f, s]) => {
        tone({ type: 'sine', freq: f, start: s, dur: 1.4, vol: 0.1 })
        tone({ type: 'sine', freq: f * 2.76, start: s, dur: 0.45, vol: 0.025 })
        tone({ type: 'triangle', freq: f / 2, start: s, dur: 1.1, vol: 0.05 })
      })
    },
    // A Cornillion's legendary build-up before it grows: a low swell under a shimmering climb.
    legend() {
      tone({ type: 'sine', freq: 130.81, to: 261.63, dur: 0.9, vol: 0.12, attack: 0.3 })
      ;[0, 2, 4, 5, 7, 8].forEach((n, k) => tone({ type: 'triangle', freq: SCALE[n] * 2, start: 0.12 + k * 0.11, dur: 0.22, vol: 0.06 }))
      ;[0, 1, 2, 3].forEach(k => tone({ type: 'sine', freq: 2637 + k * 330, start: 0.7 + k * 0.05, dur: 0.2, vol: 0.03 }))
    },
    // A near miss: the evolve sound starts to climb, then drops back.
    tease() {
      ;[0, 0.12, 0.24].forEach((s, k) => tone({ type: 'triangle', freq: SCALE[5 + k] * 2, start: s, dur: 0.1, vol: 0.09 }))
      tone({ type: 'triangle', freq: SCALE[7] * 2, to: SCALE[2], start: 0.4, dur: 0.4, vol: 0.08 })
    },
    done() { [0, 3, 5].forEach((n, k) => tone({ type: 'triangle', freq: SCALE[n], start: k * 0.12, dur: 0.5, vol: 0.15 })) },
  }

  root.GameSound = Sound
})(typeof window !== 'undefined' ? window : globalThis)
