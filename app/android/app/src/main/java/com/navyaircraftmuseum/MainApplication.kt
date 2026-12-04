package com.navyaircraftmuseum

import android.app.ActivityManager
import android.app.Application
import android.content.ComponentCallbacks2
import android.content.Context
import com.facebook.common.internal.Supplier
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.imagepipeline.backends.okhttp3.OkHttpImagePipelineConfigFactory
import com.facebook.imagepipeline.cache.MemoryCacheParams
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.load
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.modules.network.OkHttpClientProvider
import com.facebook.react.shell.MainPackageConfig
import com.facebook.soloader.SoLoader

class MainApplication : Application(), ReactApplication {

  private val mainPackageConfig: MainPackageConfig by lazy {
    val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    val isLowRam = am?.isLowRamDevice == true || (am?.memoryClass ?: 256) <= 192
    val maxBitmapCacheBytes = if (isLowRam) 20 * 1024 * 1024 else 36 * 1024 * 1024
    val okHttpClient = OkHttpClientProvider.createClient()
    val frescoConfig = OkHttpImagePipelineConfigFactory
      .newBuilder(applicationContext, okHttpClient)
      .setDownsampleEnabled(true)
      .setResizeAndRotateEnabledForNetwork(true)
      .setBitmapMemoryCacheParamsSupplier(Supplier {
        MemoryCacheParams(
          maxBitmapCacheBytes,
          64,
          maxBitmapCacheBytes / 2,
          24,
          4 * 1024 * 1024
        )
      })
      .build()
    MainPackageConfig.Builder().setFrescoConfig(frescoConfig).build()
  }

  override val reactNativeHost: ReactNativeHost =
      object : DefaultReactNativeHost(this) {
        override fun getPackages(): List<ReactPackage> =
            PackageList(this, mainPackageConfig).packages.apply {
              add(OfflineAudioPackage())
            }

        override fun getJSMainModuleName(): String = "index"

        override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

        override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
        override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
      }

  override val reactHost: ReactHost
    get() = getDefaultReactHost(applicationContext, reactNativeHost)

  override fun onCreate() {
    super.onCreate()
    SoLoader.init(this, false)
    if (BuildConfig.IS_NEW_ARCHITECTURE_ENABLED) {
      load()
    }
  }

  override fun onTrimMemory(level: Int) {
    super.onTrimMemory(level)
    if (
      level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW &&
      Fresco.hasBeenInitialized()
    ) {
      try {
        Fresco.getImagePipeline().clearMemoryCaches()
      } catch (_: Throwable) {
        // Ignore non-fatal cache trim errors
      }
    }
  }

  override fun onLowMemory() {
    super.onLowMemory()
    if (Fresco.hasBeenInitialized()) {
      try {
        Fresco.getImagePipeline().clearMemoryCaches()
      } catch (_: Throwable) {
        // Ignore non-fatal cache trim errors
      }
    }
  }
}
