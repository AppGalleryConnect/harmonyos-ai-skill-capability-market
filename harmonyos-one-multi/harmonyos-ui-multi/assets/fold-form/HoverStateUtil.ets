import { display, window, UIContext } from '@kit.ArkUI';

/**
 * 自定义悬停状态参考，Stage / API 20+（Display.getLiveCreaseRegion）。
 * 范围：手机、折叠屏、平板的单折痕上下分区；多折痕、左右分区另行实现。
 * 与 CreaseAvoidance.ets 配套；已有窗口/方向服务时合并这些处理，不重复注册。
 * 只保存 FoldStatus、窗口状态及分区尺寸；不保存播放、输入等业务状态，不统一强制横屏。
 * enterOrientation 由页面策略指定；undefined 表示沿用现有方向策略。
 * 旧 SDK 不直接复制本文件，也不将旧折痕接口原样替换为实时接口。
 */
export enum HoverPhase {
  NORMAL,           // 未半折，或窗口不满足本方案条件。
  WAITING_GEOMETRY,  // 已半折，根尺寸/折痕暂不能用于上下分区；仍显示普通布局。
  ACTIVE            // 已按根容器内的折痕边界算出两个高度大于 0 的区域。
}

/** 根容器布局数据；位置相对于当前窗口，单位 vp，未经绘制变换。 */
export class HoverViewport {
  widthVp: number = 0;
  heightVp: number = 0;
  leftInWindowVp: number = 0;
  topInWindowVp: number = 0;
}

export class HoverLayoutState {
  phase: HoverPhase = HoverPhase.NORMAL;
  widthVp: number = 0;
  heightVp: number = 0;
  displayHeightVp: number = 0;
  creaseHeightVp: number = 0;
  actionTopVp: number = 0;
  actionHeightVp: number = 0;
}

export interface HoverPolicy {
  enterOrientation?: window.Orientation;
  isWindowSupported: (status: window.WindowStatusType) => boolean;
}

export type HoverStateCallback = (state: HoverLayoutState) => void;

export class HoverStateListener {
  private mainWindow: window.Window;
  private uiContext: UIContext;
  private policy: HoverPolicy;
  private onChange: HoverStateCallback;
  private viewport: HoverViewport = new HoverViewport();
  private foldStatus: display.FoldStatus = display.FoldStatus.FOLD_STATUS_UNKNOWN;
  private windowStatus: window.WindowStatusType = window.WindowStatusType.UNDEFINED;
  private listening: boolean = false;
  private disposed: boolean = false;
  private lastState: string = '';
  private originalOrientation: window.Orientation | undefined = undefined;
  private desiredOrientation: window.Orientation | undefined = undefined;
  private hasOrientationOverride: boolean = false;
  private orientationRevision: number = 0;
  private orientationQueue: Promise<void> = Promise.resolve();

  private readonly foldCallback: (status: display.FoldStatus) => void = (status) => {
    this.foldStatus = status;
    this.refresh();
  };
  private readonly sizeCallback: (size: window.Size) => void = () => this.refresh();
  private readonly displayCallback: (id: number) => void = () => this.refresh();
  private readonly modeCallback: (mode: display.FoldDisplayMode) => void = () => this.refresh();
  private readonly statusCallback: (status: window.WindowStatusType) => void = (status) => {
    this.windowStatus = status;
    this.refresh();
  };

  constructor(mainWindow: window.Window, policy: HoverPolicy, onChange: HoverStateCallback) {
    this.mainWindow = mainWindow;
    this.uiContext = mainWindow.getUIContext();
    this.policy = policy;
    this.onChange = onChange;
  }

  /** 初始取值与后续事件走同一刷新入口；每个实例只启动一次。 */
  start(): void {
    if (this.listening || this.disposed) {
      return;
    }
    this.listening = true;
    try {
      this.originalOrientation = this.mainWindow.getPreferredOrientation();
      this.windowStatus = this.mainWindow.getWindowStatus();
      this.mainWindow.on('windowSizeChange', this.sizeCallback);
      this.mainWindow.on('windowStatusChange', this.statusCallback);
      display.on('change', this.displayCallback);
      if (display.isFoldable()) {
        display.on('foldStatusChange', this.foldCallback);
        display.on('foldDisplayModeChange', this.modeCallback);
        this.foldStatus = display.getFoldStatus();
      }
      this.refresh();
    } catch (error) {
      console.error(`HoverStateListener start: ${JSON.stringify(error)}`);
      this.dispose();
    }
  }

  /** 由 onAreaChange 提供根容器宽高及窗口内位置；所有相关事件均触发 refresh。 */
  setViewport(viewport: HoverViewport): void {
    this.viewport = viewport;
    this.refresh();
  }

  private refresh(): void {
    if (!this.listening) {
      return;
    }
    const state: HoverLayoutState = new HoverLayoutState();
    state.widthVp = Number.isFinite(this.viewport.widthVp) ? Math.max(0, this.viewport.widthVp) : 0;
    state.heightVp = Number.isFinite(this.viewport.heightVp) ? Math.max(0, this.viewport.heightVp) : 0;
    state.displayHeightVp = state.heightVp;
    state.actionHeightVp = state.heightVp;
    try {
      const candidate: boolean = this.foldStatus === display.FoldStatus.FOLD_STATUS_HALF_FOLDED &&
        this.policy.isWindowSupported(this.windowStatus);
      // 半折且窗口条件满足就按配置请求方向；不能等到已横屏才请求横屏。
      this.syncOrientation(candidate);
      if (candidate) {
        state.phase = HoverPhase.WAITING_GEOMETRY;
        this.updateRegions(state);
      }
    } catch (error) {
      console.error(`HoverStateListener refresh: ${JSON.stringify(error)}`);
    }
    const signature: string = JSON.stringify(state);
    if (signature !== this.lastState) {
      this.lastState = signature;
      this.onChange(state);
    }
  }

