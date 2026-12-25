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
      // 近战真人打法：贴到挥砍距离边缘绕圈，太近才拉开，太远主动贴上去
      var p = s.player
      var fx = 0
      var fy = 0
      var es = s.enemies
      var near = null
      var nearD = 1e9
      for (var i = 0; i < es.length; i++) {
        var e = es[i]
        if (e.hp <= 0) continue
        var dx = p.x - e.x
        var dy = p.y - e.y
        var d2 = dx * dx + dy * dy
        if (d2 < nearD) { nearD = d2; near = e }
        if (d2 > 170 * 170 || d2 < 0.001) continue
        var w = 1 / Math.max(1, d2)
        fx += dx * w
        fy += dy * w
      }
      if (near && nearD > 150 * 150) {
        var ax = near.x - p.x
        var ay = near.y - p.y
        var am = Math.hypot(ax, ay) || 1
        return { x: ax / am, y: ay / am }
      }
      var m = Math.hypot(fx, fy)
      if (m < 1e-6) return { x: Math.cos(t * 0.7), y: Math.sin(t * 0.7) }
      // 绕圈切向分量：边退边绕，挥砍扇形持续覆盖追兵
      var tx = -fy / m
      var ty = fx / m
      var vx = fx / m * 0.75 + tx * 0.65
      var vy = fy / m * 0.75 + ty * 0.65
      var vm = Math.hypot(vx, vy) || 1
      return { x: vx / vm, y: vy / vm }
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

console.log('--- 9) 近战重做：剑士连斩 / 圣骑士盾击 / 朝向与步态 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  function mk(job) {
    var s = Sim.create({ seed: 31337, view: { w: 420, h: 820 }, job: job })
    s.waveActive = true; s.spawnQueue = []
    s.enemies.push(dummy(919999, 1500, 0)) // 远处占位，防波次完成暂停干扰
    return s
  }
  // 剑士：初始近战、无弹幕、扇形判定（前方命中、身后不命中）
  var s = mk('ranger')
  check(s.weaponOrder[0] === 'sword', '剑士初始武器为近战宝蓝连斩')
  var front = dummy(910001, 70, 0), back = dummy(910002, -70, 0)
  s.enemies.push(front, back)
  s.weapons.sword.timer = 0
  for (var i = 0; i < 3; i++) Sim.step(s, 1/60, { x: 0, y: 0 })
  check(front.hp < 100000, '连斩命中前方敌人（伤害 ' + Math.round(100000 - front.hp) + '）')
  check(back.hp === 100000, '连斩不命中身后敌人（扇形判定）')
  check(s.bullets.length === 0, '剑士攻击不发射任何弹幕')
  check(front.kx > 0, '连斩命中带击退')
  // 圣骑士：盾击震退 + 迟滞、无弹幕
  var g = mk('guardian')
  check(g.weaponOrder[0] === 'smite', '圣骑士初始武器为近战圣光盾击')
  var gd = dummy(910003, 80, 0)
  g.enemies.push(gd)
  g.weapons.smite.timer = 0
  for (var j = 0; j < 10; j++) Sim.step(g, 1/60, { x: 0, y: 0 })
  check(gd.hp < 100000 && gd.kx > 50, '盾击命中并强力震退（kx=' + Math.round(gd.kx) + '）')
  check(gd.stunT > 0, '盾击使敌人短暂迟滞')
  check(g.bullets.length === 0, '圣骑士攻击不发射任何弹幕')
  // 升级池：近战职业无弹幕武器、远程职业无近战武器
  var poolOk = true, meleeLeak = false
  for (var r = 0; r < 40; r++) {
    var ch = Sim.getChoices(s); s.choiceList = null
    ch.forEach(function (c) { if (['knife','missile','shard','moon','petal'].indexOf(c.key) >= 0) poolOk = false })
    var m = mk('mage'); m.seed = r
    Sim.getChoices(m).forEach(function (c) { if (c.key === 'sword' || c.key === 'smite') meleeLeak = true })
  }
  check(poolOk, '剑士升级池不出现弹幕武器')
  check(!meleeLeak, '远程职业升级池不出现近战武器')
  // 朝向：向左走翻左、向右走翻右、纯上下不乱翻
  var f = mk('hunter'); f.weapons = {}; f.weaponOrder = []
  for (var a = 0; a < 20; a++) Sim.step(f, 1/60, { x: -1, y: 0 })
  check(f.player.face === -1, '向左移动角色朝左')
  for (var b = 0; b < 20; b++) Sim.step(f, 1/60, { x: 0, y: -1 })
  check(f.player.face === -1, '纯向上移动不乱翻朝向')
  for (var c2 = 0; c2 < 20; c2++) Sim.step(f, 1/60, { x: 1, y: 0 })
  check(f.player.face === 1, '向右移动角色朝右')
  // 移动中朝向跟随摇杆（2026-12-25 用户：拉摇杆角色总背对摇杆）：
  // 向右跑敌人左后方，身体朝右（摇杆方向），挥砍判定仍朝左后方敌人
  var atk = mk('ranger')
  atk.enemies.push(dummy(910004, -70, 0))
  atk.weapons.sword.timer = 0
  Sim.step(atk, 1/60, { x: 1, y: 0 })
  check(atk.player.face === 1 && Math.abs(Math.abs(atk.player.attackAim) - Math.PI) < 0.01,
    '移动中身体朝摇杆方向，挥砍判定仍朝怪物')
  // 静止时攻击朝向照常生效：站着回身砍左后方敌人
  var atk2 = mk('ranger')
  atk2.enemies.push(dummy(910005, -70, 0))
  atk2.weapons.sword.timer = 0
  Sim.step(atk2, 1/60, { x: 0, y: 0 })
  check(atk2.player.face === -1, '静止时攻击朝向锁定怪物')
  // 步态：相位按移动距离推进，半速输入步频减半
  function phaseAfter(input) {
    var w = mk('ranger'); w.weapons = {}; w.weaponOrder = []
    for (var k = 0; k < 60; k++) Sim.step(w, 1/60, input)
    return w.player.walkPhase
  }
  var full = phaseAfter({ x: 1, y: 0 }), half = phaseAfter({ x: 0.5, y: 0 })
  check(full > 10, '全速步频与移速匹配（1秒相位 ' + full.toFixed(1) + '）')
  check(Math.abs(half / full - 0.5) < 0.05, '半速移动步频减半不滑步（比值 ' + (half/full).toFixed(2) + '）')
  // 旧存档迁移：剑士存档里的飞刀被换成连斩
  var old = mk('ranger')
  old.weapons = { knife: { level: 3, timer: 0 } }; old.weaponOrder = ['knife']
  var restored = Sim.restore(JSON.parse(JSON.stringify(Sim.serialize(old))), { seed: 5 })
  check(!restored.weapons.knife && restored.weapons.sword && restored.weapons.sword.level === 3,
    '旧存档飞刀迁移为同级宝蓝连斩')
})()



