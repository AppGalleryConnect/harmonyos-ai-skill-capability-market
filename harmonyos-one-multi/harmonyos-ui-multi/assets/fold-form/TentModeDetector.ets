import { AppStorageV2, display } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { deviceStatus } from '@kit.MultimodalAwarenessKit';
import { sensor } from '@kit.SensorServiceKit';

/**
 * 帐篷态（Tent）检测参考，Stage / API 12+。
 * 系统没有 TENT 枚举，帐篷姿态是多个信号的组合：FOLDED 折叠状态 + MAIN 外屏显示
 * + 重力物理横放 + 原生坐标系横折痕 +（事件可用时的）折叠角度窗口。
 *
 * 边界与接入要求：
 * - 单折轴折叠设备；多折轴组合态与多折痕需另行处理。
 * - 重力监听需要在 module.json5 声明 ohos.permission.ACCELEROMETER。
 * - 折叠角度没有同步获取接口，只有 display.on('foldAngleChange') 事件；
 *   冷启动已处于折叠态时可能收不到事件，须回退到 foldStatus 判断。
 * - 悬停态（HALF_FOLDED）的角度可能落在帐篷角度窗口内，因此 isTent 严格要求
 *   FOLD_STATUS_FOLDED，悬停与帐篷互斥，二者不得共用同一判定。
 * - 阈值默认值来自 Mate XT 实测，是可配置的起点，不是通用常量。
 * - start/stop 幂等且成对调用；回调经成员引用注册与注销。
 * - 本类只保存姿态信号，不保存业务状态；消费端进入/退出防抖不得被高频事件重置。
 */

/** AppStorageV2 共享快照键。 */
export const TENT_MODE_INFO_STORAGE_KEY: string = 'tent_mode_info';
export const TENT_MODE_TAG: string = 'TentModeDetector';

/** 帐篷判定的可调阈值。 */
export interface TentModeConfig {
  /** 折叠角度窗口下限（度）。 */
  minAngle: number;
  /** 折叠角度窗口上限（度）。 */
  maxAngle: number;
  /** 要求物理横放 + 横折痕。 */
  requireLandscape: boolean;
  /** 要求外屏显示（FOLD_DISPLAY_MODE_MAIN）。 */
  requireOuterMain: boolean;
  /** 要求 steadyStandingDetect 进入事件（可选，移动中会抖动）。 */
  requireStand: boolean;
  /** |gx| 超过 |gy| 该倍数才视为物理横放。 */
  axisRatio: number;
  /** sqrt(gx^2+gy^2) 低于该值视为平放，平放不是帐篷。 */
  minHorizontalMagnitude: number;
  /** 冷启动回退：未收到角度事件时用 FOLDED 折叠状态代替角度窗口。 */
  allowFoldStatusAngleFallback: boolean;
}

/** Mate XT 实测默认值：帐篷 = FOLDED + MAIN + 物理横放/横折痕。 */
export function createDefaultTentModeConfig(): TentModeConfig {
  return {
    minAngle: 15,
    maxAngle: 135,
    requireLandscape: true,
    requireOuterMain: true,
    requireStand: false,
    axisRatio: 1.15,
    minHorizontalMagnitude: 4.0,
    allowFoldStatusAngleFallback: true
  };
}

