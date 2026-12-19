const app = getApp()

const FIRST_BEAT = 4   // 第 4 拍出第一个块；前 4 拍是 3-2-1-GO 倒数

const S = lane => ({ k: 'S', lane })
const B = { k: 'B' }
const L = (lane, n) => ({ k: 'L', lane, n })

const LEVEL_CFG = {
  '热身': {
    ahead: 1.35,
    phrases: [
      [L(0, 2), null, null, S(1), null, null, L(1, 2), null],
      [S(0), null, S(1), null, L(0, 2), null, null, null],
      [B, null, null, L(1, 2), null, null, S(0), null],
      [null, L(1, 3), null, null, null, S(0), null, null]
    ]
  },
  '舒缓': {
    ahead: 1.2,
    phrases: [
      [S(0), S(1), S(0), null, L(1, 2), null, null, S(0)],
      [L(0, 3), null, null, null, S(1), S(0), null, null],
      [B, B, null, null, L(0, 2), null, S(1), null],
      [S(1), null, L(0, 2), null, B, B, B, null],
      [L(1, 2), null, S(0), S(1), null, null, B, B]
    ]
  },
  '活力': {
    ahead: 1.1,
    phrases: [
      [S(0), S(1), S(0), S(1), B, B, null, null],
      [L(1, 2), null, S(0), S(0), B, B, B, B],
      [S(0), B, S(1), B, null, L(0, 2), null, S(1)],
      [B, B, S(0), S(1), B, B, null, L(1, 2)]
    ]
  }
}

const ACTION_TEXT = {
  rest: ['放松', '#7d8494'],
  S0: ['左脚 · 快勾', '#57d0a4'],
  S1: ['右脚 · 快勾', '#3ea8dc'],
  B: ['双脚 · 快勾', '#a78bfa'],
  L0: ['左脚 · 保持勾住', '#57d0a4'],
  L1: ['右脚 · 保持勾住', '#3ea8dc']
}

const BPM_KEYS = [70, 90, 110]
const bgmSrcFor = bpm => {
  let best = 90
  let bestD = Math.abs(bpm - 90)
  for (const k of BPM_KEYS) {
    const d = Math.abs(bpm - k)
    if (d < bestD) { bestD = d; best = k }
  }
  return '/audio/bgm-' + best + '.wav'
}
const SFX_SRC = {
  short: '/audio/hit-short.wav',
  long: '/audio/hit-long.wav',
  both: '/audio/hit-both.wav'
}

const BG_RGB = [16, 19, 27]
const LANE_RGB = [[87, 208, 164], [62, 168, 220]]

// 部分安卓 XWeb 的 canvas 2d 会把 rgba 半透明填充画成实心（低透明度整片变纯色），
// 所有半透明效果一律预先混色到背景色，只用不透明颜色绘制
function mix(rgb, a) {
  const r = Math.round(BG_RGB[0] + (rgb[0] - BG_RGB[0]) * a)
  const g = Math.round(BG_RGB[1] + (rgb[1] - BG_RGB[1]) * a)
  const b = Math.round(BG_RGB[2] + (rgb[2] - BG_RGB[2]) * a)
  return 'rgb(' + r + ',' + g + ',' + b + ')'
}

