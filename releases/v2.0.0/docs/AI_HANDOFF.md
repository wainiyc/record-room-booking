# AI 接管文档

> 适用对象：零上下文的 AI 或新维护者。目标：**30 分钟内定位入口、构建、运行、测试**。
> 本文档基于 2026-12-02 对旧项目 `D:\Workbuddy\录播预约系统` 的实际勘察生成。凡本机未实机验证的结论，均已标注「待确认」。

## 0. 30 秒速览

- **项目**：录播教室预约管理系统 —— 学校录播教室的时段预约。三种形态共用一套 MySQL 表：微信小程序（主线）、Node.js API（主线）、PHP 网页版（维护态）。
- **技术栈**：小程序原生（WXML/WXSS/JS）；Node.js 18+ / Express 4.21 / mysql2 3.11；PHP 7.4–8.x / PDO / Bootstrap 5 / FullCalendar 6（CDN 引入）。
- **入口**：
  - API：`src/server/app.js`（873 行，26 个业务路由）
  - 小程序：`src/miniprogram/app.json`（10 页 + 3 个 tabBar）
  - PHP：`src/php-web/index.php`（用户入口）、`admin.php`（管理后台）、`install.php`（安装向导）
- **构建**：**三种形态都没有编译步骤**。Node 直接 `node app.js`；小程序由微信开发者工具编译；PHP 上传即运行。
- **运行**：`cd src/server && npm install && npm run migrate && npm start` → `http://localhost:3000`
- **测试**：`npm run selftest`（12 组端到端，需可连的 MySQL）；`python tests/selfcheck.py`（六场景静态自检，无需环境）
- **数据库**：MySQL 5.7+，库名 `record_room`，5 张表（`users` / `admins` / `reservations` / `maintenance` / `settings`），`settings.schema_version = 3`
- **版本**：小程序 + API = `2.0.0`；PHP 网页版 = `1.7`（两条线并行，见 `docs/版本总览.md`）
- **硬约束**：改代码前须获用户明确同意；凭据只存服务端；预约冲突必须走事务 + 行锁；已发布版本禁止覆盖。

## 1. 文档来源与差异说明

| 原文档 | 判定 | 处理 |
| --- | --- | --- |
| `小程序版部署说明.md`（203 行） | **可用** | 迁移为 `docs/小程序版部署说明.md`；目录结构适配新路径；数据库主机地址脱敏 |
| `部署说明.txt`（390 行） | **可用，信息密度高** | 迁移为 `docs/网页版部署说明.md`；第九章「本次更新」实为 v1.1–v1.7 完整变更史，原样保留；旧的 `D:\DeepSeekHarness\...` 路径已修正 |
| `.workbuddy/memory/2026-11-15.md` | **高价值** | 架构决策提炼进 `docs/开发文档.md` 第 2 节；原文件不迁移（属旧项目运行时数据） |
| `.wbapp_YxqvFW9kzhwCZo7kM58BGt.genie` | 失效指针 | 不迁移。内容是 `localDir: D:\Workbuddy\录播预约系统\miniprogram`，指向旧绝对路径 |
| 缺口：README、入口地图、调用链、命令预期输出、版本策略、已知坑、验收清单、自检脚本 | — | 由 `README.md`、本文档、`docs/开发文档.md`、`tests/selfcheck.py` 补齐 |

**已脱敏**：原 `server/.env` 含真实数据库地址、库密码与 `TOKEN_SECRET`。因本仓库为**公开仓库**，三者均已替换为占位值；原文档中出现的数据库服务器公网 IP 也已改为描述性表述。处理范围与轮换要求见 `docs/敏感信息与密钥管理.md`。

## 2. 业务硬约束（不能改 / 改前必须确认）