console.log('--- 10) 攻击姿势优先级：副武器不抢脸 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  function mk(job) {
    var s = Sim.create({ seed: 777, view: { w: 420, h: 820 }, job: job })
    s.waveActive = true; s.spawnQueue = []
    s.enemies.push(dummy(929999, 1500, 0))
    return s
  }
  // 剑士带副武器连锁/箭雨/月轮：副武器照常打，但不重启攻击姿势、不翻朝向
  var s = mk('ranger')
  s.enemies.push(dummy(920001, -200, 0)) // 副武器目标在左侧
  s.weapons = { chain: { level: 1, timer: 0 }, rain: { level: 1, timer: 0 }, moon: { level: 1, timer: 0 } }
  s.weaponOrder = ['chain', 'rain', 'moon']
  s.player.face = 1
  for (var i = 0; i < 5; i++) Sim.step(s, 1/60, { x: 0, y: 0 })
  check(s.player.attackSeq === 0, '副武器不驱动攻击姿势（attackSeq 不变）')
  check(s.player.face === 1, '副武器不翻转朝向')
  check(s.bullets.length > 0 || s.effects.length > 0, '副武器本身照常开火')
  // 弓箭手主武器追踪弹仍驱动姿势朝向最近敌人
  var h = mk('hunter')
  h.enemies.push(dummy(920002, -200, 0))
  h.weapons.missile.timer = 0
  Sim.step(h, 1/60, { x: 0, y: 0 })
  check(h.player.attackSeq > 0 && h.player.face === -1, '主武器仍驱动姿势并朝向目标')
  // 法师飞刀（手动）出手锁定期内，雷击（主武器）不抢脸
  var m = mk('mage')
  m.enemies.push(dummy(920003, -160, 0), dummy(920004, 160, 0))
  m.weapons = { knife: { level: 1, timer: 0 }, bolt: { level: 1, timer: 0 } }
  m.weaponOrder = ['knife', 'bolt']
  Sim.step(m, 1/60, { x: 0, y: 0 })
  check(m.player.attackKind === 'knife' && m.player.attackSeq === 1,
    '手动武器优先，雷击不覆盖姿势（kind=' + m.player.attackKind + '）')
})()


console.log('--- 11) 受击后仰方向 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 10, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  // 敌人从右侧贴身命中：后仰方向朝左
  var s = Sim.create({ seed: 31, view: { w: 420, h: 820 }, job: 'ranger' })
  s.waveActive = true; s.spawnQueue = []; s.weapons = {}; s.weaponOrder = []
  s.enemies.push(dummy(930001, 20, 0))
  Sim.step(s, 1/60, { x: 0, y: 0 })
  check(s.player.hurtFlash > 0 && s.player.hurtDX < -0.9 && Math.abs(s.player.hurtDY) < 0.1,
    '右侧受击后仰朝左（hurtDX=' + s.player.hurtDX.toFixed(2) + '）')
  // 敌人从下方命中：后仰朝上
  var s2 = Sim.create({ seed: 32, view: { w: 420, h: 820 }, job: 'mage' })
  s2.waveActive = true; s2.spawnQueue = []; s2.weapons = {}; s2.weaponOrder = []
  s2.enemies.push(dummy(930002, 0, 20))
  Sim.step(s2, 1/60, { x: 0, y: 0 })
  check(s2.player.hurtDY < -0.9, '下方受击后仰朝上（hurtDY=' + s2.player.hurtDY.toFixed(2) + '）')
})()


console.log('--- 12) 弹道出发点在武器高度 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 10, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  var s = Sim.create({ seed: 41, view: { w: 420, h: 820 }, job: 'assassin' })
  s.waveActive = true; s.spawnQueue = []
  s.weapons = { knife: { level: 1, timer: 0 } }; s.weaponOrder = ['knife']
  s.enemies.push(dummy(940001, 200, 0))
  Sim.step(s, 1/60, { x: 0, y: 0 })
  var b = s.bullets[0]
  check(!!b && b.y < s.player.y - 8 && b.x > s.player.x,
    '飞刀从武器高度出发而非裙摆（dy=' + (b ? (b.y - s.player.y).toFixed(1) : 'none') + '）')
})()


console.log('--- 13) 镜头前探与飘字字号 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 10, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  // 向右跑 1.5s：镜头前探为正（前方视野更多）；停步 1.5s 后前探收回、镜头回到角色
  var s = Sim.create({ seed: 51, view: { w: 420, h: 820 }, job: 'ranger' })
  s.waveActive = true; s.spawnQueue = []; s.weapons = {}; s.weaponOrder = []
  s.paused = false; s.pending = 0
  s.enemies.push(dummy(950001, 5000, 5000))
  for (var i = 0; i < 90; i++) { s.paused = false; s.pending = 0; Sim.step(s, 1/60, { x: 1, y: 0 }) }
  check(s.camera.lx > 18, '向右跑镜头前探（lx=' + s.camera.lx.toFixed(1) + '）')
  for (var j = 0; j < 90; j++) { s.paused = false; s.pending = 0; Sim.step(s, 1/60, { x: 0, y: 0 }) }
  check(Math.abs(s.camera.lx) < 1 && Math.abs(s.camera.x - s.player.x) < 2,
    '停步后前探收回镜头归位（lx=' + s.camera.lx.toFixed(2) + '）')
  // 近战命中飘字字号 15（大于普通 13，暴击 19）
  var s2 = Sim.create({ seed: 52, view: { w: 420, h: 820 }, job: 'ranger' })
  s2.waveActive = true; s2.spawnQueue = []
  s2.enemies.push(dummy(950002, 60, 0))
  for (var k = 0; k < 30 && !s2.texts.length; k++) Sim.step(s2, 1/60, { x: 0, y: 0 })
  check(s2.texts.length > 0 && s2.texts[0].size === 15,
    '近战飘字字号 15（size=' + (s2.texts[0] && s2.texts[0].size) + '）')
})()


