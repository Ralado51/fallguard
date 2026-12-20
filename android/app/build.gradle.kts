// App Android do FallGuard v1.2 (RF31). "Não compilado" neste ambiente (sem JDK/SDK).
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.fallguard.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.fallguard.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.2.0-android-uncompiled"

        // App desligado por padrão: sem BASE_URL não há envio automático.
        // Configurável via -PfgBaseUrl=https://... e -PfgLiveCapture=true (somente após HV-11).
        val baseUrl = (project.findProperty("fgBaseUrl") as String?) ?: ""
        val liveCapture = (project.findProperty("fgLiveCapture") as String?) ?: "false"
        buildConfigField("String", "BASE_URL", "\"$baseUrl\"")
        buildConfigField("boolean", "LIVE_CAPTURE", liveCapture)
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    // Wear OS Data Layer (transporte VIA_PHONE do relógio, M12). Sem uso de nuvem própria.
    implementation("com.google.android.gms:play-services-wearable:18.2.0")
    // Google Code Scanner: leitura do QR do painel sem permissão CAMERA (rc32).
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
    testImplementation("junit:junit:4.13.2")
}
