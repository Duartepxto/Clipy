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
        versionCode = 12
        versionName = "0.6.0"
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
