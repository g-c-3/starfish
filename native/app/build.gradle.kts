plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "com.arkly.next"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.arkly.next" // installs beside the current app (com.arkly.app)
        minSdk = 24
        targetSdk = 35
        versionCode = System.getenv("GITHUB_RUN_NUMBER")?.toInt() ?: 1
        versionName = "${versionCode!! / 100}.${versionCode!! / 10 % 10}.${versionCode!! % 10}" // Decision 914, as Decision 478
    }
    // Optimised like a release. CI signs with the release key (Decision 823); the debug key is only the fallback.
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true }
    packaging {
        dex { useLegacyPackaging = false } // code stored uncompressed, so an update patch is small (Decision 891)
        resources { excludes += "org/bouncycastle/pqc/**" } // about 1 MB of post-quantum tables nothing here uses
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core:1.15.0")
    implementation("org.bouncycastle:bcprov-jdk18on:1.78.1") // backup key derivation on Android 7
    implementation("com.google.crypto.tink:tink-android:1.15.0") // XChaCha20-Poly1305 for the Super levels
}
