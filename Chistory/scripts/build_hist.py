# -*- coding: utf-8 -*-
"""Chistory · 历史世纪底图（前 21 — 前 1 世纪，即 C 时空的 -13 — 7 世纪）

粗粒度的"文明版图"：每个世纪一张 720x280 的 0.5° 网格，格子填的是该世纪
某个已成国之政权的编号，无国之地留白（255）。
疆域按该世纪较稳定的一次格局估计，不求精确，只求能看出此消彼长的走势。

运行：python scripts/build_hist.py
输出：js/hist.js
"""

import io, json, os
import numpy as np
from PIL import Image, ImageDraw

COLS, ROWS = 720, 280
LON0, LAT0, CELL = -180.0, 84.0, 0.5
GEO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "geodata")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "hist.js")

# ── 基础地块：粗多边形，顺时针逆时针都行
P = {
    # 非洲
    "nile": [[29.6, 31.6], [32.2, 31.6], [32.9, 30.0], [33.1, 27.5], [32.6, 24.2],
             [31.0, 22.0], [29.4, 22.2], [29.2, 25.2], [28.6, 28.4], [29.0, 30.6]],
    "nubia": [[30.6, 22.4], [33.4, 22.4], [34.8, 19.0], [33.2, 14.8], [30.8, 15.0], [30.0, 18.6]],
    "maghreb": [[-9.8, 35.8], [-1.0, 35.9], [10.0, 37.2], [11.4, 33.4], [9.6, 30.0],
                [-2.0, 28.0], [-9.6, 29.6], [-10.2, 33.0]],
    "sahara": [[-14, 27], [10, 30], [26, 31.5], [32, 24], [30, 17], [15, 14], [0, 14], [-12, 19]],
    "westafrica": [[-17, 15], [-5, 16.5], [8, 15], [10, 8], [6, 4], [-8, 5], [-15, 10]],
    "centralafrica": [[8, 5], [10, -2], [16, -2], [25, -3], [30, -9], [24, -13], [15, -10], [10, -6]],
    "eastafrica": [[32, 15], [42, 15], [45, 5], [42, -3], [36, -5], [33, 3]],
    "southafrica": [[11, -12], [25, -12], [35, -22], [32, -30], [20, -34], [14, -24]],
    # 近东
    "anatolia": [[26, 41.5], [40, 41.6], [43, 38], [41, 36], [36, 35.7], [30, 36.4], [27, 37.4]],
    "levant": [[34, 36.6], [36.8, 36.6], [37.2, 33], [36, 31], [34.6, 31.4], [34, 33.6]],
    "meso": [[38, 37.5], [44, 37.5], [47, 34], [48.6, 30], [47.4, 29], [44, 31], [41, 33.5], [38.4, 35]],
    "assyria": [[40, 38.2], [46, 38.2], [46, 34.4], [42, 33.4], [40, 35.4]],
    "elam": [[46, 34], [52, 34], [53, 28], [48, 27], [46, 30]],
    "iran": [[44, 39], [56, 39], [61, 32], [59, 26], [52, 25.5], [48, 29], [44, 33]],
    "arabia": [[35, 30], [48, 30], [57, 24], [59, 17], [52, 13.5], [43, 12.5], [35, 22], [34, 27]],
    "yemen": [[42.5, 17.6], [49.5, 18.4], [52.4, 16.2], [50.0, 13.4], [44.6, 12.6], [43.0, 14.6]],
    "nabatea": [[34.6, 30.4], [37.6, 31.6], [38.4, 28.0], [36.4, 26.6], [34.8, 27.6]],
    "caucasus": [[40, 43.4], [49, 43.4], [49, 38], [43, 37.4], [40, 40]],
    # 欧洲
    "crete": [[23.4, 35.7], [26.6, 35.7], [26.6, 34.8], [23.4, 34.8]],
    "greece": [[19.4, 40.6], [24.6, 41.2], [26.8, 40.2], [26.0, 36.6], [22.0, 36.2], [19.6, 39]],
    "italy": [[6.8, 45.2], [13.6, 46.4], [13.6, 42], [18.6, 40.2], [16, 37.8], [12.4, 37.4], [10, 39.6], [7, 43.6]],
    "iberia": [[-9.5, 43.6], [3.2, 43.6], [3.2, 36], [-6, 35.9], [-9.5, 38]],
    "gaul": [[-4.6, 48.6], [8, 49], [8, 43.4], [3, 42.4], [-1.6, 43], [-4.6, 45]],
    "britain": [[-6, 58.6], [2.2, 52.6], [1, 50], [-5, 50], [-6, 54]],
    "scand": [[5, 62], [30, 70], [30, 58], [10, 55], [5, 58]],
    "central": [[8, 50], [24, 50], [24, 44], [12, 44], [8, 46]],
    "balkan": [[19, 45], [28.5, 45], [29, 40], [24, 37.5], [20, 39.5]],
    "pontic": [[26, 49], [45, 50], [45, 44], [34, 42], [28, 44]],
    # 中亚与南亚
    "centralasia": [[52, 45], [70, 45], [72, 38], [66, 35], [58, 35], [53, 39]],
    "kazakh": [[50, 54], [85, 54], [85, 45], [70, 42], [55, 45]],
    "indus": [[61, 36], [76, 36], [77, 27], [70, 22], [62, 25]],
    "ganges": [[74, 30], [88, 30], [89, 22], [80, 20], [74, 24]],
    "deccan": [[73, 22], [85, 22], [80, 12], [74, 13]],
    "ceylon": [[79.5, 9.9], [82, 9.9], [82, 5.9], [79.5, 5.9]],
    # 东亚
    "northchina": [[110, 40.5], [122, 40.5], [120, 34], [110, 34]],
    "centralplain": [[110, 34.2], [120.2, 34.2], [119, 31], [111, 31]],
    "southchina": [[104, 31], [122, 31], [121, 21.5], [106, 21]],
    "southwest": [[97, 31], [106, 31], [105, 22], [98, 22]],
    "manchuria": [[120, 50], [134, 48], [132, 40], [122, 40]],
    "mongolia": [[87, 50], [120, 50], [120, 42], [90, 41]],
    "siberia": [[60, 70], [140, 70], [140, 52], [110, 50], [80, 55]],
    "korea": [[124, 43], [130.5, 43], [130.5, 34], [125, 34]],
    "japan": [[129, 45], [145, 45], [143, 31], [130, 31]],
    "seasia": [[92, 28], [110, 28], [109, 10], [100, 8], [95, 14]],
    "maritime": [[95, 10], [140, 10], [140, -8], [100, -6], [95, 2]],
    "australia": [[113, -11], [153.5, -11], [153.5, -38], [115, -35]],
    "newguinea": [[131, -1], [150, -1], [150, -9], [132, -9]],
    # 美洲
    "nwest": [[-125, 55], [-100, 55], [-100, 30], [-115, 28], [-125, 40]],
    "neast": [[-100, 55], [-60, 50], [-60, 28], [-80, 24], [-100, 30]],
    "mesoamerica": [[-100, 22], [-86, 22], [-86, 8], [-96, 8], [-105, 15]],
    "andes": [[-82, 2], [-70, -2], [-65, -20], [-70, -35], [-75, -30], [-80, -10]],
    "amazon": [[-75, 5], [-45, 5], [-40, -15], [-60, -20], [-75, -10]],
    "carib": [[-85, 23], [-60, 23], [-60, 12], [-85, 12]],
}

