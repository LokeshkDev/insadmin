package com.navyaircraftmuseum

import android.media.MediaPlayer
import android.media.PlaybackParams
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class OfflineAudioModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  private var mediaPlayer: MediaPlayer? = null
  private val lock = Any()
  private var currentGeneration: Long = 0
  private var pendingPause: Boolean = false
  private var isPrepared: Boolean = false
  private var targetSpeed: Float = 1.0f
  private var preloadedPlayer: MediaPlayer? = null
  private var preloadedSource: String? = null
  private var preloadedPrepared: Boolean = false
  private val mainHandler = Handler(Looper.getMainLooper())
  private var progressRunnable: Runnable? = null

  override fun getName(): String = "OfflineAudioPlayer"

  private fun stopProgressLoopLocked() {
    progressRunnable?.let { mainHandler.removeCallbacks(it) }
    progressRunnable = null
  }

  private fun startProgressLoopLocked(gen: Long) {
    stopProgressLoopLocked()
    val runnable = object : Runnable {
      override fun run() {
        var nextDelay = false
        synchronized(lock) {
          val mp = mediaPlayer
          if (gen == currentGeneration && mp != null && isPrepared && !pendingPause) {
            try {
              if (mp.isPlaying) {
                val pos = mp.currentPosition
                val dur = mp.duration
                if (dur > 0) {
                  val ratio = (pos.toDouble() / dur.toDouble()).coerceIn(0.0, 1.0)
                  val map = Arguments.createMap().apply {
                    putInt("positionMs", pos)
                    putInt("durationMs", dur)
                    putDouble("progress", ratio)
                  }
                  emitEvent("offline-audio-progress", map)
                }
                nextDelay = true
              }
            } catch (_: Exception) {
            }
          }
        }
        if (nextDelay) {
          mainHandler.postDelayed(this, 120L)
        }
      }
    }
    progressRunnable = runnable
    mainHandler.postDelayed(runnable, 120L)
  }

  private fun emitEvent(eventName: String, params: com.facebook.react.bridge.WritableMap? = null) {
    try {
      if (reactApplicationContext.hasActiveReactInstance()) {
        reactApplicationContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(eventName, params)
      }
    } catch (_: Exception) {
    }
  }

  private fun safelyReleaseMediaPlayer(player: MediaPlayer?) {
    if (player != null) {
      try {
        if (player.isPlaying) {
          player.stop()
        }
      } catch (_: Exception) {
      }
      try {
        player.reset()
      } catch (_: Exception) {
      }
      try {
        player.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun configureDataSource(player: MediaPlayer, source: String) {
    if (source.startsWith("asset://")) {
      val assetPath = source.removePrefix("asset://")
      val afd = reactApplicationContext.assets.openFd(assetPath)
      player.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
      afd.close()
    } else {
      val cleanPath = if (source.startsWith("file://")) {
        source.removePrefix("file://")
      } else {
        source
      }
      player.setDataSource(cleanPath)
    }
  }

  private fun releasePreloadedLocked() {
    val p = preloadedPlayer
    preloadedPlayer = null
    preloadedSource = null
    preloadedPrepared = false
    safelyReleaseMediaPlayer(p)
  }

  private fun releaseActivePlayerOnlyLocked() {
    stopProgressLoopLocked()
    isPrepared = false
    pendingPause = false
    val player = mediaPlayer
    mediaPlayer = null
    safelyReleaseMediaPlayer(player)
  }

  private fun releasePlayerLocked() {
    releaseActivePlayerOnlyLocked()
    releasePreloadedLocked()
  }

  private fun startPreparedPlayerLocked(mp: MediaPlayer, gen: Long) {
    if (pendingPause || gen != currentGeneration || mediaPlayer !== mp) {
      return
    }
    try {
      val params = PlaybackParams().setSpeed(targetSpeed)
      mp.playbackParams = params
    } catch (_: Exception) {
    }
    try {
      if (!mp.isPlaying) {
        mp.start()
      }
    } catch (_: Exception) {
    }
    val rawDuration = try { mp.duration } catch (_: Exception) { 0 }
    val adjustedDurationMs = if (rawDuration > 0 && targetSpeed > 0f) {
      (rawDuration / targetSpeed).toInt()
    } else {
      0
    }
    val startMap = Arguments.createMap().apply {
      putInt("durationMs", adjustedDurationMs)
    }
    emitEvent("offline-audio-start", startMap)
    startProgressLoopLocked(gen)
  }

  private fun attachActiveListeners(player: MediaPlayer, gen: Long) {
    player.setOnCompletionListener { mp ->
      synchronized(lock) {
        if (gen == currentGeneration && mediaPlayer === mp) {
          releaseActivePlayerOnlyLocked()
          emitEvent("offline-audio-finish")
        }
      }
    }

    player.setOnErrorListener { mp, what, extra ->
      synchronized(lock) {
        if (gen == currentGeneration && mediaPlayer === mp) {
          releaseActivePlayerOnlyLocked()
          val map = Arguments.createMap().apply {
            putInt("what", what)
            putInt("extra", extra)
          }
          emitEvent("offline-audio-error", map)
        }
      }
      true
    }
  }

  @ReactMethod
  fun preloadSource(source: String, rate: Double, promise: Promise) {
    synchronized(lock) {
      if (source.isBlank()) {
        promise.resolve(false)
        return
      }
      if (preloadedPlayer != null && preloadedSource == source) {
        promise.resolve(true)
        return
      }
      releasePreloadedLocked()

      val nextPlayer = MediaPlayer()
      preloadedPlayer = nextPlayer
      preloadedSource = source
      preloadedPrepared = false

      try {
        configureDataSource(nextPlayer, source)
        nextPlayer.setOnPreparedListener { mp ->
          synchronized(lock) {
            if (preloadedPlayer === mp) {
              preloadedPrepared = true
            }
          }
        }
        nextPlayer.setOnErrorListener { mp, _, _ ->
          synchronized(lock) {
            if (preloadedPlayer === mp) {
              releasePreloadedLocked()
            }
          }
          true
        }
        nextPlayer.prepareAsync()
        promise.resolve(true)
      } catch (_: Exception) {
        releasePreloadedLocked()
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun playSource(source: String, rate: Double, promise: Promise) {
    synchronized(lock) {
      currentGeneration += 1
      val gen = currentGeneration
      pendingPause = false
      isPrepared = false
      val normalizedSpeed = rate.toFloat().coerceIn(0.6f, 1.6f)
      targetSpeed = normalizedSpeed

      // Instant handoff if the next clip was pre-prepared in background (<2ms gap)
      if (preloadedPlayer != null && preloadedSource == source) {
        val reused = preloadedPlayer!!
        val alreadyPrepared = preloadedPrepared
        preloadedPlayer = null
        preloadedSource = null
        preloadedPrepared = false
        releaseActivePlayerOnlyLocked()

        mediaPlayer = reused
        attachActiveListeners(reused, gen)
        if (alreadyPrepared) {
          isPrepared = true
          startPreparedPlayerLocked(reused, gen)
          promise.resolve(true)
          return
        }

        reused.setOnPreparedListener { mp ->
          synchronized(lock) {
            if (gen != currentGeneration || mediaPlayer !== mp) {
              return@setOnPreparedListener
            }
            isPrepared = true
            startPreparedPlayerLocked(mp, gen)
          }
        }
        promise.resolve(true)
        return
      }

      releaseActivePlayerOnlyLocked()
      releasePreloadedLocked()

      val player = MediaPlayer()
      mediaPlayer = player

      try {
        configureDataSource(player, source)
        player.setOnPreparedListener { mp ->
          synchronized(lock) {
            if (gen != currentGeneration || mediaPlayer !== mp) {
              return@setOnPreparedListener
            }
            isPrepared = true
            startPreparedPlayerLocked(mp, gen)
          }
        }
        attachActiveListeners(player, gen)
        player.prepareAsync()
        promise.resolve(true)
      } catch (e: Exception) {
        releaseActivePlayerOnlyLocked()
        promise.reject("AUDIO_LOAD_ERROR", e.message, e)
      }
    }
  }

  @ReactMethod
  fun pause(promise: Promise) {
    synchronized(lock) {
      try {
        pendingPause = true
        val player = mediaPlayer
        if (player != null && isPrepared && player.isPlaying) {
          player.pause()
        }
        promise.resolve(true)
      } catch (e: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun resume(promise: Promise) {
    synchronized(lock) {
      try {
        pendingPause = false
        val player = mediaPlayer
        if (player != null && isPrepared && !player.isPlaying) {
          try {
            val params = PlaybackParams().setSpeed(targetSpeed)
            player.playbackParams = params
          } catch (_: Exception) {
          }
          if (!player.isPlaying) {
            player.start()
          }
          val remainingMs = try {
            val rem = player.duration - player.currentPosition
            if (rem > 0 && targetSpeed > 0f) (rem / targetSpeed).toInt() else 0
          } catch (_: Exception) {
            0
          }
          val startMap = Arguments.createMap().apply {
            putInt("durationMs", remainingMs)
          }
          emitEvent("offline-audio-start", startMap)
          startProgressLoopLocked(currentGeneration)
          promise.resolve(true)
        } else if (player != null && !isPrepared) {
          promise.resolve(true)
        } else {
          promise.resolve(false)
        }
      } catch (e: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun stop(promise: Promise) {
    synchronized(lock) {
      currentGeneration += 1
      pendingPause = false
      isPrepared = false
      releasePlayerLocked()
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun setRate(rate: Double, promise: Promise) {
    synchronized(lock) {
      try {
        val speed = rate.toFloat().coerceIn(0.6f, 1.6f)
        targetSpeed = speed
        val player = mediaPlayer
        if (player != null && isPrepared && player.isPlaying) {
          player.playbackParams = PlaybackParams().setSpeed(speed)
        }
        promise.resolve(true)
      } catch (_: Exception) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun addListener(_eventName: String) {
  }

  @ReactMethod
  fun removeListeners(_count: Int) {
  }

  override fun invalidate() {
    synchronized(lock) {
      currentGeneration += 1
      releasePlayerLocked()
    }
    super.invalidate()
  }
}
