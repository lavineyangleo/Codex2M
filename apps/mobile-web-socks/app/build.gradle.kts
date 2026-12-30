plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.codexbridge.websocks"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.codexbridge.websocks"
        minSdk = 26
        targetSdk = 34
        versionCode = 22
        val productVersion = System.getenv("CODEX2M_PRODUCT_VERSION") ?: "1.0.5"
        require(Regex("[0-9]+\\.[0-9]+\\.[0-9]+").matches(productVersion))
        versionName = productVersion
        buildConfigField("String", "PRODUCT_VERSION", "\"$productVersion\"")
        val defaultUrl = (System.getenv("CODEX2M_DEFAULT_WEB_URL") ?: "").replace("\\", "\\\\").replace("\"", "\\\"")
        buildConfigField("String", "DEFAULT_WEB_URL", "\"$defaultUrl\"")
    }
    signingConfigs {
        create("privateRelease") {
            val keyPath = System.getenv("CODEX2M_KEYSTORE")
            if (keyPath != null) {
                storeFile = file(keyPath)
                storePassword = System.getenv("CODEX2M_KEY_PASSWORD")
                keyAlias = "codexbridge"
                keyPassword = System.getenv("CODEX2M_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("privateRelease")
            isMinifyEnabled = false
            isDebuggable = false
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_1_8; targetCompatibility = JavaVersion.VERSION_1_8 }
    kotlinOptions { jvmTarget = "1.8" }
    buildFeatures { buildConfig = true }
}
dependencies {
    implementation("androidx.webkit:webkit:1.6.1")
    implementation("androidx.core:core:1.9.0")
    implementation("androidx.lifecycle:lifecycle-runtime:2.5.1")
    implementation("androidx.collection:collection:1.1.0")
    implementation("androidx.annotation:annotation:1.3.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}