1. **改代码前须获用户明确同意**（用户长期要求）。不要擅自扩大改动范围；未实机联调的改动必须如实说明，不得声称「已验证」。
2. **凭据只存服务端**：数据库密码、`TOKEN_SECRET`、`WX_SECRET` 绝不可出现在 `src/miniprogram/` 任何文件里（小程序包可被反编译）。
3. **冲突校验不可弱化**：预约提交必须在事务内 `SELECT ... FOR UPDATE`，判定条件固定为 `新开始 < 旧结束 且 新结束 > 旧开始`。任何「先查后写」的改写都会引入并发双订。
4. **两形态共库**：PHP 与 Node 操作同一批表。改表结构必须同时验证两端仍可读写；`reservations` 的字段语义不可单方面变更。
5. **`phone` 可为 NULL**：微信用户首次登录时尚未填手机号，唯一索引必须允许多个 NULL。不要「修复」成 NOT NULL。
6. **`TOKEN_SECRET` 轮换即全端下线**：token 为无状态 HMAC，换 secret 会让所有已签发 token 立即失效，用户需重新登录。轮换需提前告知。
7. **预约不可跨形态重复释放**：取消预约是软取消（`status` 置位），不可物理删除，否则用户端历史记录消失。
8. **管理员改约必须留痕**：`admin_modified` 系列四个字段是用户端「✎ 管理员已修改」标记的唯一依据，不可省略。
9. **时区固定 `Asia/Shanghai`**：Node 侧 `timezone: '+08:00'`，PHP 侧 `date_default_timezone_set`。任一端改动会出现 8 小时偏移。
10. **PHP 版 `install.lock` 机制**：`install.lock` 存在时 `api/install.php` 拒绝执行。不要为了「方便重装」删除它。
11. **`config.php` / `install.lock` 由安装程序生成**：不是预置文件，不在源码里，不要提交。
12. **版本只增不改**：禁止覆盖 `releases/vX.Y.Z/`；归档脚本检测到同版本已存在时报错退出。
13. **旧项目零改动**：`D:\Workbuddy\录播预约系统` 保持原样作为回退源。

## 3. 代码地图

```
record-room-booking/
├── README.md / CHANGELOG.md / .gitignore
├── src/
│   ├── miniprogram/                 小程序工程（50 文件）
│   │   ├── app.json                 10 页注册 + tabBar（排期 / 我的预约 / 我的）
│   │   ├── utils/config.js          DEFAULT_API_BASE + 缓存读写（运行时可改服务地址）
│   │   ├── utils/api.js             26 个接口的路径表 + 统一请求层（token 注入、409 冲突透传）
│   │   ├── utils/auth.js            用户/管理员双 token + 演示身份（dev_xxx）持久化
│   │   ├── utils/datetime.js        日期格式化 / 区间计算
│   │   └── pages/                   index(分流) login profile-complete board book
│   │                                mine detail profile admin-login admin
│   ├── server/                      Node API（12 文件）
│   │   ├── app.js                   全部路由与业务逻辑（873 行）
│   │   ├── auth.js                  sign/verify（HMAC-SHA256，30 天）+ requireUser/requireAdmin
│   │   ├── db.js                    mysql2 连接池（10 连接）+ query/one/withTransaction/ping
│   │   ├── utils.js                 ok/fail 响应包装、BizError、参数校验、CSV 转义
│   │   ├── migrate.js               幂等建表 + 升级（5 表 + 默认管理员 + schema_version=3）
│   │   ├── selftest.js              12 组端到端用例，自带 dev_selftest_ 身份并清理
│   │   ├── .env.example             变量模板（仓库内 .env 是脱敏占位版）
│   │   └── config.js                dotenv 读取 + 默认值兜底
│   └── php-web/                     PHP 源码（15 文件，含 db.sql）
│       ├── index.php                用户登录 / 首次自动注册
│       ├── dashboard.php            预约看板：FullCalendar + 我的预约
│       ├── admin.php                管理后台单页
│       ├── install.php              安装向导前端（五步 AJAX）
│       └── api/                     config / install / test_db / login /
│                                    get_reservations / add_reservation /
│                                    cancel_reservation / admin_api
├── dist/php-web/                    宝塔上传包（= src/php-web 去 db.sql）
├── docs/                            AI_HANDOFF / 开发文档 / 版本总览 /
│                                    小程序版部署说明 / 网页版部署说明 /
│                                    敏感信息与密钥管理
├── tests/selfcheck.py               六场景静态自检
└── releases/v2.0.0/                 源码快照 + 文档快照 + SHA256SUMS + 功能说明
```

