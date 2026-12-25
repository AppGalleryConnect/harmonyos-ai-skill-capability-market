# 设备权限参考表

用于核对 HarmonyOS开发者中心“设备权限调用”与工程 requestPermissions 的对应关系。按用户实际业务检索所需条目，不在开场完整罗列表格，不默认将表中权限全部写入工程。

下表仅提供权限名称映射；具体可用设备、系统版本、授权方式、准入及声明字段还需核对当前官方说明。定位、相机、后台读取等权限只按真实业务添加。

| 分类 | 权限用途 | 权限标识 |
| --- | --- | --- |
| 位置 | 获取设备模糊位置信息 | `ohos.permission.APPROXIMATELY_LOCATION` |
| 位置 | 获取设备位置信息 | `ohos.permission.LOCATION` |
| 位置 | 在后台运行时获取设备位置信息 | `ohos.permission.LOCATION_IN_BACKGROUND` |
| 音乐和音频 | 修改用户公共目录的音频文件 | `ohos.permission.WRITE_AUDIO` |
| 音乐和音频 | 读取用户公共目录的音频文件 | `ohos.permission.READ_AUDIO` |
| 设备发现和连接 | 不同设备间的数据交换 | `ohos.permission.DISTRIBUTED_DATASYNC` |
| 设备发现和连接 | 允许接入并使用星闪功能 | `ohos.permission.ACCESS_NEARLINK` |
| 设备发现和连接 | 接入蓝牙并使用蓝牙能力 | `ohos.permission.ACCESS_BLUETOOTH` |
| 相机 | 使用相机 | `ohos.permission.CAMERA` |
| 通讯录 | 读取联系人数据 | `ohos.permission.READ_CONTACTS` |
| 通讯录 | 添加、移除或更改联系人数据 | `ohos.permission.WRITE_CONTACTS` |
| 图片和视频 | 读取用户公共目录的图片或视频文件 | `ohos.permission.READ_IMAGEVIDEO` |
| 图片和视频 | 允许应用保存图片、视频到用户公共目录 | `ohos.permission.SHORT_TERM_WRITE_IMAGEVIDEO` |
| 图片和视频 | 修改用户公共目录的图片或视频文件 | `ohos.permission.WRITE_IMAGEVIDEO` |
| 图片和视频 | 访问用户媒体文件中的地理位置信息 | `ohos.permission.MEDIA_LOCATION` |
| 文件夹（仅 2in1 设备可申请） | 允许应用访问公共目录下的 Documents 目录 | `ohos.permission.READ_WRITE_DOCUMENTS_DIRECTORY` |
| 文件夹（仅 2in1 设备可申请） | 允许应用访问公共目录下 Download 目录及子目录 | `ohos.permission.READ_WRITE_DOWNLOAD_DIRECTORY` |
| 文件夹（仅 2in1 设备可申请） | 允许应用访问公共目录下 Desktop 目录及子目录 | `ohos.permission.READ_WRITE_DESKTOP_DIRECTORY` |
| 截屏 | 允许应用获取屏幕图像 | `ohos.permission.CUSTOM_SCREEN_CAPTURE` |
| 麦克风 | 使用麦克风 | `ohos.permission.MICROPHONE` |
| 剪切板 | 允许应用读取剪贴板 | `ohos.permission.READ_PASTEBOARD` |
| 日历 | 读取所有的日历信息 | `ohos.permission.READ_WHOLE_CALENDAR` |
| 日历 | 读取日历信息 | `ohos.permission.READ_CALENDAR` |
| 日历 | 添加、移除或更改日历活动 | `ohos.permission.WRITE_CALENDAR` |
| 运动数据 | 读取用户当前的运动状态 | `ohos.permission.ACTIVITY_MOTION` |
| 跨应用关联 | 读取开放匿名设备标识符 | `ohos.permission.APP_TRACKING_CONSENT` |
| 身体传感器 | 读取用户的健康数据 | `ohos.permission.READ_HEALTH_DATA` |
| 其他权限 | 发送短信 | `ohos.permission.SEND_MESSAGES` |
| 其他权限 | 接收和处理短信 | `ohos.permission.RECEIVE_SMS` |
| 其他权限 | 接听来电 | `ohos.permission.ANSWER_CALL` |

权限声明与使用理由参考[权限声明指南](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/declare-permissions)。工程增量修改与对照步骤见[权限声明](permission-declarations.md)。
