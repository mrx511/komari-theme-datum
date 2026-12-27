# AI Cache / Agent Handoff Log

> 这个文件给 AI 编程代理和二开维护者使用，用来保存任务计划、执行日志、验证结果、风险点和交接信息。它的目标是防止断网、会话丢失、上下文被压缩后无法继续工作。

## 使用规则

- 开始多文件、架构、安全、发布、迁移类任务前，先新增或更新“当前任务”。
- 开发中按时间追加“执行日志”。
- 结束前必须更新“验证记录”和“交接说明”。
- **每次更新后必须 bump `komari-theme.json` 的 `version`（用户上传新 zip 直接覆盖安装），并重新 `bun run build` 打包**，同时在 README 同步当前版本。
- 不要写入密钥、token、cookie、服务器密码、私有用户数据。
- 如果记录过期，直接标注“已完成/已废弃”，不要让后续 AI 误判。

## 当前任务

- 状态：done，v1.0.29 首页卡片丢包率百分号小间距（2026-12-27，用户反馈紧贴不太行、还是得有点间距）。M4 UI/UX。
- 实现：NodeCard 丢包率百分号去掉 -ml-[0.1em] 负边距紧贴，改为发丝空格 U+200A（&#8202;，约 1–2px）小间距，与 DStatus v1.0.15 一致；字号/字重/颜色/其余不变。
- 验证：lint+build 过，NodeCard chunk 含发丝空格+% 且无 -ml-[0.1em]，zip 清单 1.0.29；GitHub main 29f167a + release v1.0.29（datum-build-29f167a.zip）；DE-BeroHost 部署该 release zip（旧 1.0.28 备份 /opt/komari/backups/theme/datum.bak-1.0.28-20261227），线上 tz.ccxv.de 200、/themes/datum/komari-theme.json 清单 1.0.29。

- 状态：done，v1.0.28 首页卡片丢包率字重修复（2026-12-27）。M4 UI/UX。
- 根因：NodeCard 延迟值 font-semibold（600），同行丢包率 font-medium（500），细一档。修复：丢包率改 font-semibold（600）；百分号拆出负边距 -0.1em 与数字紧贴（字符串本无空格，收字形侧边距）；字号/颜色/其余不变。本地 main 与 origin 内容一致仅哈希重写，已对齐 origin/main 后改动。
- 验证：lint+build 过，zip 清单 1.0.28；GitHub main 6f251e2 + release v1.0.28（datum-build-6f251e2.zip）；DE-BeroHost 部署该 release zip（旧 1.0.27 备份 /opt/komari/backups/theme/datum.bak-1.0.27-20261227），线上 tz.ccxv.de 200、/themes/datum/komari-theme.json 清单 1.0.28，NodeCard chunk 含延迟 text-[13px] font-semibold 与丢包 text-[12px] font-semibold、无旧 font-medium 丢包类，含 -ml-[0.1em] 且 CSS 规则 margin-left:-.1em、--font-weight-semibold:600。

- 状态：done，v1.0.27 首页柱状图比例调整（2026-12-27，用户反馈上面延迟柱太高、下面丢包小柱太矮）。M4 UI/UX。
- 实现：延迟量程 sqrt(延迟/300)→sqrt(延迟/600)（50ms≈29%、200ms≈58%、290ms≈70%、360ms≈77%，最小可见 10% 保留）；丢包小柱 /20 满格 min22% → /10 满格 min30%；容器总高仍 22px，内部分配延迟区 14px+基线 1px+丢包区 7px（NodeCard：基线 bottom-7、延迟 bottom-8×14px、丢包 top-15×7px），与 DStatus 同量程同分配。颜色分档、24h 窗口、首页只 v4、字号配色不动。
- 验证：lint+build 过，zip 清单 1.0.27；GitHub main fb3ab8a + release v1.0.27（datum-build-fb3ab8a.zip）；DE-BeroHost 部署该 zip（旧 1.0.26 备份 /opt/komari/backups/theme/datum.bak-1.0.26-20261227），线上 tz.ccxv.de 200、清单 1.0.27，datum-services chunk 含 sqrt(延迟/600) 与丢包 max(30, loss/10)，NodeCard chunk 含 14px/7px 与 bottom-8/top-15 定位、无旧 16px。真实数据（24h avg）：DE-BeroHost/UK 约 262–270ms 新柱约 66–67%（旧 93–95%），USA-Vmiss 约 153ms 约 51%。

