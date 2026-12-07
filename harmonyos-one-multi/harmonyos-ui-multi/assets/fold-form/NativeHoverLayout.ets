/**
 * 原生悬停容器参考：Stage / API 12+（FolderStack 起于 API 11，悬停回调起于 API 12）。
 * 父容器应占满页面；保持 FolderStack 挂载，不以 if/else 包裹它。
 * displayBuilder/actionBuilder 提供业务内容；播放、输入等状态保存在原页面或服务中。
 * autoRotateWhenLocked 只控制系统自动旋转关闭时的补充旋转行为。
 * 若已有窗口服务接管方向，传 false 并在该服务中配置方向；勿同时另建方向控制器。
 * 两个 Stack 持续存在，但 Builder 内的 if/else 仍可能销毁 List/Video，不能据此保证状态连续。
 * 分区内部按实际可用高度布局，安全区单独处理；字号、图标和间距沿用工程资源。
 * 参考：FolderStack API；HarmonyOS_Samples/FoldedHover。
 */
@Component
export struct NativeHoverLayout {
  @BuilderParam displayBuilder: (hovering: boolean) => void;
  @BuilderParam actionBuilder: (hovering: boolean) => void;
  @Prop autoRotateWhenLocked: boolean = true;
  @State private hovering: boolean = false;

  build() {
    FolderStack({ upperItems: ['hover-display-region'] }) {
      Stack() {
        this.displayBuilder(this.hovering)
      }
      .id('hover-display-region')
      .width('100%')
      .height('100%')

      Stack({ alignContent: Alignment.Bottom }) {
        this.actionBuilder(this.hovering)
      }
      .width('100%')
      .height('100%')
    }
    .width('100%')
    .height('100%')
    .autoHalfFold(this.autoRotateWhenLocked)
    .onHoverStatusChange((event: HoverEventParam) => {
      this.hovering = event.isHoverMode;
    })
  }
}