### 调用链

**小程序**：页面 `onLoad/onShow` → `utils/api.js` 的 `request()` → `wx.request` → 注入 `Authorization: Bearer <token>` → 后端 `auth.requireUser` → `app.js` 路由 → `db.withTransaction` → MySQL。

**PHP**：`index.php / dashboard.php / admin.php` → `require api/config.php`（提供 PDO、`json_out`、`current_user`、`require_admin`）→ `api/*.php` 接口 → 同一 MySQL。

**鉴权对比**：PHP 用 Session；Node 用无状态 HMAC token。两者互不共享登录态，但共享 `users` / `admins` 表，所以账号密码是同一套。

## 4. 运行

### 4.1 API 服务

```bash
cd src/server
npm install                # 首次；node_modules 约 8.9 MB（已在 .gitignore 排除）
cp .env.example .env       # 仓库内 .env 是脱敏占位版，必须填真实数据库信息
npm run migrate            # 幂等：建表 / 补字段 / 写默认管理员
npm start                  # 监听 http://localhost:3000
```

**预期输出**：`migrate` 打印连接成功与 MySQL 版本，随后逐表提示「已存在 / 已创建」，最后 `schema_version=3`。`npm start` 打印监听端口。

**验证**：`curl http://localhost:3000/api/health` 应返回 `{"code":0,...}`，其中 `data.mysql` 为数据库版本，`data.wx_login_ready` 为 `false`（未配微信凭证时）。

### 4.2 小程序

微信开发者工具 → 打开 `src/miniprogram/` →「详情 → 本地设置」勾选 **不校验合法域名、web-view、TLS 版本以及 HTTPS 证书**。

- `project.config.json` 的 `appid` 当前是 `touristappid`（游客 ID），**只能本地预览，不能真实微信登录**。
- API 地址默认 `http://localhost:3000`；真机调试需改成电脑局域网 IP，或在小程序「我的 → 服务地址」里运行时修改（存本机缓存）。
- 未配微信凭证时后端进入**演示模式**：登录页显示醒目提示，身份为本机持久化的 `dev_xxx`。清缓存即变新用户，属预期行为。

### 4.3 PHP 网页版

上传 `dist/php-web/` 内全部文件到站点根目录 → 访问 `/install.php` → 五步向导（连接数据库 → 建表 → 写管理员 → 写配置 → 生成 `install.lock`）。完整步骤与 FAQ 见 `docs/网页版部署说明.md`。**PHP 运行时本机未验证，标记待确认。**

## 5. 测试

| 命令 | 覆盖 | 依赖 | 本机状态 |
| --- | --- | --- | --- |
| `python tests/selfcheck.py` | 六场景静态：目录结构、路径可达、部署包与源码一致、敏感信息排除、版本一致、文档归档完整 | 仅 Python 3 | 已通过 |
| `cd src/server && npm run selftest` | 12 组端到端：健康检查、未登录拦截、微信首登、428 未完善资料、完善资料、提交预约、409 冲突、修改、我的/详情/日历、取消、管理员登录与统计/用户/预约、维护时段增删 | 可连的 MySQL | **待确认**（本机无 MySQL，未重跑） |
| 微信开发者工具编译 | 10 页 JSON 严格性、页面文件齐全、事件方法存在 | 微信开发者工具 | **待确认**（未在本机编译） |

`selftest.js` 使用 `dev_selftest_` 前缀的临时身份，结束后删除该用户及其预约，不会污染真实数据。但**仍建议在测试库上执行**。

## 6. 数据模型