- 状态：done，v1.0.26 首页柱状图颜色与窗口对齐 DStatus（2026-12-27，用户截图：Komari 境外节点近满格全红、DStatus 颜色合理）。M4 UI/UX。
- 根因：柱高公式两边同为 sqrt(延迟/300)；颜色差异在 Komari 按延迟绝对值分档（>160 橙、>200 红），DStatus 默认绿、仅丢包/告警变色；窗口 Komari 近 1 小时 20 桶被 `Math.min(preserveTime,1)` cap 死，DStatus 24h 逐小时。
- 实现：`useNodePingDisplay` 柱色改丢包驱动（无丢包 signal-2 绿、>0 signal-4 琥珀、≥5% signal-5 红、全丢包红）；窗口 `min(ping_record_preserve_time,24)` 小时、24h 时逐小时 24 桶（线上 preserve=168）；丢包小柱 /20 满格、min 22%、>0 琥珀/≥5% 红；桶均值按降采样 count 加权（`useNodePingStats` 历史点带 latencyWeight/lossWeight）；卡片丢包率保持近 1 小时口径（另发轻量 getPingMetricStats hours=1，约 2KB/节点，失败回退窗口均值并改文案）；列表视图条同步。字号、四套配色未动。
- 验证：lint+build 过，zip 清单 1.0.26；线上 RPC 实测 preserve=168、24h max_points=150 单节点约 102KB（gzip 后更小）；本地 dist 代理线上 API 无头 Chromium 截图，51 个任务图均 24 桶，境外节点以绿为主，山东电信列红多为真实丢包 10–20%（与 DStatus severity 同判），tooltip 显示近1小时丢包+近24小时趋势。

- 状态：done，v1.0.19 修复无 v6 节点仍显示 v6 行（2026-12-27，用户截图实证 HK-AliyunC）。
- 根因：metric 延迟序列全丢包下发 0（非 null/-1），useNodePingStats 把 0 当 0ms 有效采样，hasV6 恒真。修复：metric 延迟 <=0 转 -1 丢包标记；hasV6 只认 >0 真实延迟，纯 v6 样本 <5 先不隐藏防误判。
- 验证：线上 RPC 原始数据 HK-AliyunC/HK-CST/HK-V6VPS 纯 v6 total59 valid0 latest null、延迟序列 59 个 0；CN-Home valid59。

- 状态：done，v1.0.18 无 v6 节点不显示 v6 延迟行（2026-12-27，用户补充）。M4 UI/UX。
- 实现：`useNodePingDisplay` 以纯 v6 目标（电信v6/联通v6，AAAA-only）近 1 小时有效采样为信号（公开接口不下发节点 IP；教育网v6 双栈回落 IPv4 不作依据）；无有效采样时过滤全部 v6 任务，卡片只显示第一行 v4。双栈节点两行照常。
- 验证：lint+build 过；线上 RPC 核对 17 节点 v6 有效采样与双栈名单一致（9 双栈 / 8 无 v6）。

- 状态：done，v1.0.15 首页卡片延迟目标排布顺序调整（2026-12-27，用户指定顺序）。M4 UI/UX。
- 实现：`useNodePingDisplay` 的 preferredOrder 改为 Home/山东电信/教育网/山东联通v6/山东联通/山东电信v6/山东电信 IPv6/教育网v6（两行三列：第一行 Home/电信/教育网，第二行 联通v6/电信v6/教育网v6；别名紧跟本名），未知任务保持后端顺序垫后。字号、四套配色未动。
- 验证：lint+build 过；GitHub release v1.0.15（datum-build-00b0671.zip）；DE-BeroHost /opt/komari/data/theme/datum/ 已覆盖部署（旧版备份 datum.bak-1.0.14-20261227），清单 1.0.15、本机 2211 与公网 tz.ccxv.de 均 200，公网 datum-services chunk 含新顺序数组；RPC 实测 CN-Home 六任务数值齐全。本地 Chromium 经代理连 tz.ccxv.de 隧道失败，未截图。

- 状态：done（待部署验证），v1.0.14 首页卡片延迟一排多列（2026-12-27，用户反馈 v6 监测在首页看不到）。M4 UI/UX。
- 实现：NodeCard 延迟区由逐任务竖排改为一排多列（任务数动态列数），顺序 Home/电信/电信v6/联通v6/教育/教育v6 优先、其余保持后端顺序；列头短名（去山东前缀、教育网→教育、IPv6→v6），每列最近延迟+20格延迟条+20格丢包条+1小时丢包率。
- 验证：lint+build 过，zip 清单 1.0.14。