# 每个地块默认归属的洲组，以及借给现代纪事用的别名
SLOT_GROUP = {
    "nile": "ME", "meso": "ME", "elam": "ME", "assyria": "ME", "anatolia": "ME",
    "levant": "ME", "iran": "ME", "arabia": "ME", "caucasus": "ME",
    "nubia": "AF", "maghreb": "AF", "sahara": "AF", "westafrica": "AF",
    "centralafrica": "AF", "eastafrica": "AF", "southafrica": "AF",
    "crete": "EU", "greece": "EU", "italy": "EU", "iberia": "EU", "gaul": "EU",
    "britain": "EU", "scand": "EU", "central": "EU", "balkan": "EU", "pontic": "EU",
    "centralasia": "SA", "kazakh": "SA", "indus": "SA", "ganges": "SA",
    "deccan": "SA", "ceylon": "SA",
    "northchina": "EA", "centralplain": "EA", "southchina": "EA", "southwest": "EA",
    "manchuria": "EA", "mongolia": "EA", "siberia": "EA", "korea": "EA", "japan": "EA",
    "seasia": "SE", "maritime": "SE", "australia": "SE", "newguinea": "SE",
    "nwest": "AM", "neast": "AM", "mesoamerica": "AM", "andes": "AM",
    "amazon": "AM", "carib": "AM",
}
SLOT_ALIAS = {
    "nile": ["埃及"], "meso": ["伊拉克"], "levant": ["黎凡特"],
    "anatolia": ["安纳托利亚"], "italy": ["亚平宁"], "arabia": ["阿拉伯"],
    "indus": ["印度"], "northchina": ["中国"], "iran": ["伊朗"],
    "greece": ["希腊"], "britain": ["不列颠"], "japan": ["日本"],
}

# ── 各世纪：(地块, 名称, 都城, 一句话说明)
# 名称用中国历史学界的通行译名/朝代号；同一地块在不同世纪换朝不改形状。
C = {}