  private updateRegions(state: HoverLayoutState): void {
    try {
      const view: HoverViewport = this.viewport;
      if (!Number.isFinite(view.widthVp) || !Number.isFinite(view.heightVp) ||
        !Number.isFinite(view.leftInWindowVp) || !Number.isFinite(view.topInWindowVp) ||
        view.widthVp <= 0 || view.heightVp <= 0) {
        return;
      }
      const properties: window.WindowProperties = this.mainWindow.getWindowProperties();
      const currentDisplay: display.Display = properties.displayId === undefined ?
        display.getDefaultDisplaySync() : display.getDisplayByIdSync(properties.displayId);
      const region: display.FoldCreaseRegion = currentDisplay.getLiveCreaseRegion();
      if (!region || region.displayId !== currentDisplay.id || region.creaseRects.length !== 1) {
        return;
      }
      const rect: display.Rect = region.creaseRects[0];
      // 实时屏幕坐标 px -> 窗口坐标 vp -> 根容器局部坐标 vp。
      const left: number = this.uiContext.px2vp(rect.left - properties.windowRect.left) - view.leftInWindowVp;
      const top: number = this.uiContext.px2vp(rect.top - properties.windowRect.top) - view.topInWindowVp;
      const width: number = this.uiContext.px2vp(rect.width);
      const height: number = this.uiContext.px2vp(rect.height);
      // 将 1px 换成 vp 作为边界比较容差；不是折痕厚度、设计间距或设备断点。
      const epsilon: number = this.uiContext.px2vp(1);
      const windowWidth: number = this.uiContext.px2vp(properties.windowRect.width);
      const windowHeight: number = this.uiContext.px2vp(properties.windowRect.height);
      if (view.leftInWindowVp < -epsilon || view.topInWindowVp < -epsilon ||
        view.leftInWindowVp + view.widthVp > windowWidth + epsilon ||
        view.topInWindowVp + view.heightVp > windowHeight + epsilon ||
        !Number.isFinite(left) || !Number.isFinite(top) || !Number.isFinite(width) || !Number.isFinite(height) ||
        height <= 0 || width <= height || left > epsilon || left + width < view.widthVp - epsilon ||
        top <= 0 || top + height >= view.heightVp) {
        return;
      }
      state.phase = HoverPhase.ACTIVE;
      state.displayHeightVp = top;
      state.creaseHeightVp = height;
      state.actionTopVp = top + height;
      state.actionHeightVp = view.heightVp - state.actionTopVp;
    } catch (error) {
      console.error(`HoverStateListener crease: ${JSON.stringify(error)}`);
    }
  }

  private syncOrientation(candidate: boolean): void {
    if (this.policy.enterOrientation === undefined || this.originalOrientation === undefined) {
      return;
    }
    if (candidate) {
      this.hasOrientationOverride = true;
      this.enqueueOrientation(this.policy.enterOrientation);
    } else if (this.hasOrientationOverride) {
      this.enqueueOrientation(this.originalOrientation);
    }
  }

  /** 请求序号跳过未执行的旧请求；已发出的请求等待完成后再执行恢复，不假定可取消。 */
  private enqueueOrientation(target: window.Orientation): void {
    if (this.desiredOrientation === target) {
      return;
    }
    this.desiredOrientation = target;
    const revision: number = ++this.orientationRevision;
    this.orientationQueue = this.orientationQueue.then(async () => {
      if (revision !== this.orientationRevision) {
        return;
      }
      if (this.mainWindow.getPreferredOrientation() !== target) {
        await this.mainWindow.setPreferredOrientation(target);
      }
    }).catch((error: Error) => {
      if (revision === this.orientationRevision) {
        this.desiredOrientation = undefined;
      }
      console.error(`HoverStateListener orientation: ${JSON.stringify(error)}`);
    });
  }

  /** 按注册时的回调引用逐项 off；仅覆盖过方向时恢复保存的策略，返回队列以便再次接入前等待。 */
  dispose(): Promise<void> {
    if (this.disposed) {
      return this.orientationQueue;
    }
    this.disposed = true;
    this.listening = false;
    // 分别回收，单个 API 失败不能阻止其余监听被注销。
    try { this.mainWindow.off('windowSizeChange', this.sizeCallback); } catch (error) {
      console.error(`HoverStateListener size cleanup: ${JSON.stringify(error)}`);
    }
    try { this.mainWindow.off('windowStatusChange', this.statusCallback); } catch (error) {
      console.error(`HoverStateListener status cleanup: ${JSON.stringify(error)}`);
    }
    try { display.off('change', this.displayCallback); } catch (error) {
      console.error(`HoverStateListener display cleanup: ${JSON.stringify(error)}`);
    }
    try { display.off('foldStatusChange', this.foldCallback); } catch (error) {
      console.error(`HoverStateListener fold cleanup: ${JSON.stringify(error)}`);
    }
    try { display.off('foldDisplayModeChange', this.modeCallback); } catch (error) {
      console.error(`HoverStateListener mode cleanup: ${JSON.stringify(error)}`);
    }
    if (this.hasOrientationOverride && this.originalOrientation !== undefined) {
      this.enqueueOrientation(this.originalOrientation);
    }
    return this.orientationQueue;
  }
}
