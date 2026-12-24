plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val buildNo = System.getenv("GITHUB_RUN_NUMBER")?.toIntOrNull() ?: 1

android {
    namespace = "com.pocket8.mesa"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.pocket8.mesa"
        minSdk = 21
        targetSdk = 34
        versionCode = buildNo
        versionName = "1.0.$buildNo"
    }

    // chave fixa: cada APK novo instala por cima do anterior
    signingConfigs {
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("org.nanohttpd:nanohttpd-websocket:2.3.1")
    implementation("com.google.zxing:core:3.3.3")
}

// Certificado HTTPS local: o celular só libera o giroscópio em HTTPS.
val tlsCert = file("src/main/assets/tls.p12")
val genTlsCert by tasks.registering(Exec::class) {
    onlyIf { !tlsCert.exists() }
    doFirst { tlsCert.parentFile.mkdirs() }
    val exe = if (System.getProperty("os.name").startsWith("Windows")) "keytool.exe" else "keytool"
    commandLine(
        File(System.getProperty("java.home"), "bin/$exe").absolutePath, "-J-Dkeystore.pkcs12.legacy",
        "-genkeypair", "-alias", "pocket8", "-keyalg", "RSA", "-keysize", "2048", "-validity", "3650",
        "-dname", "CN=Pocket 8", "-storetype", "PKCS12", "-keystore", tlsCert.absolutePath,
        "-storepass", "pocket8", "-keypass", "pocket8",
    )
}
tasks.named("preBuild") { dependsOn(genTlsCert) }