- 状态：done（待部署），v1.0.13 节点详情 IP 质量（2026-12-25，用户要求与 DStatus 版同款）。M5 新功能。
- 实现：`src/components/IpQualityPanel.vue` 按节点名 fetch 站长自建脱敏聚合 JSON（设置 `ipQualityUrl`，清单默认作者聚合、store 兜底同值、显式留空关闭），展示基础信息/九库类型/四库风险分/八库风险因子/解锁矩阵（含 MetaAI、地区流媒体、25 端口邮件）/IPv4·IPv6 切换；无数据、fetch 失败静默不渲染，过期 >48h 标注。详情分区标签页新增「IP 质量」页签，非分区模式纵向追加在 Ping 图后。访客默认可见（数据不含真实 IP/坐标）。
- 验证：lint+build 过，zip 内清单 1.0.13。部署：后台上传 datum-build zip 覆盖启用；若后台主题设置里已有旧值，确认「IP 质量聚合数据地址」指向自己的聚合。

- 状态：done，v1.0.3 地球标记补齐（2026-12-17，用户指出 Komari 地球只有国旗、没地区信息）。M4 UI/UX。
- 路线：保留 cobe 点阵球叠加标记层，没换自绘。原旗帜本就是 DOM 层按 phi/theta 正交投影跟随旋转，同步已验证；换自绘要移植 DStatus 的 WebGL 点阵+陆地数据，包体积和风险都不划算，cobe 原生 arcs 是不透明实线也不够克制。球半径改 cobe 真值 0.8（旧 0.84 浮在陆地外）。
- 实现：`src/utils/globeRegions.ts` 按地区代码聚合城市簇（国家锚点、在线/总数、状态色与 DStatus 同值）、经度环状骨干至多 8 条、slerp 大圆采样+随弧长抬升。cobe 组件加 canvas 叠加层（虚线飞线+脉冲跟随 --obs-gold、引线、状态点，画布四周借 56px）和 DOM 芯片（小旗+地区名+节点数+状态点）。芯片每帧候选打分避让（芯片重叠/盖点/画幅/距离/朝外/迟滞），挤不下让位只留点，常规至多 8 枚、小容器 6 枚；深度 z 驱动球缘淡出与背面隐藏。线状地球同步同款芯片+状态点+虚线飞线，雷达保留，行距至少 24。
- 验证：lint+build 过。mock 夹具加 `regionCodes` 选项（港/中/日/新密集+美德英，香港 1 台离线），1500 浅色特写、深色拖到美洲面（亚洲芯片全隐）、线状、390 无横向溢出均人工复核（preview-local/datum-globe-chips-*，不提交；临时截图 spec 已删）。LICENSE 未动，默认 compact，未部署线上。

- 状态：done，v1.0.2 rev2 同步（2026-12-17，用户批准 DStatus 版 rev2 样张）。M4 UI/UX。
- 字体：全站系统无衬线栈，删 JetBrains Mono/Oswald 网页字体；等宽只留 UUID/IP/ASN/代码/图纸图号与图纸坐标刻度。阶梯 眉题11.5/标签12.5/副行13.5/状态15/指标28·650/巨型 clamp(84,8vw,124)·600，tabular，英文小标签 ≤.14em，中文不拉字距（标题、表头、卡片标签、蓝图图纸全改；ECharts 本就是系统 sans，只加深轴标签）。
- 地球与 hero：cobe 撤 sepia 滤镜与模糊，浅色 mapBrightness 2.6（shader 里越高点压得越深，实测过 0.18/0.55/2.6/5）、球面近白无 beige、2 万点；深色中性浅墨点。hero 压矮，地球 xl 368px（1500 实测 top83、导航下沿约57、完整入画，指标带 461），折线 2.4px，底部数字 650。纸底 #fbfaf7，深色 #141311。
- 配色四套对齐 DStatus：warm-gold 默认/cyanotype 晒图蓝/emerald/amethyst 紫晶，换色只动纸底/细线/编号/雷达弧/进度线/选中态，正文与地球恒中性墨；store 迁移旧值 blueprint、amber→warm-gold，violet→amethyst。编号色从朱红改强调色（朱红只剩告警语义）。
- 验证：lint+build 过，四配色×明暗 8 条 Playwright 断言过（断言同步改中性墨+强调色），1500 浅色首页与晒图蓝蓝图图纸 mock 截图人工复核（preview-local/rev2-*，不提交）。视觉截图基线继续过期未更新。展示信息与功能未动，默认 compact，LICENSE 未动，未部署线上。