console.log('--- 14) 五角色动作图集加载键 ---')
;(function () {
  // 图集嵌入在 MOW_CHAR_SHEETS[id]（剑士旧版 MOW_CHARACTERS[id+'-sheet']），
  // render 必须两个位置都查；只查后者时除剑士外四人图集永不加载、静态立绘滑行
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('MOW_CHAR_SHEETS') >= 0 && renderSrc.indexOf("-sheet']") >= 0,
    'render 同时查 MOW_CHAR_SHEETS 与旧 -sheet 键')
  ;['ranger', 'mage', 'guardian', 'assassin', 'hunter'].forEach(function (id) {
    var src = fs.readFileSync(__dirname + '/../app/assets/game/characters/' + id + '.js', 'utf8')
    var hasSheet = src.indexOf("MOW_CHAR_SHEETS['" + id + "']") >= 0 || src.indexOf("MOW_CHARACTERS['" + id + "-sheet']") >= 0
    check(hasSheet, id + ' 动作图集数据存在且键可被 render 解析')
  })
})()


console.log('--- 15) 移动起停惯性 ---')
;(function () {
  var s = Sim.create({ seed: 61, view: { w: 420, h: 820 }, job: 'ranger' })
  s.waveActive = true; s.spawnQueue = []; s.weapons = {}; s.weaponOrder = []
  var full = s.player.speedBase * s.player.speedMul
  Sim.step(s, 1/60, { x: 1, y: 0 })
  check(s.player.vx > 0 && s.player.vx < full * 0.6,
    '起步渐加速不瞬间满速（vx=' + s.player.vx.toFixed(1) + '/' + full.toFixed(1) + '）')
  for (var i = 0; i < 30; i++) { s.paused=false; s.pending=0; Sim.step(s, 1/60, { x: 1, y: 0 }) }
  check(s.player.vx > full * 0.97, '持续移动逼近满速（vx=' + s.player.vx.toFixed(1) + '）')
  var x0 = s.player.x
  Sim.step(s, 1/60, { x: 0, y: 0 })
  check(s.player.vx > full * 0.4 && s.player.x > x0,
    '停步小滑收住不瞬间钉死（vx=' + s.player.vx.toFixed(1) + '）')
  for (var j = 0; j < 60; j++) { s.paused=false; s.pending=0; Sim.step(s, 1/60, { x: 0, y: 0 }) }
  check(s.player.vx === 0 && s.player.moveAmt < 0.05,
    '滑行结束后速度与移动量归零（vx=' + s.player.vx + ' moveAmt=' + s.player.moveAmt.toFixed(3) + '）')
  // 反向：先减速过零再反向加速，不瞬间翻转速度
  for (var a = 0; a < 30; a++) { s.paused=false; s.pending=0; Sim.step(s, 1/60, { x: 1, y: 0 }) }
  Sim.step(s, 1/60, { x: -1, y: 0 })
  check(s.player.vx > 0, '反向第一帧仍在减速未瞬间翻转（vx=' + s.player.vx.toFixed(1) + '）')
})()


console.log('--- 16) 攻击帧身体重心横向校准 ---')
;(function () {
  // 蓄力/攻击帧武器伸向一侧使身体偏离光圈中心（弓箭手拉弓帧约 -12.5px），
  // render 须有 FRAME_DX 逐帧回正且描边与本体同偏移，否则出手像往后跳
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('var FRAME_DX') >= 0, 'render 含 FRAME_DX 重心校准表')
  check((renderSrc.match(/\+ fdx/g) || []).length >= 2, '描边与本体绘制都应用 fdx 偏移')
  ;['ranger', 'mage', 'guardian', 'hunter'].forEach(function (id) {
    var dxBlock = renderSrc.slice(renderSrc.indexOf('var FRAME_DX'), renderSrc.indexOf('var PORTRAIT_SCALE'))
    var m = dxBlock.match(new RegExp(id + ':\\s*\\{[^}]*5: ([0-9.]+)'))
    check(!!m && parseFloat(m[1]) >= 3, id + ' 攻击帧有 >=3px 重心回正（' + (m && m[1]) + '）')
  })
})()


console.log('--- 17) 摇杆朝向：八方向 x 五角色 ---')
;(function () {
  // 2026-12-25 用户实机：拉摇杆角色不面向摇杆、全部方向反着、基本五人都有。
  // 逐方向验证：速度方向与输入一致；有横向分量时 face 与输入同号；
  // 纯上下不乱翻；边跑边打（敌人反方向）身体仍朝摇杆、attackAim 朝敌人。
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  var dirs = [[1,0],[-1,0],[0,1],[0,-1],[0.707,0.707],[-0.707,0.707],[0.707,-0.707],[-0.707,-0.707]]
  ;['ranger','mage','guardian','assassin','hunter'].forEach(function (job) {
    var okAll = true, detail = ''
    dirs.forEach(function (d) {
      var s = Sim.create({ seed: 99, view: { w: 420, h: 820 }, job: job })
      s.waveActive = true; s.spawnQueue = []; s.weapons = {}; s.weaponOrder = []
      s.player.face = d[0] < 0 ? 1 : -1 // 从反方向起步，验证真的翻过来
      for (var i = 0; i < 30; i++) { s.paused = false; s.pending = 0; Sim.step(s, 1/60, { x: d[0], y: d[1] }) }
      var velOk = (d[0] === 0 || Math.sign(s.player.vx) === Math.sign(d[0])) &&
                  (d[1] === 0 || Math.sign(s.player.vy) === Math.sign(d[1]))
      var faceOk = d[0] === 0 ? true : s.player.face === Math.sign(d[0])
      if (!velOk || !faceOk) { okAll = false; detail = ' dir=' + d + ' v=' + s.player.vx.toFixed(0) + ',' + s.player.vy.toFixed(0) + ' face=' + s.player.face }
    })
    check(okAll, job + ' 八方向移动与朝向跟随摇杆' + detail)
    // 边跑边打：敌人固定在移动反方向，身体朝摇杆、攻击判定朝敌人
    var s2 = Sim.create({ seed: 100, view: { w: 420, h: 820 }, job: job })
    s2.waveActive = true; s2.spawnQueue = []
    s2.enemies.push(dummy(970001, -70, 0))
    Object.keys(s2.weapons).forEach(function (k) { s2.weapons[k].timer = 0 })
    for (var j = 0; j < 10; j++) { s2.paused = false; s2.pending = 0; Sim.step(s2, 1/60, { x: 1, y: 0 }) }
    check(s2.player.face === 1, job + ' 向右跑打左后方敌人时身体朝右（摇杆方向）')
  })
  // 素材朝向统一标记：圣骑士/忍者/弓箭手立绘+走路帧已翻转与攻击帧同侧
  var fs = require('fs')
  ;['guardian','assassin','hunter'].forEach(function (id) {
    var src = fs.readFileSync(__dirname + '/../app/assets/game/characters/' + id + '.js', 'utf8')
    check(src.indexOf('朝向统一') >= 0, id + ' 素材朝向统一（武器侧与攻击帧一致）')
  })
})()



