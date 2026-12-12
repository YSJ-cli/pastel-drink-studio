# SDD ledger — plan: docs/superpowers/plans/2026-12-11-code-reduction.md

Task 1: 原版 HEAD 87f6c8b；npm ci --ignore-scripts 与 npm run build 通过。统计 src/index/vite 共 14464 行，双方 LF 归一化后基线为 487666 bytes（修正初版 index.html 混合换行造成的 130 bytes 误差）。
Ruling: 用户已授权保留功能精简源码，直接在独立克隆的 refactor/halve-source 分支执行；不建立额外 worktree、不自动提交或推送。
Ruling: 本任务是等价重构，采用现有输出与重构输出的差分回归，而不是要求先构造行为失败；测试不能代替 WebGL 实际运行。
Ruling: 浏览器 preview_start 被自动审批以外部代码执行为由拒绝，不换工具绕过，继续构建和静态等价验证；交付时必须注明浏览器验证未完成并请求运行授权。
Pre-flight: 所有模块保持现有导出/方法和数据结构，不新增跨任务 API。

Task 2: 应用源码停改，14464 → 12086 行，减少 2378 行（16.44%）；统一 LF 后 487666 → 460870 bytes，减少 5.49%。未达到 50%。631 行来自 CSS 排版；配置和数据表也含紧凑表达，不将减行全部归为逻辑删除。
Task 3: 主实现者复跑 npm test、44 份杯型几何/浮点边界、54 Canvas 轨迹、UI DOM/事件、560 shader token 对、CSS/未改区域 AST、StirRod/PoppingFX/JellyWobble 逐帧、Stage/PostFX/Topping 生命周期差分均 PASS。最终生产构建 PASS，保留原有 >500kB chunk 提示。新增验证脚本支持 REFACTOR_BASELINE 指向外部 Git 克隆。
Final review: 独立只读审查未发现引入的明确 bug；CSS 依靠有序 AST，scripts/verify-refactor.mjs 由主实现者核对。
Final: minor (deferred): DrinkStage._syncResolutionUniforms 每帧创建 6 元素临时数组；行为相同，未测性能改善，不再扩展本次重构。
Ruling: 不以大量挤行或删功能完成 50% 指标 — 该做法违背完整性和可维护性，代价是未达用户数字目标，必须在交付中明确。
Task 3 audio: 主实现者已落盘并独立复跑音频差分脚本，6 场景/1740 调用/71046 记录零差异（mock AudioContext，非真实音频播放）。
Task 3 browser: 用户后续明确要求本地地址与验证，preview_start成功。WebGL2/10预设不同非空画面/8基液/14配料/指针停止/拖杯和搅拌/相机/摇晃/杯型保留/收藏API/1080×1320 PNG/真实音频信号/封面/调参/375×812布局均已验证，最终console与网络无error。未提交或推送。
Browser fix: 原版加载器超时后拒绝done导致永久遮罩；新verify-loader.mjs先RED，index.html最小修复后GREEN，浏览器确认迟到成功能隐藏遮罩。源码最终14464→12088行（-16.43%），487666→460932 bytes（-5.48%）。
Browser limitation: 预览首次预热超过22秒，单次26帧换杯约22.7秒，流畅性未通过；页面调度可能影响计时，没有原版/精简版受控性能对照。真实手机、跨浏览器、长时压力和主观视觉/听感未测。
Delivery: 输出源码 ZIP、binary patch、SHA-256 manifest 与私有本机报告；生成器用临时 Git index 检查补丁可应用于87f6c8b并逐文件比较，真实暂存区不变；ZIP逐文件哈希检查。实际生成结果以manifest为准。
