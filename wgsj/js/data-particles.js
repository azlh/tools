/* 微观世界 · 基本粒子数据
   质量单位：MeV/c²（1 MeV/c² ≈ 1.783×10⁻³⁰ kg；质子 938.27 MeV） */

const QUARKS = [
  { key: "u", sym: "u", name: "上夸克", en: "up", gen: 1, charge: 2/3,  chargeText: "+2/3", spin: "1/2", mass: "2.16 MeV", massMeV: 2.16,
    massNote: "最轻的夸克", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "组成质子与中子的主力。质子有两个上夸克，中子只有一个。" },
  { key: "d", sym: "d", name: "下夸克", en: "down", gen: 1, charge: -1/3, chargeText: "−1/3", spin: "1/2", mass: "4.70 MeV", massMeV: 4.7,
    massNote: "比上夸克略重", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "中子比质子重一点点，正是因为中子多了一个下夸克、少了一个上夸克。" },
  { key: "c", sym: "c", name: "粲夸克", en: "charm", gen: 2, charge: 2/3, chargeText: "+2/3", spin: "1/2", mass: "1.27 GeV", massMeV: 1270,
    massNote: "约质子的 1.36 倍", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "1974 年通过 J/ψ 粒子被发现，验证了夸克模型。" },
  { key: "s", sym: "s", name: "奇夸克", en: "strange", gen: 2, charge: -1/3, chargeText: "−1/3", spin: "1/2", mass: "93.4 MeV", massMeV: 93.4,
    massNote: "第二代", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "名字来自早期宇宙射线中“奇异”的长寿命粒子（K 介子）。" },
  { key: "t", sym: "t", name: "顶夸克", en: "top", gen: 3, charge: 2/3, chargeText: "+2/3", spin: "1/2", mass: "172.7 GeV", massMeV: 172700,
    massNote: "最重的基本粒子", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "比金原子核还重，寿命极短，来不及形成强子就衰变了。" },
  { key: "b", sym: "b", name: "底夸克", en: "bottom", gen: 3, charge: -1/3, chargeText: "−1/3", spin: "1/2", mass: "4.18 GeV", massMeV: 4180,
    massNote: "第三代", color: "红 / 绿 / 蓝", force: "强 · 电磁 · 弱",
    desc: "B 介子研究的主角，帮助物理学家检验物质与反物质的不对称。" }
];

const LEPTONS = [
  { sym: "e⁻", name: "电子", en: "electron", gen: 1, charge: -1, chargeText: "−1", spin: "1/2", mass: "0.511 MeV", massMeV: 0.511,
    massNote: "原子里的那个", color: "—", force: "电磁 · 弱",
    desc: "绕核运动的电子决定了元素的化学性质。它不参与强相互作用，所以不会被吸进原子核。" },
  { sym: "νe", name: "电子中微子", en: "electron neutrino", gen: 1, charge: 0, chargeText: "0", spin: "1/2", mass: "< 0.8 eV", massMeV: 0.0000008,
    massNote: "质量小到近乎为零", color: "—", force: "仅弱作用",
    desc: "太阳每秒向地球撒下上千亿个中微子，它们几乎穿过一切而毫无感觉。" },
  { sym: "μ⁻", name: "缪子", en: "muon", gen: 2, charge: -1, chargeText: "−1", spin: "1/2", mass: "105.66 MeV", massMeV: 105.66,
    massNote: "电子的 207 倍重", color: "—", force: "电磁 · 弱",
    desc: "宇宙射线在高空制造它，寿命仅 2.2 微秒，却能穿透几十米岩石。" },
  { sym: "νμ", name: "缪中微子", en: "muon neutrino", gen: 2, charge: 0, chargeText: "0", spin: "1/2", mass: "< 0.19 MeV", massMeV: 0.19,
    massNote: "极轻", color: "—", force: "仅弱作用",
    desc: "中微子会在三种“味”之间振荡，这是它拥有质量的直接证据。" },
  { sym: "τ⁻", name: "陶子", en: "tau", gen: 3, charge: -1, chargeText: "−1", spin: "1/2", mass: "1776.9 MeV", massMeV: 1776.9,
    massNote: "电子的 3477 倍重", color: "—", force: "电磁 · 弱",
    desc: "最重的带电轻子，1970 年代由佩尔实验组发现。" },
  { sym: "ντ", name: "陶中微子", en: "tau neutrino", gen: 3, charge: 0, chargeText: "0", spin: "1/2", mass: "< 18.2 MeV", massMeV: 18.2,
    massNote: "极轻", color: "—", force: "仅弱作用",
    desc: "2000 年才被直接观测到，是最后被发现的标准模型费米子。" }
];