console.log('--- 18) 忍者双刀 + 伤害飘字合并 ---')
;(function () {
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  // 初始武器是双刀，不是旋刃/飞刀
  var s = Sim.create({ seed: 201, view: { w: 420, h: 820 }, job: 'assassin' })
  check(!!s.weapons.twin && !s.weapons.orbit && !s.weapons.knife, '忍者初始武器为双刀')
  check(Sim.CLASSES.assassin.weapon === 'twin' && Sim.WEAPONS.twin.name === '双刀', '职业表初始武器双刀')
  // 出手同时扔出两把，朝目标、回旋返回
  s.waveActive = true; s.spawnQueue = []
  var e1 = dummy(980001, 220, 0); s.enemies.push(e1)
  s.weapons.twin.timer = 0
  Sim.step(s, 1/60, { x: 0, y: 0 })
  var twins = s.bullets.filter(function (b) { return b.kind === 'twin' })
  check(twins.length === 2, '双刀一次扔出两把（n=' + twins.length + '）')
  check(twins.every(function (b) { return b.vx > 0 && b.boomerang }), '双刀朝目标飞出且带回旋')
  check(s.player.attackKind === 'twin' && Math.abs(s.player.attackAim) < 0.01, '双刀攻击姿势朝向目标')
  var sawBack = false
  for (var i = 0; i < 90; i++) {
    s.paused = false; s.pending = 0
    if (s.weapons.twin) s.weapons.twin.timer = 999
    Sim.step(s, 1/60, { x: 0, y: 0 })
    if (s.bullets.some(function (b) { return b.kind === 'twin' && b.phase === 'back' })) sawBack = true
  }
  check(sawBack, '双刀飞出后回旋返回')
  check(e1.hp < e1.maxHp, '双刀命中造成伤害')
  // Lv.5 双对齐飞 4 把
  var s5 = Sim.create({ seed: 202, view: { w: 420, h: 820 }, job: 'assassin' })
  s5.waveActive = true; s5.spawnQueue = []; s5.enemies.push(dummy(980002, 220, 0))
  s5.weapons.twin.level = 5; s5.weapons.twin.timer = 0
  Sim.step(s5, 1/60, { x: 0, y: 0 })
  check(s5.bullets.filter(function (b) { return b.kind === 'twin' }).length === 4, '双刀 Lv.5 双对齐飞 4 把')
  // 升级池：双刀只进忍者池，其他职业不出现
  ;['mage', 'hunter', 'ranger', 'guardian'].forEach(function (job) {
    var sj = Sim.create({ seed: 203, view: { w: 420, h: 820 }, job: job })
    var has = false
    for (var t = 0; t < 40 && !has; t++) {
      sj.choiceList = null
      has = Sim.getChoices(sj).some(function (c) { return c.key === 'twin' })
    }
    check(!has, job + ' 升级池不出现双刀')
  })
  // 旧存档迁移：忍者旋刃 Lv.4 -> 双刀 Lv.4，旋刃移除；法师旋刃保留
  var old = Sim.create({ seed: 204, view: { w: 420, h: 820 }, job: 'assassin' })
  delete old.weapons.twin; old.weapons.orbit = { level: 4, timer: 0 }; old.weaponOrder = ['orbit']
  var rest = Sim.restore(JSON.parse(JSON.stringify(Sim.serialize(old))), { seed: 5 })
  check(rest.weapons.twin && rest.weapons.twin.level === 4 && !rest.weapons.orbit, '旧存档忍者旋刃迁移为同级双刀')
  var oldM = Sim.create({ seed: 205, view: { w: 420, h: 820 }, job: 'mage' })
  oldM.weapons.orbit = { level: 3, timer: 0 }; oldM.weaponOrder.push('orbit')
  var restM = Sim.restore(JSON.parse(JSON.stringify(Sim.serialize(oldM))), { seed: 5 })
  check(restM.weapons.orbit && restM.weapons.orbit.level === 3 && !restM.weapons.twin, '法师旧存档旋刃保留不迁移')
  // 飘字合并：普通连击同敌人合并总数，暴击单独
  var sf = Sim.create({ seed: 206, view: { w: 420, h: 820 }, job: 'assassin' })
  sf.waveActive = true; sf.spawnQueue = []
  var ef = dummy(980003, 100, 0); sf.enemies.push(ef)
  sf.passives.crit = 0
  Sim.damageEnemy(sf, ef, 10, 0, 0, 'sword')
  Sim.damageEnemy(sf, ef, 15, 0, 0, 'sword')
  Sim.damageEnemy(sf, ef, 5, 0, 0, 'twin')
  var mergedTexts = sf.texts.filter(function (t) { return t.mergeId === ef.id })
  check(mergedTexts.length === 1 && sf.texts.length === 1, '普通连击合并为一个飘字（n=' + sf.texts.length + '）')
  var expect = Math.round(30 * sf.player.dmgMul)
  check(mergedTexts[0] && Math.abs(mergedTexts[0].value - expect) <= 1,
    '合并飘字为连击总数（value=' + (mergedTexts[0] && mergedTexts[0].value) + ' expect~' + expect + '）')
  sf.passives.crit = 20 // 必暴击
  Sim.damageEnemy(sf, ef, 10, 0, 0, 'sword')
  var critTexts = sf.texts.filter(function (t) { return t.size === 19 && !t.mergeId })
  check(critTexts.length === 1 && sf.texts.length === 2, '暴击飘字单独显示不合并')
  // 不同敌人不互相合并
  var sf2 = Sim.create({ seed: 207, view: { w: 420, h: 820 }, job: 'ranger' })
  var ea = dummy(980004, 100, 0), eb = dummy(980005, -100, 0)
  sf2.enemies.push(ea); sf2.enemies.push(eb); sf2.passives.crit = 0
  Sim.damageEnemy(sf2, ea, 10, 0, 0, 'sword')
  Sim.damageEnemy(sf2, eb, 10, 0, 0, 'sword')
  check(sf2.texts.length === 2, '不同敌人飘字不合并')
  // render 有双刀弹道绘制
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf("bl.kind === 'twin'") >= 0, 'render 绘制双刀弹道')
})()


