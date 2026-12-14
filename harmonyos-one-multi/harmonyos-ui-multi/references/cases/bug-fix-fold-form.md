# 折展问题修复场景库

> 适用场景：`折叠形态与折痕` 域的悬停、折痕、开合连续性和生命周期。

- [场景 1：悬停态布局未生效](#场景-1悬停态布局未生效)
- [场景 2：方向反复切换或偶发反向](#场景-2方向反复切换或偶发反向)
- [场景 3：竖折痕左右折叠时未按语义翻转 90 度](#场景-3竖折痕左右折叠时未按语义翻转-90-度)
- [场景 4：固定竖折痕设备被矩形假象误判为横折痕](#场景-4固定竖折痕设备被矩形假象误判为横折痕)
- [场景 5：折痕避让偏移或跨折痕](#场景-5折痕避让偏移或跨折痕)
- [场景 6：悬停态黑屏（布局只剩 Blank）](#场景-6悬停态黑屏布局只剩-blank)
- [场景 7：开合后连续性断档](#场景-7开合后连续性断档)
- [场景 8：生命周期回收缺失导致串态](#场景-8生命周期回收缺失导致串态)
- [场景 9：帐篷姿态误判](#场景-9帐篷姿态误判)

---

## 场景 1：悬停态布局未生效

### 现象与根因

设备半折后页面仍是普通布局；或自定义代码只判断半折，窗口方向还不符合页面要求就进入上下分区。先根据源码区分系统组件和自定义布局，不将两种方案的触发条件混用。

### 使用 FolderStack 时

检查下列具体条件，完整代码见 [NativeHoverLayout.ets](../../assets/fold-form/NativeHoverLayout.ets)：

- `upperItems` 是否非空，且 ID 与展示区的直接子组件 `.id()` 一致。
- 容器及父布局是否撑满页面，FolderStack 的父节点是否是 `if/else`。
- 是否按 `onHoverStatusChange` 的 `isHoverMode` 更新内容，而不是用窗口宽度或单独的半折状态覆盖组件结果。
- 系统自动旋转关闭时，是否错误理解了 `autoHalfFold`；它控制补充自动旋转，不是悬停总开关。

**错误写法：**

```typescript
if (this.hovering) {
  FolderStack({ upperItems: ['display-region'] }) {
    // 父节点是条件渲染节点，组件悬停能力失效。
  }
}
```

**修复：** 保持 FolderStack 及直接子区域节点存在，在区域内调整属性和必要的显隐。List、Video 等有状态组件仍需保留同一节点，或提供保存/恢复处理；只保留外层容器不够。

### 使用自定义布局时

检查是否初始化 `getFoldStatus()` 并监听 `foldStatusChange`；窗口或根尺寸更新后，是否重新读取折痕并计算区域。仅用 `pageWidth >= 某阈值` 无法区分展开与半折。

需要主动转向时，先按页面配置调用 `setPreferredOrientation()`；`windowSizeChange`、显示变化或 `onAreaChange` 更新后，再按当前矩形计算分区。参考 [自定义接入](scenario-fold-form.md#场景4悬停态折痕区域避让)，不要只复制一个状态判断函数。

---

## 场景 2：方向反复切换或偶发反向

### 根因

`onAreaChange`、`foldStatusChange`、`foldDisplayModeChange` 等多个入口分别调用 `setPreferredOrientation()`；或页面退出后，尚未完成的旧请求再次覆盖恢复值。

### 修复

由工程已有的窗口方向管理模块统一处理：

1. 进入前用 `getPreferredOrientation()` 保存原策略，不把当前物理角度翻译成固定方向。
2. 相同目标去重，方向请求按 Promise 队列串行执行。
3. 用请求序号使尚未执行的旧请求失效。已发出的请求不能假定被取消，应等待完成后再执行恢复。
4. 退出时恢复保存的原策略，不统一设置为 `AUTO_ROTATION` 或 `PORTRAIT`。

[HoverStateUtil.ets](../../assets/fold-form/HoverStateUtil.ets) 中的 `syncOrientation()`、`enqueueOrientation()`、`dispose()` 展示了对应实现。不要在保留已有方向管理模块的同时，再创建第二个控制器。案例中的延迟值不是系统固定要求，也不能替代尺寸或布局更新事件。

---

## 场景 3：竖折痕左右折叠时未按语义翻转 90 度

### 根因

页面需要转向才能上下分区，却将“请求方向”和“是否已能分区”写成同一个判断：

```typescript
// 错误：竖屏半折时条件不成立，不会发起横屏请求。
if (halfFolded && alreadyLandscape) {
  this.requestLandscape();
}
```

也可能将旋转前的屏幕折痕宽高直接当作当前窗口内的折痕方向。

### 修复

检测到半折且窗口条件满足后，若页面要求主动转向，就请求明确选定的 `window.Orientation`。随后在窗口/根尺寸更新时重新读取折痕、转换坐标；横向折痕覆盖根容器且上下区高度均大于 0 后，才显示上下布局。

`enterOrientation` 是页面参数，不是按机型或当前宽高比推导的通用默认值。无需转向的页面沿用原窗口策略。代码见 [方向选型与事件处理](scenario-fold-form.md#场景4悬停态折痕区域避让)。

---

## 场景 4：固定竖折痕设备被矩形假象误判为横折痕

### 根因与修复

将旋转前的折痕矩形缓存后反复使用，或把屏幕坐标与旋转后的窗口/根容器尺寸混合比较，会造成方向误判。

API 20+ 参考在每次 `refresh()` 中，从窗口所在 display 读取 `getLiveCreaseRegion()`；减去窗口原点、换算 vp 并减去根位置后，再判断矩形在当前根容器中的覆盖方向。旧接口按对应版本的坐标定义处理，不能直接交换旧矩形的宽高后继续使用。

历史参考中的轴比、几何评分和方向锁定仅适用于各自的工程前提。先修正数据来源、坐标转换和刷新时机，不强制所有设备采用同一经验阈值。

---

## 场景 5：折痕避让偏移或跨折痕

### 根因与修复

常见错误是屏幕 px 直接参与根容器 vp 布局，漏减窗口或根容器偏移；另一类错误是将设计保护距离重复加到系统分区边界上。

```typescript
// rect 和 windowRect 来自同一个屏幕坐标系，单位 px。
const topVp: number = uiContext.px2vp(rect.top - windowRect.top) - rootTopInWindowVp;
const creaseHeightVp: number = uiContext.px2vp(rect.height);
const displayHeightVp: number = topVp;
const actionTopVp: number = topVp + creaseHeightVp;
const actionHeightVp: number = rootHeightVp - actionTopVp;
```

`windowRect` 来自 `getWindowProperties()`，根位置来自 `onAreaChange` 的 `globalPosition`；不能假定偏移始终为 0。`convertGlobalToRelativeCoordinate()` 不代替窗口偏移或旋转转换。

真实折痕决定区域边界；内容保护间距在区域内部加 padding，按设计定义区分折痕中线与边界。完整代码见 [HoverStateUtil.ets](../../assets/fold-form/HoverStateUtil.ets) 和 [CreaseAvoidance.ets](../../assets/fold-form/CreaseAvoidance.ets)。

---

## 场景 6：悬停态黑屏（布局只剩 Blank）

### 根因与修复

折痕不属于当前 display、使用旧矩形或坐标换算错误，导致展示区或操作区高度小于等于 0。按以下条件判断是否能用于上下分区：

- `region.displayId` 与窗口所在 display 一致。
- 矩形数值有限、宽高大于 0；转换后横向覆盖根容器。
- `creaseTopVp > 0`，且 `creaseTopVp + creaseHeightVp < rootHeightVp`。

不满足时保留普通布局，继续响应后续尺寸/显示事件。不要把异常矩形强行缩成固定厚度，或用 50% 中线代替真实折痕。区域高度正确但内容仍溢出时，修复 [分区内的内容约束](scenario-fold-form.md#分区内的内容约束)，不要继续移动区域边界。

---

## 场景 7：开合后连续性断档

### 问题描述

折展后出现步骤增加、滚动偏移、输入丢失、媒体进度异常。暂停态在折展后被错误拉起播放，或播放态出现回退跳变。

### 根因分析

- **缺少跨折展状态快照机制**：折展时没有保存视频播放进度、播放/暂停状态。
- **恢复链路只覆盖单一触发点**：仅依赖定时器触发，不监听 `onPrepared` 回调。
- **`autoplay` 抢跑覆盖业务状态**：Video 组件重建后 `autoPlay(true)` 覆盖了暂停态。
- **恢复任务不可重入**：多次重建时丢失状态。

**Bad case：视频无连续性保护**

```typescript
// ❌ 视频组件无跨折展状态保护
Video({ controller: this.videoController })
  .src(this.videoUrl)
  .autoPlay(true)     // 折展后组件重建，autoPlay 覆盖了暂停态
  .loop(true)
  .controls(true)
  // 没有 onPrepared / onStart / onPause / onFinish / onUpdate 回调
```

### 通用修复方案

优先保留原媒体组件、控制器和保存播放状态的页面/服务；确实需要重建时才使用下面的片段，并合并到工程已有的控制器及回调。代码中的等待时长是该媒体恢复示例的可调参数，不是悬停方向的固定要求。

使用"快照→延迟恢复→prepared 二次恢复"的双触发机制，抑制 autoplay 抢跑。

**Good case：完整视频连续性保护**

```typescript
// --- 状态快照 ---
private videoRestoreTimerId: number = -1;
private pendingVideoRestore: boolean = false;
private pendingVideoRestoreSec: number = 0;
private pendingVideoRestorePlaying: boolean = true;
private pendingVideoRestorePreparedSerialBase: number = 0;
private pendingVideoRestoreCapturedAtMs: number = 0;
private isApplyingVideoRestore: boolean = false;
private playbackAnchorSec: number = 0;
private playbackAnchorTimestampMs: number = 0;
private videoPreparedSerial: number = 0;
private readonly videoRestoreDelayMs: number = 80;
private readonly videoRestorePreparedWaitMs: number = 1400;

// --- 在折展变化回调中捕获快照 ---
private readonly onFoldStatusChange = (status: display.FoldStatus): void => {
  const nextStatus = Number(status);
  if (nextStatus === this.foldStatus) return;
  this.captureVideoContinuitySnapshot(); // 先保存
  this.foldStatus = nextStatus;
  this.updateFoldLayoutState();
  this.scheduleVideoContinuityRestore(); // 延迟恢复
};

// --- 快照：保存进度 + 播放状态 ---
private captureVideoContinuitySnapshot() {
  const snapshotSec = this.shouldKeepVideoPlaying
    ? this.getEstimatedVideoSecond()
    : this.normalizeVideoSecond(this.videoCurrentSec);
  this.pendingVideoRestoreSec = snapshotSec;
  this.pendingVideoRestorePlaying = this.shouldKeepVideoPlaying;
  this.pendingVideoRestorePreparedSerialBase = this.videoPreparedSerial;
  this.pendingVideoRestoreCapturedAtMs = Date.now();
  this.pendingVideoRestore = true;
}

// --- 估算当前播放秒数（折展过渡期间无法直接读取） ---
private getEstimatedVideoSecond(nowMs: number = Date.now()): number {
  if (!this.shouldKeepVideoPlaying || this.playbackAnchorTimestampMs <= 0) {
    return this.normalizeVideoSecond(this.videoCurrentSec);
  }
  const elapsedSec = Math.max(0, nowMs - this.playbackAnchorTimestampMs) / 1000;
  let estimatedSec = this.playbackAnchorSec + elapsedSec;
  if (this.videoDurationSec > 0 && estimatedSec > this.videoDurationSec) {
    estimatedSec = estimatedSec % this.videoDurationSec;
  }
  return this.normalizeVideoSecond(estimatedSec);
}

// --- 恢复：seek + play/pause ---
private applyVideoContinuityRestoreNow(seekToSnapshot: boolean = true) {
  if (!this.pendingVideoRestore) return;
  const restoreSec = this.normalizeVideoSecond(this.pendingVideoRestoreSec);
  const shouldPlay = this.pendingVideoRestorePlaying;
  const hasPreparedAfterCapture = this.videoPreparedSerial > this.pendingVideoRestorePreparedSerialBase;
  const elapsedSinceCaptureMs = Math.max(0, Date.now() - this.pendingVideoRestoreCapturedAtMs);
  const canFinalizeRestore = hasPreparedAfterCapture || elapsedSinceCaptureMs >= this.videoRestorePreparedWaitMs;

  this.isApplyingVideoRestore = true;
  try {
    if (seekToSnapshot || !shouldPlay) {
      try { this.videoController.setCurrentTime(restoreSec); } catch (_) {}
    }
    try {
      if (shouldPlay) { this.videoController.start(); }
      else { this.videoController.pause(); }
    } catch (_) {}
  } finally {
    this.isApplyingVideoRestore = false;
  }

  if (canFinalizeRestore) {
    this.pendingVideoRestore = false;
    this.clearVideoRestoreSchedule();
  } else {
    // prepared 还没到，继续等待
    this.pendingVideoRestore = true;
    this.scheduleVideoContinuityRestore();
  }
}

// --- prepared 回调：二次恢复 ---
private handleVideoPrepared(info: PreparedInfo) {
  this.videoPreparedSerial += 1;
  this.videoDurationSec = Math.max(0, info.duration);
  if (this.pendingVideoRestore) {
    this.clearVideoRestoreSchedule();
    this.applyVideoContinuityRestoreNow();
    return;
  }
}

// --- Video 组件：抑制 autoplay 抢跑 ---
Video({ controller: this.videoController })
  .autoPlay(this.shouldKeepVideoPlaying && !this.pendingVideoRestore)
  .onPrepared((info) => this.handleVideoPrepared(info))
  .onStart(() => { this.shouldKeepVideoPlaying = true; })
  .onPause(() => { this.shouldKeepVideoPlaying = false; })
  .onFinish(() => { this.shouldKeepVideoPlaying = false; })
  .onUpdate((info) => { this.videoCurrentSec = info.time; })

// --- 生命周期清理 ---
aboutToDisappear() {
  this.clearVideoRestoreSchedule();
  this.pendingVideoRestore = false;
}
```

### 关键要点

| 要点 | 说明 |
|---|---|
| **折展变化前先保存快照** | `captureVideoContinuitySnapshot()` 在 `foldStatus` 更新前调用 |
| **双触发恢复** | 延迟 80ms 定时器 + `onPrepared` 回调，谁先到谁执行 |
| **抑制 autoplay 抢跑** | `autoPlay` 条件排除 `pendingVideoRestore` 状态 |
| **用时间锚点估算进度** | 过渡期间无法直接读取播放位置，用锚点时间戳推算 |
| **恢复标记在 prepared 后才清除** | 避免 prepared 前清空导致恢复失效 |
| **生命周期清理** | `aboutToDisappear` 清理定时器和恢复标记 |

---

## 场景 8：生命周期回收缺失导致串态

### 根因

监听注销时没有传回注册用的函数；异步取得窗口时页面已经离开；或上次页面的方向恢复尚未完成，新页面又保存了临时方向。

**错误写法：**

```typescript
display.on('foldStatusChange', (status: display.FoldStatus) => { this.handleFold(status); });
// 另一个匿名函数不能注销上面的监听：
display.off('foldStatusChange', (status: display.FoldStatus) => { this.handleFold(status); });
// 裸 off('foldStatusChange') 还可能删除其他组件的监听。
```

### 修复

- 将回调保存在成员变量中，`on/off` 使用同一个引用；逐项注销，避免一个 API 抛错导致其余监听残留。
- 异步取窗口前记录请求序号；返回后检查页面是否仍激活、序号是否匹配，不在旧页面上继续注册。
- 离场调用 `HoverStateListener.dispose()`，等待方向队列恢复原策略后再重新初始化。仅在本页面确实覆盖方向时恢复。
- NavDestination/Tabs 仅隐藏时，通过实际显示/隐藏或激活事件更新 `sessionActive`，不能只依赖销毁回调。

[CreaseAvoidance.ets](../../assets/fold-form/CreaseAvoidance.ets) 的 `connectionRevision`、`releaseTask` 对应上述处理。已有共享窗口管理模块时合并进去；播放器、输入和路由状态继续由原页面/服务保存，不随监听器释放而清空。

---

## 场景 9：帐篷姿态误判

### 现象

合拢立起的帐篷形态没有触发专用布局（或未转向），或内屏悬停、桌面平放被误判为帐篷；也可能表现为进入/退出反复抖动，防抖后转向永不触发。

### 根因

系统没有 TENT 枚举，把“折叠角度在窗口内”或“外屏 + 横屏”当成完整判定：

```typescript
// 错误：悬停（HALF_FOLDED）外屏立起约 100°，落在 [15,135] 窗口内，
// 且悬停时 displayMode 也可能是 MAIN，悬停会被判成帐篷并遮蔽悬停布局。
const isTent = angles.some(a => a >= 15 && a <= 135) && isMainDisplay;
```

配套错误还有两类：

- 折叠角度**没有同步获取接口**，只有 `display.on('foldAngleChange')` 事件；冷启动已折叠时收不到事件，按“无角度 = 不是帐篷”直接判否。
- 消费端防抖写成“每个事件 clearTimeout 再重设”，重力以约 10 Hz 持续回调，计时器被反复重置，挂起的切换被饿死（表现为转向永不执行）。

### 修复

按 [帐篷态检测](../../domains/fold-form.md#帐篷态检测) 的信号组合判定，可复用 [TentModeDetector.ets](../../assets/fold-form/TentModeDetector.ets)：

1. **严格门槛 `FOLD_STATUS_FOLDED`**：帐篷是合拢态外屏，悬停是 `HALF_FOLDED`，两者必须互斥。
2. `FOLD_DISPLAY_MODE_MAIN`（外屏）+ 重力物理横放（水平模长阈值排除平放，`|gx| > |gy|×倍率`）+ 原生坐标系横折痕（矩形 `width > height`，与窗口旋转无关）。
3. 角度窗口仅在 `anglesKnown`（收到过 `foldAngleChange`）后参与判定；冷启动回退到 `FOLD_STATUS_FOLDED` 折叠状态。
4. 重力首样本到达前判定保持 false；`start()/stop()` 幂等成对，全部监听用同一回调引用注销；`module.json5` 声明 `ohos.permission.ACCELEROMETER`。
5. 消费端防抖：挂起的进入/退出切换不被后续事件重置；进入短防抖、退出长防抖。重力轴固定于机身，窗口旋转不改变读数，按重力轴驱动不会振荡。

阈值（角度窗口、轴比、模长、防抖时长）是单机实测起点，不同铰链阻尼和折轴数下按设备校准，保留为配置项。
