import java.io.File

plugins {
    id("com.android.application")
}

// Eigene App-Version aus ANDROID_VERSION_NAME (Tag android-vX.Y.Z) oder android/version.txt
fun readAppVersion(): String {
    val envVer = System.getenv("ANDROID_VERSION_NAME")?.trim()
    if (!envVer.isNullOrEmpty()) return envVer
    val verFile = File(rootProject.projectDir, "version.txt")
    if (verFile.exists()) {
        val v = verFile.readText().trim()
        if (v.isNotEmpty()) return v
    }
    return "1.0.0"
}

fun toVersionCode(ver: String): Int {
    val parts = ver.split(".").map { it.filter { c -> c.isDigit() }.toIntOrNull() ?: 0 }
    val major = parts.getOrElse(0) { 1 }
    val minor = parts.getOrElse(1) { 0 }
    val patch = parts.getOrElse(2) { 0 }
    return (major * 10000) + (minor * 100) + patch
}

val appVersionName = readAppVersion()

android {
    namespace = "de.nexuspanel.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "de.nexuspanel.app"
        minSdk = 26
        targetSdk = 35
        versionCode = toVersionCode(appVersionName)
        versionName = appVersionName
    }

    signingConfigs {
        create("release") {
            val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (!ksPath.isNullOrBlank() && File(ksPath).exists()) {
                storeFile = File(ksPath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: "nexuspanel"
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "nexuspanel"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: "nexuspanel"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            val ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            signingConfig = if (!ksPath.isNullOrBlank() && File(ksPath).exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
