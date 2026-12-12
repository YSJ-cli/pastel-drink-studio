# 源码精简 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 保留完整功能，尽可能删除约一半源码。

**Architecture:** 保留 Three.js + Vite 与现有模块接口。共享重复 shader/绘制/状态逻辑，并用紧凑、可读的配置表达消除机械重复。

**Tech Stack:** JavaScript ESM、Three.js、GLSL、Web Audio、Vite。

**Spec:** ../specs/2026-12-11-code-reduction-design.md

## Global Constraints

- 基线 HEAD 87f6c8b；不删除功能、视觉效果、资源和隐藏入口。
- 无新增运行时依赖；保留模块导出和配置对象结构。
- 行数与字节数分开报告，不以 minify 代替重构。

## Review Focus

- 全部预设与内置基液仍可引用；对配置导出做深度等价比较。
- 指针松开、取消、窗口失焦均停止连续投料；浏览器操作验证。
- 新旧状态快照互相兼容；相同输入逐帧比较状态输出。
- 共享 GLSL 的声明依赖与编译顺序；实际 WebGL 编译验证。
- 隐藏收藏/封面/调参仍可运行；保留入口并通过 API 调用覆盖。

### Task 1: 建立原版基线与回归检查

- [x] 运行原版构建，记录源文件行数、字节数和构建输出。
- [x] 保留原版文件，并编写配置、状态与几何等价性检查。
- [ ] 启动原版页面，记录布局及浏览器错误（自动审批拒绝，未执行）。

### Task 2: 合并重复源码

Files: src/config、src/state、src/ui/PaintedIcons.js、src/ui/IngredientPalette.js；根据只读分析扩展至 src/scene 与 src/postfx。

- [x] 配置数据化且保留所有字段和数值。
- [x] Canvas 公共样式和绘图序列共享，保持随机数调用顺序。
- [x] 合并重复 GLSL 函数和无效声明；不修改算法与效果。
- [x] 提取重复的状态重置与 UI 构建逻辑。
- [x] 每组修改运行等价性检查与构建。

### Task 3: 完整验证与交付

- [x] 用户后续授权启动，完成预设/原料/工具/音频信号/收藏API/导出与封面/调参实测；修复原版加载屏超时后不恢复的问题。
- [x] 检查桌面/375×812布局和控制台/网络错误；性能明显偏慢，不能判为流畅性通过，真实手机与跨浏览器未测。
- [x] 统计实际精简幅度，记录验证与尚未覆盖的部分。
- [x] 整理本地源码、可应用补丁和完整源码压缩包（生成时在原始提交的临时 index 中验证补丁，并校验 ZIP 哈希）。
