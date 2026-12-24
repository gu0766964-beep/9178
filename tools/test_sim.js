/* 无头逻辑自测：node tools/test_sim.js */
'use strict'
var path = require('path')
var Sim = require(path.join(__dirname, '..', 'app', 'assets', 'game', 'sim.js'))

function run(name, opts) {
  var s = Sim.create({ seed: opts.seed || 12345, view: { w: 420, h: 820 } })
  var dt = 1 / 60
  var steps = Math.round((opts.seconds || 120) / dt)
  var picks = 0
  var maxEnemies = 0
  var errors = []
  var t0 = Date.now()
  for (var i = 0; i < steps; i++) {
    var t = s.time
    var input = opts.input ? opts.input(t, s) : { x: 0, y: 0 }
    Sim.step(s, dt, input)
    // 自动选择升级
    var guard = 0
    while (s.pending > 0 && guard++ < 10) {
      var ch = Sim.getChoices(s)
      if (!ch.length) break
      // 模拟玩家的偏好：优先新武器 > 武器强化 > 输出被动
      var rank = function (c) {
        if (c.kind === 'weapon_new') return 0
        if (c.kind === 'weapon_up') return 1
        if (c.key === 'atk' || c.key === 'cd') return 2
        return 3
      }
      ch.sort(function (a, b) { return rank(a) - rank(b) })
      Sim.applyUpgrade(s, ch[0].id)
      picks++
    }
    if (!isFinite(s.player.x) || !isFinite(s.player.hp)) {
      errors.push('NaN at t=' + s.time.toFixed(1))
      break
    }
    if (s.enemies.length > maxEnemies) maxEnemies = s.enemies.length
    if (s.over) break
    if (opts.stopAt && s.time >= opts.stopAt) break
  }
  var ms = Date.now() - t0
  var res = {
    name: name,
    survived: +s.time.toFixed(1),
    over: s.over,
    kills: s.stats.kills,
    level: s.player.level,
    picks: picks,
    hp: Math.round(s.player.hp),
    weapons: Sim.weaponSummary(s).map(function (w) { return w.name + w.level }).join(' '),
    passives: Sim.passiveSummary(s).map(function (p) { return p.name + p.level }).join(' '),
    maxEnemies: maxEnemies,
    simMs: ms,
    msPerStep: +(ms / Math.max(1, steps)).toFixed(3),
    errors: errors,
  }
  console.log(JSON.stringify(res))
  return res
}

console.log('--- 1) 站桩不操作（应当很快死亡）---')
var idle = run('idle', { seconds: 180, seed: 7 })

console.log('--- 2) 持续绕圈跑（应当活更久、有击杀和升级）---')
var circle = run('circle', {
  seconds: 240,
  seed: 99,
  input: function (t) {
    var a = t * 0.9
    return { x: Math.cos(a), y: Math.sin(a) }
  },
})

console.log('--- 3) 长时间挂机（难度曲线 / 稳定性）---')
var long = run('long', {
  seconds: 420,
  seed: 2024,
  input: function (t) {
    return { x: Math.cos(t * 0.31), y: Math.sin(t * 0.47) }
  },
})

console.log('--- 4) 逃逸机器人（模拟真人边跑边打）---')
var fleeSeeds = [11, 22, 33, 44]
var fleeResults = fleeSeeds.map(function (seed) {
  return run('flee-' + seed, {
    seconds: 400,
    seed: seed,
    input: function (t, s) {
      var p = s.player
      var fx = 0
      var fy = 0
      var es = s.enemies
      for (var i = 0; i < es.length; i++) {
        var e = es[i]
        if (e.hp <= 0) continue
        var dx = p.x - e.x
        var dy = p.y - e.y
        var d2 = dx * dx + dy * dy
        if (d2 > 260 * 260 || d2 < 0.001) continue
        var w = 1 / Math.max(1, d2)
        fx += dx * w
        fy += dy * w
      }
      var m = Math.hypot(fx, fy)
      if (m < 1e-6) return { x: Math.cos(t * 0.7), y: Math.sin(t * 0.7) }
      return { x: fx / m, y: fy / m }
    },
  })
})