/** 帐篷判定使用的全部信号快照，@Trace 字段可直接绑定到 UI。 */
@ObservedV2
export class TentModeInfo {
  @Trace public isFoldable: boolean = false;
  @Trace public foldStatus: display.FoldStatus = display.FoldStatus.FOLD_STATUS_UNKNOWN;
  @Trace public foldDisplayMode: display.FoldDisplayMode =
    display.FoldDisplayMode.FOLD_DISPLAY_MODE_UNKNOWN;
  /** 最近一次 foldAngleChange 数据；收到首个事件前为空。 */
  @Trace public foldAngles: number[] = [];
  /** 冷启动已折叠时为 false，此时 angleOk 回退到 foldStatus。 */
  @Trace public anglesKnown: boolean = false;
  @Trace public creaseText: string = '-';
  @Trace public creaseHorizontal: boolean = false;
  @Trace public gravityX: number = 0;
  @Trace public gravityY: number = 0;
  @Trace public gravityZ: number = 0;
  /** 首个重力样本到达前为 false（通常 start 后约 100ms）。 */
  @Trace public gravityReady: boolean = false;
  @Trace public physicalLandscape: boolean = false;
  /** -2 不支持，-1 等待，0 退出，1 进入。 */
  @Trace public steadyStanding: number = -1;
  @Trace public angleOk: boolean = false;
  @Trace public landscapeOk: boolean = false;
  @Trace public outerMainOk: boolean = false;
  @Trace public standOk: boolean = false;
  /** 最终判定；gravityReady 之前恒为 false，避免首帧误报。 */
  @Trace public isTent: boolean = false;
  @Trace public updatedAt: number = 0;
}

/**
 * 返回 AppStorageV2 中的共享 {@link TentModeInfo}，首次使用时创建默认实例。
 * @returns 共享的可观察帐篷态状态。
 */
export function getTentModeInfoState(): TentModeInfo {
  return AppStorageV2.connect(TentModeInfo, TENT_MODE_INFO_STORAGE_KEY, () => new TentModeInfo())!;
}

/** 进程级单例，持有 display / sensor / 稳立检测全部监听。 */
export class TentModeDetector {
  private static instance: TentModeDetector | undefined = undefined;

  /** @returns 共享的 {@link TentModeDetector} 实例。 */
  public static getInstance(): TentModeDetector {
    if (TentModeDetector.instance === undefined) {
      TentModeDetector.instance = new TentModeDetector();
    }
    return TentModeDetector.instance;
  }

  /** 共享可观察快照，与 AppStorageV2 中同一引用。 */
  public readonly info: TentModeInfo = getTentModeInfoState();

  private config: TentModeConfig = createDefaultTentModeConfig();
  private started: boolean = false;
  private timerId: number = 0;
  private angleListenerRegistered: boolean = false;
  private statusListenerRegistered: boolean = false;
  private modeListenerRegistered: boolean = false;
  private steadyListenerRegistered: boolean = false;
  private gravityListenerRegistered: boolean = false;

  private rawAngles: number[] = [];
  private rawAnglesKnown: boolean = false;
  private rawGx: number = 0;
  private rawGy: number = 0;
  private rawGz: number = 0;
  private rawGravitySamples: number = 0;
  private rawSteady: number = -1;

  private onEventCallback?: (message: string) => void;
  private onTentChangeCallback?: (isTent: boolean) => void;

  private constructor() {
  }

  /** 可选的人类可读事件流（折叠角度/状态/显示模式、传感器订阅）。 */
  public setOnEvent(callback: (message: string) => void): void {
    this.onEventCallback = callback;
  }

  /** 可选的判定变化回调，仅在 gravityReady 之后触发。 */
  public setOnTentModeChange(callback: (isTent: boolean) => void): void {
    this.onTentChangeCallback = callback;
  }

  public getConfig(): TentModeConfig {
    return this.config;
  }

  /** 应用新阈值并立即重算。 */
  public setConfig(config: TentModeConfig): void {
    this.config = config;
    this.applySnapshot();
  }

  public isStarted(): boolean {
    return this.started;
  }

  /** 注册全部监听并启动 100ms 快照定时器。幂等。 */
  public start(): void {
    if (this.started) {
      return;
    }
    this.started = true;
    this.registerDisplayListeners();
    this.registerSteadyStanding();
    this.registerGravity();
    this.applySnapshot();
    this.timerId = setInterval(() => {
      this.applySnapshot();
    }, 100);
  }

