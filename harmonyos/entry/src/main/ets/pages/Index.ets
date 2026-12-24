import { common, Want } from '@kit.AbilityKit';
import { promptAction } from '@kit.ArkUI';
import { webview } from '@kit.ArkWeb';
import { BusinessError, deviceInfo } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';

const DOMAIN = 0x0000;
const TAG = 'LifeWorkWeb';
const APP_VERSION = '0.9.1';

class LifeWorkHarmonyBridge {
  private context: common.UIAbilityContext | undefined;

  constructor(context: common.UIAbilityContext | undefined) {
    this.context = context;
  }

  getPlatformInfo(): string {
    const info: Record<string, string | number> = {
      os: 'harmonyos',
      osFullName: deviceInfo.osFullName || 'HarmonyOS NEXT',
      deviceType: deviceInfo.deviceType || 'default',
      sdkApiVersion: deviceInfo.sdkApiVersion || 12,
      appVersion: APP_VERSION
    };
    return JSON.stringify(info);
  }

  getAppVersion(): string {
    return APP_VERSION;
  }

  showToast(message: string): void {
    try {
      promptAction.showToast({
        message: message || '',
        duration: 2200
      });
    } catch (err) {
      hilog.warn(DOMAIN, TAG, 'showToast failed: %{public}s', String(err));
    }
  }

  openExternalUrl(url: string): boolean {
    const target = (url || '').trim();
    if (!target || (!target.startsWith('http://') && !target.startsWith('https://'))) {
      return false;
    }
    if (!this.context) {
      return false;
    }
    const want: Want = {
      action: 'ohos.want.action.viewData',
      entities: ['entity.system.browsable'],
      uri: target
    };
    this.context.startAbility(want).catch((err: BusinessError) => {
      hilog.error(DOMAIN, TAG, 'openExternalUrl failed: %{public}s', JSON.stringify(err));
    });
    return true;
  }
}

@Entry
@Component
struct Index {
  private webviewController: webview.WebviewController = new webview.WebviewController();
  private bridge: LifeWorkHarmonyBridge = new LifeWorkHarmonyBridge(
    getContext(this) as common.UIAbilityContext
  );
  @State isLoading: boolean = true;
  @State loadError: string = '';

  onBackPress(): boolean {
    try {
      if (this.webviewController.accessBackward()) {
        this.webviewController.backward();
        return true;
      }
    } catch {
      // ignore if controller not attached
    }
    return false;
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      Web({
        src: $rawfile('dist/index.html'),
        controller: this.webviewController
      })
        .width('100%')
        .height('100%')
        .javaScriptAccess(true)
        .domStorageAccess(true)
        .databaseAccess(true)
        .fileAccess(true)
        .mixedMode(MixedMode.Compatible)
        .overviewModeAccess(true)
        .zoomAccess(false)
        .javaScriptProxy({
          object: this.bridge,
          name: 'lwHarmonyBridge',
          methodList: ['getPlatformInfo', 'getAppVersion', 'showToast', 'openExternalUrl'],
          controller: this.webviewController
        })
        .onPageEnd(() => {
          this.isLoading = false;
          this.loadError = '';
        })
        .onErrorReceive((event) => {
          const desc = event?.error?.getErrorInfo() || '资源加载失败';
          const reqUrl = event?.request?.getRequestUrl() || '';
          if (reqUrl.includes('dist/index.html')) {
            this.isLoading = false;
            this.loadError = desc;
          }
        })

      if (this.isLoading) {
        Column({ space: 12 }) {
          LoadingProgress()
            .width(40)
            .height(40)
            .color('#2563EB')
          Text('正在启动 LifeWork Studio 鸿蒙客户端…')
            .fontSize(14)
            .fontColor('#475569')
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#F8FAFC')
      }

      if (this.loadError.length > 0) {
        Column({ space: 10 }) {
          Text('未检测到内嵌前端产物 dist/index.html')
            .fontSize(16)
            .fontWeight(FontWeight.Bold)
            .fontColor('#0F172A')
          Text(`错误详情：${this.loadError}`)
            .fontSize(12)
            .fontColor('#64748B')
          Text('请先在项目根目录运行 npm run build，并执行 harmonyos/build-hap 脚本同步前端资源。')
            .fontSize(12)
            .fontColor('#334155')
            .textAlign(TextAlign.Center)
            .padding({ left: 24, right: 24 })
        }
        .width('100%')
        .height('100%')
        .justifyContent(FlexAlign.Center)
        .backgroundColor('#F8FAFC')
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F8FAFC')
  }
}
