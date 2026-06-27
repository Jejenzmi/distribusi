import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'api.dart';

/// Global auth state; rebuilds the app when token changes.
class AuthService extends ChangeNotifier {
  String? token;
  Map<String, dynamic>? user;
  bool loaded = false;

  bool get isLoggedIn => token != null;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    token = p.getString('token');
    final u = p.getString('user');
    if (u != null) user = jsonDecode(u) as Map<String, dynamic>;
    loaded = true;
    notifyListeners();
  }

  Future<void> login(String username, String password) async {
    final data = await Api.post('/auth/login',
        body: {'username': username, 'password': password});
    token = data['accessToken'] as String;
    user = data['user'] as Map<String, dynamic>;
    final p = await SharedPreferences.getInstance();
    await p.setString('token', token!);
    await p.setString('user', jsonEncode(user));
    notifyListeners();
  }

  Future<void> logout() async {
    token = null;
    user = null;
    final p = await SharedPreferences.getInstance();
    await p.remove('token');
    await p.remove('user');
    notifyListeners();
  }
}

final auth = AuthService();
