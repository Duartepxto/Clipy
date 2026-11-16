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
        versionCode = 11
        versionName = "0.5.8"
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
