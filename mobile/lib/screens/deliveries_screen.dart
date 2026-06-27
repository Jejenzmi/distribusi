import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;
import '../api.dart';
import '../auth.dart';
import '../config.dart';
import '../util.dart';
import '../services/location.dart';

/// Aplikasi Driver: daftar surat jalan, berangkatkan (GPS), kirim lokasi, & POD (foto+penerima).
class DeliveriesScreen extends StatefulWidget {
  const DeliveriesScreen({super.key});
  @override
  State<DeliveriesScreen> createState() => _DeliveriesScreenState();
}

class _DeliveriesScreenState extends State<DeliveriesScreen> {
  late Future<dynamic> _future;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _future = Api.get('/logistics/shipments');
  }

  void _reload() => setState(() => _future = Api.get('/logistics/shipments'));

  Future<void> _dispatch(String id) async {
    setState(() => _busy = true);
    try {
      double? lat, lng;
      try { final l = await getCurrentLocation(); lat = l.lat; lng = l.lng; } catch (_) {}
      await Api.post('/logistics/shipments/$id/dispatch', body: {if (lat != null) 'lat': lat, if (lng != null) 'lng': lng});
      _toast('Berangkat ✓'); _reload();
    } catch (e) { _toast(e.toString()); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _track(String id) async {
    setState(() => _busy = true);
    try {
      final l = await getCurrentLocation();
      await Api.post('/logistics/shipments/$id/track', body: {'lat': l.lat, 'lng': l.lng, 'note': 'Update driver'});
      _toast('Lokasi terkirim ✓');
    } catch (e) { _toast(e.toString()); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _pod(Map s) async {
    final res = await showDialog<_PodData>(context: context, builder: (_) => const _PodDialog());
    if (res == null) return;
    setState(() => _busy = true);
    try {
      await Api.post('/logistics/shipments/${s['id']}/deliver', body: {'podReceiver': res.receiver, if (res.note.isNotEmpty) 'podNote': res.note});
      if (res.photo != null) {
        final req = http.MultipartRequest('POST', Uri.parse('${Config.apiBase}/logistics/shipments/${s['id']}/pod-photo'));
        req.headers['Authorization'] = 'Bearer ${auth.token}';
        req.files.add(http.MultipartFile.fromBytes('photo', res.photo!, filename: 'pod.jpg'));
        await req.send();
      }
      _toast('Pengiriman selesai ✓'); _reload();
    } catch (e) { _toast(e.toString()); } finally { if (mounted) setState(() => _busy = false); }
  }

  void _toast(String m) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m))); }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Pengiriman (Driver)'), actions: [IconButton(onPressed: _reload, icon: const Icon(Icons.refresh))]),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: FutureBuilder(
          future: _future,
          builder: (_, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            if (snap.hasError) return ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Center(child: Text('${snap.error}')))]);
            final all = (snap.data as List).where((s) => s['status'] != 'DELIVERED').toList();
            if (all.isEmpty) return ListView(children: const [Padding(padding: EdgeInsets.all(40), child: Center(child: Text('Tidak ada pengiriman aktif', style: TextStyle(color: Colors.grey))))]);
            return ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: all.length,
              itemBuilder: (_, i) => _card(all[i] as Map),
            );
          },
        ),
      ),
    );
  }

  Widget _card(Map s) {
    final status = s['status'] as String;
    final pending = status == 'PENDING';
    final transit = status == 'IN_TRANSIT';
    final color = pending ? Colors.grey : transit ? Colors.blue : Colors.green;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Expanded(child: Text(s['number'] ?? '-', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
              Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3), decoration: BoxDecoration(color: color.withOpacity(.15), borderRadius: BorderRadius.circular(20)),
                child: Text(pending ? 'Belum Kirim' : transit ? 'Dalam Perjalanan' : 'Terkirim', style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.bold))),
            ]),
            const SizedBox(height: 6),
            Text('Pelanggan: ${s['customer']?['name'] ?? '-'}'),
            Text('Order: ${s['salesOrder']?['number'] ?? '-'}', style: const TextStyle(color: Colors.grey, fontSize: 13)),
            if (s['driverName'] != null) Text('Driver: ${s['driverName']} ${s['vehicleNo'] ?? ''}', style: const TextStyle(color: Colors.grey, fontSize: 13)),
            const SizedBox(height: 10),
            Row(children: [
              if (pending) Expanded(child: FilledButton.icon(onPressed: _busy ? null : () => _dispatch(s['id']), icon: const Icon(Icons.local_shipping), label: const Text('Berangkatkan'))),
              if (transit) ...[
                Expanded(child: OutlinedButton.icon(onPressed: _busy ? null : () => _track(s['id']), icon: const Icon(Icons.my_location), label: const Text('Kirim Lokasi'))),
                const SizedBox(width: 8),
                Expanded(child: FilledButton.icon(onPressed: _busy ? null : () => _pod(s), icon: const Icon(Icons.check_circle), label: const Text('Selesai (POD)'))),
              ],
            ]),
          ],
        ),
      ),
    );
  }
}

class _PodData { final String receiver; final String note; final Uint8List? photo; _PodData(this.receiver, this.note, this.photo); }

class _PodDialog extends StatefulWidget {
  const _PodDialog();
  @override
  State<_PodDialog> createState() => _PodDialogState();
}

class _PodDialogState extends State<_PodDialog> {
  final _recv = TextEditingController();
  final _note = TextEditingController();
  Uint8List? _photo;

  Future<void> _foto() async {
    final x = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1024, imageQuality: 70);
    if (x != null) { final b = await x.readAsBytes(); setState(() => _photo = b); }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Bukti Terima (POD)'),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: _recv, decoration: const InputDecoration(labelText: 'Nama Penerima *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _note, decoration: const InputDecoration(labelText: 'Catatan', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          OutlinedButton.icon(onPressed: _foto, icon: Icon(_photo != null ? Icons.check_circle : Icons.camera_alt, color: _photo != null ? Colors.green : null), label: Text(_photo != null ? 'Foto ✓' : 'Foto Bukti Terima')),
          if (_photo != null) Padding(padding: const EdgeInsets.only(top: 8), child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.memory(_photo!, height: 100, width: double.infinity, fit: BoxFit.cover))),
        ]),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Batal')),
        FilledButton(onPressed: () { if (_recv.text.trim().isEmpty) return; Navigator.pop(context, _PodData(_recv.text.trim(), _note.text.trim(), _photo)); }, child: const Text('Selesai')),
      ],
    );
  }
}