C[-21] = {
    "nile": ("古埃及", "孟斐斯", "中王国，底比斯与孟斐斯并立"),
    "meso": ("乌尔第三王朝", "乌尔", "两河下游的最后一个苏美尔王朝"),
    "elam": ("埃兰", "苏萨", "扎格罗斯山麓的城邦联盟"),
    "assyria": ("亚述", "阿淑尔", "古亚述的商贸城邦"),
    "anatolia": ("赫梯诸邦", "哈图沙", "哈梯人的城邦与亚述商馆"),
    "levant": ("迦南城邦", "耶利哥", "地中海东岸的青铜城邦"),
    "iran": ("伊朗高原部落", "—", "扎格罗斯以东的畜牧与农耕人群"),
    "arabia": ("阿拉伯部落", "—", "绿洲与商道上的贝都因人"),
    "nubia": ("库施", "凯尔马", "尼罗河第二瀑布以南"),
    "indus": ("哈拉帕", "摩亨佐达罗", "印度河流域文明盛期"),
    "centralasia": ("巴克特里亚", "—", "阿姆河绿洲的青铜文化"),
    "ganges": ("恒河部落", "—", "铜石并用村落"),
    "deccan": ("德干部落", "—", "中南部高原的畜牧人群"),
    "crete": ("米诺斯", "克诺索斯", "爱琴海上的宫殿文明"),
    "greece": ("希腊部落", "—", "青铜时代早期聚落"),
    "balkan": ("多瑙河农耕", "—", "巴尔干铜石并用文化"),
    "central": ("中欧青铜", "—", "乌涅蒂采文化一带"),
    "iberia": ("伊比利亚部落", "—", "伊比利亚半岛的青铜聚落"),
    "britain": ("不列颠部落", "—", "巨石阵时代的农耕人群"),
    "scand": ("北欧部落", "—", "斯堪的纳维亚渔猎与农耕"),
    "italy": ("意大利部落", "—", "亚平宁青铜文化"),
    "gaul": ("高卢部落", "—", "塞纳河与罗讷河的农耕人群"),
    "northchina": ("夏", "斟鄩", "二里头文化，夏后氏之世"),
    "mongolia": ("草原游牧", "—", "蒙古高原的畜牧人群"),
    "siberia": ("西伯利亚渔猎", "—", "森林地带的渔猎人群"),
    "manchuria": ("东北部落", "—", "松嫩平原的渔猎农耕"),
    "korea": ("朝鲜部落", "—", "无文土器文化"),
    "japan": ("绳文", "—", "列岛的绳文渔猎"),
    "seasia": ("东南亚农耕", "—", "湄公河与红河三角洲的稻作"),
    "maritime": ("海岛部落", "—", "南岛语族的早期航海者"),
    "australia": ("澳洲原住民", "—", "大陆的狩猎采集人群"),
    "newguinea": ("新几内亚", "—", "高地的园艺人群"),
    "sahara": ("撒哈拉畜牧", "—", "草原化时期的牧牛人"),
    "westafrica": ("西非农耕", "—", "尼日尔河上游的农耕村落"),
    "centralafrica": ("班图先民", "—", "雨林边缘的农耕人群"),
    "eastafrica": ("东非畜牧", "—", "大湖区的牧牛人"),
    "southafrica": ("南非狩猎", "—", "科伊桑人的狩猎采集"),
    "maghreb": ("马格里布部落", "—", "地中海西岸的柏柏尔先民"),
    "andes": ("卡拉尔", "卡拉尔", "北秘鲁的海岸聚落"),
    "mesoamerica": ("中美洲村落", "—", "玉米农业的早期村落"),
    "neast": ("林地文化", "—", "密西西比流域的定居狩猎"),
    "nwest": ("西部狩猎", "—", "落基山以西的狩猎采集"),
    "amazon": ("亚马逊部落", "—", "雨林中的园艺人群"),
    "carib": ("加勒比部落", "—", "群岛上的渔猎人群"),
}

C[-20] = dict(C[-21])
C[-20].update({
    "meso": ("伊辛-拉尔萨", "伊辛", "乌尔覆亡后两河城邦并立"),
    "nile": ("古埃及", "伊蒂塔维", "中王国，第十二王朝"),
    "crete": ("米诺斯", "克诺索斯", "旧宫殿期，海上贸易兴起"),
    "britain": ("不列颠部落", "—", "青铜工具传入，农耕聚落"),
})

C[-19] = dict(C[-20])
C[-19].update({
    "nile": ("古埃及", "伊蒂塔维", "中王国末期，喜克索斯渐起"),
    "meso": ("古巴比伦", "巴比伦", "汉谟拉比统一两河，颁法典"),
    "assyria": ("古亚述", "阿淑尔", "沙姆希阿达德一世的北方霸权"),
    "anatolia": ("赫梯旧王国", "哈图沙", "哈图西里一世定都哈图沙"),
    "crete": ("米诺斯", "克诺索斯", "新宫殿期，壁画与线形文字 A"),
    "northchina": ("夏", "斟鄩", "夏桀之世，二里头都邑"),
})

C[-18] = dict(C[-19])
C[-18].update({
    "nile": ("喜克索斯", "阿瓦利斯", "第十五王朝，下埃及的异族政权"),
    "meso": ("古巴比伦", "巴比伦", "汉谟拉比身后，巴比伦渐衰"),
    "anatolia": ("赫梯旧王国", "哈图沙", "穆尔西里一世劫掠巴比伦"),
    "crete": ("米诺斯", "克诺索斯", "锡拉火山之后，势力渐弱"),
    "greece": ("迈锡尼", "迈锡尼", "竖井墓与城堡的兴起"),
    "northchina": ("商", "亳", "商汤放桀，早商都邑"),
    "indus": ("哈拉帕", "摩亨佐达罗", "印度河流域文明晚期"),
})