- 状态：in-progress，v1.0.1 观测台驾驶舱正式采用（2026-12-17）。用户否决上一版地球变色与墨黑方案，要求排版和地球仿观测台、展示信息用自己的。
- 里程碑：M4 UI/UX。驾驶舱（NodeGeneralCards）重排为不对称版式：左巨型在线数+地区芯片，右金色密点阵 cobe 地球（earthRenderer 默认改 cobe，线状仍可选），底部指标横带四组（配额流量+累计上下行、剩余价值+月均点击明细、实时下行/上行+客户端滚动折线、到期提醒）。Komari 无今日流量口径，副行用累计替代。指标卡保留在横带下方，默认组合改资源项避免重复；预设/自定义不变。
- 配色：默认配色令牌换观测台——浅色象牙纸 #f7f2e7+墨字+黄铜金，深色黑金 #14110c；--obs-_令牌不随配色切换。地球恒金：cobe 删 palette 变色与 ink 开关，main.css 删 data-globe=ink 块与配色块里的 --globe-_ 覆盖，untracked 的 ink 测试文件已删。cobe 浅色点阵受 shader 限制只能深色，用 sepia 滤镜调暖金（深色不用滤镜）。
- 边界：数据/请求/权限/路由未动，默认卡片 compact，LICENSE 未动，工具（蓝图/对比/性价比/导出/日志）未动。已保存 earthRenderer=line-grid 的站点会继续显示线状金地球，需在设置里切 cobe。
- 验证：lint+build 通过，mock 夹具 1920 浅色截图人工复核，390 无横向溢出；深色未截图，靠令牌值。视觉基线因设计变化过期，未更新。

## 2026-12-17 · Datum v1.0.4 地球计数对齐 REGIONS

- 线上 v1.0.3 发现地球标签（香港 5、新加坡 1）与左侧 REGIONS（香港 4、新加坡 2）不一致。根因：REGIONS 读节点配置 `node.region`，地球的 `useNodeGeoClusters` 却优先用 IP 地理定位（`lookupIpGeo`）的 countryCode 聚簇，一台新加坡节点 IP 定位在香港。
- `useNodeGeoClusters` 重写为只读 `node.region`，与 REGIONS 共用 `getRegionDisplayName`/`getRegionCode`，锚点取 `COORD_MAP` 地区代表坐标；地区未配/无坐标的节点两边都不显示。地球不再发 IP 定位请求（`provider.service` 的 geo 查询不受影响），`RegionCluster` 的 asn/org 字段随之删除（无消费方）。

## 2026-12-17 · Datum v1.0.5 状态行与地区芯片加雄厚

- 用户圈了 DStatus 版两处说字体不太雄厚，Komari 版同步：`NodeGeneralCards` 的 `.obs-status` 15/500 muted → 16.5/650 `var(--obs-ink)`（整行同重，本版没有后半段单独变淡的结构），眉题 12.5/700 且「全部在线」改墨色；`.obs-chip` 13/550 → 14.5/650、数字 `.obs-chip-n` 淡金 600 改墨色 650 与中文同重，高度 28→34、padding 0 13、旗 23x16。同类小标签对齐：`.obs-big-label` 12/700、`.obs-k` 700、`.obs-s`/`.obs-v small` 600、两款地球芯片文字 650；没全站加粗。
- 孤行防护：`.obs-regions[data-count]` 在 6 个时 max-width 560、7/8 个时 630，>=1500px 放开 6/7（8 个一排在任何左栏宽度下都不舒服，保持 4+4）。mock 7 地区实测（芯片 105px、新加坡 119px）：1500/1560/1720/1920 一排 7，640/768/900/1100/1280/1366/1440/1499 为 4+3，1024 为 3+4，390 为 2+2+3，各宽度横向溢出 0。
- 验证：lint+build 过，1500 浅色左上特写与深色颜色读数（`rgb(245,243,238)`）人工复核（preview-local/datum-v105-*，不提交；临时截图 spec 已删）。LICENSE 未动，默认 compact，未部署线上。

## 2026-12-17 · Datum v1.0.6 分隔点间距（文案不变）

