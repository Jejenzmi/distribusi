class Config {
  /// API base URL.
  /// - Web / iOS sim / desktop: http://localhost:5001/api
  /// - Android emulator: pass --dart-define=API_BASE=http://10.0.2.2:5001/api
  static const String apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'http://localhost:5001/api',
  );
}