| 表 | 关键字段 | 说明 |
| --- | --- | --- |
| `users` | `id` `phone`(NULL 允许) `openid`(唯一) `name` `status` `created_at` `last_login_at` | 小程序用户靠 `openid`，PHP 用户靠 `phone`；同一人可能两条记录，不会自动合并 |
| `admins` | `id` `username` `password`(bcrypt) `created_at` `last_login_at` | 两端共用 |
| `reservations` | `id` `user_id` `user_name` `phone` `purpose` `purpose_extra` `start_time` `end_time` `status` `created_at` `cancelled_at` `cancel_reason` `admin_modified` `admin_modified_at` `admin_modified_by` `admin_note` | `user_name`/`phone` 是**快照**，用户改资料时同步更新 |
| `maintenance` | `id` `title` `start_time` `end_time` `remark` | 管理员设定的不可预约时段 |
| `settings` | `skey` `svalue` `updated_at` | `site_name` / `announcement` / `schema_version` |

## 7. 版本策略

- 两条版本线：**小程序 + API 走 `2.x`**，**PHP 网页版走 `1.x`**。两者语义不同，不要合并成一个号。
- 发布流程：改 `package.json` 的 `version` → 更新 `CHANGELOG.md` → 更新 `docs/版本总览.md` → 执行 `python tests/selfcheck.py --archive X.Y.Z` 生成 `releases/vX.Y.Z/`。
- 归档幂等：目标目录已存在时脚本以退出码 1 结束，不覆盖。

## 8. 已知坑

1. **`project.config.json` 里是 `touristappid`**：真实微信登录必须换成自己的 AppID，且必须与 `WX_APPID` 一致，否则 `jscode2session` 报 `40029 invalid code`。
2. **`wx.request` 只接受已备案 HTTPS 域名**：不能是 IP、不能带端口、不能只配父域名。开发期靠「不校验合法域名」绕过。
3. **小程序备案是独立的一道**：与域名 ICP 备案互不替代，需在微信公众平台单独提交，建议并行启动。
4. **两形态数据「不一致」多半是连了不同的库**：核对 PHP 的根目录 `config.php` 与 Node 的 `.env` 是否指向同一库。
5. **时间差 8 小时**：检查 Node 的 `timezone: '+08:00'` 与 PHP 的 `date_default_timezone_set` 是否都在；MySQL 服务器时区也要正常。
6. **PHP 后台报 `Unknown column 'admin_modified'`**：老库未补字段。程序每次访问会自检并自动 ALTER；若数据库账号无 ALTER 权限，需手工执行 `docs/网页版部署说明.md` 第九章 v1.7 的升级 SQL。
7. **FullCalendar / Bootstrap 走 CDN**：服务器无法访问 `cdn.jsdelivr.net` 时日历空白。可本地化到 `assets/vendor/`。
8. **演示模式换设备就变新用户**：`dev_xxx` 存本机缓存，属预期。配真实凭证后以 `openid` 为准。
9. **`src/php-web/config.php` 与 `install.lock` 不存在是正常的**：由安装程序生成到站点根目录，`config.php` 含数据库密码，已被 `.gitignore` 排除。
10. **`node_modules` 本地保留但不入库**：保持项目可运行；`.gitignore` 已排除。不要为了「干净」删除它，也不要提交它。

## 9. 验收清单

交付前逐项确认：

- [x] 三形态源码相对旧项目逐字节一致（91 文件校验通过）
- [x] 无绝对路径硬编码（全项目扫描 `D:\` / `/workspace/` 零命中）
- [x] `.env` 真实凭据已脱敏；文档中数据库公网 IP 已脱敏
- [x] `node_modules`、`config.php`、`install.lock` 已由 `.gitignore` 排除
- [x] `python tests/selfcheck.py` 六场景全部通过
- [x] `releases/v2.0.0/` 含源码快照、文档快照、`SHA256SUMS.txt`
- [x] 旧项目 `D:\Workbuddy\录播预约系统` 零改动
- [ ] `npm run selftest` 在可连 MySQL 的环境复跑通过（**待确认**）
- [ ] 微信开发者工具编译 + 真机预览（**待确认**）
- [ ] PHP 版在宝塔环境实机安装（**待确认**）
