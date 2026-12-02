# 录播教室预约管理系统

面向学校录播教室的时段预约系统。同一套 MySQL 数据表支撑三种访问形态：**微信小程序**（当前主线）、**Node.js API 服务**、**PHP 网页版**（历史版本，仍可独立运行）。

> 零上下文的接管者请直接读 [`docs/AI_HANDOFF.md`](docs/AI_HANDOFF.md) —— 目标是在 30 分钟内定位入口、构建、运行、测试。

## 三种形态

| 形态 | 目录 | 技术栈 | 状态 |
| --- | --- | --- | --- |
| 微信小程序 | `src/miniprogram/` | 原生小程序（WXML/WXSS/JS），10 个页面 | 主线，v2.0.0 |
| API 服务 | `src/server/` | Node.js 18+ / Express 4 / mysql2，26 个接口 | 主线，v2.0.0 |
| PHP 网页版 | `src/php-web/`（源码）、`dist/php-web/`（宝塔上传包） | PHP 7.4–8.x / PDO / Bootstrap 5 / FullCalendar 6 | 维护态，v1.7 |

三者共用同一个数据库 `record_room`，预约数据实时同步：PHP 网页版写入的预约，小程序端立即能看到；反之亦然。原因是两边操作的是同一批表，而不是各存一份。

## 目录结构

```
record-room-booking/
├── src/
│   ├── miniprogram/          微信小程序工程（用微信开发者工具打开此目录）
│   │   ├── app.js / app.json / app.wxss / project.config.json / sitemap.json
│   │   ├── utils/            config.js（API 地址）| api.js（请求层）| auth.js | datetime.js
│   │   └── pages/            index / login / profile-complete / board / book /
│   │                         mine / detail / profile / admin-login / admin
│   ├── server/               Node.js API
│   │   ├── app.js            全部路由与业务逻辑（约 870 行）
│   │   ├── auth.js           HMAC-SHA256 无状态 token（用户 / 管理员双身份）
│   │   ├── db.js             mysql2 连接池 + 事务包装
│   │   ├── migrate.js        幂等建表与升级（schema_version=3）
│   │   ├── selftest.js       端到端冒烟测试（12 组用例，走真实 MySQL）
│   │   ├── .env              脱敏占位版（真实凭据不入库）
│   │   └── .env.example      配置模板
│   └── php-web/              PHP 网页版源码（含 db.sql）
├── dist/php-web/             宝塔上传包（= src/php-web 去掉 db.sql）
├── docs/                     交接与部署文档
├── tests/selfcheck.py        六场景静态自检
└── releases/v2.0.0/          版本归档（源码快照 + 文档快照 + SHA256SUMS）
```

## 快速开始

### 小程序 + API

```bash
cd src/server
npm install
cp .env.example .env       # 仓库内的 .env 是脱敏占位值，必须填真实数据库信息
npm run migrate            # 幂等建表 / 升级，可重复执行
npm start                  # 监听 http://localhost:3000
```

用微信开发者工具打开 `src/miniprogram/`，在「详情 → 本地设置」勾选 **不校验合法域名、web-view、TLS 版本以及 HTTPS 证书**。`utils/config.js` 的 `DEFAULT_API_BASE` 默认 `http://localhost:3000`，真机调试需改成电脑局域网 IP。

未配置 `WX_APPID` / `WX_SECRET` 时后端进入**演示模式**（本机 `dev_xxx` 身份），小程序登录页会显示醒目提示。正式上线必须配置真实微信凭证。

### PHP 网页版

把 `dist/php-web/` 内的全部文件上传到站点根目录，浏览器访问 `install.php` 走五步安装向导。完整步骤见 [`docs/网页版部署说明.md`](docs/网页版部署说明.md)。

## 核心业务规则

- **预约防冲突**：事务内 `SELECT ... FOR UPDATE` 加行锁，重叠判定为 `新开始 < 旧结束 且 新结束 > 旧开始`。
- **时长约束**：10 分钟 ~ 31 天，支持跨天；开始时间不得早于当前。
- **维护时段**：管理员设定的时段不可预约，日历红色标记；已有预约时会提示数量。
- **用途枚举**：录课 / 开会 / 教研 / 其他，「其他」必须填写补充说明。
- **管理员修改留痕**：改时间或用途时写入 `admin_modified` / `admin_modified_at` / `admin_modified_by` / `admin_note`，用户端显示「✎ 管理员已修改」。
- **手机号唯一**：微信用户首次登录可暂无手机号（`phone` 允许 NULL），完善资料时校验全局唯一。
- **密码存储**：管理员密码 bcrypt（`password_hash` / `password_verify`），明文不入库。
- **凭据边界**：`.env`、数据库密码、AppSecret 只存在于服务端，绝不进入小程序前端代码。

## 版本

当前 **2.0.0**（2026-11-15）。PHP 网页版独立迭代至 **1.7**，两条版本线并行记录于 [`docs/版本总览.md`](docs/版本总览.md)。

## 文档

| 文档 | 用途 |
| --- | --- |
| [`docs/AI_HANDOFF.md`](docs/AI_HANDOFF.md) | 零上下文接管入口：代码地图、调用链、命令与预期输出、已知坑 |
| [`docs/开发文档.md`](docs/开发文档.md) | 架构决策、数据模型、接口清单、二次开发指引 |
| [`docs/小程序版部署说明.md`](docs/小程序版部署说明.md) | 小程序上线全流程（含备案、HTTPS、审核） |
| [`docs/网页版部署说明.md`](docs/网页版部署说明.md) | PHP 版宝塔部署、使用说明、FAQ、v1.1–v1.7 变更史 |
| [`docs/版本总览.md`](docs/版本总览.md) | 两条版本线对照与归档位置 |
| [`docs/敏感信息与密钥管理.md`](docs/敏感信息与密钥管理.md) | 公开仓库的脱敏范围与轮换要求 |
| [`CHANGELOG.md`](CHANGELOG.md) | 变更记录 |