C[-17] = dict(C[-18])
C[-17].update({
    "nile": ("喜克索斯", "阿瓦利斯", "第十五王朝，三角洲的商路"),
    "meso": ("加喜特巴比伦", "巴比伦", "加喜特人入主两河"),
    "anatolia": ("赫梯", "哈图沙", "铁列平敕令，王位继承有序"),
    "assyria": ("米坦尼", "瓦舒卡尼", "胡里安人的北方王国"),
    "greece": ("迈锡尼", "迈锡尼", "圆顶墓时代，爱琴海贸易"),
    "ganges": ("吠陀雅利安", "—", "雅利安人入恒河上游"),
    "indus": ("哈拉帕", "—", "印度河流域文明衰亡"),
})

C[-16] = dict(C[-17])
C[-16].update({
    "nile": ("古埃及", "底比斯", "第十八王朝，逐喜克索斯而一统"),
    "anatolia": ("赫梯", "哈图沙", "帝国初立，与米坦尼争叙利亚"),
    "meso": ("加喜特巴比伦", "巴比伦", "加喜特王朝的中兴"),
    "assyria": ("中亚述", "阿淑尔", "亚述重新自立"),
    "levant": ("迦南城邦", "—", "埃及的叙利亚行省"),
    "greece": ("迈锡尼", "迈锡尼", "线形文字 B 与宫殿经济"),
    "northchina": ("商", "郑州", "中商，二里岗文化"),
    "centralplain": ("商", "郑州", "王畿与方国"),
    "ganges": ("吠陀雅利安", "—", "俱卢之野的部落联盟"),
})

C[-15] = dict(C[-16])
C[-15].update({
    "nile": ("古埃及", "底比斯", "图特摩斯三世远征叙利亚"),
    "assyria": ("中亚述", "阿淑尔", "亚述与米坦尼拉锯"),
    "meso": ("加喜特巴比伦", "巴比伦", "与埃及通使，阿马尔奈文书"),
    "greece": ("迈锡尼", "迈锡尼", "迈锡尼文明鼎盛"),
    "northchina": ("商", "殷", "盘庚迁殷"),
})

C[-14] = dict(C[-15])
C[-14].update({
    "nile": ("古埃及", "培尔-拉美西斯", "第十九王朝，拉美西斯二世"),
    "anatolia": ("赫梯", "哈图沙", "卡迭石之战后与埃及缔和"),
    "assyria": ("中亚述", "阿淑尔", "阿达德尼拉里一世经略两河"),
    "meso": ("加喜特巴比伦", "巴比伦", "加喜特王朝晚期"),
    "levant": ("迦南城邦", "—", "埃及与赫梯之间的缓冲"),
    "greece": ("迈锡尼", "迈锡尼", "宫殿崩塌前夕"),
    "northchina": ("商", "殷", "武丁之世，甲骨文成熟"),
})

C[-13] = dict(C[-14])
C[-13].update({
    "crete": ("克里特诸邦", "—", "米诺斯之后的多里安城邦"),
    "nile": ("古埃及", "底比斯", "第二十王朝，拉美西斯三世"),
    "anatolia": ("弗里吉亚", "戈尔迪乌姆", "赫梯覆亡后的安纳托利亚"),
    "levant": ("腓尼基", "推罗", "海上贸易与字母文字"),
    "meso": ("巴比伦", "巴比伦", "伊辛第二王朝"),
    "assyria": ("中亚述", "阿淑尔", "提格拉特帕拉沙尔一世北伐"),
    "greece": ("希腊黑暗时代", "—", "迈锡尼覆亡，人口离散"),
    "italy": ("意大利部落", "—", "维兰诺瓦文化萌芽"),
    "northchina": ("商", "殷", "帝辛之世，商亡于牧野"),
    "centralplain": ("西周", "镐京", "武王克商，封建诸侯"),
    "seasia": ("东山文化", "—", "红河三角洲的青铜鼓"),
})

C[-12] = dict(C[-13])
C[-12].update({
    "nile": ("古埃及", "塔尼斯", "第二十一王朝，南北并立"),
    "levant": ("腓尼基", "推罗", "推罗与西顿的商港"),
    "meso": ("巴比伦", "巴比伦", "伊辛第二王朝的农书"),
    "assyria": ("中亚述", "阿淑尔", "阿拉米人压境，国势中衰"),
    "greece": ("希腊黑暗时代", "—", "铁器与几何陶"),
    "northchina": ("西周", "镐京", "成康之治，分封渐密"),
    "centralplain": ("西周", "镐京", "宗周与成周并立"),
    "iran": ("米底", "—", "伊朗高原西部的部落联盟"),
})

C[-11] = dict(C[-12])
C[-11].update({
    "nile": ("古埃及", "塔尼斯", "第二十二王朝，利比亚人入主"),
    "levant": ("腓尼基", "推罗", "希兰一世经营海上商路"),
    "assyria": ("新亚述", "阿淑尔", "阿淑尔纳西尔帕二世西征"),
    "meso": ("巴比伦", "巴比伦", "阿拉米人入居两河"),
    "greece": ("希腊城邦", "—", "几何时期，城邦萌芽"),
    "northchina": ("西周", "镐京", "穆王西征，昭王南征"),
    "centralplain": ("西周", "镐京", "井田与乡遂"),
    "ganges": ("吠陀十六国", "—", "恒河上游的部落国"),
    "italy": ("伊特鲁里亚", "—", "维兰诺瓦文化，城邦雏形"),
})

