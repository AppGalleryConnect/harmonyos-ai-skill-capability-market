# Java 生成服务账号 JWT 示例

本示例依据[官方 JWT 文档的 Java 示例](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/push-jwt-token/#示例代码)所用 JJWT API 整理，补充外部 JSON 路径、项目核对和本地文件输出，不是官方代码的逐字复制。用于生成令牌，不发送消息；完整发送 Demo 见[服务通知 Java Demo](../references/java-server-demo.md)。

## 环境与 Maven 依赖

官方示例使用 JJWT 0.11.5，配套 Jackson 和 Bouncy Castle。以下运行方式使用 JDK 17 与 Maven；保留这组 API 对应的版本，升级库时需适配，不能混用 JJWT 0.12 的接口写法。

在独立的本地调试目录创建 `pom.xml`（不放入元服务前端工程）：

```xml
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
  <modelVersion>4.0.0</modelVersion>
  <groupId>local.push</groupId>
  <artifactId>jwt-demo</artifactId>
  <version>1.0.0</version>
  <dependencies>
    <dependency>
      <groupId>com.fasterxml.jackson.core</groupId>
      <artifactId>jackson-databind</artifactId>
      <version>2.16.2</version>
    </dependency>
    <dependency>
      <groupId>io.jsonwebtoken</groupId>
      <artifactId>jjwt-api</artifactId>
      <version>0.11.5</version>
    </dependency>
    <dependency>
      <groupId>io.jsonwebtoken</groupId>
      <artifactId>jjwt-impl</artifactId>
      <version>0.11.5</version>
      <scope>runtime</scope>
    </dependency>
    <dependency>
      <groupId>io.jsonwebtoken</groupId>
      <artifactId>jjwt-jackson</artifactId>
      <version>0.11.5</version>
      <scope>runtime</scope>
    </dependency>
    <dependency>
      <groupId>org.bouncycastle</groupId>
      <artifactId>bcprov-jdk18on</artifactId>
      <version>1.78.1</version>
      <scope>runtime</scope>
    </dependency>
  </dependencies>
</project>
```

## 完整 Java 代码

同目录保存 `PushJwtGenerator.java`。输入使用 API Console 下载的真实 JSON；预期项目 ID 来自 HarmonyOS开发者中心，不硬编码密钥，不打印 JWT。

```java
/*
 * Copyright (c) Huawei Technologies Co., Ltd. 2026-2026. All rights reserved.
 */

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.SignatureAlgorithm;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

/** 读取服务账号配置并在受保护的本机调试目录生成推送 JWT。 */
public final class PushJwtGenerator {
    /** 官方定义的 JWT 接收者地址。 */
    private static final String AUDIENCE = "https://oauth-login.cloud.huawei.com/oauth2/v3/token";

    /** 官方示例的令牌有效时间，单位为秒。 */
    private static final long LIFETIME_SECONDS = 3600;

    /** 工具类不需要实例化。 */
    private PushJwtGenerator() {
    }

    /** 从已解析的 JSON 取得必填字符串，异常只标识字段名。 */
    private static String requiredText(JsonNode account, String field) {
        JsonNode value = account.get(field);
        if (value == null || !value.isTextual() || value.asText().isBlank()) {
            throw new IllegalArgumentException("服务账号缺少有效字符串字段：" + field);
        }
        return value.asText();
    }

    /** 将 PKCS#8 PEM 私钥正文解码为 RSA 私钥。 */
    private static PrivateKey loadPrivateKey(String pem) throws Exception {
        String normalized = pem.replace("\\n", "\n");
        if (!normalized.contains("-----BEGIN PRIVATE KEY-----")) {
            throw new IllegalArgumentException("需要服务账号 JSON 中的 PKCS#8 私钥");
        }
        String body = normalized.replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "").replaceAll("\\s", "");
        byte[] keyBytes = Base64.getDecoder().decode(body);
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(keyBytes));
    }

    /**
     * 根据服务账号字段生成 JWT。
     * @param account 已解析的服务账号 JSON
     * @param expectedProjectId 当前元服务在 HarmonyOS开发者中心 中的项目 ID
     * @return 已完成 PS256 签名的三段 JWT
     * @throws Exception 项目不匹配、字段缺失或签名失败时向调用方报告
     */
    public static String generate(JsonNode account, String expectedProjectId) throws Exception {
        if (!requiredText(account, "project_id").equals(expectedProjectId)) {
            throw new IllegalArgumentException("服务账号与目标 HarmonyOS开发者中心 项目不一致");
        }
        String keyId = requiredText(account, "key_id");
        String issuer = requiredText(account, "sub_account");
        PrivateKey privateKey = loadPrivateKey(requiredText(account, "private_key"));
        Instant issuedAt = Instant.now();
        return Jwts.builder()
                .setHeaderParam("kid", keyId)
                .setHeaderParam("typ", "JWT")
                .setIssuer(issuer)
                .setAudience(AUDIENCE)
                .setIssuedAt(Date.from(issuedAt))
                .setExpiration(Date.from(issuedAt.plusSeconds(LIFETIME_SECONDS)))
                .signWith(privateKey, SignatureAlgorithm.PS256)
                .compact();
    }

    /**
     * 从外部 JSON 生成 JWT 并写入新文件，不覆盖已有文件。
     * @param args 服务账号 JSON 路径、预期项目 ID、输出文件路径
     * @throws Exception 参数、文件、JSON 或签名失败时终止，不继续发送消息
     */
    public static void main(String[] args) throws Exception {
        if (args.length != 3) {
            throw new IllegalArgumentException("参数：服务账号JSON路径 预期项目ID JWT输出路径");
        }
        ObjectMapper mapper = new ObjectMapper();

        // JSON 解析错误不附带源文件片段，避免将密钥带入异常信息。
        mapper.disable(JsonParser.Feature.INCLUDE_SOURCE_IN_LOCATION);
        JsonNode account = mapper.readTree(Files.readAllBytes(Path.of(args[0])));
        String jwt = generate(account, args[1]);
        Files.writeString(Path.of(args[2]), jwt, StandardCharsets.UTF_8, StandardOpenOption.CREATE_NEW);
    }
}
```

## 编译与运行

先检查 `java -version`、`javac -version`、`mvn -version`。下面命令在调试目录执行；`PRIVATE_DIR` 是已存在、仅调试人员可访问且位于仓库以外的目录。将服务账号 JSON 放在该目录，文件路径按实际名称填写，不能用占位 JSON 生成真实令牌。

Windows PowerShell：

```powershell
mvn dependency:copy-dependencies -DoutputDirectory=lib
javac -encoding UTF-8 -cp "lib/*" PushJwtGenerator.java
# todo：替换受保护目录、真实 JSON 文件名和 HarmonyOS开发者中心 项目 ID。
$pushJwtPrivateDir = $env:PRIVATE_DIR
java -cp ".;lib/*" PushJwtGenerator "$pushJwtPrivateDir/service-account.json" "<项目ID>" "$pushJwtPrivateDir/push-jwt.txt"
```

macOS / Linux：

```bash
mvn dependency:copy-dependencies -DoutputDirectory=lib
javac -encoding UTF-8 -cp 'lib/*' PushJwtGenerator.java
# todo：替换真实 JSON 文件名和 HarmonyOS开发者中心 项目 ID；新文件默认仅当前用户可读写。
umask 077
java -cp '.:lib/*' PushJwtGenerator "$PRIVATE_DIR/service-account.json" '<项目ID>' "$PRIVATE_DIR/push-jwt.txt"
```

输出文件只包含 JWT，不包含 `Bearer ` 前缀；HTTP 请求头使用 `Authorization: Bearer <文件内JWT>`。在 Postman 中也可选择 Bearer Token，将 JWT 放入值字段，不重复添加前缀。不要将其复制到聊天或提交仓库。输出文件已存在时命令会失败，刷新时指定新的输出文件，避免误覆盖。

本例只生成服务账号令牌；服务通知需取得真实 openID、获批模板及逐模板订阅同意，服务动态需有效 code、权益和合法状态。随后按对应 REST 接口发送，不能把生成 JWT 当作已发送消息。
