"""把 js/data.js 里的区域清单写进 README.md 的表格区。

用法： python scripts/make_readme.py
"""
import io
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "js", "data.js")
README = os.path.join(ROOT, "README.md")

GROUPS = [
    ("EU", "欧洲"),
    ("ME", "近东与北非"),
    ("SA", "南亚与中亚"),
    ("SE", "东南亚"),
    ("OC", "大洋洲"),
    ("AM", "美洲"),
    ("AF", "非洲"),
    ("EA", "东亚"),
]


def load_regions():
    s = io.open(DATA, encoding="utf-8").read()
    i = s.index("window.CRegions =")
    j = s.index("[", i)
    k = s.rindex("]")
    return json.loads(s[j:k + 1])


def fmt_area(km2):
    w = km2 / 10000.0
    if w >= 1000:
        return "{:,} 万".format(int(round(w)))
    return "{:.1f} 万".format(w)


def build():
    regs = load_regions()
    out = []
    for key, label in GROUPS:
        rows = [r for r in regs if r["group"] == key]
        if not rows:
            continue
        out.append("### {}（{}）\n".format(label, len(rows)))
        out.append("| # | 区域 | 构成 | 中心 | 面积 |")
        out.append("| ---: | --- | --- | --- | ---: |")
        for r in rows:
            out.append("| {} | {} | {} | {} | {} |".format(
                r["id"], r["name"], r["full"], r["seat"], fmt_area(r["km2"])))
        out.append("")
    out.append("合计 **{} 个区域**。".format(len(regs)))
    return "\n".join(out)


def main():
    block = build()
    s = io.open(README, encoding="utf-8").read()
    pat = re.compile(r"(<!-- BEGIN REGIONS -->)(.*?)(<!-- END REGIONS -->)", re.S)
    if not pat.search(s):
        raise SystemExit("README.md 里找不到表格标记")
    s = pat.sub(lambda m: m.group(1) + "\n\n" + block + "\n\n" + m.group(3), s, count=1)
    io.open(README, "w", encoding="utf-8", newline="\n").write(s)
    print("已更新 README.md 的区域清单")


if __name__ == "__main__":
    main()
