class Config {
  /// API base URL — default ke PRODUKSI agar APK yang diinstal (mis. di perangkat
  /// Zebra) langsung terhubung ke server, bukan localhost.
  /// Override untuk dev lokal: --dart-define=API_BASE=http://10.0.2.2:5001/api
  static const String apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://erp.zefin.id/api',
  );
}
