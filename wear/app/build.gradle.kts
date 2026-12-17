plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.fallguard.wear"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.fallguard.wear"
        // Wear OS 3 (API 30) é o mínimo para Galaxy Watch 4/5/6/7.
        minSdk = 30
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0-v1.2-dev"

        // Flag de produto: app desligado por padrão (docs/V12_PLAN.md). Nada é coletado nem
        // enviado até o usuário iniciar explicitamente e a flag estar ligada.
        buildConfigField("boolean", "WEAR_ENABLED", "false")
        // Transporte: HTTPS_DIRECT (padrão) ou VIA_PHONE.
        buildConfigField("String", "TRANSPORT", "\"HTTPS_DIRECT\"")
        // Endpoint configurável em tempo de build; nunca aponta para host real versionado.
        // Rotas do gateway v1.2 (backend/app/gateway_v2.py).
        buildConfigField("String", "EVIDENCE_URL", "\"https://fallguard.example.invalid/v1/v2/evidence\"")
        buildConfigField("String", "HEARTBEAT_URL", "\"https://fallguard.example.invalid/v1/v2/coverage/heartbeat\"")
        // Integração opcional com evento nativo de queda do Health Services (desligada por padrão).
        buildConfigField("boolean", "HEALTH_SERVICES_FALL_ENABLED", "false")
        // 2 s para não deixar a cobertura stale (6 s) / unavailable (12 s) no gateway v1.2;
        // trade-off de bateria documentado no README.
        buildConfigField("long", "HEARTBEAT_INTERVAL_MS", "2000L")
        // Amostragem padrão do SensorManager (Hz). Ver trade-offs de bateria no README.
        buildConfigField("int", "SAMPLING_HZ", "25")
        buildConfigField("int", "QUEUE_MAX_SIZE", "500")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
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
    // Wear OS Data Layer (transporte VIA_PHONE). O lado do celular não faz parte deste módulo.
    implementation("com.google.android.gms:play-services-wearable:18.2.0")

    testImplementation("junit:junit:4.13.2")
}
