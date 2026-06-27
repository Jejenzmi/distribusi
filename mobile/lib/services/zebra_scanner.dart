import 'dart:async';
import 'package:flutter/services.dart';

/// Aliran hasil scan dari scanner hardware Zebra (DataWedge) via EventChannel native.
/// Pakai: ZebraScanner.instance.scans.listen((code) { ... }).
class ZebraScanner {
  ZebraScanner._();
  static final ZebraScanner instance = ZebraScanner._();

  static const EventChannel _channel = EventChannel('zebra/scan');
  Stream<ScanResult>? _stream;

  /// Stream barcode/QR hasil scan. Tersedia hanya di Android (Zebra); platform lain = stream kosong.
  Stream<ScanResult> get scans {
    _stream ??= _channel.receiveBroadcastStream().map((e) {
      final m = (e as Map);
      return ScanResult(data: (m['data'] ?? '').toString(), type: (m['type'] ?? '').toString());
    }).handleError((_) {});
    return _stream!;
  }
}

class ScanResult {
  final String data; // isi barcode/QR
  final String type; // simbologi (mis. EAN13, QRCODE)
  ScanResult({required this.data, required this.type});
}
