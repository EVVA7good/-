const app = getApp()

Page({
  data: {
    todayGames: 0,
    todayActions: 0,
    totalGames: 0,
    totalActions: 0,
    week: []
  },

  onShow() {
    this.refresh()
  },

  refresh() {
    const stats = wx.getStorageSync('xd_stats') || { days: {}, totalGames: 0, totalActions: 0 }
    app.globalData.stats = stats
    const days = stats.days || {}
    const p = n => (n < 10 ? '0' + n : '' + n)
    const fmt = d => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`

    const today = fmt(new Date())
    const t = days[today] || {}

    const week = []
    let max = 1
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const key = fmt(d)
      const actions = (days[key] || {}).actions || 0
      max = Math.max(max, actions)
      week.push({
        label: `${p(d.getMonth() + 1)}/${p(d.getDate())}`,
        actions,
        width: 0
      })
    }
    week.forEach(w => { w.width = Math.round((w.actions / max) * 100) })

    this.setData({
      todayGames: t.games || 0,
      todayActions: t.actions || 0,
      totalGames: stats.totalGames || 0,
      totalActions: stats.totalActions || 0,
      week
    })
  }
})