- 用户圈 DStatus 版状态行分隔点粘字，Komari 同步修；文案按用户最终决定全部保留（眉题「全部在线/1 台离线」、状态行「100% 节点在线 · N 个地区互联 · 日期时间」、巨型数字都没动，也没做去重）。根因：状态行是纯文本「空格+U+00B7+空格」，· 取自西文字体 advance 窄、墨迹小，贴满格中文 650 只剩 ASCII 空格呼吸，垂直又落在西文 x-height 中线（比中文光学中心低约 2px）。`main.css` 新增 `@layer components` 的 `.datum-sep`（0.21em 圆点、`margin-inline:.55em` 等值、`translateY(-.13em)` 对齐中文光学中心；flex 容器里用 `mx-*` 工具类扣掉容器 gap，因为 utilities 层优先）。
- 换掉的：`NodeGeneralCards` 状态行+指标横带四条副行（含条件模板边界）、`FinanceDetailsDialog`（条件 span 原本左侧 flex gap-2、右侧空格，明显不对称，改成独立 flex 项）、`LoadChart` 三处（gap-1 太挤且 items-baseline 会把空点沉到基线，加 `self-center`）、`PingChart` 两处、`NodeCard` 离线行、`ProviderValuePanel`/`SnapshotExportPanel` 表格、`HomeView` 汇率脚注。没动的：眉题/指标标签/蓝图 `.dw-meta` 等靠 letter-spacing 撑开的（两侧各 空格+2×字距，本来对称）、蓝图 SVG `txt()`、字符串数据（指标卡 unit、详情厂商 join、tooltip/title、访客审计、线状地球画布状态栏）。
- 验证：lint+build 过。mock 1500 浅色特写两张（临时 allOnline 夹具开关截完全在线，默认夹具 1 台离线；临时改动已还原、spec 已删，preview-local/datum-v106-* 不提交），程序实测状态行点两侧各 9.0/9.1px、横向溢出 0，截图人工复核。LICENSE 未动，默认 compact，未部署线上。

## 2026-12-17 · Datum v1.0.7 手机端重排

- 版本说明：v1.0.6 分隔点版在手机需求进来前已推送（81fbf02）且工作流已打 tag。release-on-version-bump 对「版本没变+tag 已存在」直接跳过，连接器也没删 tag/改 Release 的工具，所以没法把手机端补进同一个 v1.0.6 附件，只能升 v1.0.7。
- 用户手机截图四处：指标带两列叠字（Throughput 压 A-3、↑ 速率压到期格）、副行全省略号、地球占满大半屏且标签贴右缘、状态行日期时间硬换行掉尾巴，外加用量卡已用/总量同等粗大。重排（`NodeGeneralCards`，lg 以下）：配额/价值两列，实时速率整行（上下行+整行折线），到期整行；格子 `container-type:inline-size`，`.obs-v` 字号 `clamp(20px,13.5cqi,28px)` 按格宽收敛，配额总量段放不下整段落行；左/整行格 padding-left 0 对齐 hero。副行在 1400 以下改 flex 按段换行（`.obs-s-seg` 整段不拆、段间 gap、分隔点收起免得落行尾），「点击看明细」手机隐藏，桌面 1280 的长名/配额截断一并没了。
- 首屏（640 以下）：巨型数字 74、状态主行 nowrap 一行读完+完整日期时间第二行 13.5/600 次级、芯片 32 高、地球 320→264 高（容器居中后标签借 52px 避让范围离屏缘有余量）、轨道圈按球径收。390 实测指标带从 y640 开始，首屏能看到状态+地区+地球+指标开头。用量/速率卡 `pairedValues` 改 {label,value,unit}，`.obs-pair` 小标签+大数字+小单位；`NodeList` 手机节点名列 180→252px（其余列本就横滚）。
- 验证：虚构真实量级 mock（17 台/7 地区、98TB 配额、¥1,921、↓1.6/↑1.1 GB/s、长节点名；临时夹具已还原、spec 已删）截 360/390/430 首页首屏+指标区、390 节点卡片/列表/详情两屏、1280/1500 桌面，程序审计横向溢出 0 且指标格/副行/卡片无 scrollWidth 超出（preview-local/datum-v107-*，不提交）。详情页与节点卡片本身排版正常，没为改而改。LICENSE 未动，默认 compact，未部署线上。

## 2026-12-17 · Datum v1.0.8 手机端首页节奏重排

