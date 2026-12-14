import { window } from '@kit.ArkUI';
import { HoverLayoutState, HoverPhase, HoverPolicy, HoverStateListener, HoverViewport } from './HoverStateUtil';

/**
 * 自定义上下分区的通用接入参考，Stage / API 20+。
 * displayBuilder/actionBuilder 提供业务内容；enterOrientation 指定进入方向；两个 GapVp 参数为内部 padding。
 * enterOrientation=undefined 时沿用现有方向；主动转向由调用方显式指定，见场景4。
 * 已有窗口/方向管理模块时，将必要的监听和恢复方法合并进去，不并存第二套监听器。
 * 两个区域 Stack 始终存在；根尺寸/折痕尚不可用时，按普通 Stack 布局。
 * Builder 内若另写条件分支，仍可能重建有状态组件；List/播放器等状态由原页面或服务保存。
 * GapVp 只在区域内部增加 padding；导航条避让、主要操作尺寸和次要内容滚动由业务内容处理。
 */
@Component
export struct CreaseAvoidance {
  @BuilderParam displayBuilder: (state: HoverLayoutState) => void;
  @BuilderParam actionBuilder: (state: HoverLayoutState) => void;
  @Prop @Watch('onConfigurationChange') sessionActive: boolean = true;
  @Prop @Watch('onConfigurationChange') enterOrientation: window.Orientation | undefined = undefined;
  @Prop displayBottomGapVp: number = 0;
  @Prop actionTopGapVp: number = 0;
  @State private layout: HoverLayoutState = new HoverLayoutState();
  private viewport: HoverViewport = new HoverViewport();
  private listener: HoverStateListener | undefined = undefined;
  private alive: boolean = false;
  private connectionRevision: number = 0;
  private releaseTask: Promise<void> = Promise.resolve();

  aboutToAppear(): void {
    this.alive = true;
    this.onConfigurationChange();
  }

  // NavDestination/Tabs 仅隐藏时不会必然销毁组件；由实际显示/隐藏或激活事件传入 sessionActive。
  private onConfigurationChange(): void {
    if (!this.alive) {
      return;
    }
    this.disconnectWindow();
    this.layout = new HoverLayoutState();
    if (this.sessionActive) {
      this.connectWindow(this.connectionRevision);
    }
  }

  private disconnectWindow(): void {
    this.connectionRevision += 1;
    if (this.listener) {
      this.releaseTask = this.listener.dispose();
      this.listener = undefined;
    }
  }

  private async connectWindow(revision: number): Promise<void> {
    try {
      await this.releaseTask;
      if (!this.alive || !this.sessionActive || revision !== this.connectionRevision) {
        return;
      }
      // 取组件实际绑定的窗口；getLastWindow 可能返回正在显示的子窗口。
      const name: string | undefined = this.getUIContext().getWindowName();
      if (!name) {
        return;
      }
      const mainWindow: window.Window = window.findWindow(name);
      const policy: HoverPolicy = {
        enterOrientation: this.enterOrientation,
        isWindowSupported: (status: window.WindowStatusType): boolean =>
          status === window.WindowStatusType.FULL_SCREEN
      };
      this.listener = new HoverStateListener(mainWindow, policy, (state: HoverLayoutState) => {
        this.layout = state;
      });
      // onAreaChange 可能先于异步取窗口完成；补传缓存的根宽高和窗口内位置。
      this.listener.setViewport(this.viewport);
      this.listener.start();
    } catch (error) {
      console.error(`CreaseAvoidance connect: ${JSON.stringify(error)}`);
    }
  }

  private updateViewport(area: Area): void {
    const viewport: HoverViewport = new HoverViewport();
    viewport.widthVp = Number(area.width);
    viewport.heightVp = Number(area.height);
    viewport.leftInWindowVp = Number(area.globalPosition.x);
    viewport.topInWindowVp = Number(area.globalPosition.y);
    this.viewport = viewport;
    this.listener?.setViewport(viewport);
  }

  aboutToDisappear(): void {
    this.alive = false;
    this.disconnectWindow();
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      Stack() {
        this.displayBuilder(this.layout)
      }
      .width('100%')
      .height(this.layout.phase === HoverPhase.ACTIVE ? this.layout.displayHeightVp : '100%')
      .padding({ bottom: this.layout.phase === HoverPhase.ACTIVE ? this.displayBottomGapVp : 0 })
      .clip(this.layout.phase === HoverPhase.ACTIVE)

      Stack({ alignContent: Alignment.Bottom }) {
        this.actionBuilder(this.layout)
      }
      .width('100%')
      .height(this.layout.phase === HoverPhase.ACTIVE ? this.layout.actionHeightVp : '100%')
      .position({ x: 0, y: this.layout.phase === HoverPhase.ACTIVE ? this.layout.actionTopVp : 0 })
      .padding({ top: this.layout.phase === HoverPhase.ACTIVE ? this.actionTopGapVp : 0 })
      .clip(this.layout.phase === HoverPhase.ACTIVE)
    }
    .width('100%')
    .height('100%')
    .onAreaChange((_old: Area, area: Area) => this.updateViewport(area))
  }
}
