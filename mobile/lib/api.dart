import 'dart:convert';
import 'package:http/http.dart' as http;
import 'config.dart';
import 'auth.dart';

class ApiException implements Exception {
  final String message;
  ApiException(this.message);
  @override
  String toString() => message;
}

/// Thin REST client that unwraps the backend `{ success, data }` envelope.
class Api {
  static Future<dynamic> _req(
    String method,
    String path, {
    Map<String, dynamic>? body,
    Map<String, String>? query,
  }) async {
    var uri = Uri.parse('${Config.apiBase}$path');
    if (query != null) uri = uri.replace(queryParameters: query);

    final headers = {'Content-Type': 'application/json'};
    final token = auth.token;
    if (token != null) headers['Authorization'] = 'Bearer $token';
    final encoded = body != null ? jsonEncode(body) : null;

    http.Response res;
    try {
      switch (method) {
        case 'POST':
          res = await http.post(uri, headers: headers, body: encoded);
          break;
        case 'PUT':
          res = await http.put(uri, headers: headers, body: encoded);
          break;
        default:
          res = await http.get(uri, headers: headers);
      }
    } catch (e) {
      throw ApiException('Tidak dapat terhubung ke server');
    }

    final json = res.body.isNotEmpty ? jsonDecode(res.body) : {};
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return json is Map ? json['data'] : json;
    }
    if (res.statusCode == 401) auth.logout();
    throw ApiException(
      (json is Map ? json['error']?.toString() : null) ?? 'HTTP ${res.statusCode}',
    );
  }

  static Future<dynamic> get(String path, {Map<String, String>? query}) =>
      _req('GET', path, query: query);
  static Future<dynamic> post(String path, {Map<String, dynamic>? body}) =>
      _req('POST', path, body: body);
}