var fail = 0
function check(cond, msg) {
  if (!cond) {
    console.log('FAIL: ' + msg)
    fail++
  } else {
    console.log('ok: ' + msg)
  }
}

check(idle.over === true, '站桩应当死亡（当前 ' + idle.survived + 's, hp=' + idle.hp + '）')
check(idle.survived > 4 && idle.survived < 150, '死亡时间处在合理区间 4~150s')
check(circle.kills > 30, '绕圈跑有击杀（' + circle.kills + '）')
check(circle.picks >= 3, '能够多次升级并应用强化（' + circle.picks + ' 次）')
check(circle.errors.length === 0, '无 NaN / 异常')
check(long.simMs / (420 / (1 / 60)) < 0.9, '单步耗时 < 0.9ms（' + long.msPerStep + 'ms）')
var bestFlee = fleeResults.reduce(function (a, b) { return a.survived > b.survived ? a : b })
var lvls = fleeResults.map(function (r) { return r.level }).join('/')
check(bestFlee.survived > 150, '逃逸机器人最好成绩 > 150s（' + bestFlee.survived + 's）')
check(Math.max.apply(null, fleeResults.map(function (r) { return r.kills })) > 150, '逃逸机器人击杀 > 150')
check(Math.max.apply(null, fleeResults.map(function (r) { return r.level })) >= 3, '逃逸机器人能升到 3 级以上（拾取范围改为 50 后早期升级变慢，' + lvls + '）')

console.log('--- 5) 新武器「月轮」往返切割 ---')
;(function () {
  var s = Sim.create({ seed: 4242, view: { w: 420, h: 820 } })
  s.weapons = { moon: { level: 1, timer: 0 } }
  s.weaponOrder = ['moon']
  s.waveActive = true // 阻止刷怪干扰
  s.spawnQueue = []
  var dummy = {
    id: 999001, type: 'slime', x: 150, y: 0, hp: 100000, maxHp: 100000, r: 14,
    speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
    kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
    kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
    dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0,
  }
  s.enemies.push(dummy)
  var hpStart = dummy.hp
  var hpAtTurn = null
  var sawMoon = false
  var caught = false
  for (var i = 0; i < 60 * 4; i++) {
    Sim.step(s, 1 / 60, { x: 0, y: 0 })
    var m = null
    for (var j = 0; j < s.bullets.length; j++) if (s.bullets[j].kind === 'moon') m = s.bullets[j]
    if (m) {
      sawMoon = true
      if (m.phase === 'back' && hpAtTurn === null) hpAtTurn = dummy.hp
    } else if (sawMoon && hpAtTurn !== null) { caught = true; break }
    if (s.pending > 0) { s.pending = 0; s.paused = false }
  }
  check(Sim.WEAPON_ORDER.indexOf('moon') >= 0, '月轮已进入武器池')
  check(sawMoon, '月轮能正常掷出')
  check(hpAtTurn !== null && hpAtTurn < hpStart, '月轮去程命中造成伤害（' + Math.round(hpStart - (hpAtTurn || hpStart)) + '）')
  check(caught, '月轮折返后被接回并消失')
  check(dummy.hp < (hpAtTurn || hpStart), '月轮返程对同一敌人再切一次（返程伤害 ' + Math.round((hpAtTurn || hpStart) - dummy.hp) + '）')
  check(Sim.WEAPONS.moon.stat(8).count > Sim.WEAPONS.moon.stat(1).count, '月轮升级增加数量')
})()