- 用户看 v1.0.7 手机截图说排版还是不好，DStatus v1.0.4 那张没挑毛病，本版只改手机断点（<640px）向 DStatus 节奏靠。顺序改状态→地球→芯片图例→指标带：左栏 `display:contents`，子项直接进 hero 网格按 order 排，DOM 和桌面结构都不动。巨型数字 74→clamp(88,25vw,106)/650，状态 17.5/700，日期弱化 12.5/550。
- 地球手机单独一套（以载入视口 matchMedia 为准，桌面常量一点没动）：cobe `scale` 1.12 且投影 SPHERE_SCALE 同步（390 球径约 325px、430 约 349px），容器出血到屏宽、`height:min(390px,93vw)`；浅色 mapBrightness 2.6→4.2 压中性深墨，叠加层补 0.34 透明球缘描边；初始视角中心 85°E/theta 0.42 对齐 DStatus（lng0=85, lat0=26），标签散开；避让画幅手机 padX=0，芯片必须留容器内不贴屏边。
- 芯片：REGIONS 标签手机隐藏，内边距/旗帜收（<420 再收一档）、字 14.5/650 不降，7 地区 390/430 都 4+3 两行。用量卡按 `data-general-card-key` 手机隐藏 netSpeed/remainingValue/totalTraffic/onlineNodes，只留内存/硬盘并排。配额副行手机合并段「累计 ↓ 21.74 ↑ 11.95 TB」（`obs-s-mobile` 默认 display:none，桌面段标记 obs-s-wide），价值格手机补年均（复用 yearlyCostCard），指标带内边距/折线收紧。
- 验证：lint+build 过。虚构真实量级 mock（17 台 7 地区、98TB、¥1,734、↓1.6/↑1.1 GB/s、长节点名；临时夹具已还原、spec 已删）截 390/430 首屏+指标区人工复核，两档横向溢出 0、地球标签全在屏内。桌面回归用改版前同 mock 基线逐像素比：1280/1500 布局坐标全同，1500 球外 0 像素差异，1280 球外仅访客胶囊阴影时序差（preview-local/datum-v108-_与 datum-v107base-_，不提交）。LICENSE 未动，默认 compact，未部署线上。

## 2026-12-17 · Datum v1.0.9 手机数字与地球收一档

- 用户 iPhone 16 Plus（430pt）真机看 v1.0.8 说数字和地球有点大。只动 <640px：巨型数字 clamp(88,25vw,106)→clamp(70,20vw,86)（430=86、390=78，小约两成），总数同步收；地球容器 min(390,93vw)→min(332,79vw)，球径 430 约 297、390 约 276（小一成半），cobe scale 1.12/深墨点阵/视角/标签避让都没动，轨道圈按球径收。状态行 17.5→16.5，hero 间距微紧。
- 验证：lint+build 过。临时 17 台全在线/7 地区 mock（已还原、spec 已删）测 430/390：指标带顶 661/628px，首屏（932 高）能看到状态、地球、芯片两行和配额/价值/实时速率；横向溢出 0，地球标签全在屏内。桌面 CSS 未触及（改动全在 max-width:639 内），1500 实测数字 120、地球 470x368 原样。LICENSE 未动，默认 compact，未部署，等用户看图确认。

## 2026-12-17 · Datum v1.0.10 手机首屏尺寸对齐 DStatus

- 用户原话「和 DStatus 差不多就行」。按 DStatus v1.0.4 手机源码实测档位，只动 `NodeGeneralCards` 的 max-width:639px 断点，桌面一行未碰：巨型数字 clamp(70,20vw,86)→74px 固定（430/390 同档），总数 34px，状态行 16.5/700→16/650。地球容器 min(332,79vw)→259px 固定——DStatus 容器 256、球径约 232，这边 cobe 手机 scale 1.12 让球径=容器高×0.896，259 正好球径 232px，所以没照抄 256。轨道圈改 DStatus 的 270/310px，芯片 margin-top 8→10，指标带本就是 14。深墨点阵、85°E 视角、标签避让、芯片两行图例、用量卡去重全保留（v1.0.7 被说又小又淡，病根在淡/扎堆/三行/重复卡，v1.0.8 已修）。
- 验证：lint+build 过。临时 17 台全在线/7 地区 mock（已还原、spec 已删；Playwright 要指 executablePath 到缓存的 chromium-1169，仓库版本要的 1234 没下）实测 430/390：数字 74/总数 34/状态 16，画布 259×259→球径 232，指标带顶 577/576px（v1.0.9 是 661/628），横向溢出 0，6 枚可见地球标签全在屏内（430 最左 97、最右 333）且互相零重叠，芯片两行，用量卡只留内存/硬盘。桌面 1500 数字 120、地球 470x368、六卡原样。截图 preview-local/datum-v1010-*（不提交）。LICENSE 未动，默认 compact，未部署。

## 2026-12-17 · Datum v1.0.11 页脚链接修复