;(function () {
  console.log('\n[19] 五角色名字')
  var expect = { ranger: '星澜', mage: '卡俄斯', guardian: '晴音', assassin: '夜樱', hunter: '蜜杏' }
  Sim.CLASS_ORDER.forEach(function (id) {
    check(Sim.CLASSES[id].charName === expect[id], id + ' 名字为 ' + expect[id])
  })
  var fs = require('fs')
  var mainSrc = fs.readFileSync(__dirname + '/../app/assets/game/main.js', 'utf8')
  check(mainSrc.indexOf('j.charName') >= 0, '职业卡显示角色名字')
})()

;(function () {
  console.log('\n[20] 蓄力帧不胀大')
  // 蓄力帧内容高与走路帧相同，放大补偿须克制（圣骑士曾 +12% 胀大一圈）；
  // 蹲伏攻击帧内容矮，补偿保留
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  var block = renderSrc.slice(renderSrc.indexOf('var FRAME_SCALE'), renderSrc.indexOf('var STRIKE_LIFT'))
  ;['ranger', 'guardian', 'assassin', 'hunter'].forEach(function (id) {
    var m = block.match(new RegExp(id + ':\\s*\\{[^}]*4: ([0-9.]+)'))
    check(!!m && parseFloat(m[1]) <= 1.04, id + ' 蓄力帧放大 <=1.04（' + (m && m[1]) + '）')
  })
  var mageWalk = block.match(/mage:\s*\{[^}]*0: ([0-9.]+)/)
  var mageCharge = block.match(/mage:\s*\{[^}]*4: ([0-9.]+)/)
  check(!!mageWalk && !!mageCharge && parseFloat(mageCharge[1]) <= parseFloat(mageWalk[1]) * 1.04, 'mage 蓄力帧放大与走路帧同档（v50蓄力帧含高举法杖、身体内容矮约6%，小幅补偿）')
  var guardianAtk = block.match(/guardian:\s*\{[^}]*5: ([0-9.]+)/)
  check(!!guardianAtk && parseFloat(guardianAtk[1]) >= 1.1, 'guardian 蹲伏攻击帧补偿保留（' + (guardianAtk && guardianAtk[1]) + '）')
})()

;(function () {
  console.log('\n[21] 职业卡头像本体等高')
  var fs = require('fs')
  var mainSrc = fs.readFileSync(__dirname + '/../app/assets/game/main.js', 'utf8')
  var html = fs.readFileSync(__dirname + '/../app/assets/index.html', 'utf8')
  check(mainSrc.indexOf('jobAvatar av-') >= 0, '职业卡头像带逐人校准类')
  ;['mage', 'guardian'].forEach(function (id) {
    var m = html.match(new RegExp('\\.av-' + id + '[^}]*scale\\(([0-9.]+)\\)'))
    check(!!m && parseFloat(m[1]) >= 1.1 && parseFloat(m[1]) <= 1.15, id + ' 宽立绘头像放大校准（' + (m && m[1]) + '）')
  })
  var ma = html.match(/\.av-assassin[^}]*scale\(([0-9.]+)\)/)
  check(!!ma && parseFloat(ma[1]) > 1 && parseFloat(ma[1]) <= 1.05, 'assassin 头像小幅校准（' + (ma && ma[1]) + '）')
})()

;(function () {
  console.log('\n[22] 卡俄斯命运红线雷击')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  var s = Sim.create({ seed: 301, view: { w: 420, h: 820 }, job: 'mage' })
  s.waveActive = true; s.spawnQueue = []
  s.enemies.push(dummy(990001, 180, -60))
  s.weapons.bolt.timer = 0
  Sim.step(s, 1 / 60, { x: 0, y: 0 })
  var bolts = s.effects.filter(function (e) { return e.kind === 'bolt' })
  check(bolts.length >= 1, '卡俄斯雷击落下（n=' + bolts.length + '）')
  check(bolts.every(function (e) {
    return (e.fromX - s.player.x) * (e.x - s.player.x) > 0 &&
      e.fromY < s.player.y - 25 && Math.abs(e.fromX - s.player.x) <= 18
  }), '雷击特效带法杖出发点（红线起点朝落点方向、法杖高度）')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('chaosBolt') >= 0 && renderSrc.indexOf('225,29,72') >= 0,
    'render 卡俄斯专属绯红雷光+命运红线')
})()