console.log('--- 6) 新武器「花瓣刃」螺旋扩散 ---')
;(function () {
  var s = Sim.create({ seed: 777, view: { w: 420, h: 820 } })
  s.weapons = { petal: { level: 1, timer: 0 } }
  s.weaponOrder = ['petal']
  s.waveActive = true
  s.spawnQueue = []
  var dummy = {
    id: 999002, type: 'slime', x: 120, y: 0, hp: 100000, maxHp: 100000, r: 30,
    speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
    kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
    kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
    dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0,
  }
  s.enemies.push(dummy)
  var hpStart = dummy.hp
  var maxPetals = 0
  var curved = false
  var firstVx = null
  for (var i = 0; i < 60 * 3; i++) {
    Sim.step(s, 1 / 60, { x: 0, y: 0 })
    var n = 0
    for (var j = 0; j < s.bullets.length; j++) {
      var b = s.bullets[j]
      if (b.kind !== 'petal') continue
      n++
      if (firstVx === null) firstVx = b.vx
      else if (Math.abs(b.vx - firstVx) > 40) curved = true
    }
    if (n > maxPetals) maxPetals = n
    if (s.pending > 0) { s.pending = 0; s.paused = false }
  }
  check(Sim.WEAPON_ORDER.indexOf('petal') >= 0, '花瓣刃已进入武器池')
  check(maxPetals >= Sim.WEAPONS.petal.stat(1).count, '花瓣刃一轮旋出 ' + maxPetals + ' 片')
  check(curved, '花瓣刃弹道螺旋偏转')
  check(dummy.hp < hpStart, '花瓣刃命中造成伤害（' + Math.round(hpStart - dummy.hp) + '）')
  check(Sim.WEAPONS.petal.stat(8).count > Sim.WEAPONS.petal.stat(1).count, '花瓣刃升级增加数量')
})()

console.log('--- 7) 新被动「霜缚」命中减速 ---')
;(function () {
  function mk(frost) {
    var s = Sim.create({ seed: 42, view: { w: 420, h: 820 } })
    s.passives.frost = frost
    s.waveActive = true; s.spawnQueue = []
    s.player.x = 0; s.player.y = 0
    var e = { id: 999003, type: 'slime', x: 300, y: 0, hp: 100000, maxHp: 100000, r: 12,
      speed: 100, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
    s.enemies.push(e)
    return { s: s, e: e }
  }
  var a = mk(0), b = mk(6)
  Sim.damageEnemy(b.s, b.e, 10, 0, 0, 'knife')
  check(b.e.frostT > 0 && b.e.frostLvl === 6, '霜缚命中附带减速状态')
  check(!a.e.frostT, '无霜缚不附带减速')
  for (var i = 0; i < 30; i++) { Sim.step(a.s, 1/60, {x:0,y:0}); Sim.step(b.s, 1/60, {x:0,y:0}) }
  check(b.e.x > a.e.x + 3, '霜缚敌人移动更慢（' + Math.round(a.e.x) + ' vs ' + Math.round(b.e.x) + '）')
  check(Sim.PASSIVES.frost && Sim.PASSIVES.frost.max === 6, '霜缚已进入被动池')
})()


console.log('--- 8) 新被动「灼华」命中点燃 ---')
;(function () {
  function mk(burn) {
    var s = Sim.create({ seed: 43, view: { w: 420, h: 820 } })
    s.passives.burn = burn
    s.weapons = {}; s.weaponOrder = []
    s.waveActive = true; s.spawnQueue = []
    s.player.x = 0; s.player.y = 0
    var e = { id: 999004, type: 'slime', x: 300, y: 0, hp: 100000, maxHp: 100000, r: 12,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
    s.enemies.push(e)
    return { s: s, e: e }
  }
  var a = mk(0), b = mk(6)
  Sim.damageEnemy(a.s, a.e, 10, 0, 0, 'knife')
  Sim.damageEnemy(b.s, b.e, 10, 0, 0, 'knife')
  check(b.e.burnT > 0 && b.e.burnLvl === 6, '灼华命中附带点燃状态')
  check(!a.e.burnT, '无灼华不点燃')
  var hpA = a.e.hp, hpB = b.e.hp
  for (var i = 0; i < 120; i++) { Sim.step(a.s, 1/60, {x:0,y:0}); Sim.step(b.s, 1/60, {x:0,y:0}) }
  check(b.e.hp < hpB - 20, '灼华持续灼烧掉血（2秒 ' + Math.round(hpB - b.e.hp) + '）')
  check(Math.abs(a.e.hp - hpA) < 0.001, '无灼华敌人不持续掉血')
  check(Sim.PASSIVES.burn && Sim.PASSIVES.burn.max === 6, '灼华已进入被动池')
})()

console.log(fail === 0 ? '\nALL PASS' : '\n' + fail + ' FAILURES')
process.exit(fail === 0 ? 0 : 1)
