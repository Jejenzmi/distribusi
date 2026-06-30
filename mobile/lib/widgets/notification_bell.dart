import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../api.dart';
import '../util.dart';

/// Lonceng notifikasi (gaya presensi): badge jumlah belum dibaca + bottom-sheet daftar.
class NotificationBell extends StatefulWidget {
  const NotificationBell({super.key});
  @override
  State<NotificationBell> createState() => _NotificationBellState();
}

class _NotificationBellState extends State<NotificationBell> {
  int _unread = 0;
  List _items = [];

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    try {
      final d = await Api.get('/notifications');
      if (!mounted) return;
      setState(() { _unread = (d['unread'] ?? 0) as int; _items = (d['items'] as List?) ?? []; });
    } catch (_) {}
  }

  Future<void> _open() async {
    await _fetch();
    if (!mounted) return;
    await showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (_) => DraggableScrollableSheet(
        expand: false, initialChildSize: .6, maxChildSize: .9,
        builder: (_, ctrl) => Column(children: [
          const SizedBox(height: 10),
          Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.grey.shade300, borderRadius: BorderRadius.circular(2))),
          Padding(padding: const EdgeInsets.all(16), child: Row(children: [
            const Text('Notifikasi', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17)),
            const Spacer(),
            if (_unread > 0) TextButton(onPressed: () async { await Api.post('/notifications/read-all'); await _fetch(); if (mounted) Navigator.pop(context); }, child: const Text('Tandai dibaca')),
          ])),
          Expanded(child: _items.isEmpty
              ? const Center(child: Text('Belum ada notifikasi', style: TextStyle(color: Colors.grey)))
              : ListView.separated(
                  controller: ctrl, itemCount: _items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final n = _items[i] as Map;
                    final unread = n['read'] == false;
                    return ListTile(
                      leading: CircleAvatar(backgroundColor: brand.withOpacity(.12), child: const Icon(Icons.route, color: brand, size: 20)),
                      title: Text(n['title'] ?? '', style: TextStyle(fontWeight: unread ? FontWeight.bold : FontWeight.w500, fontSize: 14)),
                      subtitle: Text(n['message'] ?? '', style: const TextStyle(fontSize: 12.5)),
                      trailing: Text(_ago(n['createdAt']), style: const TextStyle(fontSize: 10, color: Colors.grey)),
                    );
                  },
                )),
        ]),
      ),
    );
    _fetch();
  }

  String _ago(dynamic iso) {
    final d = DateTime.tryParse('$iso');
    if (d == null) return '';
    final diff = DateTime.now().difference(d);
    if (diff.inMinutes < 60) return '${diff.inMinutes}m';
    if (diff.inHours < 24) return '${diff.inHours}j';
    return DateFormat('d/M').format(d);
  }

  @override
  Widget build(BuildContext context) {
    return Stack(clipBehavior: Clip.none, children: [
      IconButton(onPressed: _open, icon: const Icon(Icons.notifications_outlined, color: Colors.white, size: 26)),
      if (_unread > 0) Positioned(right: 4, top: 4, child: Container(
        padding: const EdgeInsets.all(4), constraints: const BoxConstraints(minWidth: 18, minHeight: 18),
        decoration: const BoxDecoration(color: Color(0xFFEF4444), shape: BoxShape.circle),
        child: Text('${_unread > 9 ? '9+' : _unread}', textAlign: TextAlign.center, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
      )),
    ]);
  }
}