- 用户问页脚超链接能不能点。根因三处：汇率脚注（HomeView）被外层 `.node-info pointer-events-none` 吞掉；真页脚两个链接点区只有一行字；访客 IP 条和回顶部按钮会压链接。修复：脚注 `pointer-events-auto` 且链接 `-my-2 inline-block px-1 py-2`（34px 高、行位置不动）；页脚链接 `min-h-11` 44px+横向内边距，外层 `p-4/pt-3` 改 `px-4 pb-1 pt-4`/去 pt 补偿，文字中心只挪约 1px；访客条长页面离底 72px 内收起（短页面不藏，靠 4 秒自动消失）；回顶部去 `md:bottom-8`，统一 bottom-16。
- 先实测后改悬浮层：手机 430/390 快速滑到底，访客条（滚动空闲 700ms 后重现、4 秒未到）盖住 Komari Monitor 与 mrx511 两个链接的中心；桌面 1500 访客条居中不压链接，但回顶部按钮（32px 离底、40 高）压住 mrx511 上半截约 16px。两处都是实测压到才动的。
- 验证：新增常驻回归 `tests/visual/footer-links.spec.ts`（汇率接口与四个外链目的地都在 spec 内 mock，没改夹具），1500/430/390 反复滚到真正页底（卡片渲染中页面还会长高），四个链接逐个 elementFromPoint 五点（中心+四边内侧）全命中链接本身，再真鼠标点中心，12 次都开出正确 URL 的新标签；另测访客条顶部照常出现、页底收起。截图 preview-local/datum-v1011-*-footer-crop.png（不提交）。LICENSE 未动，默认 compact，未部署线上。

## 2026-12-18 · Datum v1.0.12 内部标识统一与预览图单源

- 内部标识全部统一：图纸视图用 drawing（`src/components/drawing/`、`DrawingSheet/Schedule/ZoneSheet/TitleBlock/Panel/Ga`、`drawing.css`、首页工具 key `drawing`、CSS 类与变量 `--dw-*`/`.dw-*`、测试与快照名 `drawing-home*`、`docs/preview-drawing.svg`），品牌用 datum（`datumChartPaused`、`datum-services` chunk、`bun.lock` 包名、夹具 `theme: 'datum'`）。中文界面文案「蓝图总图 · 分区 · 设备表」这类功能名保留。唯一还留着旧配色值字样的是配色迁移（旧值归暖金），那是已保存设置不能失效的契约，不要清。
- 工具 key 改名不需要迁移代码：`activeHomeTool` 只是 HomeView 里的内存 `ref('nodes')`，不写 localStorage、不进路由 query/hash、后台也没有默认工具设置，唯一外泄是访客审计事件的 `target`。升级不会丢视图，因为它本来就不记。
- 预览图只存一份：v1.0.11 真实界面截图以 base64 PNG（2000x1387）内嵌在 `docs/preview.svg`，`vite.config.ts` 打包时解出来以 `preview.png` 和 `preview-datum.png` 打进 zip，解不出来构建直接失败；仓库不再提交二进制预览 PNG，旧截图与过期图纸快照一并删了。Release 工作流的 glob 已经是 `datum-build*.zip`，兼容 zip 副本逻辑随之删除。包体积因两份 PNG 涨到约 5.5 MB，README 已同步。
- 本文件截断到只留 Datum 之后（文件头、使用规则、v1.0.1–v1.0.3 任务条目与 v1.0.4 起的版本记录）。
- 验证：`bun install --frozen-lockfile`、`bun run build`（type-check+vite+zip）、`bun run lint` 全过，zip 顶层 `komari-theme.json`/`preview.png`/`preview-datum.png`/`dist/`，两张预览解出来都是 2000x1387 且与源截图哈希一致。Playwright 非截图断言 24/26 过，另加临时用例确认 `.dw-root` 令牌与图框样式还在、页面上没有旧类名；失败的两条是早就过期的用例（手机概览卡 v1.0.8 起隐藏四张卡、离线行 v1.0.6 起分隔点改 CSS 圆点），和这次改名无关，还没修。截图用例没跑：`drawing-home*` 没有基线，需在装了 Chromium 的机器上 `bun run test:visual:update` 生成并人工看过再提交。LICENSE 未动，默认 compact。

## 2026-12-27 · Datum v1.0.16 首页卡片延迟柱状图恢复可见

