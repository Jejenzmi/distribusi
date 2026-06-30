import 'package:flutter/material.dart';
import '../auth.dart';
import '../util.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final u = auth.user ?? {};
    final name = (u['fullName'] ?? 'Pengguna').toString();
    final perms = (u['permissions'] as List?) ?? [];
    return ListView(
      padding: EdgeInsets.zero,
      children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.fromLTRB(20, 28, 20, 28),
          decoration: const BoxDecoration(
            gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [brandNavy, brand]),
            borderRadius: BorderRadius.only(bottomLeft: Radius.circular(28), bottomRight: Radius.circular(28)),
          ),
          child: Column(children: [
            CircleAvatar(radius: 42, backgroundColor: Colors.white,
              child: Text(name.substring(0, 1).toUpperCase(), style: const TextStyle(color: brandNavy, fontSize: 34, fontWeight: FontWeight.bold))),
            const SizedBox(height: 12),
            Text(name, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4), decoration: BoxDecoration(color: Colors.white.withOpacity(0.22), borderRadius: BorderRadius.circular(20)),
              child: Text('@${u['username']} · ${(u['role'] ?? '').toString().toUpperCase()}', style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600))),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Hak Akses', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                  const SizedBox(height: 10),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    if (u['role'] == 'admin')
                      _chip('Akses penuh (admin)')
                    else if (perms.isEmpty)
                      _chip('—')
                    else
                      for (final p in perms) _chip(p.toString()),
                  ]),
                ]),
              ),
            ),
            const SizedBox(height: 20),
            SizedBox(
              width: double.infinity,
              child: FilledButton.tonalIcon(
                onPressed: () => auth.logout(),
                icon: const Icon(Icons.logout),
                label: const Text('Keluar'),
                style: FilledButton.styleFrom(backgroundColor: Colors.red.shade50, foregroundColor: Colors.red.shade700, padding: const EdgeInsets.symmetric(vertical: 14)),
              ),
            ),
            const SizedBox(height: 20),
            const Center(child: Text('DBM ERP Mobile · v1.0', style: TextStyle(color: Colors.grey, fontSize: 12))),
          ]),
        ),
      ],
    );
  }

  Widget _chip(String t) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: brand.withOpacity(0.08), borderRadius: BorderRadius.circular(20), border: Border.all(color: brand.withOpacity(0.2))),
        child: Text(t, style: const TextStyle(fontSize: 11.5, color: brandNavy, fontWeight: FontWeight.w600)),
      );
}