C[-10] = dict(C[-11])
C[-10].update({
    "nile": ("古埃及", "塔尼斯", "第二十二王朝，王权旁落"),
    "levant": ("腓尼基", "推罗", "地中海西部的殖民点"),
    "assyria": ("新亚述", "尼尼微", "沙尔马纳塞尔三世压服叙利亚"),
    "meso": ("巴比伦", "巴比伦", "迦勒底人渐起"),
    "greece": ("希腊城邦", "—", "斯巴达与雅典的早期政制"),
    "northchina": ("西周", "镐京", "共和行政，厉王出奔"),
    "centralplain": ("西周", "镐京", "共和元年（前 841）"),
    "italy": ("伊特鲁里亚", "—", "罗马建城（前 753）"),
    "iran": ("米底", "—", "迪奥塞斯筑城"),
    "arabia": ("示巴", "马里布", "也门绿洲的香料商路"),
})

C[-9] = dict(C[-10])
C[-9].update({
    "nile": ("古埃及", "塔尼斯", "第二十三王朝，地方割据"),
    "levant": ("腓尼基", "西顿", "推罗与西顿争雄"),
    "assyria": ("新亚述", "尼尼微", "沙姆希阿达德五世守成"),
    "meso": ("巴比伦", "巴比伦", "阿拉米诸部渐入城邦"),
    "anatolia": ("弗里吉亚", "戈尔迪乌姆", "迈达斯王传说"),
    "greece": ("希腊城邦", "—", "荷马之后，贵族政治"),
    "northchina": ("西周", "镐京", "宣王中兴"),
    "centralplain": ("西周", "镐京", "井田渐坏"),
    "iran": ("米底", "—", "诸部渐合"),
    "italy": ("伊特鲁里亚", "—", "塔奎尼乌斯家族兴起"),
})

C[-8] = dict(C[-9])
C[-8].update({
    "nile": ("古埃及", "塔尼斯", "第二十三至二十四王朝，南北分立"),
    "levant": ("腓尼基", "推罗", "地中海殖民之始"),
    "assyria": ("新亚述", "尼尼微", "提格拉特帕拉沙尔三世改制"),
    "meso": ("巴比伦", "巴比伦", "迦勒底诸部沿河而居"),
    "anatolia": ("弗里吉亚", "戈尔迪乌姆", "辛梅里安人压境"),
    "greece": ("希腊城邦", "—", "大殖民时代的起点"),
    "northchina": ("西周", "镐京", "幽王之后，平王东迁在即"),
    "centralplain": ("西周", "镐京", "宗周将倾"),
    "iran": ("米底", "—", "迪奥塞斯之后诸王"),
    "italy": ("伊特鲁里亚", "—", "罗马王政初期"),
    "indus": ("吠陀后期", "—", "俱卢之野的部落联盟"),
    "ganges": ("吠陀十六国", "—", "恒河诸国并立"),
})

# ── 前 7 — 前 1 世纪：帝国登场（波斯、亚历山大、继业者、罗马、孔雀、秦汉）
# 一个大国横跨数块时写 parts，被并入的那一块不再单列。

C[-7] = {
    "nile": ("库施王朝", "孟斐斯", "第二十五王朝，库施人南下治埃及", ["nile", "nubia"]),
    "levant": ("腓尼基", "推罗", "亚述藩属，海上商路仍通"),
    "anatolia": ("吕底亚", "萨迪斯", "盖吉斯铸币，与希腊通商"),
    "assyria": ("新亚述", "尼尼微", "阿淑尔巴尼帕之世，国势极盛", ["assyria", "meso"]),
    "elam": ("埃兰", "苏萨", "亚述东邻，屡遭兵锋"),
    "caucasus": ("乌拉尔图", "图什帕", "凡湖之滨的山地王国"),
    "iran": ("米底", "埃克巴坦那", "诸部渐合，蓄势待发"),
    "arabia": ("示巴", "马里布", "也门绿洲的香料之国"),
    "ganges": ("吠陀十六国", "—", "恒河上游的列国并立"),
    "greece": ("希腊城邦", "科林斯", "古风时期，重装步兵与殖民"),
    "italy": ("伊特鲁里亚", "塔尔奎尼亚", "十二城邦联盟"),
    "northchina": ("东周", "洛邑", "平王东迁，王纲解纽", ["northchina", "centralplain"]),
    "southchina": ("楚", "郢", "汉水以南的南方大国"),
    "southwest": ("蜀", "成都", "岷江上游的蜀国"),
}

