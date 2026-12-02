#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""录播教室预约管理系统 静态自检：六场景，无需数据库与 Node 环境。

用法：
  python tests/selfcheck.py                  运行六场景静态自检
  python tests/selfcheck.py --archive X.Y.Z  幂等归档当前版本（已存在快照则拒绝）

退出码：0 = 全部通过；1 = 存在失败。
"""
import hashlib
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
DOCS = os.path.join(ROOT, "docs")
VERSION = "2.0.0"
RELEASE = os.path.join(ROOT, "releases", "v" + VERSION)

MP = os.path.join(SRC, "miniprogram")
SERVER = os.path.join(SRC, "server")
PHP = os.path.join(SRC, "php-web")
PHP_DIST = os.path.join(ROOT, "dist", "php-web")

PAGES = ["index", "login", "profile-complete", "board", "book",
         "mine", "detail", "profile", "admin-login", "admin"]

results = []


def report(name, ok, detail=""):
    results.append((name, ok, detail))
    print("[%s] %s%s" % ("PASS" if ok else "FAIL", name, (" - " + detail) if detail else ""))


def rel(path):
    return os.path.relpath(path, ROOT).replace("\\", "/")


def read(path):
    with open(path, encoding="utf-8", errors="ignore") as fh:
        return fh.read()


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def scenario1():
    """场景1：三形态结构完整性。"""
    issues = []
    for entry in ["app.js", "app.json", "app.wxss", "project.config.json", "sitemap.json"]:
        if not os.path.exists(os.path.join(MP, entry)):
            issues.append("miniprogram missing: " + entry)
    for page in PAGES:
        for ext in (".js", ".json", ".wxml", ".wxss"):
            p = os.path.join(MP, "pages", page, page + ext)
            if not os.path.exists(p):
                issues.append("page missing: %s/%s%s" % (page, page, ext))
    for entry in ["app.js", "auth.js", "db.js", "config.js", "utils.js",
                  "migrate.js", "selftest.js", "package.json", ".env", ".env.example"]:
        if not os.path.exists(os.path.join(SERVER, entry)):
            issues.append("server missing: " + entry)
    for entry in ["index.php", "dashboard.php", "admin.php", "install.php", "db.sql",
                  "assets/css/style.css", "assets/js/main.js",
                  "api/config.php", "api/login.php", "api/admin_api.php",
                  "api/add_reservation.php", "api/get_reservations.php",
                  "api/cancel_reservation.php", "api/install.php", "api/test_db.php"]:
        if not os.path.exists(os.path.join(PHP, entry.replace("/", os.sep))):
            issues.append("php-web missing: " + entry)
    for entry in ["index.php", "dashboard.php", "admin.php", "install.php",
                  "api/config.php", "assets/css/style.css"]:
        if not os.path.exists(os.path.join(PHP_DIST, entry.replace("/", os.sep))):
            issues.append("dist/php-web missing: " + entry)
    if os.path.exists(os.path.join(PHP_DIST, "db.sql")):
        issues.append("dist/php-web 不应含 db.sql（部署包按设计去除）")
    report("S1 三形态结构完整性", not issues,
           "pages=%d, issues=%d%s" % (len(PAGES), len(issues),
                                      (" | " + "; ".join(issues[:6])) if issues else ""))


def scenario2():
    """场景2：路径可达性 —— app.json 页面、tabBar、以及小程序接口表 ↔ 后端路由。"""
    issues = []
    # 2a. app.json 的 pages 与 tabBar 均应有对应文件
    app_json_path = os.path.join(MP, "app.json")
    try:
        app = json.loads(read(app_json_path))
    except Exception as e:
        report("S2 路径与接口可达性", False, "app.json 解析失败: %r" % e)
        return
    declared = app.get("pages", [])
    for entry in declared:
        for ext in (".js", ".json", ".wxml", ".wxss"):
            if not os.path.exists(os.path.join(MP, entry + ext)):
                issues.append("app.json page file missing: " + entry + ext)
    for item in app.get("tabBar", {}).get("list", []):
        if item.get("pagePath") not in declared:
            issues.append("tabBar pagePath not in pages: " + str(item.get("pagePath")))

    # 2b. 小程序 ROUTES 的路径集合应与 server/app.js 注册的路由一致
    routes_src = read(os.path.join(MP, "utils", "api.js"))
    mp_routes = set(
        m[1] for m in re.findall(r"(\w+):\s*\['(GET|POST)',\s*'([^']+)'\]", routes_src)
    )
    mp_pairs = set(re.findall(r"\w+:\s*\['(GET|POST)',\s*'([^']+)'\]", routes_src))
    app_src = read(os.path.join(SERVER, "app.js"))
    be_pairs = set(re.findall(r"app\.(get|post)\('([^']+)'", app_src))
    be_pairs = set((m.upper(), p) for m, p in be_pairs)
    missing_be = mp_pairs - be_pairs
    unused_be = be_pairs - mp_pairs
    if missing_be:
        issues.append("小程序调用了后端未实现的路由: " + ", ".join("%s %s" % p for p in sorted(missing_be)))
    # 后端多出的路由只做提示（可能有管理端专用或刻意预留）
    report("S2 路径与接口可达性", not issues,
           "pages=%d, mp_routes=%d, backend_routes=%d, issues=%d%s"
           % (len(declared), len(mp_pairs), len(be_pairs), len(issues),
              (" | " + "; ".join(issues[:6])) if issues else "")
           + ((" | 后端独有: " + ", ".join("%s %s" % p for p in sorted(unused_be))) if unused_be else ""))


def scenario3():
    """场景3：部署包与源码一致（dist/php-web 应等于 src/php-web 去掉 db.sql）。"""
    issues = []
    src_files = {}
    for dp, dn, fn in os.walk(PHP):
        for f in fn:
            p = os.path.join(dp, f)
            src_files[os.path.relpath(p, PHP)] = sha256(p)
    dist_files = {}
    for dp, dn, fn in os.walk(PHP_DIST):
        for f in fn:
            p = os.path.join(dp, f)
            dist_files[os.path.relpath(p, PHP_DIST)] = sha256(p)
    expected = {k: v for k, v in src_files.items() if k != "db.sql"}
    for k in sorted(expected):
        if k not in dist_files:
            issues.append("部署包缺失: " + k.replace(os.sep, "/"))
        elif dist_files[k] != expected[k]:
            issues.append("内容不一致: " + k.replace(os.sep, "/"))
    extra = set(dist_files) - set(expected)
    for k in sorted(extra):
        issues.append("部署包多余: " + k.replace(os.sep, "/"))
    report("S3 部署包与源码一致性", not issues,
           "src=%d, dist=%d, issues=%d%s"
           % (len(src_files), len(dist_files), len(issues),
              (" | " + "; ".join(issues[:6])) if issues else ""))


def scenario4():
    """场景4：敏感信息排除 —— .gitignore 关键项 + 真实凭据残留扫描。"""
    issues = []
    gi_path = os.path.join(ROOT, ".gitignore")
    if not os.path.exists(gi_path):
        issues.append(".gitignore missing")
    else:
        g = read(gi_path)
        for token in ["node_modules/", "*.log", "config.php", "install.lock", ".env.local"]:
            if token not in g:
                issues.append("gitignore missing: " + token)

    # 4a. 仓库内不应存在安装期产物
    for p in [os.path.join(PHP, "config.php"), os.path.join(PHP, "install.lock"),
              os.path.join(PHP_DIST, "config.php"), os.path.join(PHP_DIST, "install.lock")]:
        if os.path.exists(p):
            issues.append("安装期产物入库: " + rel(p))

    # 4b. 扫描文本文件中的疑似真实凭据
    suspicious = [
        (r"TOKEN_SECRET[ \t]*=[ \t]*rr-", "TOKEN_SECRET 仍为旧真实值"),
        (r"DB_PASS[ \t]*=[ \t]*(?!change-me|your-password|\s*$)[A-Za-z0-9!@#$%^&*_\-]{12,}",
         "DB_PASS 疑似真实密码"),
        (r"\b(?:\d{1,3}\.){3}\d{1,3}:3306\b", "文档中出现 IP:3306 形式的数据库地址"),
        (r"WX_SECRET[ \t]*=[ \t]*[A-Za-z0-9]{20,}", "WX_SECRET 疑似真实值"),
    ]
    scan_ext = (".md", ".txt", ".js", ".json", ".php", ".py", ".env", ".example")
    skip_dirs = {".git", "node_modules", "__pycache__", "releases"}
    hits = []
    for dp, dn, fn in os.walk(ROOT):
        dn[:] = [d for d in dn if d not in skip_dirs]
        for f in fn:
            if f.endswith(scan_ext) or f == ".env":
                p = os.path.join(dp, f)
                try:
                    s = read(p)
                except Exception:
                    continue
                for pattern, label in suspicious:
                    if re.search(pattern, s):
                        hits.append("%s ← %s" % (rel(p), label))
    for h in sorted(set(hits)):
        issues.append(h)
    report("S4 敏感信息排除", not issues,
           "issues=%d%s" % (len(issues), (" | " + "; ".join(issues[:6])) if issues else ""))


def scenario5():
    """场景5：版本号一致性。"""
    issues = []
    pkg_path = os.path.join(SERVER, "package.json")
    try:
        pkg_version = json.loads(read(pkg_path)).get("version", "")
    except Exception as e:
        pkg_version = ""
        issues.append("package.json 解析失败: %r" % e)
    if pkg_version != VERSION:
        issues.append("package.json version=%s != %s" % (pkg_version, VERSION))

    for t in ["README.md", "CHANGELOG.md", "docs/版本总览.md", "docs/AI_HANDOFF.md"]:
        p = os.path.join(ROOT, t.replace("/", os.sep))
        if not os.path.exists(p):
            issues.append("missing: " + t)
        elif VERSION not in read(p):
            issues.append("版本号未同步: " + t)

    if os.path.basename(RELEASE) != "v" + VERSION:
        issues.append("release 目录名与版本不匹配")

    # schema_version 一致性（migrate.js 写入值应为 3）
    mig = read(os.path.join(SERVER, "migrate.js"))
    m = re.search(r"'schema_version',\s*'(\d+)'", mig)
    if not m:
        issues.append("migrate.js 未找到 schema_version 写入")
    elif m.group(1) != "3":
        issues.append("schema_version=%s（文档声称 3）" % m.group(1))
    report("S5 版本号与 schema 一致性", not issues,
           "version=%s, issues=%d%s" % (VERSION, len(issues),
                                        (" | " + "; ".join(issues[:6])) if issues else ""))


def scenario6():
    """场景6：文档与归档完整性。"""
    issues = []
    required = ["README.md", "CHANGELOG.md", ".gitignore",
                "docs/AI_HANDOFF.md", "docs/开发文档.md", "docs/版本总览.md",
                "docs/小程序版部署说明.md", "docs/网页版部署说明.md",
                "docs/敏感信息与密钥管理.md", "tests/selfcheck.py"]
    for t in required:
        if not os.path.exists(os.path.join(ROOT, t.replace("/", os.sep))):
            issues.append("missing: " + t)

    h = os.path.join(DOCS, "AI_HANDOFF.md")
    if os.path.exists(h):
        s = read(h)
        for section in ["30 秒速览", "文档来源与差异说明", "业务硬约束", "代码地图",
                        "调用链", "测试", "数据模型", "版本策略", "已知坑", "验收清单"]:
            if section not in s:
                issues.append("AI_HANDOFF 缺章节: " + section)

    for f in ["SHA256SUMS.txt", "功能说明.md", "CHANGELOG.md"]:
        if not os.path.exists(os.path.join(RELEASE, f)):
            issues.append("release missing: " + f)

    # SHA256SUMS 必须覆盖 source/ 与 docs/ 下的每个文件
    sums = os.path.join(RELEASE, "SHA256SUMS.txt")
    if os.path.exists(sums):
        content = read(sums)
        for sub in ("source", "docs"):
            base = os.path.join(RELEASE, sub)
            if not os.path.isdir(base):
                issues.append("release missing dir: " + sub)
                continue
            for dp, dn, fn in os.walk(base):
                dn[:] = [d for d in dn if d != "__pycache__"]
                for f in fn:
                    p = os.path.join(dp, f)
                    rp = os.path.relpath(p, RELEASE).replace("\\", "/")
                    if sha256(p) not in content:
                        issues.append("哈希未记录: " + rp)
    report("S6 文档与归档完整性", not issues,
           "issues=%d%s" % (len(issues), (" | " + "; ".join(issues[:6])) if issues else ""))


def scenario_archive(version):
    """幂等归档：同版本快照已存在则拒绝覆盖。"""
    vdir = "v" + version
    target = os.path.join(ROOT, "releases", vdir)
    snap = os.path.join(target, "source")
    if os.path.isdir(snap) and os.listdir(snap):
        report("S7 归档幂等性", False, "快照已存在，拒绝覆盖: " + vdir)
        return
    os.makedirs(snap, exist_ok=True)
    os.makedirs(os.path.join(target, "docs"), exist_ok=True)
    for item in os.listdir(SRC):
        if item == "node_modules":
            continue
        s = os.path.join(SRC, item)
        d = os.path.join(snap, item)
        if os.path.isdir(s):
            shutil.copytree(s, d, dirs_exist_ok=True,
                            ignore=shutil.ignore_patterns("node_modules", "__pycache__", "*.log"))
        else:
            shutil.copy2(s, d)
    for f in ["AI_HANDOFF.md", "开发文档.md", "版本总览.md",
              "小程序版部署说明.md", "网页版部署说明.md", "敏感信息与密钥管理.md"]:
        s = os.path.join(DOCS, f)
        if os.path.exists(s):
            shutil.copy2(s, os.path.join(target, "docs", f))
    for f in ["README.md", "CHANGELOG.md"]:
        s = os.path.join(ROOT, f)
        if os.path.exists(s):
            shutil.copy2(s, os.path.join(target, f))

    lines = []
    for dp, dn, fn in os.walk(target):
        dn.sort()
        fn.sort()
        for f in fn:
            if f == "SHA256SUMS.txt":
                continue
            p = os.path.join(dp, f)
            lines.append("%s  %s" % (sha256(p),
                                     os.path.relpath(p, target).replace("\\", "/")))
    with open(os.path.join(target, "SHA256SUMS.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(lines) + "\n")
    report("S7 归档幂等性", True, "已创建 %s，记录 %d 个文件哈希" % (vdir, len(lines)))


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == "--archive":
        scenario_archive(sys.argv[2])
        return 0 if results and results[-1][1] else 1
    print("录播教室预约管理系统 selfcheck v%s" % VERSION)
    print("ROOT=%s" % ROOT)
    print("-" * 66)
    for fn in (scenario1, scenario2, scenario3, scenario4, scenario5, scenario6):
        try:
            fn()
        except Exception as e:
            report(fn.__name__, False, "exception: %r" % e)
    passed = sum(1 for _, ok, _ in results if ok)
    print("-" * 66)
    print("RESULT: %d/%d PASS" % (passed, len(results)))
    print("NOTE: npm run selftest（12 组端到端）与小程序真机编译需真实环境，本机待确认")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