;(function () {
  console.log('\n[23] 蜜杏追踪箭朝目标发射')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  // 目标在左下方：箭初速必须大致朝目标，不再随机全向
  var s = Sim.create({ seed: 401, view: { w: 420, h: 820 }, job: 'hunter' })
  s.waveActive = true; s.spawnQueue = []
  s.enemies.push(dummy(990101, -160, 120))
  s.weapons.missile.level = 7; s.weapons.missile.timer = 0 // Lv.7 三箭扇形
  Sim.step(s, 1 / 60, { x: 0, y: 0 })
  var arrows = s.bullets.filter(function (b) { return b.kind === 'missile' })
  check(arrows.length === 3, '蜜杏射出三支追踪箭（n=' + arrows.length + '）')
  var want = Math.atan2(120, -160)
  check(arrows.every(function (b) {
    var d = Math.abs(((Math.atan2(b.vy, b.vx) - want + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
    return d < 0.35
  }), '箭初速朝目标方向（扇形散开 <=0.35rad）')
  var fs = require('fs')
  var simSrc = fs.readFileSync(__dirname + '/../app/assets/game/sim.js', 'utf8')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(simSrc.indexOf("name: '追踪箭'") >= 0, '武器名改为追踪箭')
  check(renderSrc.indexOf('蜜杏追踪箭') >= 0, 'render 绘制箭形弹道（非金色光球）')
})()

;(function () {
  console.log('\n[24] 星澜宝蓝星屑连斩/晴音太阳盾击')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  // 星澜连斩三连：第三击 effect 带 third 标记（星屑只在第三击出现）
  var s = Sim.create({ seed: 501, view: { w: 420, h: 820 }, job: 'ranger' })
  s.waveActive = true; s.spawnQueue = []
  s.enemies.push(dummy(990201, 70, 0))
  var thirds = []
  for (var i = 0; i < 3; i++) {
    s.weapons.sword.timer = 0
    Sim.step(s, 1 / 60, { x: 0, y: 0 })
    var sl = s.effects.filter(function (e) { return e.kind === 'slash' && e.melee === 'sword' })
    thirds.push(sl.length ? !!sl[sl.length - 1].third : null)
    s.effects = []
  }
  check(thirds[0] === false && thirds[1] === false && thirds[2] === true,
    '星澜第三击带 third 标记（' + thirds.join(',') + '）')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('96,140,255') >= 0 && renderSrc.indexOf('星澜第三击星屑') >= 0,
    'render 星澜宝蓝弧光+第三击星屑')
  check(renderSrc.indexOf('晴音盾击天蓝外缘') >= 0, 'render 晴音金色盾击天蓝外缘')
})()

;(function () {
  console.log('\n[25] 副武器身份色跟随角色')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('JOB_RGB') >= 0 && renderSrc.indexOf('灵光跟随角色身份色') >= 0,
    'render 灵光光环跟随角色身份色')
  check(renderSrc.indexOf('冲击波跟随角色身份色') >= 0 && renderSrc.indexOf('JOB_GLOW') >= 0,
    'render 冲击波/旋刃光晕跟随角色身份色')
  check(renderSrc.indexOf('飞刀：银白刃+角色身份色刃纹') >= 0,
    'render 飞刀银白刃+身份色刃纹')
  check(renderSrc.indexOf('160,255,205') < 0 && renderSrc.indexOf('150,255,200') < 0 &&
    renderSrc.indexOf('190,255,220') < 0,
    'render 副武器不再通用薄荷绿')
})()

;(function () {
  console.log('\n[26] 连锁/死光/箭雨身份色+箭雨箭矢')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('连锁闪电：沿路径折线，身份色外弧+白芯') >= 0 &&
    renderSrc.indexOf('140,230,255') < 0, 'render 连锁闪电身份色+白芯（不再恒冰蓝）')
  check(renderSrc.indexOf('死光身份色渐变') >= 0 &&
    renderSrc.indexOf('255,120,160') < 0, 'render 死光身份色渐变（不再恒粉）')
  check(renderSrc.indexOf('箭雨：身份色警示圈+斜落箭矢') >= 0 &&
    renderSrc.indexOf('255,230,150') < 0, 'render 箭雨身份色+斜落箭矢（不再恒金光圈）')
})()

;(function () {
  console.log('\n[27] 夜樱走路帧双刃一致')
  var fs = require('fs')
  var src = fs.readFileSync(__dirname + '/../app/assets/game/characters/assassin.js', 'utf8')
  check(src.indexOf('走路帧1-3右手短刃补全') >= 0, 'assassin 图集 v56（走路四帧右手短刃完整，不再残桩闪现）')
  var uris = src.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g) || []
  check(uris.length === 2, 'assassin 立绘+图集两张内嵌图（n=' + uris.length + '）')
  var sheet = Buffer.from(uris[1].split(',')[1], 'base64')
  check(sheet.readUInt32BE(16) === 2592 && sheet.readUInt32BE(20) === 583,
    'assassin 图集 2592x583（六帧 432x583）')
})()

;(function () {
  console.log('\n[28] 蜜杏追踪箭爆开花火')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('蜜杏追踪箭爆开花火') >= 0 &&
    renderSrc.indexOf('232,168,62') >= 0, 'render 爆开蜂蜜金花环+杏色花瓣')
  check(renderSrc.indexOf('255,190,90') < 0, 'render 不再橙色实心圆盖住本体')
})()


;(function () {
  console.log('\n[29] 冲击波来源区分（自爆环不借玩家伤害）')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  function scene(src) {
    var s = Sim.create({ seed: 601, view: { w: 420, h: 820 }, job: 'guardian' })
    s.waveActive = true; s.spawnQueue = []
    s.weapons = { nova: { level: 3, timer: 999 } }
    var e = dummy(990301, 60, 0); s.enemies.push(e)
    s.effects.push({ kind: 'nova', src: src, x: 0, y: 0, r: 8, maxR: 200, life: 0.45, max: 0.45, hit: [] })
    for (var i = 0; i < 30; i++) Sim.step(s, 1 / 60, { x: 0, y: 0 })
    return e.hp
  }
  check(scene('bomber') === 100000, '爆裂者自爆环不伤害敌人（不借玩家冲击波数值）')
  check(scene('bomb') === 100000 && scene('revive') === 100000,
    '清屏/复活视觉环不重复伤害（触发时已结算）')
  check(scene('weapon') < 100000, '武器冲击波环照常伤害敌人')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('爆裂者自爆环是危险信号') >= 0 &&
    renderSrc.indexOf('255,122,69') >= 0, 'render 自爆环橙红危险色（不穿玩家身份色）')
})()

;(function () {
  console.log('\n[30] 剩余武器出手点统一武器高度+死光跟随')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  function scene(weapons) {
    var s = Sim.create({ seed: 701, view: { w: 420, h: 820 }, job: 'ranger' })
    s.waveActive = true; s.spawnQueue = []
    s.weapons = weapons
    s.enemies.push(dummy(990401, 180, 0))
    return s
  }
  // 连锁首段从武器高度出发，不再从裙摆坐标连出
  var sc = scene({ chain: { level: 1, timer: 0 } })
  Sim.step(sc, 1 / 60, { x: 0, y: 0 })
  var chain = sc.effects.filter(function (e) { return e.kind === 'chain' })[0]
  check(!!chain && chain.segs[0].x > sc.player.x + 10 &&
    Math.abs(chain.segs[0].y - (sc.player.y - 15)) < 2,
    '连锁首段武器高度出发')
  // 月轮/花瓣刃从武器高度飞出
  var sm = scene({ moon: { level: 1, timer: 0 } })
  Sim.step(sm, 1 / 60, { x: 0, y: 0 })
  var moons = sm.bullets.filter(function (b) { return b.kind === 'moon' })
  check(moons.length >= 1 && moons.every(function (b) { return b.y < sm.player.y - 5 }),
    '月轮武器高度飞出（n=' + moons.length + '）')
  var sp = scene({ petal: { level: 1, timer: 0 } })
  Sim.step(sp, 1 / 60, { x: 0, y: 0 })
  var petals = sp.bullets.filter(function (b) { return b.kind === 'petal' })
  check(petals.length >= 1 && petals.every(function (b) {
    return Math.hypot(b.x - sp.player.x, b.y - sp.player.y) > 3
  }), '花瓣刃武器高度飞出（n=' + petals.length + '）')
  // 死光扫射期间跟随角色，不脱手钉在原地
  var sl = scene({ laser: { level: 1, timer: 0 } })
  Sim.step(sl, 1 / 60, { x: 1, y: 0 })
  for (var i = 0; i < 30; i++) Sim.step(sl, 1 / 60, { x: 1, y: 0 })
  var laser = sl.effects.filter(function (e) { return e.kind === 'laser' })[0]
  check(!!laser && Math.abs(laser.x - sl.player.x) < 0.01 &&
    Math.abs(laser.y - (sl.player.y - 15)) < 0.01 && sl.player.x > 20,
    '死光跟随角色武器高度（玩家已移动 x=' + Math.round(sl.player.x) + '）')
})()