C[-6] = {
    "nile": ("古埃及", "塞易斯", "第二十六王朝，普萨美提克中兴"),
    "nubia": ("库施", "纳帕塔", "尼罗河第四瀑布以南"),
    "levant": ("腓尼基", "推罗", "推罗围城十三年未下"),
    "anatolia": ("吕底亚", "萨迪斯", "与米底以哈里斯河为界"),
    "meso": ("新巴比伦", "巴比伦", "尼布甲尼撒之世，空中花园", ["meso", "assyria"]),
    "caucasus": ("乌拉尔图", "图什帕", "米底与斯基泰夹击之下"),
    "iran": ("米底", "埃克巴坦那", "基亚克萨雷斯，联巴比伦灭尼尼微"),
    "arabia": ("示巴", "马里布", "马里布大坝与灌渠"),
    "indus": ("犍陀罗", "呾叉始罗", "五河之地的城邦"),
    "ganges": ("摩揭陀", "王舍城", "频毗娑罗，十六国争衡"),
    "greece": ("希腊城邦", "雅典", "梭伦改制前后"),
    "italy": ("伊特鲁里亚", "塔尔奎尼亚", "罗马王政后期的宗主"),
    "northchina": ("东周", "洛邑", "晋楚争霸，弭兵之会", ["northchina", "centralplain"]),
    "southchina": ("楚", "郢", "问鼎中原"),
    "southwest": ("蜀", "成都", "开明氏治蜀"),
}

C[-5] = {
    "iran": ("波斯帝国", "苏萨", "大流士一世，驿道与行省",
             ["nile", "levant", "anatolia", "meso", "assyria", "elam", "centralasia", "indus"]),
    "arabia": ("示巴", "马里布", "红海商道的南端"),
    "nubia": ("库施", "麦罗埃", "王庭南迁麦罗埃"),
    "ganges": ("摩揭陀", "王舍城", "阿阇世弑父，兼并诸国"),
    "greece": ("希腊城邦", "雅典", "提洛同盟与伯罗奔尼撒战争"),
    "italy": ("罗马共和国", "罗马", "共和初立，与伊特鲁里亚争雄"),
    "northchina": ("东周", "洛邑", "春秋末，卿大夫专权", ["northchina", "centralplain"]),
    "southchina": ("楚", "郢", "昭王复国，东侵江淮"),
    "southwest": ("蜀", "成都", "开明王朝"),
}

C[-4] = {
    "iran": ("亚历山大帝国", "巴比伦", "灭波斯，东至印度河",
             ["nile", "levant", "anatolia", "meso", "assyria", "elam", "centralasia", "indus"]),
    "arabia": ("纳巴泰", "佩特拉", "凿岩为城的商队之国"),
    "nubia": ("库施", "麦罗埃", "冶铁与金字塔"),
    "ganges": ("难陀王朝", "华氏城", "摩揭陀一统恒河"),
    "balkan": ("马其顿", "佩拉", "腓力二世，喀罗尼亚之战", ["balkan", "greece"]),
    "italy": ("罗马共和国", "罗马", "高卢人焚城后重建，拉丁战争"),
    "centralplain": ("魏", "大梁", "李悝变法，首霸战国"),
    "northchina": ("赵", "邯郸", "三家分晋，胡服骑射"),
    "southchina": ("楚", "郢", "悼王用吴起"),
    "southwest": ("蜀", "成都", "开明十二世"),
}

C[-3] = {
    "nile": ("托勒密王朝", "亚历山大里亚", "继业者之国，图书馆与灯塔"),
    "levant": ("塞琉古王朝", "安条克", "叙利亚的继业者大国", ["levant", "meso", "assyria", "iran"]),
    "anatolia": ("帕加马", "帕加马", "阿塔罗斯王朝，与加拉太人周旋"),
    "centralasia": ("巴克特里亚王国", "蓝氏城", "希腊人治下的阿姆河绿洲"),
    "arabia": ("纳巴泰", "佩特拉", "乳香与没药的商队"),
    "nubia": ("库施", "麦罗埃", "冶铁与金字塔"),
    "indus": ("孔雀王朝", "华氏城", "阿育王，法敕刻于石", ["indus", "ganges", "deccan"]),
    "balkan": ("马其顿王国", "佩拉", "安提柯王朝", ["balkan", "greece"]),
    "italy": ("罗马共和国", "罗马", "第一次布匿战争，取西西里"),
    "mongolia": ("匈奴", "单于庭", "头曼、冒顿，控弦三十万"),
    "northchina": ("秦", "咸阳", "横扫六合，书同文车同轨",
                   ["northchina", "centralplain", "southchina", "southwest"]),
}

C[-2] = {
    "nile": ("托勒密王朝", "亚历山大里亚", "国势日蹙，倚罗马为援"),
    "levant": ("哈斯蒙尼", "耶路撒冷", "马加比起义后的犹太王国"),
    "iran": ("帕提亚", "泰西封", "密特里达提一世，取巴比伦", ["iran", "meso", "assyria"]),
    "centralasia": ("大月氏", "蓝氏城", "自敦煌西迁，臣大夏"),
    "arabia": ("纳巴泰", "佩特拉", "红海与地中海的转口"),
    "nubia": ("库施", "麦罗埃", "女王摄政"),
    "ganges": ("巽伽王朝", "华氏城", "孔雀之后，婆罗门复兴"),
    "indus": ("印度-希腊王国", "呾叉始罗", "弥兰陀之世，佛经里的问难"),
    "italy": ("罗马共和国", "罗马", "灭迦太基与科林斯",
              ["italy", "iberia", "balkan", "greece", "maghreb", "anatolia"]),
    "mongolia": ("匈奴", "单于庭", "冒顿之后，与汉和亲"),
    "northchina": ("西汉", "长安", "文景之治，郡国并行",
                   ["northchina", "centralplain", "southchina", "southwest"]),
}

