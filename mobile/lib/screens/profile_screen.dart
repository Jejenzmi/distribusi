import 'package:flutter/material.dart';
import '../auth.dart';
import '../util.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final u = auth.user ?? {};
    final perms = (u['permissions'] as List?) ?? [];
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        const SizedBox(height: 12),
        Center(
          child: CircleAvatar(
            radius: 40,
            backgroundColor: brand,
            child: Text(
              (u['fullName'] ?? 'U').toString().substring(0, 1).toUpperCase(),
              style: const TextStyle(color: Colors.white, fontSize: 32),
            ),
          ),
        ),
        const SizedBox(height: 12),
        Center(
          child: Text(u['fullName'] ?? '-',
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
        ),
        Center(
          child: Text('@${u['username']} · ${u['role']}',
              style: const TextStyle(color: Colors.grey)),
        ),
        const SizedBox(height: 24),
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: Colors.grey.shade200)),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Hak Akses',
                    style: TextStyle(fontWeight: FontWeight.bold)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    if (u['role'] == 'admin')
                      const Chip(label: Text('Akses penuh (admin)'))
                    else
                      for (final p in perms) Chip(label: Text(p.toString())),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 24),
        FilledButton.tonalIcon(
          onPressed: () => auth.logout(),
          icon: const Icon(Icons.logout),
          label: const Text('Keluar'),
          style: FilledButton.styleFrom(
            backgroundColor: Colors.red.shade50,
            foregroundColor: Colors.red.shade700,
            padding: const EdgeInsets.symmetric(vertical: 14),
          ),
        ),
        const SizedBox(height: 24),
        const Center(
          child: Text('ERP Distribusi Mobile · v0.1',
              style: TextStyle(color: Colors.grey, fontSize: 12)),
        ),
      ],
    );
  }
}