const BOSONS = [
  { sym: "γ", name: "光子", en: "photon", spin: "1", charge: "0", mass: "0", force: "电磁相互作用",
    desc: "光的本源。它没有质量，永远以光速飞行，是唯一能被眼睛直接“看到”的基本粒子。" },
  { sym: "g", name: "胶子", en: "gluon", spin: "1", charge: "0", mass: "0（静质量）", force: "强相互作用",
    desc: "八种色荷组合，像胶水一样把夸克粘成质子与中子。夸克越拉开，胶子越“用力”。" },
  { sym: "W±", name: "W 玻色子", en: "W boson", spin: "1", charge: "±1", mass: "80.38 GeV", force: "弱相互作用",
    desc: "太阳里的质子—质子链反应就靠它把质子变成中子，从而点燃恒星。" },
  { sym: "Z⁰", name: "Z 玻色子", en: "Z boson", spin: "1", charge: "0", mass: "91.19 GeV", force: "弱相互作用",
    desc: "中性弱作用媒介。大型正负电子对撞机（LEP）曾专门批量制造它。" },
  { sym: "H", name: "希格斯玻色子", en: "Higgs boson", spin: "0", charge: "0", mass: "125.25 GeV", force: "赋予质量（希格斯场）",
    desc: "2012 年在 LHC 被发现。它不是“力的传递者”，而是希格斯场激发出的涟漪——粒子通过与这个场耦合获得质量。" }
];

const COMPOSITES = [
  { sym: "p", name: "质子", quarks: "u + u + d", charge: "+1", spin: "1/2", mass: "938.27 MeV", note: "两个上夸克加一个下夸克，电荷 +2/3+2/3−1/3 = +1。" },
  { sym: "n", name: "中子", quarks: "u + d + d", charge: "0", spin: "1/2", mass: "939.57 MeV", note: "一个上夸克加两个下夸克，电荷 +2/3−1/3−1/3 = 0。" }
];

const FORCES = [
  { name: "强相互作用", mediator: "胶子 g", strength: "1", range: "约 10⁻¹⁵ m（原子核尺度）",
    acts: "夸克、强子", note: "四种力中最强。它把夸克锁在核子里，也把核子锁在原子核里——否则质子间的电磁斥力会把原子核炸开。" },
  { name: "电磁相互作用", mediator: "光子 γ", strength: "1/137 ≈ 0.0073", range: "无限远（按 1/r² 衰减）",
    acts: "所有带电粒子", note: "化学键、光的传播、电流、摩擦力本质上都是它。你看到的一切颜色都来自电子的电磁跃迁。" },
  { name: "弱相互作用", mediator: "W⁺ / W⁻ / Z⁰", strength: "约 10⁻⁶", range: "约 10⁻¹⁸ m",
    acts: "所有费米子", note: "唯一能改变夸克“味”的力，负责放射性 β 衰变与太阳的氢核聚变。" },
  { name: "引力", mediator: "引力子（假设，未发现）", strength: "约 10⁻³⁸", range: "无限远",
    acts: "所有有质量的粒子", note: "最弱却最“长程”。在单个粒子的尺度上弱到可以忽略，但累积成星球后主宰宇宙结构。" }
];