  /** 注销全部监听并停止快照定时器。幂等。 */
  public stop(): void {
    if (!this.started) {
      return;
    }
    this.started = false;
    if (this.timerId !== 0) {
      clearInterval(this.timerId);
      this.timerId = 0;
    }
    if (this.angleListenerRegistered) {
      try {
        display.off('foldAngleChange', this.onFoldAngle);
      } catch (error) {
        // 尽力而为。
      }
      this.angleListenerRegistered = false;
    }
    if (this.statusListenerRegistered) {
      try {
        display.off('foldStatusChange', this.onFoldStatus);
      } catch (error) {
        // 尽力而为。
      }
      this.statusListenerRegistered = false;
    }
    if (this.modeListenerRegistered) {
      try {
        display.off('foldDisplayModeChange', this.onFoldDisplayMode);
      } catch (error) {
        // 尽力而为。
      }
      this.modeListenerRegistered = false;
    }
    if (this.steadyListenerRegistered) {
      try {
        deviceStatus.off('steadyStandingDetect', this.onSteadyStanding);
      } catch (error) {
        // 尽力而为。
      }
      this.steadyListenerRegistered = false;
    }
    if (this.gravityListenerRegistered) {
      try {
        sensor.off(sensor.SensorId.GRAVITY, this.onGravity);
      } catch (error) {
        // 尽力而为。
      }
      this.gravityListenerRegistered = false;
    }
    this.rawAngles = [];
    this.rawAnglesKnown = false;
    this.rawGravitySamples = 0;
    this.rawSteady = -1;
    this.info.gravityReady = false;
    this.info.isTent = false;
  }

  private readonly onFoldAngle = (angles: number[]): void => {
    this.rawAngles = angles.slice();
    this.rawAnglesKnown = true;
    this.emitEvent(`foldAngleChange ${this.formatAngles(angles)}`);
  };

  private readonly onFoldStatus = (status: display.FoldStatus): void => {
    this.emitEvent(`foldStatusChange ${status}`);
  };

  private readonly onFoldDisplayMode = (mode: display.FoldDisplayMode): void => {
    this.emitEvent(`foldDisplayModeChange ${mode}`);
  };

  private readonly onGravity = (data: sensor.GravityResponse): void => {
    this.rawGx = data.x;
    this.rawGy = data.y;
    this.rawGz = data.z;
    this.rawGravitySamples++;
  };

  private readonly onSteadyStanding = (status: deviceStatus.SteadyStandingStatus): void => {
    this.rawSteady = status as number;
    this.emitEvent(`steadyStandingDetect ${status}`);
  };

  private registerDisplayListeners(): void {
    try {
      display.on('foldAngleChange', this.onFoldAngle);
      this.angleListenerRegistered = true;
    } catch (error) {
      this.logError('foldAngleChange unavailable', error);
    }
    try {
      display.on('foldStatusChange', this.onFoldStatus);
      this.statusListenerRegistered = true;
    } catch (error) {
      this.logError('foldStatusChange unavailable', error);
    }
    try {
      display.on('foldDisplayModeChange', this.onFoldDisplayMode);
      this.modeListenerRegistered = true;
    } catch (error) {
      this.logError('foldDisplayModeChange unavailable', error);
    }
  }

  private registerSteadyStanding(): void {
    try {
      deviceStatus.on('steadyStandingDetect', this.onSteadyStanding);
      this.steadyListenerRegistered = true;
      this.emitEvent('steadyStandingDetect subscribed');
    } catch (error) {
      this.rawSteady = -2;
      this.logError('steadyStandingDetect unavailable', error);
    }
  }

  private registerGravity(): void {
    try {
      sensor.on(sensor.SensorId.GRAVITY, this.onGravity, { interval: 100000000 });
      this.gravityListenerRegistered = true;
      this.emitEvent('gravity sensor subscribed');
    } catch (error) {
      this.gravityListenerRegistered = false;
      this.logError('gravity sensor unavailable', error);
    }
  }

