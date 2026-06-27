package id.distriversa.erp_mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel

/**
 * Integrasi Zebra DataWedge: scanner hardware (laser/imager) mengirim hasil scan
 * (barcode 1D & QR/2D) ke aplikasi via Intent broadcast — tanpa Bluetooth/USB.
 * Aplikasi mengonfigurasi profil DataWedge otomatis (intent output) lalu menerima
 * data lewat EventChannel "zebra/scan".
 */
class MainActivity : FlutterActivity() {
    private val SCAN_ACTION = "id.distriversa.erp_mobile.SCAN"
    private val DW_DATA_STRING = "com.symbol.datawedge.data_string"
    private val DW_LABEL_TYPE = "com.symbol.datawedge.label_type"

    private var sink: EventChannel.EventSink? = null
    private var receiver: BroadcastReceiver? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        EventChannel(flutterEngine.dartExecutor.binaryMessenger, "zebra/scan")
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(args: Any?, events: EventChannel.EventSink?) {
                    sink = events
                    registerScanReceiver()
                    configureDataWedge()
                }
                override fun onCancel(args: Any?) {
                    unregisterScanReceiver()
                    sink = null
                }
            })
    }

    private fun registerScanReceiver() {
        if (receiver != null) return
        receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                if (intent.action == SCAN_ACTION) {
                    val data = intent.getStringExtra(DW_DATA_STRING)
                    val type = intent.getStringExtra(DW_LABEL_TYPE)
                    if (!data.isNullOrEmpty()) {
                        runOnUiThread { sink?.success(mapOf("data" to data, "type" to (type ?: ""))) }
                    }
                }
            }
        }
        val filter = IntentFilter(SCAN_ACTION)
        filter.addCategory(Intent.CATEGORY_DEFAULT)
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(receiver, filter)
        }
    }

    private fun unregisterScanReceiver() {
        receiver?.let { try { unregisterReceiver(it) } catch (_: Exception) {} }
        receiver = null
    }

    /** Buat & konfigurasi profil DataWedge agar mengirim hasil scan via intent broadcast ke app ini. */
    private fun configureDataWedge() {
        try {
            val profile = "DBM-ERP"
            // 1) Buat profil (idempoten).
            sendDW("com.symbol.datawedge.api.CREATE_PROFILE", profile)

            // 2) Set konfigurasi: aktif, kaitkan ke package app, plugin BARCODE & INTENT.
            val barcodeConfig = Bundle().apply {
                putString("PLUGIN_NAME", "BARCODE")
                putString("RESET_CONFIG", "true")
                putBundle("PARAM_LIST", Bundle().apply {
                    putString("scanner_selection", "auto")
                    putString("scanner_input_enabled", "true")
                })
            }
            val intentConfig = Bundle().apply {
                putString("PLUGIN_NAME", "INTENT")
                putString("RESET_CONFIG", "true")
                putBundle("PARAM_LIST", Bundle().apply {
                    putString("intent_output_enabled", "true")
                    putString("intent_action", SCAN_ACTION)
                    putString("intent_delivery", "2") // 2 = broadcast
                })
            }
            val appConfig = Bundle().apply {
                putString("PACKAGE_NAME", packageName)
                putStringArray("ACTIVITY_LIST", arrayOf("*"))
            }
            val config = Bundle().apply {
                putString("PROFILE_NAME", profile)
                putString("PROFILE_ENABLED", "true")
                putString("CONFIG_MODE", "UPDATE")
                putParcelableArray("APP_LIST", arrayOf(appConfig))
                putParcelableArray("PLUGIN_CONFIG", arrayOf(barcodeConfig, intentConfig))
            }
            val i = Intent("com.symbol.datawedge.api.ACTION")
            i.putExtra("com.symbol.datawedge.api.SET_CONFIG", config)
            sendBroadcast(i)
        } catch (_: Exception) {
            // Bukan perangkat Zebra / DataWedge tak ada → abaikan (fallback keystroke tetap jalan).
        }
    }

    private fun sendDW(extra: String, value: String) {
        val i = Intent("com.symbol.datawedge.api.ACTION")
        i.putExtra(extra, value)
        sendBroadcast(i)
    }
}