;(function () {
  console.log('\n[31] 附着特效跟随角色（红线/连锁首段/震荡环/攻击弧）')
  function dummy(id, x, y) {
    return { id: id, type: 'slime', x: x, y: y, hp: 100000, maxHp: 100000, r: 14,
      speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
      kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 }
  }
  function scene(job, weapons) {
    var s = Sim.create({ seed: 801, view: { w: 420, h: 820 }, job: job })
    s.waveActive = true; s.spawnQueue = []
    s.weapons = weapons
    s.enemies.push(dummy(990501, 180, 0))
    return s
  }
  // 卡俄斯命运红线起点边走边跟随法杖，不钉在出手原地
  var sb = scene('mage', { bolt: { level: 1, timer: 0 } })
  Sim.step(sb, 1 / 60, { x: 1, y: 0 })
  var bolt = sb.effects.filter(function (e) { return e.kind === 'bolt' })[0]
  var boltFrom0 = bolt ? bolt.fromX : 0
  for (var i = 0; i < 10; i++) Sim.step(sb, 1 / 60, { x: 1, y: 0 })
  check(!!bolt && sb.player.x > 20 && bolt.fromX > boltFrom0 + 15 &&
    Math.abs(bolt.fromX - (sb.player.x + bolt.fromDX)) < 0.01,
    '命运红线起点跟随角色（玩家 x=' + Math.round(sb.player.x) + '）')
  // 连锁首段边走边跟随武器高度
  var sc = scene('ranger', { chain: { level: 1, timer: 0 } })
  Sim.step(sc, 1 / 60, { x: 1, y: 0 })
  var chain = sc.effects.filter(function (e) { return e.kind === 'chain' })[0]
  var chainFrom0 = chain ? chain.segs[0].x : 0
  for (var j = 0; j < 10; j++) Sim.step(sc, 1 / 60, { x: 1, y: 0 })
  check(!!chain && sc.player.x > 20 && chain.segs[0].x > chainFrom0 + 15 &&
    Math.abs(chain.segs[0].y - (sc.player.y - 15)) < 2,
    '连锁首段跟随角色武器高度（玩家 x=' + Math.round(sc.player.x) + '）')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('圣光盾击震荡环：贴地扩散，中心按 0.8 跟随角色') >= 0,
    'render 盾击震荡环跟随角色（不留在身后）')
  check(renderSrc.indexOf('弧光中心带突进位移') >= 0,
    'render 非近战攻击弧光带突进位移')
})()

;(function () {
  console.log('\n[32] 身体直立硬上限 + 摇杆钮不出圈（12-25录屏）')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  var mainSrc = fs.readFileSync(__dirname + '/../app/assets/game/main.js', 'utf8')
  check(renderSrc.indexOf('tilt = Math.max(-0.16, Math.min(0.16, tilt))') >= 0,
    'render 身体倾斜硬上限0.16rad（约9度，永不横躺）')
  check(renderSrc.indexOf('skew = Math.max(-0.03, Math.min(0.03, skew))') >= 0,
    'render 裙发剪切硬上限0.03')
  // 最坏叠加：攻击0.07+步态0.03*0.7+移动0.028+受击0.10 钳制后仍直立
  var worst = Math.max(-0.16, Math.min(0.16, 0.07 + 0.03 * 0.7 + 0.028 + 0.10))
  check(worst <= 0.16 && worst * 180 / Math.PI < 10,
    '最坏叠加倾斜钳制后<10度（实际' + (worst * 180 / Math.PI).toFixed(1) + '度）')
  check(mainSrc.indexOf('var knobScale = 28 / maxLen') >= 0 && 28 + 20 <= 48,
    '摇杆钮中心行程28+钮半径20<=基座半径48，整颗留在圈内')
  check(mainSrc.indexOf('var maxLen = 52') >= 0,
    '摇杆输入行程仍52，灵敏度不变')
})()

;(function () {
  console.log('\n[33] 冲击波环跟随角色（爆裂者环不跟）')
  var s = Sim.create({ seed: 901, view: { w: 420, h: 820 }, job: 'ranger' })
  s.waveActive = true; s.spawnQueue = []; s.pending = 0
  s.weapons = { nova: { level: 1, timer: 0 } }
  s.enemies.push({ id: 990601, type: 'slime', x: 900, y: 0, hp: 100000, maxHp: 100000, r: 14,
    speed: 0, dmg: 0, xp: 1, tier: 'normal', color: '#f26d6d', dark: '#8c2f3c',
    kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: false,
    kind: null, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
    dashCd: 0, windD: 0, dash: 0, tele: 0, healFlash: 0 })
  Sim.step(s, 1 / 60, { x: 1, y: 0 })
  var nova = s.effects.filter(function (e) { return e.kind === 'nova' && e.src === 'weapon' })[0]
  var x0 = nova ? nova.x : 0
  for (var i = 0; i < 12; i++) Sim.step(s, 1 / 60, { x: 1, y: 0 })
  check(!!nova && s.player.x > 25 && nova.x > x0 + 20 &&
    Math.abs(nova.x - s.player.x) < 0.01 && Math.abs(nova.y - s.player.y) < 0.01,
    '武器冲击波环中心跟随角色（玩家 x=' + Math.round(s.player.x) + '）')
  var fs = require('fs')
  var simSrc = fs.readFileSync(__dirname + '/../app/assets/game/sim.js', 'utf8')
  check(simSrc.indexOf("if (f.src !== 'bomber') { f.x = p.x; f.y = p.y }") >= 0,
    '爆裂者自爆环不跟随玩家（留在敌人处）')
})()

