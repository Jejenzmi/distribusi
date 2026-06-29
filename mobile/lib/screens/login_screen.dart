import 'package:flutter/material.dart';
import '../auth.dart';
import '../util.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _user = TextEditingController(text: 'admin');
  final _pass = TextEditingController(text: 'admin123');
  bool _loading = false, _obscure = true;
  String? _error;

  Future<void> _submit() async {
    setState(() { _loading = true; _error = null; });
    try {
      await auth.login(_user.text.trim(), _pass.text);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft, end: Alignment.bottomRight,
            colors: [Color(0xFF0B1F3A), Color(0xFF0E7490), Color(0xFF13284B)],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  // Logo emblem DBM
                  Container(
                    width: 84, height: 84,
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(24),
                      boxShadow: [BoxShadow(color: Colors.black.withOpacity(.2), blurRadius: 20, offset: const Offset(0, 8))],
                    ),
                    child: const Center(child: Text('DBM', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w900, color: brandNavy, letterSpacing: 1))),
                  ),
                  const SizedBox(height: 14),
                  const Text('PT Distriversa Buanamas', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
                  const Text('Distributor Pharmaceutical, Cosmetic & Food', style: TextStyle(color: Colors.white70, fontSize: 12)),
                  const SizedBox(height: 26),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(22),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text('Selamat Datang 👋', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold, color: brandNavy)),
                          const SizedBox(height: 2),
                          const Text('Masuk ke aplikasi ERP', style: TextStyle(color: Colors.grey, fontSize: 13)),
                          const SizedBox(height: 18),
                          TextField(controller: _user, decoration: const InputDecoration(labelText: 'Username', prefixIcon: Icon(Icons.person_outline))),
                          const SizedBox(height: 14),
                          TextField(
                            controller: _pass, obscureText: _obscure, onSubmitted: (_) => _submit(),
                            decoration: InputDecoration(
                              labelText: 'Password', prefixIcon: const Icon(Icons.lock_outline),
                              suffixIcon: IconButton(icon: Icon(_obscure ? Icons.visibility_off : Icons.visibility, size: 20), onPressed: () => setState(() => _obscure = !_obscure)),
                            ),
                          ),
                          if (_error != null) ...[
                            const SizedBox(height: 12),
                            Container(
                              width: double.infinity, padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: BorderRadius.circular(10)),
                              child: Text(_error!, style: TextStyle(color: Colors.red.shade700, fontSize: 12.5)),
                            ),
                          ],
                          const SizedBox(height: 18),
                          FilledButton(onPressed: _loading ? null : _submit, child: Text(_loading ? 'Memproses…' : 'Masuk →')),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 14),
                  Text('© PT Distriversa Buanamas (DBM)', style: TextStyle(color: Colors.white.withOpacity(.6), fontSize: 11)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
