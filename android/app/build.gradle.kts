plugins {
    id("com.android.application")
}

android {
    namespace = "app.clipy.phone"
    compileSdk = 36

    defaultConfig {
        applicationId = "app.clipy.phone"
        minSdk = 26
        targetSdk = 36
        versionCode = 20
        versionName = "0.10.0"
        testInstrumentationRunner = "app.clipy.phone.BridgeIsolationTest"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // por agora assinada com a chave de depuração, para instalar no teu telemóvel
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