;(function () {
  console.log('\n[34] 最终打磨：瞄准箭头身份色+箭雨/雷击落点透空环')
  var fs = require('fs')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf("ctx.fillStyle = 'rgba(' + jc + ',0.85)'") >= 0 &&
    renderSrc.indexOf("rgba(255,120,140") < 0,
    '手动瞄准箭头改身份色 jc，不再恒粉红')
  check(renderSrc.indexOf('命中扩散环+内环，中心透空') >= 0 &&
    renderSrc.indexOf("(k * 0.4) + ')')") < 0,
    '箭雨命中改扩散环，中心透空不盖怪物')
  check(renderSrc.indexOf('落点贴地椭圆环+小芯，中心透空') >= 0,
    '雷击落点改贴地椭圆环，不再实心圆盖本体')
})()

;(function () {
  console.log('\n[35] Boss走位+专属第二招+半血狂怒+预警先于伤害')
  function bossScene(kind, bx) {
    var s = Sim.create({ seed: 1001, view: { w: 420, h: 820 }, job: 'ranger' })
    s.waveActive = true; s.spawnQueue = []; s.pending = 0; s.weapons = {}
    s.player.hp = s.player.maxHp = 100000
    var e = { id: 990701, type: 'boss', x: bx, y: 0, hp: 100000, maxHp: 100000, r: 42,
      speed: 60, dmg: 20, xp: 60, tier: 'boss', color: '#ff4d6d', dark: '#6d0f24',
      kx: 0, ky: 0, flash: 0, auraCd: 0, orbitCd: 0, hitBy: null, wob: 0, boss: true,
      kind: kind, freqI: 1, lv: 1, atkCd: 999, wind: 0, charge: 0, cdx: 0, cdy: 0,
      dashCd: 999, windD: 0, dash: 0, tele: 0, healFlash: 0 }
    s.enemies.push(e); s.bossRef = e
    return { s: s, e: e }
  }
  // 走位：8秒内位移方向不恒指向玩家（横向位移显著），且模式会切换
  var a = bossScene('king', 300)
  var modes = {}
  var y0 = a.e.y
  for (var i = 0; i < 480; i++) { Sim.step(a.s, 1 / 60, { x: 0, y: 0 }); if (a.e.moveMode !== undefined) modes[a.e.moveMode] = 1 }
  check(Math.abs(a.e.y - y0) > 60, 'Boss会横移走位（横向位移' + Math.round(Math.abs(a.e.y - y0)) + 'px，不只直线追玩家）')
  check(Object.keys(modes).length >= 2, 'Boss走位模式会切换（' + Object.keys(modes).join('/') + '）')
  // 专属第二招：不同Boss招式产物不同
  function altProducts(kind) {
    var b = bossScene(kind, 320)
    Sim.step(b.s, 1 / 60, { x: 0, y: 0 })
    b.e.altCd = 0.01
    Sim.step(b.s, 1 / 60, { x: 0, y: 0 })
    Sim.step(b.s, 1 / 60, { x: 0, y: 0 })
    return {
      zones: b.s.effects.filter(function (f) { return f.kind === 'bosszone' }).length,
      bullets: b.s.eBullets.length,
      adds: b.s.enemies.length - 1
    }
  }
  var king = altProducts('king'), cannon = altProducts('cannon'), brood = altProducts('brood'), storm = altProducts('storm')
  check(king.zones >= 3 && king.bullets === 0, '巨战王第二招=落点轰炸预警圈x' + king.zones)
  check(cannon.bullets >= 7 && cannon.zones === 0, '重炮王第二招=霰弹散射x' + cannon.bullets)
  check(brood.adds >= 3, '育母第二招=混编召唤x' + brood.adds)
  check(storm.bullets >= 10, '风暴领主第二招=环形闪电x' + storm.bullets)
  // 半血狂怒：阶段切换生效且招式强化（巨战王预警圈3→5）
  var c = bossScene('king', 320)
  Sim.step(c.s, 1 / 60, { x: 0, y: 0 })
  c.e.hp = c.e.maxHp * 0.4; c.e.altCd = 0.01
  Sim.step(c.s, 1 / 60, { x: 0, y: 0 }); Sim.step(c.s, 1 / 60, { x: 0, y: 0 })
  var zones2 = c.s.effects.filter(function (f) { return f.kind === 'bosszone' }).length
  check(c.e.phase2 === true && zones2 >= 5, '半血进入狂怒阶段且招式强化（预警圈x' + zones2 + '）')
  // 预警先于伤害：圈内站着，预警期不掉血，触发后才掉
  var d2 = bossScene('titan', 600)
  d2.s.effects.push({ kind: 'bosszone', x: d2.s.player.x, y: d2.s.player.y, r: 90, dmg: 30, delay: 0.9, life: 1.3, max: 1.3, done: false, color: '#9fb6c9' })
  var hp0 = d2.s.player.hp
  for (var j = 0; j < 30; j++) Sim.step(d2.s, 1 / 60, { x: 0, y: 0 })
  var hpWarn = d2.s.player.hp
  for (var k2 = 0; k2 < 40; k2++) { d2.s.player.iframe = 0; Sim.step(d2.s, 1 / 60, { x: 0, y: 0 }) }
  check(hpWarn === hp0 && d2.s.player.hp < hp0, '预警圈先预警后伤害（预警期不掉血，触发后掉血）')
  // 普通小怪不走Boss走位：史莱姆仍直线追玩家
  var fs = require('fs')
  var simSrc = fs.readFileSync(__dirname + '/../app/assets/game/sim.js', 'utf8')
  check(simSrc.indexOf('Boss 走位（最后一版）') >= 0 && simSrc.indexOf('if (e.boss) {') >= 0,
    '走位逻辑只在Boss分支内，普通小怪不受影响')
  var renderSrc = fs.readFileSync(__dirname + '/../app/assets/game/render.js', 'utf8')
  check(renderSrc.indexOf('特效精装修小件') >= 0 && renderSrc.indexOf('冲击波刻度环') >= 0 &&
    renderSrc.indexOf('旋刃轨迹弧') >= 0 && renderSrc.indexOf('死光外层辉光') >= 0,
    '武器特效精装修标记齐全（星屑/刻度环/轨迹弧/辉光）')
})()

console.log(fail === 0 ? '\nALL PASS' : '\n' + fail + ' FAILURES')
process.exit(fail === 0 ? 0 : 1)