C[-1] = {
    "italy": ("罗马帝国", "罗马", "自共和入元首制，地中海为内湖",
              ["italy", "iberia", "gaul", "balkan", "greece", "maghreb",
               "anatolia", "nile", "levant"]),
    "iran": ("帕提亚", "泰西封", "与罗马争两河", ["iran", "meso", "assyria"]),
    "centralasia": ("大月氏", "蓝氏城", "五翕侯并立之前"),
    "arabia": ("纳巴泰", "佩特拉", "商道渐为罗马海路所夺"),
    "nubia": ("库施", "麦罗埃", "与罗马交锋后议和"),
    "ganges": ("甘婆王朝", "华氏城", "巽伽之后，婆罗门权臣代立"),
    "indus": ("印度-希腊王国", "呾叉始罗", "希腊钱币与佛塔并见"),
    "deccan": ("百乘王朝", "普拉蒂什塔纳", "德干高原的婆多婆诃那"),
    "mongolia": ("匈奴", "单于庭", "五单于争立"),
    "korea": ("卫氏朝鲜", "王险城", "卫满亡命所建"),
    "northchina": ("西汉", "长安", "武帝通西域，设都护",
                   ["northchina", "centralplain", "southchina", "southwest"]),
}

# 示巴只在也门，纳巴泰只在约旦以北——别让它们铺满整个阿拉伯半岛。
for _c, _d in C.items():
    for _k, _v in list(_d.items()):
        if _v[0] == "示巴":
            _d["arabia"] = ("示巴", _v[1], _v[2], ["yemen"])
            if _k != "arabia":
                del _d[_k]
        elif _v[0] == "纳巴泰":
            _d[_k] = ("纳巴泰", _v[1], _v[2], ["nabatea"])

# 一个大国若在 parts 里并进了别的块，那一块就不再单列，免得同一政权出现两次。
for _c, _d in C.items():
    _claimed = set()
    for _k, _v in list(_d.items()):
        if len(_v) > 3:
            _claimed |= set(_v[3]) - {_k}
    for _k in _claimed:
        _d.pop(_k, None)

# 只给"已成国"的文明上色；部落、人群、文化一律留白。
# 想给某个新的政权上色，把名字加进这个集合即可。
STATE_NAMES = {
    "古埃及", "乌尔第三王朝", "伊辛-拉尔萨", "古巴比伦", "巴比伦", "加喜特巴比伦",
    "苏美尔城邦", "亚述", "古亚述", "中亚述", "新亚述", "新巴比伦", "埃兰", "米坦尼",
    "赫梯", "赫梯旧王国", "赫梯诸邦", "喜克索斯", "迦南城邦", "腓尼基",
    "米诺斯", "迈锡尼", "克里特诸邦", "希腊城邦",
    "吠陀十六国", "摩揭陀", "难陀王朝", "孔雀王朝", "巽伽王朝", "甘婆王朝",
    "犍陀罗", "印度-希腊王国", "百乘王朝",
    "弗里吉亚", "吕底亚", "乌拉尔图", "米底", "波斯帝国", "亚历山大帝国",
    "马其顿", "马其顿王国", "塞琉古王朝", "托勒密王朝", "帕加马", "巴克特里亚王国",
    "帕提亚", "大月氏", "纳巴泰", "哈斯蒙尼", "示巴", "伊特鲁里亚",
    "罗马共和国", "罗马帝国",
    "库施", "库施王朝", "哈拉帕",
    "夏", "商", "西周", "东周", "赵", "魏", "楚", "蜀", "秦", "西汉",
    "匈奴", "卫氏朝鲜",
}
BLANK = 255   # 陆地，但这一世纪还没有国家


def land_mask():
    """按真实海陆把多边形裁到陆地上，免得色块漫进海里。"""
    from shapely.geometry import shape
    from shapely.ops import unary_union
    from shapely import contains_xy
    geo = json.load(open(os.path.join(GEO, "land.geojson"), encoding="utf-8"))
    gs = []
    for f in geo["features"]:
        try:
            g = shape(f["geometry"]).simplify(0.02)
        except Exception:
            continue
        if not g.is_empty:
            gs.append(g)
    land = unary_union(gs)
    lons = LON0 + (np.arange(COLS) + 0.5) * CELL
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    X, Y = np.meshgrid(lons, lats)
    return contains_xy(land, X, Y)