  /** 将回调原始数据拷入 {@link TentModeInfo} 并重算判定。 */
  private applySnapshot(): void {
    const info = this.info;
    try {
      info.isFoldable = display.isFoldable();
      info.foldStatus = display.getFoldStatus();
      info.foldDisplayMode = display.getFoldDisplayMode();
      this.syncCrease(info);
    } catch (error) {
      this.logError('display snapshot failed', error);
    }

    info.foldAngles = this.rawAngles.slice();
    info.anglesKnown = this.rawAnglesKnown;
    info.gravityX = this.rawGx;
    info.gravityY = this.rawGy;
    info.gravityZ = this.rawGz;
    info.gravityReady = this.rawGravitySamples > 0;
    info.steadyStanding = this.rawSteady;

    const cfg = this.config;
    const horizMag = Math.sqrt(info.gravityX * info.gravityX + info.gravityY * info.gravityY);
    info.physicalLandscape = horizMag > cfg.minHorizontalMagnitude &&
      Math.abs(info.gravityX) > Math.abs(info.gravityY) * cfg.axisRatio;

    info.angleOk = info.anglesKnown
      ? info.foldAngles.some((a: number) => a >= cfg.minAngle && a <= cfg.maxAngle)
      : (cfg.allowFoldStatusAngleFallback &&
         info.foldStatus === display.FoldStatus.FOLD_STATUS_FOLDED);

    info.landscapeOk = info.physicalLandscape && info.creaseHorizontal;
    info.outerMainOk = info.foldDisplayMode === display.FoldDisplayMode.FOLD_DISPLAY_MODE_MAIN;
    info.standOk = info.steadyStanding === deviceStatus.SteadyStandingStatus.STATUS_ENTER;

    // 帐篷严格限定为合拢态外屏。悬停（HALF_FOLDED）的外屏角度可能落在帐篷角度窗口内，
    // 不加此门槛时悬停会被误判为帐篷并遮蔽悬停布局。
    const foldedOuterOk = info.foldStatus === display.FoldStatus.FOLD_STATUS_FOLDED;
    const wasTent = info.isTent;
    info.isTent = info.gravityReady && foldedOuterOk && info.angleOk &&
      (!cfg.requireLandscape || info.landscapeOk) &&
      (!cfg.requireOuterMain || info.outerMainOk) &&
      (!cfg.requireStand || info.standOk);
    info.updatedAt = Date.now();

    if (info.gravityReady && info.isTent !== wasTent && this.onTentChangeCallback !== undefined) {
      this.onTentChangeCallback(info.isTent);
    }
  }

  private syncCrease(info: TentModeInfo): void {
    try {
      const region: display.FoldCreaseRegion = display.getCurrentFoldCreaseRegion();
      const rects = region.creaseRects;
      if (rects === undefined || rects.length === 0) {
        info.creaseText = '-';
        info.creaseHorizontal = false;
        return;
      }
      info.creaseText = rects.map((r: display.Rect) =>
        `[${r.left},${r.top},${r.width}x${r.height}]`).join('  ');
      // 折痕矩形在原生坐标系中始终是横向条带，与窗口旋转无关；
      // 用原始矩形的宽高判断折痕轴向，不用窗口内几何。
      info.creaseHorizontal = rects.some((r: display.Rect) => r.width > r.height);
    } catch (error) {
      info.creaseText = '-';
      info.creaseHorizontal = false;
    }
  }

  private formatAngles(angles: number[]): string {
    if (angles.length === 0) {
      return '等待中...';
    }
    return angles.map((a: number) => `${a.toFixed(1)}°`).join(' / ');
  }

  private emitEvent(message: string): void {
    console.info(TENT_MODE_TAG, message);
    if (this.onEventCallback !== undefined) {
      this.onEventCallback(message);
    }
  }

  private logError(scope: string, error: Object): void {
    const err = error as BusinessError;
    console.error(TENT_MODE_TAG, `${scope}: code=${err?.code} message=${err?.message}`);
  }
}