- 用户反馈首页延迟柱状图没了：v1.0.14 六列时每列历史条压成 8px/6px 细色带，手机端每格约 2px。`NodePingBar` 新增 `heightPct`：延迟柱高按本任务近 1 小时峰值比例（基准至少 60ms），丢包按 10% 满格，无采样矮基线，全丢包/离线满格。`NodeCard` 延迟容器 h-10 带基线、丢包 h-3，柱子 items-end 按比例长高。
- 保留六列与顺序 Home/山东电信/教育网/山东联通v6/山东电信v6/教育网v6，字号配色不变。lint+build 过。

## 2026-12-27 · Datum v1.0.17 首页卡片延迟两行三列

- 用户反馈 v1.0.16 的 40px 高柱不好看，要求和之前那样、只是 v6 加在第二行。`NodeCard` 延迟区改 grid-cols-3 两行：第一行 Home/电信/教育网，第二行 联通v6/电信v6/教育网v6；延迟/丢包历史条恢复 v1.0.13 的 h-2（8px）等高样式，`useNodePingDisplay` 撤掉 heightPct 柱高比例逻辑。

## 2026-12-27 · Datum v1.0.20 首页卡片延迟单柱状图

- 用户要求 Komari 柱状图改成和 DStatus 那种在一个上面。每列两排等高色格合并为单个 22px 柱状图：近 1 小时 20 桶，柱高按延迟占本任务峰值比例（量程下限 60ms），丢包在基线下红色小柱（10% 满格），全丢包柱变红。`useNodePingDisplay` 新增 `buildTaskChartBars`/`chartBars`，`NodeCard` 单图渲染；两行三列、无 v6 只一行、数值丢包率不变。

## 2026-12-27 · Datum v1.0.21 单行与双行柱状图高度统一

- 用户反馈双行（v4+v6）柱图看着比单行（只有 v4）低，要求单行改成和双行一样。柱图容器本为固定 h-[22px]，加 min-h-[22px] + shrink-0 防 flex 压缩，单行/双行严格同高 22px。排布、无 v6 只一行不变。

## 2026-12-27 · Datum v1.0.22 延迟柱状图改统一量程

- 用户选定统一量程看效果（两探针同一方案）：`buildTaskChartBars` 柱高由按本任务峰值归一化（下限 60ms）改为 sqrt(延迟ms/300)*100，封顶 100，最小可见高度保留原 10% 下限（约 3ms 以下同高）。12ms≈20%、33ms≈33%、55ms≈43%、268ms≈94%，同卡六列可横向比较。
- 丢包基线下小柱、全丢包/离线 18%、无采样 6% 不变；两行三列、无 v6 只一行、22px、数值丢包率、字号四套配色不变。

## 2026-12-27 · Datum v1.0.23 首页卡片只显示 v4 三列

- 用户决定：首页只显示 V4，V6 只在网络质量里显示。`useNodePingDisplay.taskLatencyItems` 无条件过滤 v6/ipv6 任务名、最多三列（Home/山东电信/教育网优先），删掉 v1.0.18/19 的无 v6 探测隐藏逻辑。详情/网络质量走 PingChart/LoadChart 独立取数，不经此 composable，v6 三目标照常；ping 任务不删。
- 等高齐平：HomeView 卡片外层 + DeferredRender + NodeCard 全 h-full，CardX 内容区 flex-1，延迟区 mt-auto 贴底；同行卡片等高、底部齐平无留白。22px 单柱图、统一量程 sqrt(延迟/300)、丢包率、字号四套配色不变。
- 注：v1.0.22 统一量程此前只在本地工作树未提交，本次随 1.0.23 一并进历史（README/AICACHE 两条都在）。

## 2026-12-27 · Datum v1.0.24 首页卡片延迟区字体调大一号

- 用户补充要求：首页卡片延迟区字体稍微大一点。NodeCard 延迟三列名称 11px→12px、ms 数值 12px→13px、丢包 % 11px→12px；三列排布、22px 单柱图、统一量程、四套配色不变，truncate 保留防溢出。用户再补充：ms 数值与柱状图间距收紧，柱图 span 加 -mt-0.5（有效间距 4px→2px）。

## 2026-12-27 · Datum v1.0.25 首页卡片延迟区排版与 DStatus 一致

- 用户手机截图反馈：Komari 名称居中、ms 在柱图上方、丢包 % 在柱图下方，分开了，要求和 DStatus 一样。NodeCard 延迟列改左对齐：名称一行，ms 与丢包 % 同一行（gap-2），柱图在数字下方；0.0% 灰色、>0 琥珀。首页只 v4 三列、22px、统一量程、字号不变。顺带 v1.0.24 间距收紧进 release zip。