def rasterize(cent, land=None):
    img = Image.new("L", (COLS, ROWS), 0)
    d = ImageDraw.Draw(img)
    slots = []
    for i, (slot, val) in enumerate(cent.items(), start=1):
        name, seat, desc = val[0], val[1], val[2]
        parts = val[3] if len(val) > 3 else [slot]
        for pk in parts:
            ring = P[pk]
            pts = [((lon - LON0) / CELL, (LAT0 - lat) / CELL) for lon, lat in ring]
            d.polygon(pts, fill=i)
        slots.append((slot, name, seat, desc, parts))
    grid = np.array(img)
    if land is not None:
        grid = np.where(land, grid, 0).astype(grid.dtype)
        # 部落、人群、文化不上色；国家没画到的陆地也停在海陆线上，不再跨界蔓延
        void = [i for i, s in enumerate(slots, start=1) if s[1] not in STATE_NAMES]
        if void:
            grid = np.where(np.isin(grid, void), 0, grid)
        grid = np.where(land & (grid == 0), BLANK, grid)
    return grid, slots


def label_points(grid, targets):
    """标签锚点取"离本块本土最近的那一块"，不然跨海补出来的属地（格陵兰）会把标签拽走。"""
    from collections import deque
    seen = np.zeros(grid.shape, dtype=bool)
    comps = {}   # id -> [(size, r, c)]
    H, W = grid.shape
    for r0 in range(H):
        row = grid[r0]
        for c0 in range(W):
            v = int(row[c0])
            if v == 0 or seen[r0, c0]:
                continue
            q = deque([(r0, c0)])
            seen[r0, c0] = True
            rs, cs = [], []
            while q:
                r, c = q.popleft()
                rs.append(r); cs.append(c)
                for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    rr, cc = r + dr, c + dc
                    if 0 <= rr < H and 0 <= cc < W and not seen[rr, cc] and grid[rr, cc] == v:
                        seen[rr, cc] = True
                        q.append((rr, cc))
            comps.setdefault(v, []).append(
                (len(rs), int(np.median(rs)), int(np.median(cs))))
    out = {}
    for i, lst in comps.items():
        tr, tc = targets.get(i, (None, None))
        if tr is None:
            best = max(lst)
        else:
            best = min(lst, key=lambda t: (t[1] - tr) ** 2 + (t[2] - tc) ** 2)
        out[i] = (best[1], best[2])
    return out


def rle(grid):
    flat = grid.ravel()
    out = []
    cur, n = int(flat[0]), 0
    for v in flat:
        v = int(v)
        if v == cur:
            n += 1
        else:
            out.append("%d:%d" % (cur, n))
            cur, n = v, 1
    out.append("%d:%d" % (cur, n))
    return ",".join(out)


def main():
    lats = LAT0 - (np.arange(ROWS) + 0.5) * CELL
    cell_km2 = (CELL * 111.32) ** 2 * np.cos(np.radians(lats))
    print("取陆地掩膜 ...")
    land = land_mask()
    print("陆地格:", int(land.sum()))
    data = {}
    for c in sorted(C):
        grid, slots = rasterize(C[c], land)
        holes = int((land & (grid == 0)).sum())
        if holes:
            print("  · 未归属陆地 %d 格" % holes)
        targets = {}
        for i, (slot, name, seat, desc, parts) in enumerate(slots, start=1):
            ring = P[parts[0]]
            lo = sum(p[0] for p in ring) / len(ring)
            la = sum(p[1] for p in ring) / len(ring)
            targets[i] = (int((LAT0 - la) / CELL), int((lo - LON0) / CELL))
        anchor = label_points(grid, targets)
        regs = []
        for i, (slot, name, seat, desc, parts) in enumerate(slots, start=1):
            if name not in STATE_NAMES:
                continue                      # 无国者留白，不进索引
            ys, xs = np.nonzero(grid == i)
            if len(ys) == 0:
                print("  !! 空地块", c, slot, name)
                continue
            r, cc = anchor.get(i, (int(np.median(ys)), int(np.median(xs))))
            reg = {
                "id": i,
                "n": name, "g": SLOT_GROUP[slot], "s": seat, "f": desc,
                "lon": round(LON0 + (cc + 0.5) * CELL, 2),
                "lat": round(LAT0 - (r + 0.5) * CELL, 2),
                "cells": int(len(ys)),
                "km2": int(round(float(cell_km2[ys].sum()), -3)),
            }
            alias = SLOT_ALIAS.get(slot)
            if alias:
                reg["a"] = alias
            regs.append(reg)
        data[str(c)] = {"n": len(regs), "rle": rle(grid), "regions": regs}
        print("  %3d 世纪: %2d 个国, 着色 %6d 格, 留白陆地 %6d 格"
              % (c, len(regs), int(((grid > 0) & (grid != BLANK)).sum()),
                 int((grid == BLANK).sum())))

    body = ["// 由 scripts/build_hist.py 生成，请勿手工编辑",
            "// 前 21 — 前 1 世纪的文明版图，每格 0.5°，rle 为 \"编号:格数\" 序列（逐行）",
            "window.CHist = {"]
    for k in sorted(data, key=int):
        d = data[k]
        body.append('  "%s": {"n": %d, "rle": "%s",' % (k, d["n"], d["rle"]))
        body.append("   regions: %s}," % json.dumps(d["regions"], ensure_ascii=False))
    body.append("};")
    body.append("")
    io.open(OUT, "w", encoding="utf-8").write("\n".join(body))
    print("写出", OUT, os.path.getsize(OUT) // 1024, "KB")


if __name__ == "__main__":
    main()
