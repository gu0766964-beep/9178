/* 无尽割草 · Canvas 渲染层 */
;(function (root) {
  'use strict'

  // 五人身份色（与脚下光圈/职业卡一致）：副武器特效跟随角色配色，
  // 不再五人通用薄荷绿——绿色与宝蓝/黑白红/天蓝/樱粉/奶油杏全撞
  var JOB_RGB = { ranger: '59,110,246', mage: '225,29,72', guardian: '96,165,250', assassin: '244,114,182', hunter: '245,197,66' }
  var JOB_GLOW = { ranger: 'cyan', mage: 'red', guardian: 'cyan', assassin: 'pink', hunter: 'gold' }
  function jobRgb(s) { return JOB_RGB[s.job] || JOB_RGB.ranger }

  // 特效精装修小件（最后一版）：四角星屑 + 刻度环，全部低透明度、
  // 中心透空，给单色线条/圆环加层次与辨识度，不遮角色本体
  function sparkle(ctx, x, y, r, rgb, alpha) {
    if (r <= 0.4 || alpha <= 0.02) return
    ctx.fillStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')'
    ctx.beginPath()
    ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.26, y - r * 0.26)
    ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.26, y + r * 0.26)
    ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.26, y + r * 0.26)
    ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.26, y - r * 0.26)
    ctx.closePath(); ctx.fill()
  }
  function tickRing(ctx, x, y, r, rgb, alpha, n, rot, yScale) {
    if (r < 12 || alpha <= 0.02) return
    ctx.strokeStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')'
    ctx.lineWidth = 1.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (var i = 0; i < n; i++) {
      var a = rot + i * Math.PI * 2 / n
      var c = Math.cos(a), sn = Math.sin(a)
      ctx.moveTo(x + c * r * 0.92, y + sn * r * 0.92 * yScale)
      ctx.lineTo(x + c * r * 1.05, y + sn * r * 1.05 * yScale)
    }
    ctx.stroke()
  }

  function makeGlow(color, size) {
    var c = document.createElement('canvas')
    c.width = c.height = size
    var g = c.getContext('2d')
    var grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grd.addColorStop(0, color)
    grd.addColorStop(0.35, color)
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, size, size)
    return c
  }

  function Renderer(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.dpr = 1
    this.w = 0
    this.h = 0
    this.glow = {
      green: makeGlow('rgba(120,245,160,0.55)', 128),
      red: makeGlow('rgba(255,80,110,0.5)', 128),
      cyan: makeGlow('rgba(90,220,255,0.5)', 128),
      gold: makeGlow('rgba(255,210,90,0.5)', 128),
      purple: makeGlow('rgba(200,110,255,0.5)', 128),
      pink: makeGlow('rgba(255,150,190,0.5)', 128),
    }
    this.resize()
  }

  Renderer.prototype.resize = function () {
    var dpr = Math.min(root.devicePixelRatio || 1, 3)
    var w = this.canvas.clientWidth || root.innerWidth
    var h = this.canvas.clientHeight || root.innerHeight
    if (this.w === w && this.h === h && this.dpr === dpr) return
    this.dpr = dpr
    this.w = w
    this.h = h
    this.canvas.width = Math.round(w * dpr)
    this.canvas.height = Math.round(h * dpr)
    this.ctx.imageSmoothingEnabled = true
    try { this.ctx.imageSmoothingQuality = 'high' } catch (e) {}
    // 预计算暗角渐变（避免每帧 createRadialGradient）
    var vg = this.ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.78)
    vg.addColorStop(0, 'rgba(0,0,0,0)')
    vg.addColorStop(1, 'rgba(0,0,0,0.55)')
    this._vg = vg
  }

  Renderer.prototype.draw = function (s, dt) {
    this.resize()
    var ctx = this.ctx
    var w = this.w
    var h = this.h
    var dpr = this.dpr
    var time = s.time

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    // 用 fillRect 覆盖清屏（比 clearRect + fillRect 少一次操作）
    ctx.fillStyle = '#080b12'
    ctx.fillRect(0, 0, w, h)

    var cam = s.camera
    var shakeX = 0
    var shakeY = 0
    if (cam.shake > 0.1) {
      var mag = cam.shake
      shakeX = (Math.random() - 0.5) * mag
      shakeY = (Math.random() - 0.5) * mag
    }
    var ox = w / 2 - cam.x + shakeX
    var oy = h / 2 - cam.y + shakeY

    // 网格
    ctx.save()
    var step = 64
    var startX = ((cam.x - w / 2) / step | 0) * step
    var startY = ((cam.y - h / 2) / step | 0) * step
    ctx.fillStyle = 'rgba(120,190,255,0.10)'
    for (var gx = startX; gx < cam.x + w / 2 + step; gx += step) {
      for (var gy = startY; gy < cam.y + h / 2 + step; gy += step) {
        ctx.fillRect(gx + ox - 1, gy + oy - 1, 2, 2)
      }
    }
    ctx.restore()

    // 世界内的实体
    ctx.save()
    ctx.translate(ox, oy)
    var viewL = cam.x - w / 2 - 80
    var viewR = cam.x + w / 2 + 80
    var viewT = cam.y - h / 2 - 80
    var viewB = cam.y + h / 2 + 80

    // 灵光光环
    var aura = s.weapons.aura
    if (aura) {
      var st = root.MowSim.WEAPONS.aura.stat(aura.level)
      var pulse = 0.5 + 0.5 * Math.sin(time * 3)
      var grd = ctx.createRadialGradient(s.player.x, s.player.y, st.radius * 0.2, s.player.x, s.player.y, st.radius)
      var auraRgb = jobRgb(s) // 灵光跟随角色身份色（星澜宝蓝/卡俄斯绯红/晴音天蓝/夜樱樱粉/蜜杏蜂蜜金）
      grd.addColorStop(0, 'rgba(' + auraRgb + ',0.16)')
      grd.addColorStop(0.75, 'rgba(' + auraRgb + ',0.07)')
      grd.addColorStop(1, 'rgba(' + auraRgb + ',0)')
      ctx.fillStyle = grd
      ctx.beginPath()
      ctx.arc(s.player.x, s.player.y, st.radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = 'rgba(' + auraRgb + ',' + (0.10 + pulse * 0.10) + ')'
      ctx.lineWidth = 1.2
      ctx.stroke()
    }

    // 经验宝石
    var gems = s.gems
    for (var i = 0; i < gems.length; i++) {
      var g = gems[i]
      if (g.x < viewL || g.x > viewR || g.y < viewT || g.y > viewB) continue
      var gs = g.big ? 1.5 : 1
      var wob = 0.7 + 0.3 * Math.sin(time * 8 + g.x * 0.1)
      // 吸附流光：宝石被吸向角色时拖出朝向角色的细光尾，拾取感更灵动
      var gdx2 = s.player.x - g.x
      var gdy2 = s.player.y - g.y
      var gd2 = Math.hypot(gdx2, gdy2)
      if (gd2 > 14 && gd2 < 260) {
        var tail = Math.min(26, 8 + (260 - gd2) * 0.07)
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.strokeStyle = g.big ? 'rgba(255,215,110,0.55)' : 'rgba(110,235,255,0.45)'
        ctx.lineWidth = 1.6 * gs
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(g.x, g.y)
        ctx.lineTo(g.x - (gdx2 / gd2) * tail, g.y - (gdy2 / gd2) * tail)
        ctx.stroke()
        ctx.restore()
      }
      ctx.save()
      ctx.translate(g.x, g.y)
      ctx.rotate(time * 1.5)
      ctx.fillStyle = g.big ? 'rgba(255,215,110,' + wob + ')' : 'rgba(110,235,255,' + wob + ')'
      ctx.beginPath()
      ctx.moveTo(0, -4.5 * gs)
      ctx.lineTo(3.4 * gs, 0)
      ctx.lineTo(0, 4.5 * gs)
      ctx.lineTo(-3.4 * gs, 0)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }

    // 粒子（在敌人下层；实体过多时降级，保帧率）
    // 注：es_len 必须先赋值再判断，旧版 var 提升使判断恒为真、降级从未生效
    var es = s.enemies
    var es_len = es.length
    var parts = s.particles
    if (es_len < 130) {
      for (var pi = 0; pi < parts.length; pi++) {
        var pt = parts[pi]
        if (pt.x < viewL || pt.x > viewR || pt.y < viewT || pt.y > viewB) continue
        var a = Math.max(0, pt.life / pt.max)
        ctx.globalAlpha = a * 0.9
        ctx.fillStyle = pt.color
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
    }

    // 敌人
    this._aimLockId = s.aimLockId || 0
    // LOD：敌人越多模型越简（血条/蓄力警示/准星等玩法信息不受影响）
    this._lod = es_len >= 140 ? 2 : es_len >= 70 ? 1 : 0
    // 按纵深排序：靠下（近）的敌人盖住靠上（远）的，怪群重叠时不再按生成顺序乱叠；
    // 角色仍画在最上层，保证被包围时本体始终可读
    var vis = []
    for (var ei = 0; ei < es_len; ei++) {
      var e = es[ei]
      if (e.hp <= 0) continue
      if (e.x < viewL || e.x > viewR || e.y < viewT || e.y > viewB) continue
      vis.push(e)
    }
    vis.sort(function (a, b) { return a.y - b.y })
    for (var vi = 0; vi < vis.length; vi++) this.drawEnemy(ctx, s, vis[vi], time)

    // 旋刃
    var orbit = s.weapons.orbit
    if (orbit) {
      var ost = root.MowSim.WEAPONS.orbit.stat(orbit.level)
      for (var b = 0; b < ost.blades; b++) {
        var ang = s.orbitPhase + (b * Math.PI * 2) / ost.blades
        var bx = s.player.x + Math.cos(ang) * ost.radius
        var by = s.player.y + Math.sin(ang) * ost.radius
        // 旋刃轨迹弧：沿轨道拖一段身份色渐隐弧+刃尖星屑，
        // 不再是几把孤零零的银白小刃绕圈（精装修）
        ctx.strokeStyle = 'rgba(' + jobRgb(s) + ',0.30)'
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.arc(s.player.x, s.player.y, ost.radius, ang - 0.55, ang - 0.06)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.arc(s.player.x, s.player.y, ost.radius, ang - 0.34, ang - 0.04)
        ctx.stroke()
        sparkle(ctx, bx, by - 12, 3.2 + Math.sin(time * 9 + b * 2.1) * 1.1, jobRgb(s), 0.75)
        ctx.save()
        ctx.translate(bx, by)
        ctx.rotate(ang + Math.PI / 2 + time * 6)
        ctx.fillStyle = 'rgba(244,246,255,0.95)' // 旋刃银白刃身，身份色走光晕与刃纹
        ctx.beginPath()
        ctx.moveTo(0, -11)
        ctx.lineTo(5, 6)
        ctx.lineTo(0, 3)
        ctx.lineTo(-5, 6)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = 'rgba(' + jobRgb(s) + ',0.9)'
        ctx.beginPath()
        ctx.moveTo(0, -7); ctx.lineTo(1.8, 3); ctx.lineTo(-1.8, 3)
        ctx.closePath(); ctx.fill()
        ctx.restore()
        ctx.globalAlpha = 0.18
        ctx.drawImage(this.glow[JOB_GLOW[s.job] || 'cyan'], bx - 20, by - 20, 40, 40)
        ctx.globalAlpha = 1
      }
    }

    // 子弹
    var bs = s.bullets
    for (var bi = 0; bi < bs.length; bi++) {
      var bl = bs[bi]
      if (bl.x < viewL || bl.x > viewR || bl.y < viewT || bl.y > viewB) continue
      if (bl.kind === 'missile') {
        // 蜜杏追踪箭：蜂蜜金箭杆+奶油白箭头+杏色尾羽，箭头朝飞行方向；
        // 旧版是金色光球，看不出是弓箭手的箭。光晕收小不抢本体
        ctx.globalAlpha = 0.35
        ctx.drawImage(this.glow.gold, bl.x - 16, bl.y - 16, 32, 32)
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(Math.atan2(bl.vy, bl.vx))
        // 蜂蜜金拖尾渐变+尾羽碎光：箭飞过留一线金光（精装修）
        var trailG = ctx.createLinearGradient(-34, 0, -10, 0)
        trailG.addColorStop(0, 'rgba(245,197,66,0)')
        trailG.addColorStop(1, 'rgba(245,197,66,0.55)')
        ctx.strokeStyle = trailG
        ctx.lineWidth = 3
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-10, 0); ctx.stroke()
        sparkle(ctx, -22, Math.sin(time * 14 + bl.x * 0.05) * 3, 2.6, '245,197,66', 0.8)
        ctx.strokeStyle = '#e8a83e'
        ctx.lineWidth = 2.4
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(8, 0); ctx.stroke()
        ctx.fillStyle = '#fff6e0'
        ctx.beginPath()
        ctx.moveTo(15, 0); ctx.lineTo(6, -3.6); ctx.lineTo(8.5, 0); ctx.lineTo(6, 3.6)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = '#f5b971'
        ctx.beginPath()
        ctx.moveTo(-11, 0); ctx.lineTo(-16, -4.6); ctx.lineTo(-13.5, 0); ctx.lineTo(-16, 4.6)
        ctx.closePath(); ctx.fill()
        ctx.restore()
      } else if (bl.kind === 'moon') {
        // 月轮：旋转的银紫月牙刃 + 残影光晕，返程时更亮
        ctx.globalAlpha = bl.phase === 'back' ? 0.55 : 0.38
        ctx.drawImage(this.glow.purple || this.glow.gold, bl.x - 26, bl.y - 26, 52, 52)
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(bl.angle || 0)
        // 不用 shadowBlur：每发子弹逐帧模糊合成掉帧且糊边，光晕图已足够
        ctx.fillStyle = '#e9dcff'
        ctx.beginPath()
        ctx.arc(0, 0, 14, Math.PI * 0.32, Math.PI * 1.68)
        ctx.arc(6.5, 0, 11.5, Math.PI * 1.62, Math.PI * 0.38, true)
        ctx.closePath()
        ctx.fill()
        // 月轮紫边描线+环绕小星点：月牙有轮廓有伴星（精装修）
        ctx.strokeStyle = 'rgba(168,110,255,0.85)'
        ctx.lineWidth = 1.6
        ctx.beginPath()
        ctx.arc(0, 0, 14, Math.PI * 0.32, Math.PI * 1.68)
        ctx.stroke()
        for (var mi = 0; mi < 3; mi++) {
          var ma = time * 5 + mi * Math.PI * 2 / 3
          sparkle(ctx, Math.cos(ma) * 17, Math.sin(ma) * 17, 2.4, '200,160,255', 0.85)
        }
        ctx.fillStyle = 'rgba(255,255,255,0.45)'
        ctx.beginPath()
        ctx.arc(-9, -6, 2.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      } else if (bl.kind === 'petal') {
        // 花瓣刃：樱粉花瓣形刃片 + 奶油白高光，螺旋飞行时自转
        ctx.globalAlpha = 0.32
        ctx.drawImage(this.glow.pink || this.glow.gold, bl.x - 20, bl.y - 20, 40, 40)
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(bl.angle || 0)
        ctx.fillStyle = '#ffb7d5'
        ctx.beginPath()
        ctx.moveTo(13, 0)
        ctx.quadraticCurveTo(4, -8, -9, -3)
        ctx.quadraticCurveTo(-13, 0, -9, 3)
        ctx.quadraticCurveTo(4, 8, 13, 0)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = 'rgba(255,250,240,0.9)'
        ctx.beginPath()
        ctx.ellipse(2, -1.5, 6, 2.2, -0.25, 0, Math.PI * 2)
        ctx.fill()
        // 花瓣刃双瓣+瓣脉：小瓣错位叠在主瓣后，樱粉脉线（精装修）
        ctx.save()
        ctx.rotate(0.85)
        ctx.fillStyle = 'rgba(255,150,195,0.75)'
        ctx.beginPath()
        ctx.moveTo(9, 0)
        ctx.quadraticCurveTo(2, -5.5, -7, -2)
        ctx.quadraticCurveTo(-10, 0, -7, 2)
        ctx.quadraticCurveTo(2, 5.5, 9, 0)
        ctx.closePath(); ctx.fill()
        ctx.restore()
        ctx.strokeStyle = 'rgba(219,80,140,0.8)'
        ctx.lineWidth = 1.1
        ctx.beginPath(); ctx.moveTo(11, 0); ctx.quadraticCurveTo(1, -1.2, -8, 0); ctx.stroke()
        sparkle(ctx, -14, Math.sin(time * 11 + bl.y * 0.06) * 4, 2.4, '255,150,195', 0.8)
        ctx.restore()
      } else if (bl.kind === 'twin') {
        // 双刀：银白短刃+樱粉刃纹，飞行中高速旋转，返程更亮
        ctx.globalAlpha = bl.phase === 'back' ? 0.5 : 0.34
        ctx.drawImage(this.glow.pink || this.glow.gold, bl.x - 20, bl.y - 20, 40, 40)
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(bl.angle || 0)
        ctx.fillStyle = '#f4f6ff'
        ctx.beginPath()
        ctx.moveTo(15, 0)
        ctx.quadraticCurveTo(4, -5.5, -8, -3)
        ctx.lineTo(-12, 0)
        ctx.lineTo(-8, 3)
        ctx.quadraticCurveTo(4, 5.5, 15, 0)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#f472b6'
        ctx.beginPath()
        ctx.ellipse(1, 0, 6.5, 1.7, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#2b2135'
        ctx.fillRect(-14.5, -1.6, 4.5, 3.2)
        // 双刀樱粉旋转弧拖尾：刃转到哪弧跟到哪（精装修）
        ctx.strokeStyle = 'rgba(244,114,182,0.55)'
        ctx.lineWidth = 2.2
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.arc(0, 0, 16.5, -0.4, 1.15); ctx.stroke()
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'
        ctx.lineWidth = 1
        ctx.beginPath(); ctx.arc(0, 0, 16.5, 0.5, 1.15); ctx.stroke()
        ctx.restore()
      } else if (bl.kind === 'shard') {
        // 碎冰：半透明菱形冰晶，尾迹更细长；冰蓝光晕+冰面刻线+
        // 尾后冰屑星点，不再是光秃秃一块菱形（精装修）
        ctx.globalAlpha = 0.3
        ctx.drawImage(this.glow.cyan, bl.x - 17, bl.y - 17, 34, 34)
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(bl.angle || 0)
        ctx.fillStyle = 'rgba(170,235,255,0.95)'
        ctx.beginPath()
        ctx.moveTo(13, 0)
        ctx.lineTo(-6, 3.4)
        ctx.lineTo(-3, 0)
        ctx.lineTo(-6, -3.4)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.85)'
        ctx.beginPath()
        ctx.moveTo(7, 0)
        ctx.lineTo(-2, 1.6)
        ctx.lineTo(-2, -1.6)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(90,180,230,0.8)'
        ctx.lineWidth = 0.9
        ctx.beginPath()
        ctx.moveTo(12, 0); ctx.lineTo(-4, 0)
        ctx.moveTo(3, -2.2); ctx.lineTo(1, 2.2)
        ctx.stroke()
        sparkle(ctx, -11, Math.sin(time * 13 + bl.x * 0.07) * 3, 2.2, '150,225,255', 0.85)
        ctx.restore()
      } else {
        ctx.save()
        ctx.translate(bl.x, bl.y)
        ctx.rotate(bl.angle || 0)
        // 飞刀：银白刃+角色身份色刃纹（旧版薄荷绿与五人配色全撞）
        ctx.fillStyle = 'rgba(244,246,255,0.95)'
        ctx.beginPath()
        ctx.moveTo(11, 0)
        ctx.lineTo(-5, 4)
        ctx.lineTo(-2.5, 0)
        ctx.lineTo(-5, -4)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = 'rgba(' + jobRgb(s) + ',0.9)'
        ctx.lineWidth = 1.4
        ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-3, 0); ctx.stroke()
        // 飞刀身份色拖尾渐变（精装修）
        var knifeG = ctx.createLinearGradient(-26, 0, -5, 0)
        knifeG.addColorStop(0, 'rgba(' + jobRgb(s) + ',0)')
        knifeG.addColorStop(1, 'rgba(' + jobRgb(s) + ',0.5)')
        ctx.strokeStyle = knifeG
        ctx.lineWidth = 2.4
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(-5, 0); ctx.stroke()
        ctx.restore()
      }
    }

    // 敌方子弹：按 sim 给的颜色画（紫菱形小弹 / 各 BOSS 彩色大弹 / 毒云）
    var ebs = s.eBullets
    for (var ebi = 0; ebi < ebs.length; ebi++) {
      var eb2 = ebs[ebi]
      if (eb2.x < viewL || eb2.x > viewR || eb2.y < viewT || eb2.y > viewB) continue
      var bc = eb2.color || (eb2.r > 8 ? '#ff7a93' : '#dca8ff')
      if (eb2.slime) {
        // 毒云：扁 young 的绿色蚀坑，边缘亮一圈
        ctx.globalAlpha = 0.32
        ctx.fillStyle = '#7ce88d'
        ctx.beginPath()
        ctx.ellipse(eb2.x, eb2.y + eb2.r * 0.25, eb2.r * 1.35, eb2.r * 0.55, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 0.75
        ctx.strokeStyle = 'rgba(140,255,160,0.8)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.ellipse(eb2.x, eb2.y + eb2.r * 0.25, eb2.r * 1.35, eb2.r * 0.55, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.globalAlpha = 1
        ctx.fillStyle = '#d8ffdd'
        ctx.beginPath()
        ctx.arc(eb2.x - eb2.r * 0.3, eb2.y, eb2.r * 0.22, 0, Math.PI * 2)
        ctx.fill()
      } else if (eb2.r > 8) {
        // 大弹：外光晕 + 实心 + 高光点
        ctx.globalAlpha = 0.34
        ctx.fillStyle = bc
        ctx.beginPath()
        ctx.arc(eb2.x, eb2.y, eb2.r * 2.1, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.fillStyle = bc
        ctx.beginPath()
        ctx.arc(eb2.x, eb2.y, eb2.r, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.75)'
        ctx.beginPath()
        ctx.arc(eb2.x - eb2.r * 0.28, eb2.y - eb2.r * 0.28, eb2.r * 0.28, 0, Math.PI * 2)
        ctx.fill()
        // 追踪弹（重炮王炮弹 / 风暴闪电球）：尾焰
        if (eb2.homing) {
          var ha = Math.atan2(eb2.vy, eb2.vx) || 0
          ctx.save()
          ctx.translate(eb2.x, eb2.y)
          ctx.rotate(ha)
          ctx.fillStyle = 'rgba(255,209,102,0.9)'
          ctx.beginPath()
          ctx.moveTo(-eb2.r * 0.6, -eb2.r * 0.4)
          ctx.lineTo(-eb2.r * (1.5 + 0.4 * Math.sin(time * 20 + eb2.x)), 0)
          ctx.lineTo(-eb2.r * 0.6, eb2.r * 0.4)
          ctx.closePath()
          ctx.fill()
          ctx.fillStyle = '#fff3c4'
          ctx.beginPath()
          ctx.arc(eb2.r * 0.45, 0, eb2.r * 0.32, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      } else {
        // 小弹：旋转菱形
        ctx.globalAlpha = 0.28
        ctx.fillStyle = bc
        ctx.beginPath()
        ctx.arc(eb2.x, eb2.y, eb2.r * 1.9, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
        ctx.save()
        ctx.translate(eb2.x, eb2.y)
        ctx.rotate(time * 4)
        ctx.fillStyle = bc
        ctx.beginPath()
        ctx.moveTo(0, -eb2.r)
        ctx.lineTo(eb2.r, 0)
        ctx.lineTo(0, eb2.r)
        ctx.lineTo(-eb2.r, 0)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
    }

    // 冲击波 / 爆炸 / 雷击
    var fx = s.effects
    for (var fi = 0; fi < fx.length; fi++) {
      var f = fx[fi]
      var k = Math.max(0, f.life / f.max)
      if (f.kind === 'nova') {
        // 爆裂者自爆环是危险信号：橙红（与爆裂者本体同色）+内圈细环，
        // 不穿玩家身份色免得误读成自己的冲击波；其余冲击波跟随角色身份色
        var hostileNova = f.src === 'bomber'
        ctx.strokeStyle = hostileNova
          ? 'rgba(255,122,69,' + (k * 0.9).toFixed(3) + ')'
          : 'rgba(' + jobRgb(s) + ',' + (k * 0.85) + ')' // 冲击波跟随角色身份色
        ctx.lineWidth = 6 * k + 1
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.stroke()
        // 冲击波刻度环+内细环：环面有刻度缓转，不再光秃秃一圈线（精装修）
        tickRing(ctx, f.x, f.y, f.r, hostileNova ? '255,122,69' : jobRgb(s),
          k * 0.55, 16, time * 0.9, 1)
        if (f.r > 26) {
          ctx.strokeStyle = hostileNova
            ? 'rgba(255,150,100,' + (k * 0.35).toFixed(3) + ')'
            : 'rgba(' + jobRgb(s) + ',' + (k * 0.32).toFixed(3) + ')'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.arc(f.x, f.y, f.r * 0.84, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (hostileNova && f.r > 14) {
          ctx.strokeStyle = 'rgba(255,90,60,' + (k * 0.45).toFixed(3) + ')'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(f.x, f.y, f.r * 0.72, 0, Math.PI * 2)
          ctx.stroke()
        }
      } else if (f.kind === 'boom') {
        // 蜜杏追踪箭爆开花火：蜂蜜金花环+杏色花瓣+奶油白芯，
        // 与箭杆/尾羽同色系；旧版一整块橙色实心圆 alpha 0.5 盖住
        // 角色与怪物，像过曝光团。改环+瓣后中心透空、本体可读
        var br = Math.max(6, f.maxR * (1 - k))
        ctx.save()
        ctx.lineCap = 'round'
        ctx.strokeStyle = 'rgba(232,168,62,' + (k * 0.8).toFixed(3) + ')'
        ctx.lineWidth = 3.2 * k + 1
        ctx.beginPath()
        ctx.arc(f.x, f.y, br, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(245,185,113,' + (k * 0.75).toFixed(3) + ')'
        for (var pi2 = 0; pi2 < 6; pi2++) {
          var pa = pi2 * Math.PI / 3 + (1 - k) * 0.9
          var px2 = f.x + Math.cos(pa) * br * 0.82
          var py2 = f.y + Math.sin(pa) * br * 0.82
          ctx.save()
          ctx.translate(px2, py2)
          ctx.rotate(pa)
          ctx.beginPath()
          ctx.ellipse(0, 0, 7 * k + 2, 3.2 * k + 1, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        ctx.fillStyle = 'rgba(255,246,224,' + (k * 0.8).toFixed(3) + ')'
        ctx.beginPath()
        ctx.arc(f.x, f.y, Math.max(2, br * 0.12), 0, Math.PI * 2)
        ctx.fill()
        // 花火外圈蜂蜜金碎光星点（精装修）
        for (var bi2 = 0; bi2 < 6; bi2++) {
          var ba2 = bi2 * Math.PI / 3 + (1 - k) * 0.9 + 0.52
          sparkle(ctx, f.x + Math.cos(ba2) * br * 1.12, f.y + Math.sin(ba2) * br * 1.12,
            3 * k + 1, '245,197,66', k * 0.85)
        }
        ctx.restore()
      } else if (f.kind === 'chain') {
        // 连锁闪电：沿路径折线，身份色外弧+白芯（旧版恒冰蓝，
        // 卡俄斯绯红/夜樱樱粉/蜜杏蜂蜜金拿了都像晴音的电）
        var segs = f.segs || []
        var chainRgb = jobRgb(s)
        ctx.strokeStyle = 'rgba(' + chainRgb + ',' + k + ')'
        ctx.lineWidth = 3.4
        ctx.beginPath()
        for (var si = 0; si < segs.length; si++) {
          var sx = segs[si].x, sy = segs[si].y
          if (si === 0) ctx.moveTo(sx, sy)
          else {
            // 每段加锯齿模拟电弧
            var px = segs[si - 1].x, py = segs[si - 1].y
            var mx = (px + sx) / 2 + (sx - px) * 0.18 * Math.sin(si * 13 + f.max * 60)
            var my = (py + sy) / 2 + (sy - py) * 0.18 * Math.cos(si * 17 + f.max * 70)
            ctx.lineTo(mx, my)
            ctx.lineTo(sx, sy)
          }
        }
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255,255,255,' + (k * 0.65).toFixed(3) + ')'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        for (var s3 = 0; s3 < segs.length; s3++) {
          var cx3 = segs[s3].x, cy3 = segs[s3].y
          if (s3 === 0) ctx.moveTo(cx3, cy3)
          else {
            var qx = segs[s3 - 1].x, qy = segs[s3 - 1].y
            ctx.lineTo((qx + cx3) / 2 + (cx3 - qx) * 0.18 * Math.sin(s3 * 13 + f.max * 60),
              (qy + cy3) / 2 + (cy3 - qy) * 0.18 * Math.cos(s3 * 17 + f.max * 70))
            ctx.lineTo(cx3, cy3)
          }
        }
        ctx.stroke()
        for (var s2 = 0; s2 < segs.length; s2++) {
          ctx.fillStyle = 'rgba(' + chainRgb + ',' + k + ')'
          ctx.beginPath()
          ctx.arc(segs[s2].x, segs[s2].y, 4, 0, Math.PI * 2)
          ctx.fill()
          // 连锁节点星屑：每个跳点一颗四角星（精装修）
          sparkle(ctx, segs[s2].x, segs[s2].y, 7 * k + 2, chainRgb, k * 0.9)
          sparkle(ctx, segs[s2].x, segs[s2].y, 3.4 * k + 1, '255,255,255', k * 0.8)
        }
      } else if (f.kind === 'rain') {
        // 箭雨：身份色警示圈+斜落箭矢（旧版恒金且只有光圈，
        // 看不见箭落下，像地面自己闪一下）
        var rr = f.r || 90
        var rainRgb = jobRgb(s)
        if (!f.done) {
          var progR = 1 - Math.max(0, f.delay) / 0.55
          ctx.strokeStyle = 'rgba(' + rainRgb + ',' + (0.5 + 0.4 * progR) + ')'
          ctx.lineWidth = 2.5
          ctx.beginPath()
          ctx.arc(f.x, f.y, rr * (1 - 0.55 * progR), 0, Math.PI * 2)
          ctx.stroke()
          // 箭雨警示刻度环+中心菱形标记：落点一眼可读（精装修）
          tickRing(ctx, f.x, f.y, rr, rainRgb, 0.35 + 0.4 * progR, 12, time * 1.6, 1)
          ctx.fillStyle = 'rgba(' + rainRgb + ',' + (0.35 + 0.45 * progR).toFixed(3) + ')'
          ctx.beginPath()
          ctx.moveTo(f.x, f.y - 7); ctx.lineTo(f.x + 5, f.y)
          ctx.lineTo(f.x, f.y + 7); ctx.lineTo(f.x - 5, f.y)
          ctx.closePath(); ctx.fill()
        } else {
          // 命中扩散环+内环，中心透空：旧版身份色实心圆 alpha 0.4
          // 整块盖住落点怪物，像一块彩色光饼（同蜜杏花火旧问题）
          var hitR = Math.max(6, rr * (1 - k))
          ctx.strokeStyle = 'rgba(' + rainRgb + ',' + (k * 0.75).toFixed(3) + ')'
          ctx.lineWidth = 3.2 * k + 1
          ctx.beginPath()
          ctx.arc(f.x, f.y, hitR, 0, Math.PI * 2)
          ctx.stroke()
          if (hitR > 16) {
            ctx.strokeStyle = 'rgba(' + rainRgb + ',' + (k * 0.4).toFixed(3) + ')'
            ctx.lineWidth = 1.6
            ctx.beginPath()
            ctx.arc(f.x, f.y, hitR * 0.68, 0, Math.PI * 2)
            ctx.stroke()
          }
        }
        // 箭矢：蓄势末段自上方斜落、命中瞬间钉在落点附近淡出；
        // 位置由落点坐标确定性散布（不逐帧随机抖动），细杆不遮本体
        var fall = f.done ? 1 : Math.max(0, (progR - 0.55) / 0.45)
        if (fall > 0) {
          var rainA = f.done ? k : Math.min(1, fall * 1.6)
          ctx.lineCap = 'round'
          for (var ra = 0; ra < 7; ra++) {
            var seed = Math.sin(f.x * 12.9898 + f.y * 78.233 + ra * 37.719) * 43758.5453
            var frac = seed - Math.floor(seed)
            var seed2 = Math.sin(f.x * 26.651 + f.y * 11.135 + ra * 17.317) * 28001.8384
            var frac2 = seed2 - Math.floor(seed2)
            var tx2 = f.x + (frac - 0.5) * rr * 1.5
            var ty2 = f.y + (frac2 - 0.5) * rr * 0.9
            var drop = (1 - fall) * 150
            var hx = tx2 + drop * 0.35, hy = ty2 - drop
            ctx.strokeStyle = 'rgba(255,246,224,' + (rainA * 0.9).toFixed(3) + ')'
            ctx.lineWidth = 2
            ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + 9, hy - 26); ctx.stroke()
            ctx.strokeStyle = 'rgba(' + rainRgb + ',' + (rainA * 0.9).toFixed(3) + ')'
            ctx.lineWidth = 2.6
            ctx.beginPath(); ctx.moveTo(hx + 9, hy - 26); ctx.lineTo(hx + 13, hy - 33); ctx.stroke()
          }
        }
      } else if (f.kind === 'laser') {
        // 死光：自玩家发出的旋转渐变光束
        var prog = 1 - k
        var la = f.a0 + f.sweep * Math.PI * 2 * prog * 0.55
        var ex = f.x + Math.cos(la) * f.len
        var ey = f.y + Math.sin(la) * f.len
        var g = ctx.createLinearGradient(f.x, f.y, ex, ey)
        // 死光外层辉光：宽而淡的身份色光晕垫底（精装修）
        ctx.strokeStyle = 'rgba(' + jobRgb(s) + ',' + (0.16 * Math.sin(k * Math.PI)).toFixed(3) + ')'
        ctx.lineWidth = f.width * 2.6
        ctx.lineCap = 'round'
        ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(ex, ey); ctx.stroke()
        // 死光身份色渐变（旧版恒粉，五人拿了都像夜樱的），白芯保留
        g.addColorStop(0, 'rgba(' + jobRgb(s) + ',' + (0.15 + 0.55 * Math.sin(k * Math.PI)) + ')')
        g.addColorStop(1, 'rgba(' + jobRgb(s) + ',0)')
        ctx.strokeStyle = g
        ctx.lineWidth = f.width
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(f.x, f.y)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        ctx.lineWidth = Math.max(2, f.width * 0.28)
        ctx.strokeStyle = 'rgba(255,240,245,' + (0.5 + 0.3 * Math.sin(k * Math.PI)) + ')'
        ctx.beginPath()
        ctx.moveTo(f.x, f.y)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        // 死光沿束碎光星点+束端爆点（精装修）
        for (var li2 = 1; li2 <= 4; li2++) {
          var lt2 = li2 / 5
          sparkle(ctx, f.x + (ex - f.x) * lt2, f.y + (ey - f.y) * lt2,
            3.4 * Math.sin(k * Math.PI) + 1, jobRgb(s), 0.75 * Math.sin(k * Math.PI))
        }
        sparkle(ctx, ex, ey, 6 * Math.sin(k * Math.PI) + 1.5, '255,255,255', 0.8 * Math.sin(k * Math.PI))
      } else if (f.kind === 'slash') {
        // 近战挥砍弧光：扇形扫过（方向与判定一致），克制不遮挡本体
        var prog2 = 1 - k
        var dirS = f.dir || 1
        var sweepA = f.angle + dirS * (-f.arc / 2 + f.arc * Math.min(1, prog2 * 1.35))
        // 星澜宝蓝连斩（与宝蓝裙/脚下蓝环同色）、晴音金色太阳盾击：
        // 两名近战弧光一眼分得清，不再都是泛泛的浅蓝/金
        var colS = f.melee === 'smite' ? '255,214,140' : '96,140,255'
        // 弧光中心跟随角色：挥砍持续 0.2s，边走边砍时角色已走出约 34px，
        // 旧版弧光钉在出手原地，像武器脱手在身后自己挥。中心按 0.8 比例
        // 跟上当前位置（留一点拖尾感），判定范围不变只改呈现
        var slx = f.x + (s.player.x - f.x) * 0.8
        var sly = f.y + (s.player.y - f.y) * 0.8
        ctx.save()
        ctx.lineCap = 'round'
        // 扫掠拖尾环带：只在刃口扫过处留一圈淡弧带，不再整扇形填充——
        // 旧版半径124+157度扇形像一块巨大暗楔形盖住战场（18:15 录屏）
        ctx.fillStyle = 'rgba(' + colS + ',' + (k * 0.13).toFixed(3) + ')'
        ctx.beginPath()
        ctx.arc(slx, sly - 6, f.range * 0.96, sweepA - dirS * 0.85, sweepA, dirS < 0)
        ctx.arc(slx, sly - 6, f.range * 0.52, sweepA, sweepA - dirS * 0.85, dirS > 0)
        ctx.closePath()
        ctx.fill()
        // 刃口亮弧：沿扫掠方向的粗细渐变弧
        ctx.strokeStyle = 'rgba(' + colS + ',' + (k * 0.75).toFixed(3) + ')'
        ctx.lineWidth = f.third ? 5.5 : 4
        ctx.beginPath()
        ctx.arc(slx, sly - 6, f.range * 0.94, sweepA - dirS * 0.55, sweepA)
        ctx.stroke()
        ctx.strokeStyle = 'rgba(255,255,255,' + (k * 0.45).toFixed(3) + ')'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(slx, sly - 6, f.range * 0.94, sweepA - dirS * 0.4, sweepA)
        ctx.stroke()
        // 近战刃口星屑：两名近战每挥都有碎光沿刃口洒落（精装修，
        // 旧版只有星澜第三击有星屑，普通挥砍是光秃秃一条弧）
        for (var sli = 0; sli < 3; sli++) {
          var sla = sweepA - dirS * (0.08 + sli * 0.2)
          sparkle(ctx, slx + Math.cos(sla) * f.range * 0.94, sly - 6 + Math.sin(sla) * f.range * 0.94,
            (3.6 - sli * 0.8) * k + 0.8, colS, k * 0.85)
        }
        if (f.melee === 'smite') {
          // 晴音盾击天蓝外缘：金色太阳纹章外圈一线天蓝，与天蓝裙呼应
          ctx.strokeStyle = 'rgba(96,165,250,' + (k * 0.5).toFixed(3) + ')'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(slx, sly - 6, f.range * 1.0, sweepA - dirS * 0.5, sweepA)
          ctx.stroke()
        } else if (f.third) {
          // 星澜第三击星屑：淡金内弧 + 沿刃口三颗小四角星，克制不抢本体
          ctx.strokeStyle = 'rgba(255,224,150,' + (k * 0.55).toFixed(3) + ')'
          ctx.lineWidth = 2.4
          ctx.beginPath()
          ctx.arc(slx, sly - 6, f.range * 0.8, sweepA - dirS * 0.6, sweepA)
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,236,180,' + (k * 0.9).toFixed(3) + ')'
          for (var si = 0; si < 3; si++) {
            var sa = sweepA - dirS * (0.12 + si * 0.22)
            var sx2 = slx + Math.cos(sa) * f.range * 0.94
            var sy2 = sly - 6 + Math.sin(sa) * f.range * 0.94
            var sr2 = 4.5 - si * 0.9
            ctx.beginPath()
            ctx.moveTo(sx2, sy2 - sr2); ctx.lineTo(sx2 + sr2 * 0.28, sy2 - sr2 * 0.28)
            ctx.lineTo(sx2 + sr2, sy2); ctx.lineTo(sx2 + sr2 * 0.28, sy2 + sr2 * 0.28)
            ctx.lineTo(sx2, sy2 + sr2); ctx.lineTo(sx2 - sr2 * 0.28, sy2 + sr2 * 0.28)
            ctx.lineTo(sx2 - sr2, sy2); ctx.lineTo(sx2 - sr2 * 0.28, sy2 - sr2 * 0.28)
            ctx.closePath(); ctx.fill()
          }
        }
        ctx.restore()
      } else if (f.kind === 'shock') {
        // 圣光盾击震荡环：贴地扩散，中心按 0.8 跟随角色（与挥砍
        // 弧光一致）——旧版钉在出手原地，边走边盾击时金环留在
        // 身后、脚下反而没环，像环从地面自己冒出来。纯视觉环，
        // 判定在出手瞬间已结算，跟随不改数值
        var sr = f.maxR * (1 - k)
        var shx = f.x + (s.player.x - f.x) * 0.8
        var shy = f.y + (s.player.y - f.y) * 0.8
        ctx.save()
        ctx.strokeStyle = 'rgba(255,214,140,' + (k * 0.34).toFixed(3) + ')'
        ctx.lineWidth = 3.5 * k + 1
        ctx.beginPath()
        ctx.ellipse(shx, shy + 16, sr, sr * 0.36, 0, 0, Math.PI * 2)
        ctx.stroke()
        // 盾击震荡双环+太阳刻度：金环带刻度缓转（精装修）
        if (sr > 20) {
          ctx.strokeStyle = 'rgba(96,165,250,' + (k * 0.3).toFixed(3) + ')'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.ellipse(shx, shy + 16, sr * 0.78, sr * 0.28, 0, 0, Math.PI * 2)
          ctx.stroke()
          tickRing(ctx, shx, shy + 16, sr, '255,214,140', k * 0.5, 12, time * 2.2, 0.36)
        }
        ctx.restore()
      } else if (f.kind === 'bosszone') {
        // Boss 落点预警圈：红圈刻度+收缩内环读秒，触发瞬间爆开环；
        // 预警期中心只有淡红晕，站位是否安全一眼可判
        if (!f.done) {
          var zp = 1 - Math.max(0, f.delay) / Math.max(0.01, f.max - 0.4)
          ctx.fillStyle = 'rgba(255,60,80,' + (0.05 + zp * 0.10).toFixed(3) + ')'
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill()
          ctx.strokeStyle = 'rgba(255,85,110,' + (0.55 + zp * 0.4).toFixed(3) + ')'
          ctx.lineWidth = 2.4
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.stroke()
          tickRing(ctx, f.x, f.y, f.r, '255,85,110', 0.5 + zp * 0.4, 12, time * 2.4, 1)
          ctx.strokeStyle = 'rgba(255,210,120,' + (0.35 + zp * 0.5).toFixed(3) + ')'
          ctx.lineWidth = 2
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1 - zp * 0.85), 0, Math.PI * 2); ctx.stroke()
          sparkle(ctx, f.x, f.y, 4 + zp * 4, '255,120,140', 0.5 + zp * 0.5)
        } else {
          ctx.strokeStyle = 'rgba(255,120,100,' + (k * 0.9).toFixed(3) + ')'
          ctx.lineWidth = 5 * k + 1
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (1.08 - k * 0.25), 0, Math.PI * 2); ctx.stroke()
          tickRing(ctx, f.x, f.y, f.r, '255,170,120', k * 0.6, 12, time * 3, 1)
        }
      } else if (f.kind === 'bolt') {
        // 卡俄斯（黑白红）专属：绯红雷光 + 命运红线从法杖连到落点，
        // 与红瞳/红水晶杖/脚下红环同色；其她职业拿雷击仍是蓝白闪电
        var chaosBolt = s.job === 'mage'
        if (chaosBolt && f.fromX !== undefined) {
          var thx = (f.fromX + f.x) / 2, thy = (f.fromY + f.y) / 2 + 26 // 红线微微下垂，不绷成激光
          ctx.strokeStyle = 'rgba(225,29,72,' + (k * 0.55).toFixed(3) + ')'
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.moveTo(f.fromX, f.fromY)
          ctx.quadraticCurveTo(thx, thy, f.x, f.y - 8)
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,90,120,' + (k * 0.8).toFixed(3) + ')'
          ctx.beginPath(); ctx.arc(f.x, f.y - 8, 2.2, 0, Math.PI * 2); ctx.fill()
        }
        ctx.strokeStyle = chaosBolt ? 'rgba(255,120,145,' + k + ')' : 'rgba(180,220,255,' + k + ')'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(f.x, f.y - 260)
        ctx.lineTo(f.x + 6, f.y - 120)
        ctx.lineTo(f.x - 6, f.y - 60)
        ctx.lineTo(f.x, f.y)
        ctx.stroke()
        // 雷击分叉电弧：主干两侧各一支小叉（精装修，不再单线劈下）
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(f.x + 4, f.y - 150); ctx.lineTo(f.x + 22, f.y - 118); ctx.lineTo(f.x + 15, f.y - 92)
        ctx.moveTo(f.x - 4, f.y - 96); ctx.lineTo(f.x - 20, f.y - 70); ctx.lineTo(f.x - 13, f.y - 48)
        ctx.stroke()
        // 白芯细线：雷光中心发白、边缘带色，克制不过曝
        ctx.strokeStyle = 'rgba(255,255,255,' + (k * 0.65).toFixed(3) + ')'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(f.x, f.y - 260)
        ctx.lineTo(f.x + 6, f.y - 120)
        ctx.lineTo(f.x - 6, f.y - 60)
        ctx.lineTo(f.x, f.y)
        ctx.stroke()
        // 落点贴地椭圆环+小芯，中心透空：旧版实心圆填充盖住
        // 被劈怪物本体，雷光再细也像一团光饼糊在脚下
        var boltRgb = chaosBolt ? '225,29,72' : '160,210,255'
        var boltR = f.r * (1.1 - k * 0.3)
        ctx.strokeStyle = 'rgba(' + boltRgb + ',' + (k * 0.7).toFixed(3) + ')'
        ctx.lineWidth = 2.4 * k + 0.8
        ctx.beginPath()
        ctx.ellipse(f.x, f.y, boltR, boltR * 0.38, 0, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,' + (k * 0.55).toFixed(3) + ')'
        ctx.beginPath()
        ctx.arc(f.x, f.y - 4, Math.max(1.6, boltR * 0.07), 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // 玩家
    this.drawPlayer(ctx, s, time)

    // 飘字：深色描边保证压在亮色角色/敌人身上也看得清；暴击字号更大，
    // 出现瞬间小幅弹出（0.09s），之后上飘淡出。飘字上限 56，逐条设字体可接受
    var ts = s.texts
    if (ts.length) {
      ctx.textAlign = 'center'
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(10,12,24,0.85)'
      for (var ti = 0; ti < ts.length; ti++) {
        var t = ts[ti]
        var age = t.max - t.life
        var pop = age < 0.09 ? 0.65 + 0.35 * (age / 0.09) : 1
        var fs = Math.max(9, Math.round((t.size || 13) * pop))
        ctx.font = 'bold ' + fs + 'px system-ui, sans-serif'
        ctx.lineWidth = Math.max(2.5, fs * 0.22)
        ctx.globalAlpha = Math.min(1, t.life / (t.max * 0.45))
        ctx.strokeText(String(t.value), t.x, t.y)
        ctx.fillStyle = t.color
        ctx.fillText(String(t.value), t.x, t.y)
      }
      ctx.globalAlpha = 1
    }

    ctx.restore()

    // BOSS 血条
    if (s.bossRef && s.bossRef.hp > 0) {
      var bo = s.bossRef
      var bw = Math.min(w - 48, 320)
      var bx0 = (w - bw) / 2
      var by0 = 74
      ctx.fillStyle = 'rgba(0,0,0,0.5)'
      ctx.fillRect(bx0, by0, bw, 8)
      ctx.fillStyle = '#ff5577'
      ctx.fillRect(bx0, by0, bw * Math.max(0, bo.hp / bo.maxHp), 8)
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'
      ctx.lineWidth = 1
      ctx.strokeRect(bx0 + 0.5, by0 + 0.5, bw - 1, 7)
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.font = 'bold 11px system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(bo.bossName || 'BOSS', w / 2, by0 - 5)
    }

    // 波次横幅 / 波间休息倒计时
    if (s.waveBanner > 0 && s.wave > 0) {
      var ba = Math.min(1, s.waveBanner / 0.4)
      var bossWave = s.wave % 5 === 0
      ctx.globalAlpha = ba
      ctx.textAlign = 'center'
      ctx.font = 'bold 26px system-ui, sans-serif'
      ctx.fillStyle = bossWave ? '#ff5577' : '#ffce5c'
      ctx.strokeStyle = 'rgba(0,0,0,0.75)'
      ctx.lineWidth = 5
      var Sim = root.MowSim
      var mlv = (Sim && Sim.lvFor ? Sim.lvFor(s, s.wave) : (Sim && Sim.monsterLv ? Sim.monsterLv(s.wave) : 1 + 2 * (s.wave - 1)))
      var bt = bossWave ? '⚠ 第 ' + s.wave + ' 波 · BOSS 来袭 · Lv.' + mlv : '第 ' + s.wave + ' 波 · 怪物 Lv.' + mlv
      ctx.strokeText(bt, w / 2, h * 0.2)
      ctx.fillText(bt, w / 2, h * 0.2)
      ctx.globalAlpha = 1
    }
    if (!s.waveActive && s.wave > 0 && s.restLeft > 0 && s.restLeft < 9.9) {
      ctx.textAlign = 'center'
      ctx.font = 'bold 15px system-ui, sans-serif'
      ctx.fillStyle = 'rgba(255,255,255,0.85)'
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'
      ctx.lineWidth = 4
      var rt = '第 ' + s.wave + ' 波完成 · 下一波 ' + Math.ceil(s.restLeft) + 's'
      ctx.strokeText(rt, w / 2, h * 0.2)
      ctx.fillText(rt, w / 2, h * 0.2)
    }

    // 暗角（渐变预计算，见 resize）
    if (this._vg) {
      ctx.fillStyle = this._vg
      ctx.fillRect(0, 0, w, h)
    }
  }

  /* 敌人/Boss 手绘建模 v3（明亮配色，透明底 PNG 内嵌 data URI）；未加载完时用下方 Canvas 版兜底 */
  var ENEMY_SPRITES = {}
  ;['slime', 'runner', 'brute', 'elite', 'scorpion', 'bat', 'healer', 'bomber',
    'boss-king', 'boss-mage', 'boss-cannon', 'boss-wraith',
    'boss-titan', 'boss-plague', 'boss-brood', 'boss-storm'].forEach(function (id) {
    var img = new Image()
    img.src = (root.MOW_ENEMIES && root.MOW_ENEMIES[id]) || ''
    ENEMY_SPRITES[id] = img
  })

  // 敌人状态色（受击闪白/灼华/霜缚/自爆红胀）预烘焙缓存：
  // 旧版每只敌人每帧套 ctx.filter，怪多且大面积灼烧/霜缚时安卓 WebView
  // 逐只做滤镜合成，帧率掉下来角色移动就跟着一顿一顿。
  // 改为每种敌人每种状态只烘焙一次贴图，之后直接 drawImage，画面效果不变。
  var ENEMY_TINTS = {
    flash:  { filter: 'brightness(1.65) saturate(0.45)', overlay: 'rgba(255,255,255,0.55)' },
    burn:   { filter: 'brightness(1.15) saturate(1.35) hue-rotate(-10deg)', overlay: 'rgba(255,120,40,0.22)' },
    frost:  { filter: 'brightness(1.12) saturate(0.7) hue-rotate(12deg)', overlay: 'rgba(140,210,255,0.28)' },
    bomber: { filter: 'brightness(1.25) saturate(1.5)', overlay: 'rgba(255,60,60,0.25)' },
  }
  var ENEMY_TINT_CACHE = {}
  function enemyTintSprite(id, img, kind) {
    var key = id + ':' + kind
    if (ENEMY_TINT_CACHE[key]) return ENEMY_TINT_CACHE[key]
    var c = document.createElement('canvas')
    c.width = img.naturalWidth; c.height = img.naturalHeight
    var g = c.getContext('2d')
    var t = ENEMY_TINTS[kind]
    try { g.filter = t.filter } catch (err) {}
    g.drawImage(img, 0, 0)
    if (!g.filter || g.filter === 'none') { // 不支持 ctx.filter 的环境：同色叠加近似
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = t.overlay
      g.fillRect(0, 0, c.width, c.height)
    }
    ENEMY_TINT_CACHE[key] = c
    return c
  }

  function drawPaintedEnemy(ctx, s, e, time) {
    var id = e.type === 'boss' ? 'boss-' + (e.kind || 'king') : e.type
    var img = ENEMY_SPRITES[id]
    if (!img || !img.complete || !img.naturalWidth) return false
    var r = e.r
    var boss = e.type === 'boss'
    // 尺寸：按碰撞半径放大，Boss 更具压迫感；宽高比保持原图
    var H = r * (boss ? 3.1 : e.type === 'elite' || e.type === 'healer' ? 2.9 : 2.7)
    // 素材四周带 10% 透明安全边距：绘制尺寸放大 1.2 倍保持本体大小不变，边缘不再贴边像被裁剪
    var DH = H * 1.2
    var W = DH * img.naturalWidth / img.naturalHeight
    // 动态：呼吸浮动 + 朝玩家方向微倾；特殊状态各有演出
    var bob = Math.sin(time * (e.type === 'bat' ? 9 : 5) + e.wob) * r * (e.type === 'bat' || e.type === 'elite' ? 0.14 : 0.06)
    var squash = 1 + Math.sin(time * 6 + e.wob) * (e.type === 'slime' ? 0.07 : 0.02)
    // 受击压扁+沿击退方向微倾：命中瞬间身体有反应，不再只是闪白（Boss 幅度减半保压迫感）
    var hitK = e.flash > 0 ? Math.min(1, e.flash / 0.12) : 0
    if (hitK > 0) squash *= 1 - (boss ? 0.05 : 0.11) * hitK
    if (e.type === 'bomber' && e.atkCd <= 0) squash *= 1 + 0.09 * Math.sin(time * 16 + e.wob) // 自爆前红胀脉动
    var face = s.player.x >= e.x ? 1 : -1
    ctx.save()
    if (e.type === 'wraith' || (boss && e.kind === 'wraith')) ctx.globalAlpha = e.tele > 0 ? 0.3 : 0.95
    if (e.healFlash > 0) { // 女巫医治疗光环
      ctx.strokeStyle = 'rgba(120,255,150,' + (0.5 + 0.4 * Math.sin(time * 16)) + ')'
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2); ctx.stroke()
    }
    ctx.translate(0, r * 0.92 + bob + H * 0.1) // 补偿底部安全边距，脚底仍贴阴影
    if (hitK > 0 && e.kx) ctx.rotate(Math.max(-0.14, Math.min(0.14, e.kx * 0.00045)) * hitK)
    ctx.scale(face / squash, squash)
    // 状态色走预烘焙贴图（见 ENEMY_TINTS），不再逐只逐帧套 ctx.filter
    var tintKind = e.flash > 0 ? 'flash' : e.burnT > 0 ? 'burn' : e.frostT > 0 ? 'frost'
      : (e.type === 'bomber' && e.atkCd <= 0) ? 'bomber' : null
    var drawImg = tintKind ? enemyTintSprite(id, img, tintKind) : img
    // 不用 shadowBlur：会糊边发灰；地面投影椭圆已足够分离背景
    ctx.drawImage(drawImg, -W / 2, -DH, W, DH)
    ctx.restore()
    // Boss 名牌（与旧版一致的位置与配色）
    if (e.bossName) {
      ctx.font = '700 ' + Math.max(10, Math.round(r * 0.3)) + 'px sans-serif'
      ctx.textAlign = 'center'
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'
      ctx.fillStyle = e.color || '#ff4d6d'
      var nm = e.bossName + (e.waveTag || '') + ' Lv.' + (e.lv || 1)
      ctx.strokeText(nm, 0, -r * 1.55 - 14)
      ctx.fillText(nm, 0, -r * 1.55 - 14)
    }
    return true
  }

  Renderer.prototype.drawEnemy = function (ctx, s, e, time) {
    var r = e.r
    var lod = this._lod || 0
    var wob = Math.sin(time * 6 + e.wob) * (e.type === 'slime' ? 0.9 : 0.5)
    var body = e.flash > 0 ? '#ffffff' : e.color
    var dark = e.flash > 0 ? '#dddddd' : e.dark
    ctx.save()
    ctx.translate(e.x, e.y)
    // 阴影
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.beginPath()
    ctx.ellipse(0, r * 0.75, r * 0.85, r * 0.35, 0, 0, Math.PI * 2)
    ctx.fill()

    // 蓄力提示（runner 蓄力 / BOSS 冲撞前摇）：红色脉动警示圈
    if (e.wind > 0 || e.windD > 0) {
      var wr = e.windD > 0 ? r * (0.9 + 0.8 * (e.windD / 0.8)) : r * 1.3
      ctx.strokeStyle = 'rgba(255,80,90,' + (0.4 + 0.35 * Math.sin(time * 18)) + ')'
      ctx.lineWidth = e.windD > 0 ? 3 : 2
      ctx.beginPath()
      ctx.arc(0, 0, wr, 0, Math.PI * 2)
      ctx.stroke()
    }
    // 冲刺拖尾（runner 冲锋 / BOSS 冲撞）
    if ((e.charge > 0 || e.dash > 0) && (e.cdx || e.cdy)) {
      var tx = -e.cdx, ty = -e.cdy
      ctx.strokeStyle = 'rgba(255,205,130,0.7)'
      ctx.lineWidth = 2
      for (var si = 1; si <= 3; si++) {
        ctx.beginPath()
        ctx.moveTo(tx * r * (0.7 + si * 0.45), ty * r * (0.7 + si * 0.45))
        ctx.lineTo(tx * r * (1.5 + si * 0.45), ty * r * (1.5 + si * 0.45))
        ctx.stroke()
      }
    }

    // 霜缚：脚下冰蓝光圈 + 环绕雪屑（与圣骑士天蓝/剑士宝蓝呼应，不遮挡本体）
    if (e.frostT > 0) {
      var fa = Math.min(1, e.frostT / 0.6)
      ctx.strokeStyle = 'rgba(150,220,255,' + (0.75 * fa) + ')'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(0, r * 0.78, r * 1.05, r * 0.42, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = 'rgba(220,245,255,' + (0.9 * fa) + ')'
      for (var fi = 0; fi < 3; fi++) {
        var fang = time * 2.4 + e.wob + fi * (Math.PI * 2 / 3)
        var fx = Math.cos(fang) * r * 1.05, fy = Math.sin(fang) * r * 0.42 + r * 0.78
        ctx.beginPath(); ctx.arc(fx, fy, 1.8, 0, Math.PI * 2); ctx.fill()
      }
    }
    // 灼华：脚下暖橙火圈 + 上升火星（与弓箭手蜂蜜金/忍者樱粉暖色呼应，不遮挡本体）
    if (e.burnT > 0) {
      var ba = Math.min(1, e.burnT / 0.6)
      ctx.strokeStyle = 'rgba(255,140,50,' + (0.8 * ba) + ')'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(0, r * 0.78, r * 1.05, r * 0.42, 0, 0, Math.PI * 2)
      ctx.stroke()
      for (var bi = 0; bi < 4; bi++) {
        var bph = (time * 1.4 + e.wob * 0.3 + bi * 0.25) % 1
        var bx = Math.sin(e.wob + bi * 1.7) * r * 0.7
        var by = r * 0.6 - bph * r * 1.9
        ctx.fillStyle = 'rgba(255,' + Math.round(170 - bph * 70) + ',60,' + (0.9 * (1 - bph) * ba) + ')'
        ctx.beginPath(); ctx.arc(bx, by, 3.2 - bph * 1.6, 0, Math.PI * 2); ctx.fill()
      }
    }
    var painted = drawPaintedEnemy(ctx, s, e, time)
    if (!painted) {
    if (e.type === 'runner') {
      // 六足快走虫：椭圆身体 + 细腿 + 触角（敌人多了 LOD 降级）
      ctx.strokeStyle = dark
      ctx.lineWidth = Math.max(1.4, r * 0.16)
      ctx.lineCap = 'round'
      var legPairs = lod >= 2 ? 0 : lod >= 1 ? 2 : 3
      for (var li = 0; li < legPairs; li++) {
        var ly = (li - (legPairs - 1) / 2) * r * 0.36
        var ls = Math.sin(time * 16 + e.wob + li * 2.1) * r * 0.34
        ctx.beginPath()
        ctx.moveTo(-r * 0.5, ly)
        ctx.lineTo(-r * 1.25, ly + ls)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(r * 0.5, ly)
        ctx.lineTo(r * 1.25, ly - ls)
        ctx.stroke()
      }
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.ellipse(0, wob * 0.4, r * 0.95, r * 0.62, 0, 0, Math.PI * 2)
      ctx.fill()
      if (lod === 0) {
        // 触角
        ctx.strokeStyle = dark
        ctx.lineWidth = Math.max(1, r * 0.1)
        ctx.beginPath()
        ctx.moveTo(-r * 0.3, -r * 0.4)
        ctx.lineTo(-r * 0.55, -r * 1.05 + wob * 0.6)
        ctx.moveTo(r * 0.3, -r * 0.4)
        ctx.lineTo(r * 0.55, -r * 1.05 - wob * 0.6)
        ctx.stroke()
      }
    } else if (e.type === 'brute') {
      // 重甲兽：厚身躯 + 两块装甲板 + 獠牙
      ctx.fillStyle = dark
      ctx.beginPath()
      ctx.ellipse(0, wob * 0.3, r * 1.08, r * 0.86, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.ellipse(0, wob * 0.3 - r * 0.08, r * 0.92, r * 0.62, 0, 0, Math.PI * 2)
      ctx.fill()
      if (lod === 0) {
        // 装甲板
        ctx.fillStyle = 'rgba(255,255,255,0.28)'
        ctx.beginPath()
        ctx.ellipse(-r * 0.3, -r * 0.22, r * 0.34, r * 0.2, -0.5, 0, Math.PI * 2)
        ctx.ellipse(r * 0.34, -r * 0.16, r * 0.3, r * 0.18, 0.5, 0, Math.PI * 2)
        ctx.fill()
        // 獠牙
        ctx.fillStyle = '#f4ead0'
        ctx.beginPath()
        ctx.moveTo(-r * 0.42, r * 0.28)
        ctx.lineTo(-r * 0.24, r * 0.28)
        ctx.lineTo(-r * 0.34, r * 0.62)
        ctx.closePath()
        ctx.moveTo(r * 0.42, r * 0.28)
        ctx.lineTo(r * 0.24, r * 0.28)
        ctx.lineTo(r * 0.34, r * 0.62)
        ctx.closePath()
        ctx.fill()
      }
    } else if (e.type === 'elite') {
      // 幻晶精英：悬浮菱形水晶 + 绕轨碎片
      var sp = time * 1.6 + e.wob
      var shards = lod >= 2 ? 0 : lod >= 1 ? 2 : 3
      for (var si = 0; si < shards; si++) {
        var sa = sp + (si * Math.PI * 2) / shards
        var sx = Math.cos(sa) * (r + 7)
        var sy = Math.sin(sa) * (r + 7) * 0.62
        ctx.fillStyle = 'rgba(200,140,255,0.85)'
        ctx.save()
        ctx.translate(sx, sy)
        ctx.rotate(sp * 2)
        ctx.beginPath()
        ctx.moveTo(0, -4.5)
        ctx.lineTo(3.2, 0)
        ctx.lineTo(0, 4.5)
        ctx.lineTo(-3.2, 0)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
      var float = Math.sin(time * 2.4 + e.wob) * r * 0.16
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.moveTo(0, -r * 1.05 + float)
      ctx.lineTo(r * 0.72, float)
      ctx.lineTo(0, r * 1.05 + float)
      ctx.lineTo(-r * 0.72, float)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = 'rgba(255,255,255,0.45)'
      ctx.beginPath()
      ctx.moveTo(0, -r * 1.05 + float)
      ctx.lineTo(r * 0.3, -r * 0.1 + float)
      ctx.lineTo(-r * 0.3, -r * 0.1 + float)
      ctx.closePath()
      ctx.fill()
    } else if (e.type === 'scorpion') {
      // 毒尾蝎：圆身 + 翘起的蝎尾毒针 + 两只钳
      ctx.strokeStyle = dark
      ctx.lineWidth = Math.max(1.6, r * 0.16)
      ctx.lineCap = 'round'
      // 尾巴（三段折线，尾尖毒针）
      ctx.beginPath()
      ctx.moveTo(r * 0.2, -r * 0.3)
      ctx.lineTo(r * 0.55, -r * 0.75)
      ctx.lineTo(-r * 0.2, -r * 1.05)
      ctx.lineTo(-r * 0.42, -r * 0.78)
      ctx.stroke()
      ctx.fillStyle = '#7ce88d'
      ctx.beginPath()
      ctx.arc(-r * 0.46, -r * 0.72, r * 0.13, 0, Math.PI * 2)
      ctx.fill()
      // 钳
      var cl = Math.sin(time * 6 + e.wob) * r * 0.1
      ctx.lineWidth = Math.max(1.4, r * 0.13)
      ctx.beginPath()
      ctx.moveTo(-r * 0.75, r * 0.05); ctx.lineTo(-r * 1.2, -r * 0.1 - cl); ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-r * 0.75, r * 0.25); ctx.lineTo(-r * 1.18, r * 0.32 + cl); ctx.stroke()
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.ellipse(0, wob * 0.3, r * 0.86, r * 0.66, 0, 0, Math.PI * 2)
      ctx.fill()
      if (lod === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.28)'
        ctx.beginPath()
        ctx.ellipse(-r * 0.18, -r * 0.2, r * 0.36, r * 0.18, -0.4, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (e.type === 'bat') {
      // 血翼蝠：拍动双翼，俯冲时翼张得更开
      var flap = e.charge > 0 ? 1 : 0.7 + 0.3 * Math.sin(time * 10 + e.wob)
      ctx.fillStyle = dark
      for (var wi = -1; wi <= 1; wi += 2) {
        ctx.save()
        ctx.scale(wi, 1)
        ctx.beginPath()
        ctx.moveTo(r * 0.1, -r * 0.1)
        ctx.quadraticCurveTo(r * (0.9 + 0.4 * flap), -r * (0.5 + 0.5 * flap), r * 1.35, r * 0.05)
        ctx.quadraticCurveTo(r * 0.95, r * 0.25, r * 0.2, r * 0.3)
        ctx.closePath(); ctx.fill()
        ctx.restore()
      }
      ctx.fillStyle = body
      ctx.beginPath()
      ctx.ellipse(0, wob * 0.5, r * 0.6, r * 0.62, 0, 0, Math.PI * 2)
      ctx.fill()
      // 耳朵
      ctx.fillStyle = dark
      ctx.beginPath()
      ctx.moveTo(-r * 0.28, -r * 0.5); ctx.lineTo(-r * 0.42, -r * 0.85); ctx.lineTo(-r * 0.08, -r * 0.55)
      ctx.closePath(); ctx.fill()
      ctx.beginPath()
      ctx.moveTo(r * 0.28, -r * 0.5); ctx.lineTo(r * 0.42, -r * 0.85); ctx.lineTo(r * 0.08, -r * 0.55)
      ctx.closePath(); ctx.fill()
    } else if (e.type === 'healer') {
      // 女巫医：漂浮长袍 + 治疗光环 + 法杖
      var hfloat = Math.sin(time * 2.6 + e.wob) * r * 0.2
      // 治疗光环（施法时更亮）
      if (e.healFlash > 0) {
        ctx.strokeStyle = 'rgba(120,255,150,' + (0.5 + 0.4 * Math.sin(time * 16)) + ')'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(0, hfloat, r * 1.5, 0, Math.PI * 2)
        ctx.stroke()
      }
      // 长袍
      ctx.fillStyle = '#2c1a3e'
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.5 + hfloat)
      ctx.lineTo(r * 0.8, r * 0.8)
      ctx.lineTo(-r * 0.8, r * 0.8)
      ctx.closePath(); ctx.fill()
      ctx.strokeStyle = '#8affb0'
      ctx.lineWidth = r * 0.07
      ctx.beginPath()
      ctx.moveTo(-r * 0.68, r * 0.6); ctx.lineTo(0, -r * 0.4 + hfloat); ctx.lineTo(r * 0.68, r * 0.6)
      ctx.stroke()
      // 兜帽
      ctx.fillStyle = '#1d1040'
      ctx.beginPath()
      ctx.moveTo(-r * 0.44, -r * 0.28 + hfloat)
      ctx.lineTo(r * 0.44, -r * 0.28 + hfloat)
      ctx.lineTo(r * 0.14, -r * 1.0 + hfloat)
      ctx.closePath(); ctx.fill()
      // 法杖：顶端水晶
      ctx.strokeStyle = '#6b4b2f'
      ctx.lineWidth = Math.max(1.5, r * 0.1)
      ctx.beginPath()
      ctx.moveTo(r * 0.75, r * 0.5); ctx.lineTo(r * 1.0, -r * 0.45 + hfloat)
      ctx.stroke()
      ctx.fillStyle = '#7cf59e'
      ctx.beginPath()
      ctx.arc(r * 1.02, -r * 0.55 + hfloat, r * 0.16, 0, Math.PI * 2)
      ctx.fill()
    } else if (e.type === 'bomber') {
      // 爆裂者：圆滚滚的身体 + 头顶引信，快自爆时全身红胀闪烁
      var hot = s.enemies.length > 0 && e.atkCd <= 0
      var pulse = 1 + 0.08 * Math.sin(time * 14 + e.wob)
      ctx.fillStyle = e.flash > 0 ? '#fff' : (hot ? '#ff7a40' : '#c96a2e')
      ctx.beginPath()
      ctx.arc(0, wob * 0.3, r * 0.9 * pulse, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.beginPath()
      ctx.arc(0, r * 0.3 + wob * 0.3, r * 0.5, 0, Math.PI * 2)
      ctx.fill()
      // 引信 + 火星
      ctx.strokeStyle = '#5a3a20'
      ctx.lineWidth = Math.max(1.4, r * 0.1)
      ctx.beginPath()
      ctx.moveTo(0, -r * 0.85); ctx.lineTo(r * 0.12, -r * 1.25); ctx.stroke()
      var spark = 0.5 + 0.5 * Math.sin(time * 18 + e.wob)
      ctx.fillStyle = 'rgba(255,220,90,' + (0.6 + 0.4 * spark) + ')'
      ctx.beginPath()
      ctx.arc(r * 0.14, -r * 1.32, r * 0.16 * (0.8 + 0.4 * spark), 0, Math.PI * 2)
      ctx.fill()
      // 警示纹
      if (lod === 0) {
        ctx.strokeStyle = 'rgba(255,230,120,0.9)'
        ctx.lineWidth = Math.max(1.4, r * 0.12)
        ctx.beginPath()
        ctx.moveTo(-r * 0.5, -r * 0.05); ctx.lineTo(r * 0.5, r * 0.05)
        ctx.stroke()
      }
    } else if (e.type === 'boss') {
      // BOSS：八种外观（king / mage / cannon / wraith / titan / plague / brood / storm）（king 战士 / mage 法师 / cannon 重炮 / wraith 影杀）
      var kind = e.kind || 'king'
      var kcol = e.color || '#ff4d6d'
      var kdark = kind === 'mage' ? '#3d1a5e' : kind === 'cannon' ? '#7a3a10' : kind === 'wraith' ? '#0d4a44'
        : kind === 'titan' ? '#38404c' : kind === 'plague' ? '#24301a' : kind === 'brood' ? '#3a1728' : kind === 'storm' ? '#123b4c' : '#2a0f1c'
      var bw = Math.sin(time * 2.2 + e.wob) * r * 0.06
      var ang = Math.atan2(s.player.y - e.y, s.player.x - e.x) || 0

      if (kind === 'king') {
        // 巨战王：镰刀双臂 + 尖刺王冠 + 巨大暗影
        ctx.strokeStyle = kdark
        ctx.lineWidth = r * 0.16
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(-r * 0.7, -r * 0.1 + bw)
        ctx.quadraticCurveTo(-r * 1.5, -r * 0.7 + bw, -r * 1.2, -r * 1.3 + bw)
        ctx.stroke()
        ctx.strokeStyle = '#ff5577'
        ctx.lineWidth = r * 0.07
        ctx.beginPath()
        ctx.moveTo(-r * 1.2, -r * 1.25 + bw)
        ctx.quadraticCurveTo(-r * 0.95, -r * 1.05 + bw, -r * 0.62, -r * 0.32 + bw)
        ctx.stroke()
        ctx.strokeStyle = kdark
        ctx.lineWidth = r * 0.16
        ctx.beginPath()
        ctx.moveTo(r * 0.7, -r * 0.1 + bw)
        ctx.quadraticCurveTo(r * 1.5, -r * 0.7 + bw, r * 1.2, -r * 1.3 + bw)
        ctx.stroke()
        ctx.strokeStyle = '#ff5577'
        ctx.lineWidth = r * 0.07
        ctx.beginPath()
        ctx.moveTo(r * 1.2, -r * 1.25 + bw)
        ctx.quadraticCurveTo(r * 0.95, -r * 1.05 + bw, r * 0.62, -r * 0.32 + bw)
        ctx.stroke()
        ctx.fillStyle = kdark
        ctx.beginPath(); ctx.arc(0, bw, r * 0.94, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = body
        ctx.beginPath(); ctx.arc(0, bw, r * 0.72, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = kdark
        for (var ci = 0; ci < 6; ci++) {
          var ca = (ci / 6) * Math.PI * 2 - Math.PI / 2
          ctx.save()
          ctx.translate(Math.cos(ca) * r * 0.82, Math.sin(ca) * r * 0.82 + bw)
          ctx.rotate(ca + Math.PI / 2)
          ctx.beginPath()
          ctx.moveTo(0, 0); ctx.lineTo(r * 0.14, -r * 0.34); ctx.lineTo(-r * 0.14, -r * 0.34)
          ctx.closePath(); ctx.fill()
          ctx.restore()
        }
      } else if (kind === 'mage') {
        // 水晶法师：漂浮长袍 + 尖顶帽 + 三颗轨道水晶
        var bob2 = Math.sin(time * 2.4 + e.wob) * r * 0.12 - r * 0.1
        ctx.fillStyle = kdark
        ctx.beginPath()
        ctx.moveTo(0, -r * 0.44 + bob2)
        ctx.lineTo(r * 0.9, r * 0.85 + bob2)
        ctx.lineTo(-r * 0.9, r * 0.85 + bob2)
        ctx.closePath(); ctx.fill()
        // 长袍亮边
        ctx.strokeStyle = kcol
        ctx.lineWidth = r * 0.08
        ctx.beginPath()
        ctx.moveTo(-r * 0.78, r * 0.62 + bob2)
        ctx.lineTo(0, -r * 0.36 + bob2)
        ctx.lineTo(r * 0.78, r * 0.62 + bob2)
        ctx.stroke()
        // 尖顶帽
        ctx.fillStyle = kdark
        ctx.beginPath()
        ctx.moveTo(-r * 0.5, -r * 0.36 + bob2)
        ctx.lineTo(r * 0.5, -r * 0.36 + bob2)
        ctx.lineTo(r * 0.16, -r * 1.24 + bw * 2)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = kcol
        ctx.beginPath(); ctx.arc(-r * 0.05, -r * 1.06 + bw * 2, r * 0.1, 0, Math.PI * 2); ctx.fill()
        // 轨道水晶 x3
        for (var mi = 0; mi < 3; mi++) {
          var ma = time * 1.6 + mi * (Math.PI * 2 / 3) + e.wob
          var mx = Math.cos(ma) * r * 1.18
          var my = Math.sin(ma) * r * 0.6 - r * 0.05
          ctx.fillStyle = '#e6d3ff'
          ctx.save()
          ctx.translate(mx, my)
          ctx.rotate(ma)
          ctx.beginPath()
          ctx.moveTo(0, -r * 0.16); ctx.lineTo(r * 0.1, 0); ctx.lineTo(0, r * 0.16); ctx.lineTo(-r * 0.1, 0)
          ctx.closePath(); ctx.fill()
          ctx.restore()
        }
      } else if (kind === 'cannon') {
        // 重炮王：圆身 + 朝玩家的粗炮管 + 铆钉
        ctx.fillStyle = kdark
        ctx.beginPath(); ctx.arc(0, bw, r * 0.96, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = body
        ctx.beginPath(); ctx.arc(0, bw, r * 0.76, 0, Math.PI * 2); ctx.fill()
        // 炮管（暗管 + 亮口）
        ctx.save()
        ctx.rotate(ang)
        ctx.fillStyle = kdark
        var bl = r * (1.35 + 0.12 * Math.sin(time * 6 + e.wob))
        ctx.beginPath()
        ctx.moveTo(r * 0.3, -r * 0.26 + bw)
        ctx.lineTo(bl, -r * 0.16 + bw)
        ctx.lineTo(bl, r * 0.16 + bw)
        ctx.lineTo(r * 0.3, r * 0.26 + bw)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = '#ffd166'
        ctx.beginPath(); ctx.arc(bl, bw, r * 0.13, 0, Math.PI * 2); ctx.fill()
        ctx.restore()
        // 铆钉
        ctx.fillStyle = '#ffe1ad'
        for (var ri2 = 0; ri2 < 6; ri2++) {
          var ra2 = (ri2 / 6) * Math.PI * 2 + 0.4
          ctx.beginPath()
          ctx.arc(Math.cos(ra2) * r * 0.56, Math.sin(ra2) * r * 0.56 + bw, r * 0.055, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (kind === 'wraith') {
        // 影杀王：雾状拖尾轮廓，瞬移时更透明
        var fade = e.tele > 0 ? 0.28 : 0.85
        ctx.globalAlpha = fade
        ctx.fillStyle = body
        ctx.beginPath()
        var gsegs = 12
        for (var gi = 0; gi <= gsegs; gi++) {
          var ga = (gi / gsegs) * Math.PI * 2 - Math.PI / 2
          var wob2 = 1 + 0.22 * Math.sin(time * 3.4 + ga * 3 + e.wob)
          var gx = Math.cos(ga) * r * wob2
          var gy = Math.sin(ga) * r * (0.92 + 0.12 * Math.sin(time * 2.6 + ga * 2)) + bw
          if (gi === 0) ctx.moveTo(gx, gy)
          else ctx.lineTo(gx, gy)
        }
        ctx.closePath(); ctx.fill()
        // 底部雾尾
        ctx.fillStyle = kcol
        ctx.beginPath()
        ctx.moveTo(-r * 0.6, r * 0.6 + bw)
        ctx.quadraticCurveTo(-r * 0.2, r * 1.3 + bw + Math.sin(time * 4) * r * 0.1, r * 0.6, r * 0.6 + bw)
        ctx.closePath(); ctx.fill()
        // 兜帽暗影
        ctx.fillStyle = kdark
        ctx.beginPath()
        ctx.arc(0, -r * 0.14 + bw, r * 0.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      } else if (kind === 'titan') {
        // 泰坦巨像：岩石巨躯 + 发光裂缝，每步都让地面颤动
        ctx.fillStyle = kdark
        ctx.beginPath()
        ctx.moveTo(-r * 0.9, r * 0.85 + bw)
        ctx.lineTo(-r * 0.62, -r * 0.7 + bw)
        ctx.lineTo(r * 0.62, -r * 0.7 + bw)
        ctx.lineTo(r * 0.9, r * 0.85 + bw)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = body
        ctx.beginPath()
        ctx.moveTo(-r * 0.66, r * 0.7 + bw)
        ctx.lineTo(-r * 0.44, -r * 0.48 + bw)
        ctx.lineTo(r * 0.44, -r * 0.48 + bw)
        ctx.lineTo(r * 0.66, r * 0.7 + bw)
        ctx.closePath(); ctx.fill()
        // 岩石裂缝（青光）
        ctx.strokeStyle = 'rgba(150,220,255,' + (0.6 + 0.3 * Math.sin(time * 3 + e.wob)) + ')'
        ctx.lineWidth = Math.max(1.5, r * 0.06)
        ctx.beginPath()
        ctx.moveTo(-r * 0.3, -r * 0.3 + bw); ctx.lineTo(-r * 0.1, r * 0.15 + bw); ctx.lineTo(r * 0.12, r * 0.45 + bw)
        ctx.moveTo(r * 0.3, -r * 0.25 + bw); ctx.lineTo(r * 0.16, r * 0.2 + bw)
        ctx.stroke()
        // 双肩巨石
        ctx.fillStyle = kdark
        ctx.beginPath(); ctx.arc(-r * 0.78, -r * 0.1 + bw, r * 0.3, 0, Math.PI * 2); ctx.fill()
        ctx.beginPath(); ctx.arc(r * 0.78, -r * 0.1 + bw, r * 0.3, 0, Math.PI * 2); ctx.fill()
      } else if (kind === 'plague') {
        // 瘟疫使者：破斗篷 + 周身漂浮的毒囊
        var pfl = Math.sin(time * 2.8 + e.wob) * r * 0.1
        ctx.fillStyle = '#24301a'
        ctx.beginPath()
        ctx.moveTo(0, -r * 0.5 + pfl)
        ctx.lineTo(r * 0.95, r * 0.85)
        ctx.lineTo(-r * 0.95, r * 0.85)
        ctx.closePath(); ctx.fill()
        // 斗袍破边（亮绿）
        ctx.strokeStyle = kcol
        ctx.lineWidth = r * 0.07
        ctx.beginPath()
        ctx.moveTo(-r * 0.8, r * 0.62); ctx.lineTo(-r * 0.3, r * 0.78); ctx.lineTo(r * 0.2, r * 0.6); ctx.lineTo(r * 0.78, r * 0.72)
        ctx.stroke()
        // 毒囊（三颗绿色气泡围绕）
        for (var pi = 0; pi < 3; pi++) {
          var pa2 = time * 1.4 + pi * (Math.PI * 2 / 3) + e.wob
          var px = Math.cos(pa2) * r * 1.1
          var py = Math.sin(pa2) * r * 0.55 + pfl
          ctx.globalAlpha = 0.85
          ctx.fillStyle = '#7ce88d'
          ctx.beginPath(); ctx.arc(px, py, r * 0.13, 0, Math.PI * 2); ctx.fill()
          ctx.globalAlpha = 1
        }
        // 尖帽
        ctx.fillStyle = '#1a2410'
        ctx.beginPath()
        ctx.moveTo(-r * 0.46, -r * 0.4 + pfl)
        ctx.lineTo(r * 0.46, -r * 0.4 + pfl)
        ctx.lineTo(r * 0.1, -r * 1.15 + pfl)
        ctx.closePath(); ctx.fill()
      } else if (kind === 'brood') {
        // 育母：臃肿的虫后腹部 + 身侧虫卵
        var bf = Math.sin(time * 2 + e.wob) * r * 0.05
        // 腹部
        ctx.fillStyle = '#4a2036'
        ctx.beginPath()
        ctx.ellipse(0, bw + r * 0.12, r * 0.92, r * 0.78, 0, 0, Math.PI * 2)
        ctx.fill()
        // 体节
        ctx.fillStyle = '#6c2f4e'
        for (var bi3 = -2; bi3 <= 2; bi3++) {
          ctx.beginPath()
          ctx.ellipse(bi3 * r * 0.3, bw + r * 0.1, r * 0.16, r * 0.6, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        // 头冠
        ctx.fillStyle = body
        ctx.beginPath(); ctx.arc(0, -r * 0.55 + bw, r * 0.4, 0, Math.PI * 2); ctx.fill()
        // 虫卵（身边两颗，微微搏动）
        for (var oi2 = -1; oi2 <= 1; oi2 += 2) {
          var es = 1 + 0.08 * Math.sin(time * 5 + e.wob + oi2)
          ctx.fillStyle = 'rgba(255,180,200,0.9)'
          ctx.beginPath()
          ctx.ellipse(oi2 * r * 0.95, r * 0.3 + bw, r * 0.2 * es, r * 0.26 * es, 0, 0, Math.PI * 2)
          ctx.fill()
        }
      } else {
        // 风暴领主：电光大漩涡 + 双臂闪电链
        var sw2 = time * 3 + e.wob
        // 漩涡光环
        for (var ri3 = 0; ri3 < 3; ri3++) {
          var rr3 = r * (0.6 + ri3 * 0.28)
          ctx.strokeStyle = 'rgba(90,220,255,' + (0.35 - ri3 * 0.1) + ')'
          ctx.lineWidth = 2.5
          ctx.beginPath()
          var segs2 = 14
          for (var qi = 0; qi <= segs2; qi++) {
            var qa = (qi / segs2) * Math.PI * 2 + sw2 * (1 - ri3 * 0.35)
            var qx = Math.cos(qa) * rr3
            var qy = Math.sin(qa) * rr3 * 0.62 + bw
            if (qi === 0) ctx.moveTo(qx, qy)
            else ctx.lineTo(qx, qy)
          }
          ctx.stroke()
        }
        // 核心
        ctx.fillStyle = kdark
        ctx.beginPath(); ctx.arc(0, bw, r * 0.66, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = body
        ctx.beginPath(); ctx.arc(0, bw, r * 0.44, 0, Math.PI * 2); ctx.fill()
        // 双臂闪电链
        for (var li2 = -1; li2 <= 1; li2 += 2) {
          ctx.strokeStyle = 'rgba(150,240,255,' + (0.7 + 0.3 * Math.sin(time * 12 + li2)) + ')'
          ctx.lineWidth = Math.max(1.6, r * 0.1)
          ctx.beginPath()
          ctx.moveTo(li2 * r * 0.5, bw)
          var zap = Math.sin(time * 20 + li2) * r * 0.18
          ctx.lineTo(li2 * r * 0.95 + zap, -r * 0.4 + bw)
          ctx.lineTo(li2 * r * 1.3 - zap * 0.5, r * 0.1 + bw)
          ctx.stroke()
        }
      }

      // 发光双眼（BOSS 共通）
      var eg2 = 0.65 + 0.35 * Math.sin(time * 5)
      var coolEye = kind === 'wraith' || kind === 'titan' || kind === 'storm'
      ctx.fillStyle = coolEye
        ? 'rgba(120,255,236,' + (eg2 * (e.tele > 0 ? 0.4 : 1)) + ')'
        : kind === 'plague'
        ? 'rgba(160,255,140,' + eg2 + ')'
        : 'rgba(255,90,130,' + eg2 + ')'
      ctx.beginPath()
      ctx.arc(-r * 0.26, -r * 0.1 + bw, r * 0.13, 0, Math.PI * 2)
      ctx.arc(r * 0.26, -r * 0.1 + bw, r * 0.13, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(-r * 0.26, -r * 0.1 + bw, r * 0.05, 0, Math.PI * 2)
      ctx.arc(r * 0.26, -r * 0.1 + bw, r * 0.05, 0, Math.PI * 2)
      ctx.fill()
      // BOSS 名牌
      if (e.bossName) {
        ctx.font = '700 ' + Math.max(10, Math.round(r * 0.3)) + 'px sans-serif'
        ctx.textAlign = 'center'
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(0,0,0,0.7)'
        ctx.fillStyle = kcol
        var nm = e.bossName + (e.waveTag || '') + ' Lv.' + (e.lv || 1)
        ctx.strokeText(nm, 0, -r - 16)
        ctx.fillText(nm, 0, -r - 16)
      }
    } else {
      // 史莱姆： wobbling 果冻 body（多段弧拼出软体轮廓；LOD 时退化为椭圆）
      var jelly = time * 5 + e.wob
      ctx.fillStyle = body
      if (lod >= 1) {
        ctx.beginPath()
        ctx.ellipse(0, wob * 0.5, r, r * 0.86, 0, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.beginPath()
        var segs = 10
        for (var si2 = 0; si2 <= segs; si2++) {
          var aa = (si2 / segs) * Math.PI * 2 - Math.PI / 2
          var bulge = 1 + 0.1 * Math.sin(jelly + si2 * 1.7)
          var rx = Math.cos(aa) * r * bulge
          var ry = Math.sin(aa) * r * (0.86 + 0.1 * Math.cos(jelly * 1.3 + si2)) + wob * 0.5
          if (si2 === 0) ctx.moveTo(rx, ry)
          else ctx.lineTo(rx, ry)
        }
        ctx.closePath()
        ctx.fill()
      }
      // 底部暗色
      ctx.fillStyle = 'rgba(0,0,0,0.16)'
      ctx.beginPath()
      ctx.ellipse(0, r * 0.42, r * 0.72, r * 0.3, 0, 0, Math.PI * 2)
      ctx.fill()
      if (lod === 0) {
        // 果冻高光
        ctx.fillStyle = 'rgba(255,255,255,0.4)'
        ctx.beginPath()
        ctx.ellipse(-r * 0.3, -r * 0.36, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // 眼睛（BOSS 已画发光眼）
    if (e.type !== 'boss') {
      ctx.fillStyle = 'rgba(10,12,18,0.92)'
      var eyeR = Math.max(1.6, r * 0.16)
      ctx.beginPath()
      ctx.arc(-r * 0.3, -r * 0.08, eyeR, 0, Math.PI * 2)
      ctx.arc(r * 0.3, -r * 0.08, eyeR, 0, Math.PI * 2)
      ctx.fill()
    }

    } // end Canvas 兜底

    // 精英/BOSS 外圈
    if (e.type === 'elite' || e.type === 'boss') {
      ctx.strokeStyle = e.type === 'boss' ? 'rgba(255,90,130,0.85)' : 'rgba(200,120,255,0.8)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, r + 5 + Math.sin(time * 4) * 2, 0, Math.PI * 2)
      ctx.stroke()
    }

    // 受伤血条
    if (e.hp < e.maxHp && e.hp > 0) {
      var bw2 = Math.max(16, r * 1.8)
      var bx2 = -bw2 / 2
      var by2 = -r - (e.type === 'boss' ? 12 : 8)
      ctx.fillStyle = 'rgba(0,0,0,0.55)'
      ctx.fillRect(bx2, by2, bw2, 3)
      var ratio = Math.max(0, e.hp / e.maxHp)
      ctx.fillStyle = ratio > 0.5 ? '#7cf59e' : ratio > 0.25 ? '#ffce5c' : '#ff5577'
      ctx.fillRect(bx2, by2, bw2 * ratio, 3)
      // 等级小标（怪伤时才显示，避免满屏幕数字）
      if (!e.bossName) {
        ctx.font = '700 9px sans-serif'
        ctx.textAlign = 'left'
        ctx.lineWidth = 2.5
        ctx.strokeStyle = 'rgba(0,0,0,0.75)'
        ctx.fillStyle = 'rgba(255,235,180,0.95)'
        var lt = 'Lv.' + (e.lv || 1)
        ctx.strokeText(lt, bx2 + bw2 + 3, by2 + 3)
        ctx.fillText(lt, bx2 + bw2 + 3, by2 + 3)
      }
    }
    // 手动模式：被辅助瞄准锁定的敌人画一个红色准星
    if (e.id === this._aimLockId) {
      var rr2 = r + 9
      ctx.strokeStyle = 'rgba(255,90,120,0.9)'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      ctx.moveTo(-rr2, -rr2 + 6); ctx.lineTo(-rr2, -rr2); ctx.lineTo(-rr2 + 6, -rr2)
      ctx.moveTo(rr2 - 6, -rr2); ctx.lineTo(rr2, -rr2); ctx.lineTo(rr2, -rr2 + 6)
      ctx.moveTo(rr2, rr2 - 6); ctx.lineTo(rr2, rr2); ctx.lineTo(rr2 - 6, rr2)
      ctx.moveTo(-rr2 + 6, rr2); ctx.lineTo(-rr2, rr2); ctx.lineTo(-rr2, rr2 - 6)
      ctx.stroke()
    }
    ctx.restore()
  }

  /* ============================================================
     Q 版二次元少女（原神式精致 2D 立绘风，原创造型）
     5 个职业各一套发型 / 配色 / 服饰 / 武器，纯 Canvas 矢量绘制，
     无图片资源依赖，冷更新打包不增体积。
     坐标系：原点在角色中心，脚底约 y=+19，头顶约 y=-30。
     ============================================================ */
  var ANIME_STYLES = {
    ranger: {
      hair: '#f3dfae', hairDark: '#d9b96a', hairLight: '#fff6dd', eye: '#2563eb',
      outfit: '#fff7e8', outfitDark: '#1e3a8a', trim: '#fff6df', accent: '#c9a227',
      stocking: '#ffffff', shoe: '#1e3a8a', hairStyle: 'long', weapon: 'knife'
    },
    mage: {
      hair: '#eef1fa', hairDark: '#a8b4e0', hairLight: '#ffffff', eye: '#2f9be8',
      outfit: '#6d28d9', outfitDark: '#4c1d95', trim: '#ffffff', accent: '#d4a017',
      stocking: '#ffffff', shoe: '#5b21b6', hairStyle: 'long', weapon: 'wand'
    },
    guardian: {
      hair: '#6fc3ff', hairDark: '#2f7fc9', hairLight: '#c9ecff', eye: '#1677c9',
      outfit: '#3d8fd1', outfitDark: '#1f5c8f', trim: '#eef7ff', accent: '#ffd166',
      stocking: '#ffffff', shoe: '#274b6b', hairStyle: 'ponytail', weapon: 'shield'
    },
    assassin: {
      hair: '#c4b5fd', hairDark: '#7c3aed', hairLight: '#ede9fe', eye: '#7c3aed',
      outfit: '#2e1065', outfitDark: '#1e1b4b', trim: '#ffffff', accent: '#22d3ee',
      stocking: '#ffffff', shoe: '#2e1065', hairStyle: 'ponytail', weapon: 'kunai'
    },
    hunter: {
      hair: '#ffd166', hairDark: '#e09a2b', hairLight: '#ffedb3', eye: '#c97b12',
      outfit: '#e8a13a', outfitDark: '#9c6414', trim: '#fff3d6', accent: '#7a4a1f',
      stocking: '#ffffff', shoe: '#6b421f', hairStyle: 'twintails', weapon: 'crossbow'
    }
  }
  var OUTLINE = 'rgba(38,26,54,0.88)'

  function aShape(ctx, fill, build, lineWidth) {
    ctx.beginPath()
    build(ctx)
    ctx.closePath()
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    ctx.strokeStyle = OUTLINE
    ctx.lineWidth = lineWidth || 1.35
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.stroke()
  }
  function aEll(ctx, x, y, rx, ry, fill, rot, noStroke) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2)
    if (fill) { ctx.fillStyle = fill; ctx.fill() }
    if (!noStroke) {
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.25; ctx.stroke()
    }
  }
  function aPoly(ctx, pts, fill) {
    aShape(ctx, fill, function (c) {
      c.moveTo(pts[0][0], pts[0][1])
      for (var i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1])
    })
  }
  function aLimb(ctx, x1, y1, x2, y2, width, color) {
    ctx.lineCap = 'round'
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = width + 2.2
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
    ctx.strokeStyle = color; ctx.lineWidth = width
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
  }
  function aStar(ctx, x, y, r, fill, rot) {
    aShape(ctx, fill, function (c) {
      for (var i = 0; i < 10; i++) {
        var rad = i % 2 ? r * 0.45 : r
        var a = (rot || -Math.PI / 2) + i * Math.PI / 5
        var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py)
      }
    }, 1.1)
  }
  function aLine(ctx, pts, color, width) {
    ctx.strokeStyle = color; ctx.lineWidth = width || 1.2
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(pts[0][0], pts[0][1])
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
    ctx.stroke()
  }

  function drawBackHair(ctx, st, sway) {
    if (st.hairStyle === 'long') {
      aShape(ctx, st.hairDark, function (c) {
        c.moveTo(-12.5, -25)
        c.bezierCurveTo(-17, -16, -16.5, 2, -14 + sway, 11)
        c.lineTo(-9 + sway, 7); c.lineTo(-5 + sway, 13); c.lineTo(-1 + sway, 8)
        c.lineTo(3 + sway, 13); c.lineTo(7 + sway, 7); c.lineTo(11 + sway, 12)
        c.lineTo(14.5 + sway, 10)
        c.bezierCurveTo(16.5, 0, 16.5, -16, 12.5, -25)
        c.bezierCurveTo(6, -31, -6, -31, -12.5, -25)
      })
      aLine(ctx, [[-11, -18], [-12, -2], [-10.5 + sway, 8]], st.hair, 2.4)
      aLine(ctx, [[11, -18], [12, -2], [10.5 + sway, 8]], st.hair, 2.4)
    } else if (st.hairStyle === 'ponytail') {
      // 高马尾（向后飘）
      aShape(ctx, st.hairDark, function (c) {
        c.moveTo(6, -30)
        c.bezierCurveTo(18, -32, 24 + sway, -20, 22.5 + sway, -5)
        c.bezierCurveTo(21.5 + sway, 4, 18 + sway, 11, 15 + sway, 14.5)
        c.bezierCurveTo(16 + sway, 2, 14.5, -9, 10, -19)
        c.bezierCurveTo(7, -24, 4.5, -27, 6, -30)
      })
      aLine(ctx, [[13, -25], [19 + sway, -13], [17 + sway, 4]], st.hair, 3)
      aShape(ctx, st.hairDark, function (c) {
        c.moveTo(-12.5, -25)
        c.bezierCurveTo(-15, -14, -14, -4, -12, 2)
        c.lineTo(-8, -2); c.lineTo(-5, 3); c.lineTo(-2, -2)
        c.lineTo(2, 3); c.lineTo(6, -2); c.lineTo(10, 2)
        c.bezierCurveTo(13, -6, 13.5, -17, 12, -25)
        c.bezierCurveTo(5, -31, -6, -31, -12.5, -25)
      })
    } else if (st.hairStyle === 'bob') {
      aShape(ctx, st.hairDark, function (c) {
        c.moveTo(-13, -24)
        c.bezierCurveTo(-16.5, -13, -15.5, -3, -12.5, 2)
        c.lineTo(-8, -2); c.lineTo(-4, 2.5); c.lineTo(0, -2)
        c.lineTo(4, 2.5); c.lineTo(8, -2); c.lineTo(12.5, 2)
        c.bezierCurveTo(15.5, -4, 16, -14, 13, -24)
        c.bezierCurveTo(6, -31, -6, -31, -13, -24)
      })
      // 侧边小辫
      aShape(ctx, st.hair, function (c) {
        c.moveTo(11, -16)
        c.bezierCurveTo(17 + sway, -10, 17.5 + sway, 0, 14.5 + sway, 8)
        c.lineTo(11.5 + sway, 4)
        c.bezierCurveTo(13, -4, 12, -10, 9.5, -14)
      })
    } else if (st.hairStyle === 'twintails') {
      ;[-1, 1].forEach(function (side) {
        var s = sway * side
        aShape(ctx, st.hairDark, function (c) {
          c.moveTo(side * 10, -27)
          c.bezierCurveTo(side * 19, -24, side * (20 + s), -8, side * (17 + s), 5)
          c.lineTo(side * (13.5 + s), 10)
          c.lineTo(side * (12 + s), 2)
          c.bezierCurveTo(side * 13, -8, side * 11, -18, side * 8, -24)
        })
        aLine(ctx, [[side * 14, -20], [side * (16.5 + s), -6], [side * (15 + s), 5]], st.hair, 2.6)
      })
    }
  }

  function drawWeapon(ctx, st, face, aim, hurt) {
    var hx = face * 12, hy = 3
    if (st.weapon === 'shield') {
      // 守卫：小剑沿瞄准方向 + 大盾护在身前
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(aim)
      aPoly(ctx, [[2, -1.6], [15, -1.1], [18.5, 0], [15, 1.1], [2, 1.6]], '#eaf6ff')
      aPoly(ctx, [[-2.5, -1.2], [2.5, -1.2], [2.5, 1.2], [-2.5, 1.2]], '#8a5a2b')
      ctx.restore()
      aShape(ctx, '#d9ecfa', function (c) {
        c.moveTo(face * 9, -6)
        c.lineTo(face * 18, -4.5)
        c.bezierCurveTo(face * 18.5, 3, face * 15, 9, face * 12.5, 12)
        c.bezierCurveTo(face * 10, 9, face * 8.5, 3, face * 9, -6)
      })
      aShape(ctx, st.outfit, function (c) {
        c.moveTo(face * 11, -3.8)
        c.lineTo(face * 16.2, -2.8)
        c.bezierCurveTo(face * 16.4, 2.5, face * 14.2, 6.8, face * 12.6, 8.8)
        c.bezierCurveTo(face * 11.2, 6.5, face * 10.6, 2, face * 11, -3.8)
      }, 1)
      aStar(ctx, face * 13.4, 1.5, 2.6, st.accent)
      return
    }
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(aim)
    if (st.weapon === 'knife') {
      aPoly(ctx, [[3, -2], [14, -1.4], [18, 0.6], [13.5, 2.2], [3, 1.8]], '#eaf6ff')
      aLine(ctx, [[5, 0.4], [14.5, 0.2]], '#9fc6dd', 1.1)
      aPoly(ctx, [[-3, -1.5], [3.4, -1.5], [3.4, 1.5], [-3, 1.5]], '#6b421f')
      aEll(ctx, 3.6, 0, 1.1, 2.6, st.accent)
    } else if (st.weapon === 'wand') {
      aLimb(ctx, -3, 0, 13, 0, 2.2, '#6b421f')
      ctx.save()
      ctx.globalAlpha = 0.55
      aEll(ctx, 16.5, 0, 6.5, 6.5, 'rgba(190,150,255,0.55)', 0, true)
      ctx.restore()
      aStar(ctx, 16.5, 0, 5.2, '#ffd166')
      aEll(ctx, 16.5, 0, 1.5, 1.5, '#fff3c4', 0, true)
    } else if (st.weapon === 'kunai') {
      aPoly(ctx, [[4, -2.6], [15, 0], [4, 2.6], [6.5, 0]], '#eaf6ff')
      aPoly(ctx, [[-1, -1.3], [4.5, -1.3], [4.5, 1.3], [-1, 1.3]], '#3a2432')
      ctx.beginPath(); ctx.arc(-3.4, 0, 2.4, 0, Math.PI * 2)
      ctx.strokeStyle = st.accent; ctx.lineWidth = 1.6; ctx.stroke()
    } else if (st.weapon === 'crossbow') {
      aPoly(ctx, [[-4, -1.8], [13, -1.2], [15, 0], [13, 1.6], [-4, 2.2]], '#8a5a2b')
      ctx.strokeStyle = '#5b3a24'; ctx.lineWidth = 2.4; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.arc(6.5, 0, 8.5, -1.15, 1.15); ctx.stroke()
      aLine(ctx, [[10.3, -7.8], [6.5, 0], [10.3, 7.8]], 'rgba(255,246,223,0.9)', 1)
      aLimb(ctx, 4, 0, 17, 0, 1.4, '#eaf6ff')
      aPoly(ctx, [[15, -1.8], [19, 0], [15, 1.8]], st.accent)
    }
    ctx.restore()
    if (hurt) { /* 受击闪烁由外层 blink 处理 */ }
  }

  function drawAnimeGirl(ctx, jobId, o) {
    o = o || {}
    var st = ANIME_STYLES[jobId] || ANIME_STYLES.ranger
    var face = o.face >= 0 ? 1 : -1
    var moving = !!o.moving
    var phase = o.walkPhase || 0
    var swing = moving ? Math.sin(phase) : 0
    var bob = moving ? -Math.abs(Math.cos(phase)) * 1.6 : Math.sin((o.time || 0) * 2.2) * 0.45
    var sway = moving ? Math.sin(phase) * 1.8 : Math.sin((o.time || 0) * 1.7) * 0.7
    var skin = o.hurt ? '#ffd3da' : '#ffe3d0'
    var skinShade = o.hurt ? '#ffb3c0' : '#f7c9a8'

    ctx.save()
    ctx.translate(0, bob)
    ctx.scale(o.faceX !== undefined ? o.faceX : face, 1) // 朝左时整体镜像（转向时平滑翻转），武器角度在下方单独修正
    // 镜像后瞄准角需要换算：x 轴翻转 => angle' = PI - angle
    var aim = face >= 0 ? (o.aim || 0) : Math.PI - (o.aim || 0)

    drawBackHair(ctx, st, sway)

    // 腿（走路摆动 + 抬脚）
    var liftL = moving ? Math.max(0, Math.cos(phase)) * 2.4 : 0
    var liftR = moving ? Math.max(0, -Math.cos(phase)) * 2.4 : 0
    var footL = { x: -4.6 + swing * 3.6, y: 18.6 - liftL }
    var footR = { x: 4.6 - swing * 3.6, y: 18.6 - liftR }
    aLimb(ctx, -3.8, 10, footL.x, footL.y - 1.5, 4.6, st.stocking)
    aLimb(ctx, 3.8, 10, footR.x, footR.y - 1.5, 4.6, st.stocking)
    // 鞋 / 短靴
    ;[footL, footR].forEach(function (f) {
      aShape(ctx, st.shoe, function (c) {
        c.moveTo(f.x - 3.4, f.y - 2.6)
        c.lineTo(f.x + 2.2, f.y - 2.6)
        c.bezierCurveTo(f.x + 5, f.y - 2.2, f.x + 5.4, f.y + 0.6, f.x + 3.6, f.y + 1.1)
        c.lineTo(f.x - 3.4, f.y + 1.1)
      }, 1.15)
      aEll(ctx, f.x + 0.4, f.y - 2.4, 2.7, 1.1, st.accent, 0, true)
    })

    // 后臂
    aLimb(ctx, -7.5, -3, -11.5, 4.5 - swing * 2.4, 4.2, skin)
    aEll(ctx, -8, -3.6, 4.4, 3.6, st.outfit, -0.5) // 泡泡袖
    aEll(ctx, -11.5, 4.5 - swing * 2.4, 2.1, 2.1, skin)

    // 裙子（带褶皱与裙边）
    aShape(ctx, st.outfitDark, function (c) {
      c.moveTo(-7.5, 3.5); c.lineTo(7.5, 3.5)
      c.lineTo(13, 12.5); c.lineTo(8, 14.6); c.lineTo(4, 12.6)
      c.lineTo(0, 15); c.lineTo(-4, 12.6); c.lineTo(-8, 14.6); c.lineTo(-13, 12.5)
    })
    aLine(ctx, [[-5, 5], [-7.5, 12]], 'rgba(255,255,255,0.35)', 1.3)
    aLine(ctx, [[0, 5], [0, 13]], 'rgba(255,255,255,0.35)', 1.3)
    aLine(ctx, [[5, 5], [7.5, 12]], 'rgba(255,255,255,0.35)', 1.3)
    aShape(ctx, st.trim, function (c) {
      c.moveTo(-12.2, 11.4); c.lineTo(12.2, 11.4); c.lineTo(13, 12.5)
      c.lineTo(8, 14.6); c.lineTo(4, 12.6); c.lineTo(0, 15)
      c.lineTo(-4, 12.6); c.lineTo(-8, 14.6); c.lineTo(-13, 12.5)
    }, 0.9)

    // 躯干 / 上衣
    aShape(ctx, st.outfit, function (c) {
      c.moveTo(-7, -5.5)
      c.bezierCurveTo(-7.8, 0, -7.8, 3, -7.5, 5)
      c.lineTo(7.5, 5)
      c.bezierCurveTo(7.8, 3, 7.8, 0, 7, -5.5)
      c.bezierCurveTo(3.5, -7.2, -3.5, -7.2, -7, -5.5)
    })
    // 胸前白衬 / 领口
    aShape(ctx, st.trim, function (c) {
      c.moveTo(-4.6, -6.2); c.lineTo(4.6, -6.2); c.lineTo(0, 1.8)
    }, 1)
    if (jobId === 'guardian') {
      // 银甲胸甲
      aShape(ctx, '#d9ecfa', function (c) {
        c.moveTo(-6.4, -5); c.lineTo(6.4, -5)
        c.bezierCurveTo(6.8, 0, 5.5, 3.4, 0, 5.2)
        c.bezierCurveTo(-5.5, 3.4, -6.8, 0, -6.4, -5)
      }, 1.1)
      aLine(ctx, [[0, -4.6], [0, 4.4]], '#8fb8d9', 1.4)
    }
    // 腰带 + 元素宝石（神之眼式点缀）
    aPoly(ctx, [[-7.6, 3.2], [7.6, 3.2], [7.6, 5.4], [-7.6, 5.4]], st.accent === '#ffd166' ? '#8a5a2b' : st.outfitDark)
    aEll(ctx, 0, 4.3, 2.2, 2.2, '#ffd166')
    aEll(ctx, 0, -2.6, 2.5, 2.9, st.outfitDark)
    aEll(ctx, 0, -2.6, 1.7, 2.1, st.eye, 0, true)
    aEll(ctx, -0.6, -3.4, 0.55, 0.8, '#ffffff', 0, true)

    // 前臂（伸向武器）
    aLimb(ctx, 7.5, -3, 11.6, 2.6, 4.2, skin)
    aEll(ctx, 8, -3.6, 4.4, 3.6, st.outfit, 0.5)

    // 脖子 + 脸
    aPoly(ctx, [[-2.6, -9], [2.6, -9], [2.6, -4.6], [-2.6, -4.6]], skinShade)
    aEll(ctx, -13.2, -15, 2.2, 3, skin)
    aEll(ctx, 13.2, -15, 2.2, 3, skin)
    aShape(ctx, skin, function (c) {
      c.moveTo(-12.8, -19)
      c.bezierCurveTo(-13, -10, -8.5, -4.2, 0, -3.8)
      c.bezierCurveTo(8.5, -4.2, 13, -10, 12.8, -19)
      c.bezierCurveTo(12, -27.5, -12, -27.5, -12.8, -19)
    })

    // 腮红
    ctx.save(); ctx.globalAlpha = 0.55
    aEll(ctx, -8.6, -10.6, 3, 1.7, '#ffb3c6', -0.15, true)
    aEll(ctx, 8.6, -10.6, 3, 1.7, '#ffb3c6', 0.15, true)
    ctx.restore()

    // 大眼睛（虹膜 + 瞳孔 + 高光 + 上睫毛）
    ;[-5.6, 5.6].forEach(function (ex) {
      aEll(ctx, ex, -14.6, 3.15, 4.15, '#ffffff', 0, true)
      aEll(ctx, ex + 0.7, -14.3, 2.45, 3.5, st.eye, 0, true)
      aEll(ctx, ex + 0.7, -14.1, 1.25, 2.1, '#241733', 0, true)
      aEll(ctx, ex + 0.1, -16.2, 0.95, 1.25, '#ffffff', 0, true)
      aEll(ctx, ex + 1.5, -12.4, 0.5, 0.65, '#ffffff', 0, true)
      ctx.strokeStyle = '#2b1d3d'; ctx.lineWidth = 1.9; ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(ex, -15.1, 3.35, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
      // 眉毛
      ctx.strokeStyle = st.hairDark; ctx.lineWidth = 1.25
      ctx.beginPath()
      ctx.arc(ex, -19.6, 3.1, Math.PI * 1.18, Math.PI * 1.82)
      ctx.stroke()
    })
    // 鼻子 + 嘴
    aLine(ctx, [[0.4, -11.6], [0, -10.8]], skinShade, 1.1)
    ctx.strokeStyle = '#c95f74'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'
    ctx.beginPath()
    if (o.hurt) ctx.arc(0, -8.2, 1.7, Math.PI * 1.08, Math.PI * 1.92)
    else ctx.arc(0, -9.9, 1.9, Math.PI * 0.18, Math.PI * 0.82)
    ctx.stroke()

    // 刘海（锯齿发梢）+ 两侧发束
    aShape(ctx, st.hair, function (c) {
      c.moveTo(-13.4, -17)
      c.bezierCurveTo(-14, -27, -7, -31.5, 0, -31.5)
      c.bezierCurveTo(7, -31.5, 14, -27, 13.4, -17)
      c.lineTo(10.5, -20.5); c.lineTo(8, -17.8); c.lineTo(5.2, -21.2)
      c.lineTo(2.4, -18.2); c.lineTo(-0.4, -21.6); c.lineTo(-3.2, -18.4)
      c.lineTo(-6, -21.2); c.lineTo(-8.6, -18); c.lineTo(-11, -20.6)
    })
    ;[-1, 1].forEach(function (side) {
      var len = st.hairStyle === 'bob' ? 2 : 7
      aShape(ctx, st.hair, function (c) {
        c.moveTo(side * 12.8, -22)
        c.bezierCurveTo(side * 14.6, -14, side * 14.2, -6, side * 12.4, len)
        c.lineTo(side * 10.4, len - 3.4)
        c.bezierCurveTo(side * 11, -8, side * 10.8, -16, side * 10.6, -21)
      }, 1.15)
    })
    // 头发高光
    ctx.save(); ctx.globalAlpha = 0.8
    aLine(ctx, [[-8, -27.5], [-3, -29.6], [3, -29.4]], st.hairLight, 2.5)
    ctx.restore()

    // 职业头饰
    if (jobId === 'ranger') {
      // 宝蓝星星蝴蝶结发饰 + 羽毛 + 侧辫
      aShape(ctx, '#1e3a8a', function (c) {
        c.moveTo(-10.5, -26.5)
        c.bezierCurveTo(-16.5, -31.5, -18.5, -26.5, -14.5, -22.8)
        c.bezierCurveTo(-11.5, -24, -10.5, -25, -10.5, -26.5)
      }, 1)
      aShape(ctx, '#fff6df', function (c) {
        c.moveTo(10.8, -25.5)
        c.bezierCurveTo(15.5, -31.5, 18.5, -28.5, 16, -23.2)
        c.bezierCurveTo(13, -23.6, 11.4, -24.2, 10.8, -25.5)
      }, 1)
      for (var bi = 0; bi < 4; bi++) {
        aEll(ctx, 12.6 - bi * 0.7, -4 + bi * 3.1, 2.5 - bi * 0.25, 2.2 - bi * 0.2, bi % 2 ? st.hairDark : st.hair)
      }
      aEll(ctx, 9.6, 8.6, 1.5, 1.5, st.accent)
    } else if (jobId === 'mage') {
      // 女巫帽（弯尖 + 星星）
      aShape(ctx, st.outfitDark, function (c) {
        c.moveTo(-8, -27)
        c.bezierCurveTo(-6, -38, 1, -43, 9, -42)
        c.bezierCurveTo(5.5, -38.5, 6.5, -33, 8.5, -27)
      })
      aEll(ctx, 0, -26.8, 15.5, 3.6, st.outfit, -0.06)
      aPoly(ctx, [[-7.6, -29.6], [8.2, -29.6], [8.6, -26.8], [-7.2, -26.8]], st.accent)
      aStar(ctx, 9.6, -41.5, 3, '#ffd166')
      aStar(ctx, -11.5, -24.5, 2.2, '#ffd166')
    } else if (jobId === 'guardian') {
      // 羽翼发饰 + 马尾束
      aEll(ctx, 6.5, -28.6, 3.1, 2.4, st.accent, 0.5)
      ;[0, 1, 2].forEach(function (i) {
        aShape(ctx, '#eef7ff', function (c) {
          c.moveTo(-9.5, -25.5 - i * 1.6)
          c.bezierCurveTo(-15.5, -28.5 - i * 2, -17, -25 - i * 2, -13.5, -22.5 - i * 1.4)
          c.bezierCurveTo(-11.5, -23.4 - i * 1.2, -10.2, -24.4 - i * 1.4, -9.5, -25.5 - i * 1.6)
        }, 0.95)
      })
    } else if (jobId === 'assassin') {
      // 围巾（压在下巴下方）+ 飘带
      aShape(ctx, st.trim, function (c) {
        c.moveTo(-6, -4.5)
        c.bezierCurveTo(-13, -3 + sway, -16.5, 2 + sway, -15.5 + sway, 8.5)
        c.lineTo(-11.5 + sway, 6.5)
        c.bezierCurveTo(-11, 1, -8.5, -1.5, -5.5, -2.5)
      }, 1.1)
      aShape(ctx, st.accent, function (c) {
        c.moveTo(-6.8, -6.2); c.lineTo(6.8, -6.2); c.lineTo(6.2, -2.2); c.lineTo(-6.2, -2.2)
      })
      // X 形发夹
      aLine(ctx, [[-11.5, -26], [-7.5, -22.4]], '#ffd166', 2)
      aLine(ctx, [[-11.5, -22.4], [-7.5, -26]], '#ffd166', 2)
      aEll(ctx, 12.4, -17.5, 2, 2, st.accent)
    } else if (jobId === 'hunter') {
      // 双马尾缎带 + 头顶护目镜
      ;[-1, 1].forEach(function (side) {
        aPoly(ctx, [[side * 10.5, -27.5], [side * 16, -30.5], [side * 15.4, -24.8]], st.accent)
        aPoly(ctx, [[side * 10.5, -27.5], [side * 15.8, -23.4], [side * 11.8, -22.6]], '#c93350')
        aEll(ctx, side * 10.8, -26.8, 1.9, 1.9, '#ffd166')
      })
      aShape(ctx, null, function (c) {
        c.moveTo(-11, -25.5)
        c.quadraticCurveTo(0, -30.5, 11, -25.5)
        c.quadraticCurveTo(0, -27.8, -11, -25.5)
      }, 2.2)
      ;[-5.4, 5.4].forEach(function (gx) {
        aEll(ctx, gx, -27.4, 4.3, 3.4, '#8a5a2b')
        aEll(ctx, gx, -27.4, 3.2, 2.4, '#9fe8ff', 0, true)
        aLine(ctx, [[gx - 1.8, -28.6], [gx + 0.6, -26.4]], '#ffffff', 1.3)
      })
    }

    // 武器压在头发之上，保证战斗中一眼能看清
    drawWeapon(ctx, st, 1, aim, o.hurt)
    aEll(ctx, 11.8, 2.8, 2.2, 2.2, skin)

    ctx.restore()
  }

  /* 职业选择卡片用的静态立绘预览：优先手绘立绘（与游戏内一致），未加载完用矢量版兜底并在加载后重绘 */
  Renderer.drawJobPreview = function (canvas, jobId) {
    if (!canvas || !canvas.getContext) return
    var ctx = canvas.getContext('2d')
    var w = canvas.width, h = canvas.height
    ctx.clearRect(0, 0, w, h)
    var img = (typeof JOB_SPRITES !== 'undefined' && JOB_SPRITES[jobId]) || null
    if (img && img.complete && img.naturalWidth) {
      var JOB_COLOR2 = { ranger: '59,110,246', mage: '225,29,72', guardian: '96,165,250', assassin: '244,114,182', hunter: '245,197,66' }
      var jc2 = JOB_COLOR2[jobId] || JOB_COLOR2.ranger
      ctx.save()
      // 职业色柔光底 + 地面光圈，衬托立绘
      var grad = ctx.createRadialGradient(w / 2, h * 0.55, 4, w / 2, h * 0.55, Math.max(w, h) * 0.52)
      grad.addColorStop(0, 'rgba(' + jc2 + ',0.14)')
      grad.addColorStop(1, 'rgba(' + jc2 + ',0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      ctx.strokeStyle = 'rgba(' + jc2 + ',0.35)'
      ctx.lineWidth = Math.max(1.2, w * 0.012)
      ctx.beginPath(); ctx.ellipse(w / 2, h * 0.93, w * 0.30, h * 0.045, 0, 0, Math.PI * 2); ctx.stroke()
      ctx.fillStyle = 'rgba(20,10,40,0.30)'
      ctx.beginPath(); ctx.ellipse(w / 2, h * 0.93, w * 0.26, h * 0.038, 0, 0, Math.PI * 2); ctx.fill()
      var ph = h * 1.02 // 立绘含透明边距，按脚底对齐光圈，头部/裙摆不再贴卡片边
      var pw = ph * img.naturalWidth / img.naturalHeight
      if (pw > w * 1.04) { pw = w * 1.04; ph = pw * img.naturalHeight / img.naturalWidth }
      ctx.shadowColor = 'rgba(24,16,48,0.35)'
      ctx.shadowBlur = Math.max(2, w * 0.015)
      ctx.drawImage(img, (w - pw) / 2, h * 0.93 - ph * (990 / 1080), pw, ph)
      // 职业色星屑衬托立绘（确定性位置，不遮挡面部与服装主体）
      ctx.shadowBlur = 0
      for (var qi = 0; qi < 5; qi++) {
        var qa = qi * 2.39996
        var qr = 0.34 + (qi % 3) * 0.09
        var qx = w / 2 + Math.cos(qa) * w * qr
        var qy = h * 0.48 + Math.sin(qa) * h * qr * 0.82
        var qs = Math.max(1.2, w * 0.011) * (1 + (qi % 2) * 0.7)
        ctx.fillStyle = 'rgba(' + jc2 + ',0.40)'
        ctx.beginPath()
        ctx.moveTo(qx, qy - qs * 2.2); ctx.lineTo(qx + qs * 0.7, qy - qs * 0.7)
        ctx.lineTo(qx + qs * 2.2, qy); ctx.lineTo(qx + qs * 0.7, qy + qs * 0.7)
        ctx.lineTo(qx, qy + qs * 2.2); ctx.lineTo(qx - qs * 0.7, qy + qs * 0.7)
        ctx.lineTo(qx - qs * 2.2, qy); ctx.lineTo(qx - qs * 0.7, qy - qs * 0.7)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.9)'
        ctx.beginPath(); ctx.arc(qx, qy, qs * 0.55, 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
      return
    }
    if (img && !img._previewHooked) {
      img._previewHooked = true
      img.addEventListener('load', function () { Renderer.drawJobPreview(canvas, jobId) })
    }
    ctx.save()
    var scale = Math.min(w / 62, h / 88) // 法师帽尖最高（y≈-46），按全高留边
    ctx.translate(w / 2, h / 2 + 13 * scale)
    ctx.scale(scale, scale)
    ctx.fillStyle = 'rgba(0,0,0,0.28)'
    ctx.beginPath(); ctx.ellipse(0, 19.5, 15, 4.2, 0, 0, Math.PI * 2); ctx.fill()
    drawAnimeGirl(ctx, jobId, { face: 1, aim: -0.35, time: 0.6 })
    ctx.restore()
  }

  /* 手绘立绘精灵（透明底 PNG，5 个职业各一张）；加载完成前用矢量版兜底 */
  var JOB_SPRITES = {}
  var JOB_SHEETS = {}
  ;['ranger', 'mage', 'guardian', 'assassin', 'hunter'].forEach(function (id) {
    var img = new Image()
    img.src = (root.MOW_CHARACTERS && root.MOW_CHARACTERS[id]) || ('game/characters/' + id + '.png')
    JOB_SPRITES[id] = img
    var sheet = new Image()
    // 图集数据实际存在 MOW_CHAR_SHEETS[id]（剑士旧版在 MOW_CHARACTERS[id+'-sheet']）；
    // 旧代码只查后者，导致除剑士外四人的走路/攻击图集从未加载，移动攻击全程静态立绘滑行
    // （2026-12-24 18:21 用户「其她的基本都是没有变」根源）。两个位置都查，兼容新旧嵌入格式
    sheet.src = (root.MOW_CHAR_SHEETS && root.MOW_CHAR_SHEETS[id]) || (root.MOW_CHARACTERS && root.MOW_CHARACTERS[id + '-sheet']) || ('game/characters/' + id + '-sheet.png')
    JOB_SHEETS[id] = sheet
  })
  var SHEET_CELL_W = 432, SHEET_CELL_H = 583, SHEET_FEET_Y = 531 // v19 帧格带透明安全边距，脚底基线统一在 531
  var PORTRAIT_FEET_FRAC = 990 / 1080 // 立绘同样带边距，脚底在高度 990/1080 处

  // 五人步态参数各异：浮动/摇摆/倾斜/压扁/裙发滞后摆动幅度不同，不再五个人一个样
  var JOB_MOTION = {
    ranger:   { bob: 1.7, sway: 1.1, tilt: 0.022, squash: 0.016, skew: 0.020 },
    mage:     { bob: 1.45, sway: 1.05, tilt: 0.018, squash: 0.012, skew: 0.022 }, // 走路帧腿部差异五人最小，步态幅度补一点仍保持最文静
    guardian: { bob: 1.2, sway: 0.8, tilt: 0.012, squash: 0.020, skew: 0.012 },
    assassin: { bob: 2.1, sway: 1.4, tilt: 0.030, squash: 0.018, skew: 0.026 },
    hunter:   { bob: 1.5, sway: 1.0, tilt: 0.020, squash: 0.014, skew: 0.018 },
  }
  // 个别动作帧本体明显小于走路帧（圣骑士挥砍帧蹲身内容高 399 vs 472），
  // 渲染时以脚底为锚等比放大补偿，出手瞬间不再像整个人缩水一圈
  // v31 量化复核（不透明面积开方 vs 走路帧均值）：蓄力/攻击帧本体比走路帧小
  // 剑士 0.94/1.03、法师 0.87/0.87、圣骑士 0.82/0.84、忍者 0.96/0.92、弓箭手 0.92/0.95，
  // 旧补偿只覆盖三人且不足，出手瞬间仍缩水 6–10%。五人全覆盖补到接近走路帧
  // （保留一点蹲身前冲的自然感，不补满到僵硬等高），以脚底为锚放大不脱离光圈。
  // v48 蓄力帧校准：蓄力帧内容高本与走路帧相同（顶 y=59、脚底 531），
  // 旧版按不透明面积补偿把圣骑士蓄力显示高撑到 79.8px（走路 71.2，+12%），
  // 起手瞬间整个人胀大一圈、头明显变大。蓄力只留小幅补偿防窄姿势显瘦，
  // 蹲伏攻击帧（f5 内容矮）维持原补偿不缩水
  var FRAME_SCALE = {
    ranger:   { 4: 1.02 },
    mage:     { 0: 1.18, 1: 1.18, 2: 1.18, 3: 1.18, 4: 1.22, 5: 1.34 },  // v50 E2大翼图集宽幅（黑白大翼），走路帧内容高约400、攻击帧328，逐帧放大与五人同高
    guardian: { 4: 1.04, 5: 1.16 },
    assassin: { 4: 1.02, 5: 1.12 },
    hunter:   { 4: 1.03, 5: 1.04 },
  }
  // 待机立绘与走路帧校准：立绘本体比走路帧高约 3%（起步/停步瞬间整个人胀缩一圈），
  // 忍者立绘重心还偏右约 2.9px；统一缩到同高并逐人修正重心，切换不再跳变
  // 蹲伏型攻击帧（法师/圣骑士/忍者 f5 内容顶 y≈126-140，走路帧 y=59）出手时
  // 额外带一点跃起弧线：读作扑击/盾推的前冲，而不是整个人趴低横躺（18:15 录屏观感）
  var STRIKE_LIFT = { ranger: 0.8, mage: 1.8, guardian: 2.4, assassin: 2.0, hunter: 0.4 }
  // 蓄力/攻击帧身体重心横向校准（实机 px，朝向空间内、翻转自动镜像）：
  // 量化躯干+腿部重心 vs 走路帧——弓箭手拉弓帧身体偏左约 12.5px、法师
  // 前刺帧偏左约 8px、圣骑士盾推帧偏左约 6px（武器伸向右侧把包围盒
  // 居中了，身体却不在光圈中心），出手瞬间像整个人往后跳、朝上下打
  // 时更明显（突进横向分量为零补不回来）。按约七成回正保留出招姿态，
  // 忍者两帧重心本就居中不校准。旧版只有纵向 FRAME_SCALE/跃起补偿，
  // 横向一直没对齐，正是攻击观感发飘的残因
  var FRAME_DX = {
    ranger:   { 5: 3.0 },
    mage:     { 5: 10.0 },  // v45 前刺帧法杖横伸、身体偏左，回正
    guardian: { 4: 2.8, 5: 4.3 },
    hunter:   { 4: 3.4, 5: 7.5 },
  }
  var PORTRAIT_SCALE = 0.971
  // 忍者立绘 v42 已水平翻转（朝向统一），重心偏移随之镜像：-2.9 -> +2.9
  var PORTRAIT_DX = { assassin: 2.9 }

  function drawPaintedGirl(ctx, jobId, o) {
    var face = o.face >= 0 ? 1 : -1
    var faceX = o.faceX !== undefined ? o.faceX : face
    var blend = o.moveBlend !== undefined ? o.moveBlend : (o.moving ? 1 : 0)
    var moving = blend > 0.25
    var phase = o.walkPhase || 0
    var attacking = o.attackT > 0
    var sheet = JOB_SHEETS[jobId]
    var useSheet = sheet && sheet.complete && sheet.naturalWidth && (moving || attacking)
    var img = JOB_SPRITES[jobId] || JOB_SPRITES.ranger
    if (!useSheet && (!img || !img.complete || !img.naturalWidth)) return false
    var mo = JOB_MOTION[jobId] || JOB_MOTION.ranger
    var bob, tilt, squash, swayX = 0, skew = 0
    var lungeX = o.lungeX || 0, lungeY = o.lungeY || 0, thrust = o.thrust || 0
    if (attacking) {
      // 突进位移由 drawPlayer 统一计算（影子/光圈同步跟随），这里只取发力曲线做姿态
      bob = -Math.max(0, thrust) * (1.4 + (STRIKE_LIFT[jobId] || 0)) + Math.min(0, thrust) * 0.7
      // 倾斜只朝目标的水平分量：旧版恒朝 face 倾，向上/向下攻击时身体
      // 还往侧面倒（face 是上一次的左右朝向），像被推歪。cos(aim) 加权后
      // 上下攻击身体保持直立、靠纵深缩放表达方向（身体永不旋转）
      tilt = thrust * 0.07 * Math.cos(o.aim || 0) * face
      squash = 1 + thrust * 0.03
      // 边走边打：叠加步态浮动/摇摆，攻击姿势不再冻结滑行（剑士攻速快最明显）
      if (blend > 0.02) {
        var liftA = Math.abs(Math.sin(phase))
        bob -= Math.pow(liftA, 1.4) * mo.bob * blend * 0.75
        swayX = Math.sin(phase) * mo.sway * blend * 0.7
        tilt += Math.sin(phase) * mo.tilt * blend * 0.7
        skew = Math.sin(phase - 0.9) * mo.skew * blend * 0.7
      }
    } else if (blend > 0.02) {
      // 走路：脚步落地（phase 整数倍 pi）时身体最低并微压扁，腾空时升起；
      // 幅度随移动量渐入渐出，停步自然收住，不硬切不漂浮。
      // 走路四帧腿部差异小，靠落地压扁+裙发滞后摆动（skew 相位落后身体）
      // 补出步伐感：脚落地时裙摆头发还在往前飘，不再像整张图上下抖
      var liftW = Math.abs(Math.sin(phase))
      bob = -Math.pow(liftW, 1.4) * mo.bob * blend
      swayX = Math.sin(phase) * mo.sway * blend
      tilt = Math.sin(phase) * mo.tilt * blend
      squash = 1 + (liftW - 0.55) * mo.squash * blend
      skew = Math.sin(phase - 0.9) * mo.skew * blend
    } else {
      // 待机呼吸：轻微上下浮动 + 纵向呼吸缩放，与走路/攻击同高不跳变
      bob = Math.sin((o.time || 0) * 2.2) * 0.8
      tilt = Math.sin((o.time || 0) * 1.7) * 0.012
      squash = 1 + Math.sin((o.time || 0) * 2.2) * 0.008
    }
    // 上下移动纵深感：朝下（近）微放大、朝上（远）微缩小，以脚底为锚不飘移；
    // 横向移动身体向行进方向微倾，后退/转向不再像倒着滑
    var depth = 1 + (o.moveY || 0) * 0.035 * blend
    tilt += (o.moveX || 0) * 0.028 * blend * face
    // 上下方向攻击的纵深表达：身体永远直立不旋转（18:15 横躺教训），
    // 朝下打微放大像扑向近处、朝上打微缩小像够向远处，方向一眼可读
    if (attacking && thrust > 0) depth *= 1 + Math.sin(o.aim || 0) * 0.045 * thrust
    // 受击后仰：朝远离伤害源方向小幅后退+倾斜+微压扁，随 hurtFlash 衰减；
    // 脚底锚点与光圈不动，只动上身，不脱离地面
    var hurtK = o.hurtK || 0
    var recX = (o.hurtDX || 0) * 3.6 * hurtK
    var recY = (o.hurtDY || 0) * 1.6 * hurtK
    if (hurtK > 0) { tilt += (o.hurtDX || 0) * 0.10 * hurtK * face; squash *= 1 - 0.045 * hurtK }
    // 身体直立硬上限：攻击倾+步态摇+移动倾+受击后仰叠满也不许超过约9度，
    // 任何方向移动/攻击/受击都不会整个人横躺（18:15、12-25录屏教训）
    tilt = Math.max(-0.16, Math.min(0.16, tilt))
    skew = Math.max(-0.03, Math.min(0.03, skew))
    ctx.save()
    ctx.translate(lungeX + swayX + recX, 19 + bob + lungeY + recY) // 锚点=脚底，与脚下光圈中心（R*1.42≈18.5）贴合，不悬空
    ctx.rotate(tilt * face)
    ctx.scale(faceX * depth, squash * depth)
    if (skew) ctx.transform(1, 0, skew, 1, 0, 0) // 脚底为锚的横向剪切：上身裙发滞后摆动，脚不滑
    if (o.hurt) { try { ctx.filter = 'brightness(' + (1 + 0.22 * (o.hurtK || 1)).toFixed(3) + ') saturate(0.8)' } catch (e) {} } // 闪白随衰减，不整段恒亮发白
    // 不用 shadowBlur：会把精灵边缘糊成一团；地面投影椭圆已足够分离背景
    // 当前帧：走路/攻击走图集，待机走立绘
    var frame = -1
    if (useSheet) {
      if (attacking) {
        // 蓄力帧(4) 只占起手一瞬 -> 挥砍帧(5) 对齐即时命中的时刻 -> 收招回走路帧；
        // 伤害在出手瞬间已结算，旧版蓄力占 30%（约 90ms）会显得打完才挥手，
        // 挥砍帧是蹲身姿势，久停会像倒在地上（18:15 录屏圣骑士）
        var ak2 = Math.min(1, Math.max(0, 1 - o.attackT / (o.attackDur || 0.34)))
        if (ak2 < 0.14 && (o.attackDur || 0.34) >= 0.2) frame = 4 // 高攻速压缩后蓄力只剩约20ms会闪帧，直接闪击
        else if (ak2 < 0.60) frame = 5 // 蹲伏攻击帧只闪击一瞬就收招回走路帧，久停像横躺
        else { frame = Math.floor(phase / (Math.PI / 2)) % 4; if (frame < 0) frame += 4 }
      } else {
        // 走路 4 帧：相位由移动距离驱动（sim 层），单帧直切无重影
        frame = Math.floor(phase / (Math.PI / 2)) % 4
        if (frame < 0) frame += 4
      }
    }
    // 深色轮廓描边：预烘焙剪影缓存（每职业立绘/图集各一张），绘制时四向微偏移垫在本体后，
    // 在亮色怪群/技能光效/浅色地面上把角色轮廓托出来，小尺寸更易辨认；
    // 是暗描边不是光晕，不会过曝发白（15:30 录屏教训）。只多 4 次小图绘制，缓存后无逐帧滤镜
    function silhouette(src, key) {
      if (!drawPaintedGirl._sil) drawPaintedGirl._sil = {}
      var c = drawPaintedGirl._sil[key]
      if (c) return c
      if (typeof document === 'undefined' || !document.createElement) return null
      c = document.createElement('canvas')
      c.width = src.naturalWidth; c.height = src.naturalHeight
      var g = c.getContext('2d')
      if (!g) return null
      g.drawImage(src, 0, 0)
      g.globalCompositeOperation = 'source-in'
      g.fillStyle = 'rgba(18,14,38,1)'
      g.fillRect(0, 0, c.width, c.height)
      drawPaintedGirl._sil[key] = c
      return c
    }
    function drawPose(fr, alpha) {
      if (alpha <= 0) return
      ctx.save()
      if (alpha < 1) ctx.globalAlpha *= alpha
      if (fr >= 0 && sheet && sheet.complete && sheet.naturalWidth) {
        var H = 88, W = H * SHEET_CELL_W / SHEET_CELL_H // 含边距的绘制高，角色本体与旧版同大但四周有呼吸空间
        var fs = (FRAME_SCALE[jobId] && FRAME_SCALE[jobId][fr]) || 1
        var fdx = (FRAME_DX[jobId] && FRAME_DX[jobId][fr]) || 0
        var silS = silhouette(sheet, jobId + '-sheet')
        if (silS) {
          ctx.save(); ctx.globalAlpha *= 0.38
          var offs = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]
          for (var oi = 0; oi < 4; oi++) ctx.drawImage(silS, fr * SHEET_CELL_W, 0, SHEET_CELL_W, SHEET_CELL_H, -W * fs / 2 + fdx + offs[oi][0], -H * fs * SHEET_FEET_Y / SHEET_CELL_H + offs[oi][1], W * fs, H * fs)
          ctx.restore()
        }
        ctx.drawImage(sheet, fr * SHEET_CELL_W, 0, SHEET_CELL_W, SHEET_CELL_H, -W * fs / 2 + fdx, -H * fs * SHEET_FEET_Y / SHEET_CELL_H, W * fs, H * fs)
      } else if (img && img.complete && img.naturalWidth) {
        var H2 = 88 * PORTRAIT_SCALE, W2 = H2 * img.naturalWidth / img.naturalHeight
        var silP = silhouette(img, jobId)
        if (silP) {
          ctx.save(); ctx.globalAlpha *= 0.38
          var offs2 = [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]
          for (var oj = 0; oj < 4; oj++) ctx.drawImage(silP, -W2 / 2 + (PORTRAIT_DX[jobId] || 0) + offs2[oj][0], -H2 * PORTRAIT_FEET_FRAC + offs2[oj][1], W2, H2)
          ctx.restore()
        }
        ctx.drawImage(img, -W2 / 2 + (PORTRAIT_DX[jobId] || 0), -H2 * PORTRAIT_FEET_FRAC, W2, H2)
      }
      ctx.restore()
    }
    // 姿势大类切换（待机立绘 <-> 走路/攻击图集）短淡化 0.09s：
    // 起步/停步/出手/收招不再整个人硬切一帧；走路帧之间仍直切不重影，
    // 只有大类切换才淡化，且两姿势重心脚底已对齐，不会飘。
    var poseKind = frame >= 0 ? 'sheet' : 'portrait'
    var nowT = o.time || 0
    if (drawPaintedGirl._poseKind === undefined || drawPaintedGirl._poseJob !== jobId || nowT < drawPaintedGirl._poseAt) { // 新局 time 归零时重置，避免淡化卡住
      drawPaintedGirl._poseKind = poseKind; drawPaintedGirl._poseJob = jobId
      drawPaintedGirl._posePrev = poseKind; drawPaintedGirl._poseAt = -9; drawPaintedGirl._posePrevFrame = frame
    } else if (poseKind !== drawPaintedGirl._poseKind) {
      drawPaintedGirl._posePrev = drawPaintedGirl._poseKind
      drawPaintedGirl._posePrevFrame = drawPaintedGirl._poseFrame
      drawPaintedGirl._poseKind = poseKind; drawPaintedGirl._poseAt = nowT
    }
    drawPaintedGirl._poseFrame = frame
    var fadeK = Math.min(1, Math.max(0, (nowT - drawPaintedGirl._poseAt) / 0.09))
    if (fadeK < 1 && drawPaintedGirl._posePrev !== poseKind) {
      drawPose(drawPaintedGirl._posePrev === 'sheet' ? drawPaintedGirl._posePrevFrame : -1, 1 - fadeK)
      drawPose(frame, fadeK)
    } else {
      drawPose(frame, 1)
    }
    ctx.restore()
    return true
  }

  Renderer.prototype.drawPlayer = function (ctx, s, time) {
    var p = s.player
    var blink = p.iframe > 0 && Math.floor(time * 20) % 2 === 0
    var hurt = p.hurtFlash > 0
    var face = p.face || 1
    // 转向翻转：约 0.06s 完成且最窄不低于 0.60——旧版 0.15s 慢翻+压到 0.12，
    // 攻击目标左右切换时整个人被压成一条竖线，像横躺/消失（2026-12-24 18:15 录屏）
    if (this._faceAnim === undefined) this._faceAnim = face
    var fdt = this._lastDrawT === undefined ? 1 / 60 : Math.min(0.05, Math.max(0, time - this._lastDrawT))
    this._lastDrawT = time
    var fStep = fdt * 34
    if (this._faceAnim < face) this._faceAnim = Math.min(face, this._faceAnim + fStep)
    else if (this._faceAnim > face) this._faceAnim = Math.max(face, this._faceAnim - fStep)
    var faceX = Math.abs(this._faceAnim) < 0.60 ? 0.60 * (this._faceAnim < 0 ? -1 : 1) : this._faceAnim
    var moveBlend = p.moveAmt !== undefined ? Math.min(1, p.moveAmt) : (Math.hypot(p.vx, p.vy) > 8 ? 1 : 0)
    var moving = moveBlend > 0.25
    var R = p.r

    // 移动飘带拖尾轨迹：记录最近位置，绘制时按年龄淡出（纯渲染层，不影响模拟）
    if (!this._trail) this._trail = []
    var trail = this._trail
    while (trail.length && time - trail[0].t > 0.26) trail.shift()
    if (moving) {
      var lastPt = trail[trail.length - 1]
      if (!lastPt || Math.hypot(p.x - lastPt.x, p.y - lastPt.y) > 9) {
        trail.push({ x: p.x, y: p.y, t: time })
        if (trail.length > 12) trail.shift()
      }
    }

    ctx.save()
    ctx.translate(p.x, p.y)

    // 攻击动作触发：sim 每次真正出手递增 attackSeq 并锁定 attackAim，
    // 动作与弧光严格朝向被攻击的怪物，不再按移动方向猜。
    // 突进位移在此统一计算，影子/光圈/脚步光晕按 0.4 比例跟随，
    // 角色前冲时脚下不再与影子脱节悬空
    if (this._attackSeq === undefined) { this._attackSeq = p.attackSeq || 0; this._attackStart = -9; this._attackAim = 0; this._attackKind = '' }
    if ((p.attackSeq || 0) !== this._attackSeq) {
      // 实测出手间隔：冷却缩减拉满后连斩间隔约 0.12s、飞刀约 0.12s、盾击约 0.25s，
      // 都比固定动作时长（0.26/0.3/0.38）短，旧版姿势每 swing 被重启在挥砍中段，
      // 永远收不了招、走路帧露不出来、突进曲线半路重置，像僵在蹲伏帧抽搐滑行。
      // 按上一次间隔自适应压缩动作时长，让每 swing 都完整走完蓄力->闪击->收招。
      var gap = time - this._attackStart
      if (this._attackStart > 0 && gap > 0.05 && gap < 1.2) this._attackGap = gap
      else this._attackGap = 0 // 停战间隔/新局 time 归零：恢复完整动作时长
      this._attackSeq = p.attackSeq || 0
      this._attackStart = time
      this._attackAim = p.attackAim || 0
      this._attackKind = p.attackKind || ''
    }
    var attackDur = this._attackKind === 'sword' ? 0.26 : this._attackKind === 'smite' ? 0.38 : 0.3
    if (this._attackGap) attackDur = Math.min(attackDur, Math.max(0.16, this._attackGap * 0.94))
    var attackT = Math.max(0, attackDur - (time - this._attackStart))
    var thrust = 0, lungeX = 0, lungeY = 0
    if (attackT > 0) {
      var ak0 = Math.min(1, Math.max(0, 1 - attackT / attackDur)) // 0->1 攻击进度
      // 蓄力先微微后撤（k<0.14，与蓄力帧同步），挥砍再快速前冲回落，方向严格对准目标
      if (ak0 < 0.14) thrust = -0.3 * Math.sin(ak0 / 0.14 * Math.PI * 0.5)
      // 突进与攻击帧同窗：0.14 出手、约 0.45 冲到最前、0.75 前收回，
      // 收招走路帧出现时身体已基本回位，不再顶着最大突进滑行
      else if (ak0 < 0.75) thrust = Math.sin((ak0 - 0.14) / 0.61 * Math.PI)
      else thrust = 0
      var lungeAmt = this._attackKind === 'sword' ? 10 : this._attackKind === 'smite' ? 6 : 7
      lungeX = Math.cos(this._attackAim || 0) * thrust * lungeAmt
      lungeY = Math.sin(this._attackAim || 0) * thrust * lungeAmt * 0.55
    }
    var groundX = lungeX * 0.4, groundY = lungeY * 0.4

    // 阴影（柔和，避免压暗新立绘）：随走路弹跳/待机呼吸缩放，角色离地越高影子越小越淡
    var lift = moveBlend > 0.02 ? Math.abs(Math.sin(p.walkPhase || 0)) * moveBlend + 0.2 * (1 - moveBlend) : 0.35 + 0.3 * Math.sin(time * 2.2)
    ctx.fillStyle = 'rgba(20,10,40,' + (0.34 - lift * 0.10).toFixed(3) + ')'
    ctx.beginPath()
    ctx.ellipse(groundX, R * 1.42 + groundY, R * (0.95 - lift * 0.13), R * (0.35 - lift * 0.05), 0, 0, Math.PI * 2)
    ctx.fill()

    // 脚下只留柔和投影 + 一圈与服装同色的细环标示位置，不再叠大面积辉光/双光圈
    var JOB_COLOR = { ranger: '59,110,246', mage: '225,29,72', guardian: '96,165,250', assassin: '244,114,182', hunter: '245,197,66' }
    var jc = JOB_COLOR[s.job] || JOB_COLOR.ranger
    var pulse = 0.5 + 0.5 * Math.sin(time * 3.2)
    ctx.save()
    ctx.fillStyle = 'rgba(' + jc + ',0.07)'
    ctx.beginPath()
    ctx.ellipse(groundX, R * 1.42 + groundY, R * 1.12, R * 0.42, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(' + jc + ',' + (0.28 + pulse * 0.10).toFixed(3) + ')'
    ctx.lineWidth = 1.1
    ctx.beginPath()
    ctx.ellipse(groundX, R * 1.42 + groundY, R * (1.02 + pulse * 0.03), R * 0.38, 0, 0, Math.PI * 2)
    ctx.stroke()
    // 地面微光点：只在脚边低处缓慢绕行，绝不飘到脸和服装上
    for (var si = 0; si < 3; si++) {
      var sa = time * 0.9 + si * (Math.PI * 2 / 3)
      var sx = groundX + Math.cos(sa) * R * 1.05
      var sy = R * 1.42 + groundY + Math.sin(sa) * R * 0.36
      var tw = 0.3 + 0.7 * Math.abs(Math.sin(time * 2.2 + si * 1.7))
      ctx.fillStyle = 'rgba(' + jc + ',' + (tw * 0.35).toFixed(3) + ')'
      ctx.beginPath(); ctx.arc(sx, sy, 1.1, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()

    // 职业色飘带拖尾：沿移动轨迹的渐隐丝带 + 白色芯线 + 尾端星屑，衬托裙摆飘带感
    if (trail.length > 1) {
      ctx.save()
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (var ti = 1; ti < trail.length; ti++) {
        var t0 = trail[ti - 1], t1 = trail[ti]
        var age = Math.max(0, 1 - (time - t1.t) / 0.26)
        ctx.strokeStyle = 'rgba(' + jc + ',' + (age * 0.16).toFixed(3) + ')'
        ctx.lineWidth = 1 + age * 2.4
        ctx.beginPath()
        ctx.moveTo(t0.x - p.x, t0.y - p.y + R * 1.35)
        ctx.lineTo(t1.x - p.x, t1.y - p.y + R * 1.35)
        ctx.stroke()
      }
      ctx.restore()
    }
    // 脚步星屑：走路时双脚交替在地面泛起职业色小光晕，与步态相位同步
    if (moving) {
      ctx.save()
      for (var fi = 0; fi < 2; fi++) {
        // 一个步态周期 2pi 内双脚各落地一次（phase 0 与 pi，与 bob 最低点同步）；
        // 旧版 phase/pi 把频率翻倍，一只脚的光圈在身体腾空最高点（pi/2）亮起，
        // 脚还没落地地面先泛光，步伐像踩在空气上
        var fph = ((p.walkPhase || 0) / (Math.PI * 2) + fi * 0.5) % 1
        // 落地瞬间最亮、随后扩散淡出，脚步有落点感
        var falpha = Math.pow(1 - fph, 1.6) * 0.20 * moveBlend
        var fx = (fi === 0 ? -1 : 1) * R * 0.42 * face
        ctx.strokeStyle = 'rgba(' + jc + ',' + falpha.toFixed(3) + ')'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(fx + groundX, R * 1.42 + groundY, R * (0.22 + fph * 0.5), R * (0.08 + fph * 0.18), 0, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
    }

    // 手动模式的瞄准指示（地面箭头，指向锁定的敌人）：身份色 jc，
    // 旧版恒粉红，五人手动瞄准都像夜樱的箭头，与脚下环脱节
    if (!s.autoFire) {
      ctx.save()
      ctx.rotate(p.aim || 0)
      ctx.fillStyle = 'rgba(' + jc + ',0.85)'
      ctx.beginPath()
      ctx.moveTo(R + 18, 0)
      ctx.lineTo(R + 7, 5.5)
      ctx.lineTo(R + 7, -5.5)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = 'rgba(' + jc + ',0.3)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, R + 13, -0.5, 0.5)
      ctx.stroke()
      ctx.restore()
    }

    // 无敌闪烁改半透明脉冲：旧版整个人隔帧消失，像被裁剪/闪退；现在最低 0.45 透明度，
    // 角色始终看得见、位置可判读，只用明暗提示无敌中
    ctx.save()
    if (blink) ctx.globalAlpha = 0.45
    {
      var opts = {
        attackT: attackT,
        attackDur: attackDur,
        attackKind: this._attackKind,
        thrust: thrust,
        lungeX: lungeX,
        lungeY: lungeY,
        face: face,
        faceX: faceX,
        aim: attackT > 0 ? this._attackAim : (p.aim || 0),
        moving: moving,
        moveBlend: moveBlend,
        moveX: (p.speedBase * p.speedMul) > 0 ? Math.max(-1, Math.min(1, p.vx / (p.speedBase * p.speedMul))) : 0,
        moveY: (p.speedBase * p.speedMul) > 0 ? Math.max(-1, Math.min(1, p.vy / (p.speedBase * p.speedMul))) : 0,
        walkPhase: p.walkPhase || 0,
        hurt: hurt,
        hurtK: Math.max(0, Math.min(1, (p.hurtFlash || 0) / 0.35)),
        hurtDX: p.hurtDX || 0,
        hurtDY: p.hurtDY || 0,
        time: time
      }
      if (!drawPaintedGirl(ctx, s.job, opts)) drawAnimeGirl(ctx, s.job, opts)
      // 攻击弧光（非近战）：沿锁定目标方向扫过职业色光弧；近战由 slash 特效呈现
      var akAll = attackT > 0 ? 1 - attackT / attackDur : 1
      if (attackT > 0 && akAll >= 0.14 && akAll < 0.60 && this._attackKind !== 'sword' && this._attackKind !== 'smite') {
        var ak = (akAll - 0.14) / 0.46 // 0->1 挥砍进度，与挥砍帧同窗
        var aimA = this._attackAim || 0
        var sweep = -1.15 + ak * 2.3
        ctx.save()
        var aa = aimA + sweep
        ctx.strokeStyle = 'rgba(' + jc + ',0.30)'
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.beginPath()
        // 弧光中心带突进位移：身体前冲时弧光跟着走，旧版钉在
        // 角色原点、身体冲出去了弧还留在身后半个身位
        ctx.arc(lungeX, -R * 0.5 + lungeY, R * 2.05, aa - 0.24, aa + 0.24)
        ctx.stroke()
        ctx.restore()
      }
    }
    ctx.restore()

    // 升级庆典：等级提升瞬间职业色光柱 + 扩散星环 + 上升星屑（纯渲染层）
    if (this._prevLevel === undefined) { this._prevLevel = p.level; this._levelUpAt = -9 }
    if (p.level > this._prevLevel) this._levelUpAt = time
    this._prevLevel = p.level
    var luAge = time - this._levelUpAt
    if (luAge >= 0 && luAge < 1.1) {
      var luK = luAge / 1.1
      var luFade = Math.sin(Math.min(1, luK) * Math.PI)
      ctx.save()
      var pillar = ctx.createLinearGradient(0, -R * 5.2, 0, R * 1.5)
      pillar.addColorStop(0, 'rgba(' + jc + ',0)')
      pillar.addColorStop(0.55, 'rgba(' + jc + ',' + (0.09 * luFade).toFixed(3) + ')')
      pillar.addColorStop(1, 'rgba(' + jc + ',' + (0.12 * luFade).toFixed(3) + ')')
      ctx.fillStyle = pillar
      ctx.beginPath()
      ctx.ellipse(0, -R * 1.8, R * (0.95 - luK * 0.25), R * 3.4, 0, 0, Math.PI * 2)
      ctx.fill()
      for (var ri = 0; ri < 2; ri++) {
        var rk = Math.max(0, Math.min(1, luK * 1.25 - ri * 0.22))
        if (rk <= 0) continue
        ctx.strokeStyle = 'rgba(' + jc + ',' + ((1 - rk) * 0.35).toFixed(3) + ')'
        ctx.lineWidth = 1.4 - ri * 0.4
        ctx.beginPath()
        ctx.ellipse(0, R * 1.42, R * (0.7 + rk * 2.6), R * (0.28 + rk * 1.0), 0, 0, Math.PI * 2)
        ctx.stroke()
      }
      for (var li = 0; li < 8; li++) {
        var la = li * (Math.PI * 2 / 8) + luAge * 2.2
        var lr = R * (0.8 + luK * 1.5)
        var lx = Math.cos(la) * lr
        var ly = R * 1.2 - luK * R * 3.6 + Math.sin(la * 2) * 4
        var lt = (1 - luK) * (0.5 + 0.5 * Math.sin(li * 2.7 + time * 9))
        ctx.fillStyle = 'rgba(255,255,255,' + (lt * 0.4).toFixed(3) + ')'
        ctx.beginPath(); ctx.arc(lx, ly, 1 + lt * 1.8, 0, Math.PI * 2); ctx.fill()
        ctx.fillStyle = 'rgba(' + jc + ',' + (lt * 0.3).toFixed(3) + ')'
        ctx.beginPath(); ctx.arc(lx, ly, 2 + lt * 2.6, 0, Math.PI * 2); ctx.fill()
      }
      ctx.restore()
    }

    // 低血量心跳警示圈：生命低于 30% 时脚下泛起粉红心跳光圈，提醒走位又不遮挡角色
    if (p.maxHp > 0 && p.hp / p.maxHp < 0.3 && p.hp > 0) {
      var beat = Math.pow(0.5 + 0.5 * Math.sin(time * 7), 2)
      ctx.save()
      ctx.strokeStyle = 'rgba(255,90,130,' + (0.18 + beat * 0.28).toFixed(3) + ')'
      ctx.lineWidth = 1.1 + beat * 0.7
      ctx.beginPath()
      ctx.ellipse(0, R * 1.42, R * (1.3 + beat * 0.22), R * (0.5 + beat * 0.08), 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  }

  root.MowRenderer = Renderer
})(typeof globalThis !== 'undefined' ? globalThis : this)