Page({
  data: {
    levelName: '舒缓',
    bpm: 90,
    actionText: '放松',
    actionColor: '#7d8494',
    footL: false,
    footR: false,
    doneCount: 0,
    totalCount: 0,
    remainSec: 180,
    progress: 0,
    vibrate: false,
    musicOn: true,
    musicVol: 0.5,
    settingsOpen: false,
    ended: false,
    result: null,
    diag: ''
  },

  setDiag(key, val) {
    this.diagMap = this.diagMap || {}
    if (this.diagMap[key] === val) return
    this.diagMap[key] = val
    this.setData({
      diag: Object.keys(this.diagMap).map(k => k + '=' + this.diagMap[k]).join(' ')
    })
  },

  doVibrate() {
    if (this.vibMode === 'L') {
      // 长震 400ms 太重，限流至少间隔 900ms
      if (Date.now() - (this.lastLongVib || 0) < 900) return
      this.lastLongVib = Date.now()
      wx.vibrateLong({
        success: () => {
          this.vibOk = (this.vibOk || 0) + 1
          this.setDiag('vib', 'L ok x' + this.vibOk)
        },
        fail: err => this.setDiag('vib', 'L FAIL ' + ((err && err.errMsg) || ''))
      })
      return
    }
    wx.vibrateShort({
      type: this.vibMode === 'H' ? 'heavy' : 'medium',
      success: () => {
        this.vibOk = (this.vibOk || 0) + 1
        this.setDiag('vib', this.vibMode + ' ok x' + this.vibOk)
      },
      fail: err => this.setDiag('vib', this.vibMode + ' FAIL ' + ((err && err.errMsg) || ''))
    })
  },

  vibrate() {
    if (this.vibMode) {
      this.doVibrate()
      return
    }
    // 首次触发时三种方式各试一遍（间隔500ms便于区分），结果全写诊断条，节奏震动用最先成功的
    wx.vibrateShort({
      type: 'medium',
      success: () => { this.setDiag('vibS', 'ok'); if (!this.vibMode) this.vibMode = 'S' },
      fail: e => this.setDiag('vibS', 'FAIL ' + ((e && e.errMsg) || ''))
    })
    setTimeout(() => {
      wx.vibrateShort({
        type: 'heavy',
        success: () => { this.setDiag('vibH', 'ok'); if (!this.vibMode) this.vibMode = 'H' },
        fail: () => this.setDiag('vibH', 'FAIL')
      })
    }, 500)
    setTimeout(() => {
      wx.vibrateLong({
        success: () => { this.setDiag('vibL', 'ok'); if (!this.vibMode) this.vibMode = 'L' },
        fail: e => this.setDiag('vibL', 'FAIL ' + ((e && e.errMsg) || ''))
      })
    }, 1000)
    setTimeout(() => {
      if (this.vibMode) this.setDiag('vib', 'use ' + this.vibMode)
    }, 1300)
  },

  onLoad(options) {
    this.duration = Number(options.duration) || 180
    this.bpm = Number(options.bpm) || 90
    this.levelName = options.level || '舒缓'
    this.beatSec = 60 / this.bpm
    this.blocks = []
    this.doneCount = 0
    this.activeKey = 'rest'
    this.buildChart()
    console.log('[play] 谱面', this.levelName, this.bpm, 'BPM，块数', this.blocks.length, '时长', this.lastNoteEnd.toFixed(1) + 's')
    const saved = wx.getStorageSync('xd_audio') || {}
    const sys = wx.getSystemInfoSync()
    this.setData({
      levelName: this.levelName,
      bpm: this.bpm,
      totalCount: this.blocks.length,
      remainSec: this.duration,
      musicOn: saved.on !== 0,
      musicVol: saved.vol != null ? saved.vol : 0.5,
      diag: sys.platform + ' ' + sys.system + ' SDK' + sys.SDKVersion
    })
    this.diagMap = { sys: sys.platform + ' ' + sys.system + ' SDK' + sys.SDKVersion }
    // 按需注入/热重载可能让 onReady 早于节点就绪，兜底自检
    setTimeout(() => {
      if (!this.canvas && !this.stopped && !this.data.ended) {
        console.warn('[play] 初始化未完成，延时自检重启 canvas')
        this.setupStarted = true
        this.setupCanvas(0)
      }
    }, 2500)
  },

  onReady() {
    if (!this.setupStarted) {
      this.setupStarted = true
      this.setupCanvas(0)
    }
    this.setupFootCanvases()
  },

  setupFootCanvases() {
    if (this.footGen && this.footGen === this.pageGen) return
    this.footGen = this.pageGen || 1
    const query = wx.createSelectorQuery()
    query.select('#footL').fields({ node: true, size: true })
    query.select('#footR').fields({ node: true, size: true })
    query.exec(res => {
      const mk = (r, mirror, color) => {
        if (!r || !r.node || !r.width || !r.height) return null
        const canvas = r.node
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 2
        canvas.width = r.width * dpr
        canvas.height = r.height * dpr
        const ctx = canvas.getContext('2d')
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.scale(dpr, dpr)
        return { ctx, w: r.width, h: r.height, mirror, color, angle: 0, drawnAngle: 99 }
      }
      this.footCv = {
        L: mk(res[0], false, '#57d0a4'),
        R: mk(res[1], true, '#3ea8dc')
      }
    })
  },

  setupCanvas(attempt) {
    const gen = this.pageGen = (this.pageGen || 0) + 1
    const query = wx.createSelectorQuery()
    query.select('#game')
      .fields({ node: true, size: true })
      .exec(res => {
        const r = res && res[0]
        if (!r || !r.node || !r.width || !r.height) {
          console.warn('[play] canvas 尺寸无效，重试', attempt, r && r.width, r && r.height)
          this.setDiag('cv', 'retry' + attempt)
          if (attempt < 5 && gen === this.pageGen) {
            setTimeout(() => this.setupCanvas(attempt + 1), 300)
          } else {
            this.everReady = true
            this.setDiag('cv', 'FAIL')
          }
          return
        }
        if (gen !== this.pageGen) return
        const { node, width, height } = r
        const canvas = node
        const dpr = (wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()).pixelRatio || 2
        canvas.width = width * dpr
        canvas.height = height * dpr
        this.canvas = canvas
        this.ctx = canvas.getContext('2d')
        this.ctx.setTransform(1, 0, 0, 1, 0, 0)
        this.ctx.scale(dpr, dpr)
        this.W = width
        this.H = height
        this.laneW = width / 2
        this.lineY = height * 0.72
        const cfg = LEVEL_CFG[this.levelName] || LEVEL_CFG['舒缓']
        this.speed = this.lineY / cfg.ahead
        this.startTime = Date.now()
        this.pausedAt = null
        this.flash = [0, 0]
        this.everReady = true
        this.stopped = false
        this.errStreak = 0
        if (this.rafId && this.canvas) {
          this.canvas.cancelAnimationFrame(this.rafId)
          this.rafId = null
        }
        console.log('[play] canvas ready', width, 'x', height, 'speed', this.speed, 'blocks', this.blocks.length)
        this.setDiag('cv', 'OK')
        // 立即铺一次不透明底，哪怕后续逻辑出错也不会露出未初始化缓冲
        this.ctx.fillStyle = '#10131b'
        this.ctx.fillRect(0, 0, width, height)
        try {
          this.setupAudio()
        } catch (err) {
          console.error('[play] setupAudio throw', err)
          this.setDiag('au', 'THROW ' + (err && err.message))
        }
        this.loop()
      })
  },

  onHide() {
    this.pausedAt = Date.now()
    if (this.bgmCtx && this.data.musicOn) {
      this.bgmCtx.pause()
    }
  },

  onShow() {
    if (this.pausedAt) {
      this.startTime += Date.now() - this.pausedAt
      this.pausedAt = null
    }
    if (this.bgmCtx && this.data.musicOn && !this.data.ended && this.everReady) {
      this.bgmCtx.play()
    }
    // 热重载会走 onUnload 取消动画再重新 onLoad，但 onReady 可能不再触发，这里兜底
    if (this.everReady && (this.stopped || !this.rafId)) {
      this.setupCanvas(0)
      this.setupFootCanvases()
    } else if (!this.setupStarted) {
      this.setupStarted = true
      this.setupCanvas(0)
      this.setupFootCanvases()
    }
  },

  onUnload() {
    this.pageGen = (this.pageGen || 0) + 1
    this.stopped = true
    if (this.canvas && this.rafId) {
      this.canvas.cancelAnimationFrame(this.rafId)
    }
    this.rafId = null
    this.destroyAudio()
  },

  setupAudio() {
    if (this.bgmCtx) return
    this.bgmCtx = wx.createInnerAudioContext()
    this.bgmCtx.src = bgmSrcFor(this.bpm)
    this.bgmCtx.loop = true
    this.bgmCtx.onError(err => {
      console.error('[play] bgm 加载失败', this.bgmCtx.src, err)
      this.setDiag('au', 'bgmERR')
    })
    this.sfxCtx = {}
    for (const k of Object.keys(SFX_SRC)) {
      const c = wx.createInnerAudioContext()
      c.src = SFX_SRC[k]
      c.onError(err => console.error('[play] 音效加载失败', c.src, err))
      this.sfxCtx[k] = c
    }
    this.applyAudioState()
    this.setDiag('au', 'ok')
    console.log('[play] audio ready', this.bgmCtx.src, 'on', this.data.musicOn, 'vol', this.data.musicVol)
  },

  applyAudioState() {
    const on = this.data.musicOn
    const vol = this.data.musicVol
    if (this.bgmCtx) {
      this.bgmCtx.volume = on ? vol : 0
      if (on) {
        if (!this.data.ended) this.bgmCtx.play()
      } else {
        this.bgmCtx.pause()
      }
    }
    if (this.sfxCtx) {
      for (const k of Object.keys(this.sfxCtx)) {
        this.sfxCtx[k].volume = on ? vol * 0.7 : 0
      }
    }
  },

  playHit(kind) {
    if (!this.sfxCtx || !this.data.musicOn) return
    const c = this.sfxCtx[kind] || this.sfxCtx.short
    try {
      c.stop()
      c.play()
    } catch (err) {
      console.warn('[play] 音效失败', err)
    }
  },

  destroyAudio() {
    if (this.bgmCtx) {
      this.bgmCtx.destroy()
      this.bgmCtx = null
    }
    if (this.sfxCtx) {
      for (const k of Object.keys(this.sfxCtx)) {
        this.sfxCtx[k].destroy()
      }
      this.sfxCtx = null
    }
  },

  saveAudioPref() {
    wx.setStorageSync('xd_audio', {
      on: this.data.musicOn ? 1 : 0,
      vol: this.data.musicVol
    })
  },

  toggleSettings() {
    this.setData({ settingsOpen: !this.data.settingsOpen })
  },

  toggleMusic() {
    this.setData({ musicOn: !this.data.musicOn })
    this.applyAudioState()
    this.saveAudioPref()
    console.log('[play] music', this.data.musicOn ? 'on' : 'off')
  },

  onVolChange(e) {
    const vol = Math.min(1, Math.max(0, e.detail.value / 100))
    this.setData({ musicVol: vol })
    this.applyAudioState()
    this.saveAudioPref()
  },

  buildChart() {
    const cfg = LEVEL_CFG[this.levelName] || LEVEL_CFG['舒缓']
    const beat = this.beatSec
    const blocks = []
    const counts = { short: 0, long: 0, both: 0 }
    const endT = this.duration - 2
    let beatIdx = FIRST_BEAT
    let longUntil = -1
    let lastEnd = 0
    while (beatIdx * beat < endT) {
      const pat = cfg.phrases[Math.floor(Math.random() * cfg.phrases.length)]
      for (let s = 0; s < 8; s++) {
        const e = pat[s]
        const t = (beatIdx + s) * beat
        if (t < longUntil) continue
        if (!e) continue
        let len
        if (e.k === 'L') {
          len = e.n * beat
          blocks.push({ kind: 'long', lane: e.lane, t, len })
          counts.long++
          longUntil = t + len
        } else {
          len = Math.min(0.4, beat * 0.55)
          if (e.k === 'B') {
            blocks.push({ kind: 'both', lane: -1, t, len })
            counts.both++
          } else {
            blocks.push({ kind: 'short', lane: e.lane, t, len })
            counts.short++
          }
        }
        lastEnd = Math.max(lastEnd, t + len)
      }
      beatIdx += 8
    }
    this.blocks = blocks
    this.kindCount = counts
    this.lastNoteEnd = lastEnd + 1.2
    this.firstNoteTime = FIRST_BEAT * beat
  },

  gnow() {
    return (Date.now() - this.startTime) / 1000
  },

  loop() {
    if (this.stopped) return
    this.rafId = this.canvas.requestAnimationFrame(() => this.loop())
    try {
      const now = this.gnow()
      this.updateAction(now)
      this.tickFoot()
      this.draw(now)
      this.updateHud(now)
      if (!this.data.ended && now > this.lastNoteEnd) {
        this.finish()
      }
    } catch (err) {
      this.errStreak = (this.errStreak || 0) + 1
      if (this.errStreak <= 3 || this.errStreak % 60 === 0) {
        console.error('[play] 渲染循环出错:', err)
      }
      this.setDiag('err', 'x' + this.errStreak + ' ' + (err && err.message))
      if (this.errStreak > 120) {
        this.stopped = true
      }
    }
  },

  tickFoot() {
    if (!this.footCv) return
    const ANGLE_REST = 0.18
    const ANGLE_FLEX = -0.85
    const sides = [
      ['L', this.data.footL],
      ['R', this.data.footR]
    ]
    for (const [k, flex] of sides) {
      const cv = this.footCv[k]
      if (!cv) continue
      cv.flex = flex
      cv.angle += ((flex ? ANGLE_FLEX : ANGLE_REST) - cv.angle) * 0.25
      if (Math.abs(cv.angle - cv.drawnAngle) > 0.004) {
        this.drawFoot(cv)
        cv.drawnAngle = cv.angle
      }
    }
  },

  drawFoot(cv) {
    const ctx = cv.ctx
    const w = cv.w, h = cv.h
    ctx.fillStyle = '#10131b'
    ctx.fillRect(0, 0, w, h)
    const u = Math.min(w / 130, (h - 6) / 100)
    const color = cv.flex ? cv.color : '#7d8494'
    ctx.save()
    if (cv.mirror) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    const ax = w * 0.32
    const ay = h - 4 - 20 * u
    ctx.strokeStyle = color
    ctx.fillStyle = color
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    ctx.lineWidth = Math.max(2.5, u * 5)
    ctx.beginPath()
    ctx.moveTo(ax - u * 7, -6)
    ctx.quadraticCurveTo(ax + u * 2, ay - u * 30, ax, ay)
    ctx.stroke()

    ctx.lineWidth = Math.max(2, u * 3)
    ctx.beginPath()
    ctx.moveTo(ax - u * 5, ay - u * 46)
    ctx.quadraticCurveTo(ax - u * 17, ay - u * 30, ax - u * 9, ay - u * 15)
    ctx.stroke()

    const a = cv.angle
    const footLen = u * 58
    const toeX = ax + Math.cos(a) * footLen
    const toeY = ay + Math.sin(a) * footLen
    ctx.lineWidth = Math.max(2.5, u * 5)
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.quadraticCurveTo(ax + footLen * 0.45, toeY - u * 12, toeX, toeY)
    ctx.quadraticCurveTo(toeX + u * 7, toeY + u * 2, toeX + u * 2, toeY + u * 10)
    ctx.quadraticCurveTo(ax + footLen * 0.5, ay + u * 15, ax - u * 10, ay + u * 7)
    ctx.quadraticCurveTo(ax - u * 15, ay + u * 2, ax, ay)
    ctx.stroke()

    ctx.lineWidth = Math.max(1.5, u * 2)
    for (const off of [-2, 3]) {
      ctx.beginPath()
      ctx.moveTo(toeX + u * 3, toeY + u * off)
      ctx.lineTo(toeX + u * 9, toeY + u * (off + Math.sign(off) * 3))
      ctx.stroke()
    }

    ctx.beginPath()
    ctx.arc(ax, ay, u * 4.5, 0, Math.PI * 2)
    ctx.fill()

    if (a < -0.3) {
      ctx.lineWidth = Math.max(2, u * 3.5)
      const x = toeX + u * 2
      const y1 = toeY - u * 14
      const y2 = toeY - u * 34
      ctx.beginPath()
      ctx.moveTo(x, y1)
      ctx.lineTo(x, y2)
      ctx.moveTo(x - u * 5, y2 + u * 7)
      ctx.lineTo(x, y2)
      ctx.lineTo(x + u * 5, y2 + u * 7)
      ctx.stroke()
    } else {
      ctx.lineWidth = Math.max(1.5, u * 2)
      ctx.setLineDash([u * 6, u * 7])
      ctx.beginPath()
      ctx.moveTo(ax - u * 22, ay + u * 20)
      ctx.lineTo(ax + footLen + u * 14, ay + u * 20)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()
  },

  blockKey(b) {
    if (b.kind === 'both') return 'B'
    return b.kind[0].toUpperCase() + b.lane
  },

  updateAction(now) {
    let active = null
    let done = 0
    let flexL = false
    let flexR = false
    for (const b of this.blocks) {
      if (now >= b.t + b.len) {
        done++
      } else if (now >= b.t) {
        if (!active || b.t > active.t) active = b
        if (b.kind === 'both') {
          flexL = true
          flexR = true
        } else if (b.lane === 0) {
          flexL = true
        } else {
          flexR = true
        }
      }
    }
    const patch = {}
    if (flexL !== this.data.footL) patch.footL = flexL
    if (flexR !== this.data.footR) patch.footR = flexR
    const key = active ? this.blockKey(active) : 'rest'
    if (key !== this.activeKey) {
      this.activeKey = key
      const [text, color] = ACTION_TEXT[key]
      patch.actionText = text
      patch.actionColor = color
      if (active) {
        if (active.kind === 'both') {
          this.flash[0] = 0.7
          this.flash[1] = 0.7
        } else {
          this.flash[active.lane] = 1
        }
        if (this.data.vibrate) {
          // light 在部分安卓机型弱到无感，用 medium
          this.vibrate()
        }
        this.playHit(active.kind)
      }
    }
    if (done !== this.doneCount) {
      this.doneCount = done
      patch.doneCount = done
    }
    if (Object.keys(patch).length) {
      this.setData(patch)
    }
  },

  blockRect(b, now) {
    const bottomY = this.lineY - (b.t - now) * this.speed
    const h = b.len * this.speed
    return { top: bottomY - h, bottom: bottomY, h }
  },

  draw(now) {
    const ctx = this.ctx
    const W = this.W, H = this.H, laneW = this.laneW
    const beat = this.beatSec
    // 每帧不透明铺底 + 全程只用预混不透明色：安卓 XWeb 上 canvas 透明区和 rgba 半透明填充都不可靠
    ctx.fillStyle = '#10131b'
    ctx.fillRect(0, 0, W, H)

    ctx.fillStyle = mix(LANE_RGB[0], 0.03)
    ctx.fillRect(0, 0, laneW, H)
    ctx.fillStyle = mix(LANE_RGB[1], 0.03)
    ctx.fillRect(laneW, 0, laneW, H)

    for (let l = 0; l < 2; l++) {
      if (this.flash[l] <= 0) continue
      ctx.fillStyle = mix(LANE_RGB[l], this.flash[l] * 0.14)
      ctx.fillRect(l * laneW, 0, laneW, H)
      this.flash[l] = Math.max(0, this.flash[l] - 0.05)
    }

    ctx.strokeStyle = mix([255, 255, 255], 0.06)
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(laneW, 0)
    ctx.lineTo(laneW, H)
    ctx.stroke()

    const beatPhase = (now % beat) / beat
    const pulse = Math.max(0, 1 - beatPhase * 2.5)

    if (now < this.firstNoteTime - beat * 0.1) {
      const idx = Math.floor(now / beat)
      if (idx >= 0 && idx < 4) {
        ctx.fillStyle = mix([232, 234, 240], 1 - beatPhase * 0.75)
        ctx.font = `bold ${Math.round(56 + 18 * (1 - beatPhase))}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(['3', '2', '1', 'GO'][idx], W / 2, H * 0.35)
      }
    }

    const gap = 7
    for (const b of this.blocks) {
      const rect = this.blockRect(b, now)
      if (rect.bottom < -10 || rect.top > H + 10) continue
      const fadeStart = b.t + b.len
      const alpha = now > fadeStart ? Math.max(0, 1 - (now - fadeStart) / 0.6) : 1
      if (alpha <= 0) continue

      if (b.kind === 'both') {
        const grad = ctx.createLinearGradient(gap, 0, W - gap, 0)
        grad.addColorStop(0, mix(LANE_RGB[0], alpha))
        grad.addColorStop(1, mix(LANE_RGB[1], alpha))
        ctx.fillStyle = grad
        const top = Math.max(rect.top, -10)
        const bh = rect.bottom - top
        this.roundRect(gap, top, W - gap * 2, bh, Math.min(10, bh / 2))
        ctx.fill()
      } else {
        const x = b.lane * laneW + gap
        const w = laneW - gap * 2
        ctx.fillStyle = mix(LANE_RGB[b.lane], alpha)
        const top = Math.max(rect.top, -10)
        const bh = rect.bottom - top
        this.roundRect(x, top, w, bh, Math.min(10, bh / 2))
        ctx.fill()
      }

      if (now >= b.t && now <= b.t + b.len) {
        const x0 = b.kind === 'both' ? gap : b.lane * laneW + gap
        const w0 = b.kind === 'both' ? W - gap * 2 : laneW - gap * 2
        ctx.fillStyle = mix([255, 255, 255], 0.9)
        this.roundRect(x0, this.lineY - 4, w0, 8, 4)
        ctx.fill()
      }
    }

    ctx.strokeStyle = mix(LANE_RGB[0], 0.25 + 0.25 * pulse)
    ctx.lineWidth = 7 + 6 * pulse
    ctx.beginPath()
    ctx.moveTo(0, this.lineY)
    ctx.lineTo(W, this.lineY)
    ctx.stroke()
    ctx.strokeStyle = mix(LANE_RGB[0], 0.7 + 0.3 * pulse)
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, this.lineY)
    ctx.lineTo(W, this.lineY)
    ctx.stroke()

    ctx.fillStyle = mix([255, 255, 255], 0.3)
    ctx.font = '13px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('左脚', laneW * 0.5, this.lineY + 24)
    ctx.fillText('右脚', laneW * 1.5, this.lineY + 24)
  },

  roundRect(x, y, w, h, r) {
    const ctx = this.ctx
    r = Math.min(r, w / 2, h / 2)
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  },

  updateHud(now) {
    const remain = Math.max(0, Math.ceil(this.lastNoteEnd - now))
    const progress = Math.min(1, now / this.lastNoteEnd)
    if (remain !== this.data.remainSec || Math.abs(progress - this.data.progress) > 0.01) {
      this.setData({ remainSec: remain, progress })
    }
  },

  toggleVibrate() {
    const vibrate = !this.data.vibrate
    this.setData({ vibrate })
    // 开启即震一下，既当测试反馈也确认设备支持
    if (vibrate) {
      this.vibrate()
    }
  },

  finish() {
    if (this.rafId) {
      this.canvas.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (this.bgmCtx) {
      this.bgmCtx.stop()
    }
    const total = this.blocks.length
    const secs = Math.round(Math.min(this.lastNoteEnd, this.duration))
    const result = {
      total,
      short: this.kindCount.short,
      long: this.kindCount.long,
      both: this.kindCount.both,
      mins: Math.floor(secs / 60),
      s: secs % 60
    }
    this.saveStats(total)
    this.setData({ ended: true, result })
  },

  saveStats(actions) {
    const stats = app.globalData.stats
    const d = new Date()
    const p = n => (n < 10 ? '0' + n : '' + n)
    const key = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    stats.days = stats.days || {}
    const day = stats.days[key] || { games: 0, actions: 0 }
    day.games++
    day.actions += actions
    stats.days[key] = day
    stats.totalGames = (stats.totalGames || 0) + 1
    stats.totalActions = (stats.totalActions || 0) + actions
    app.globalData.stats = stats
    wx.setStorageSync('xd_stats', stats)
  },

  goHome() {
    wx.navigateBack()
  }
})
