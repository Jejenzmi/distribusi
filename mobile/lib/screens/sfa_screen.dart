import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../api.dart';
import '../auth.dart';
import '../util.dart';
import '../services/location.dart';
import 'new_customer_screen.dart';

const _period = '2026-06';

class SfaScreen extends StatefulWidget {
  const SfaScreen({super.key});
  @override
  State<SfaScreen> createState() => _SfaScreenState();
}

class _SfaScreenState extends State<SfaScreen> {
  late Future<dynamic> _future;

  @override
  void initState() {
    super.initState();
    _future = Api.get('/sfa/performance', query: {'period': _period});
  }

  void _reload() => setState(
      () => _future = Api.get('/sfa/performance', query: {'period': _period}));

  Future<void> _checkIn() async {
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _CheckInSheet(),
    );
    if (ok == true) _reload();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          FloatingActionButton.extended(
            heroTag: 'newcust',
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NewCustomerScreen())).then((v) { if (v == true) _reload(); }),
            backgroundColor: Colors.white,
            foregroundColor: brand,
            icon: const Icon(Icons.person_add_alt),
            label: const Text('Pelanggan Baru'),
          ),
          const SizedBox(height: 10),
          FloatingActionButton.extended(
            heroTag: 'checkin',
            onPressed: _checkIn,
            backgroundColor: brand,
            foregroundColor: Colors.white,
            icon: const Icon(Icons.add_location_alt),
            label: const Text('Check-in'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: FutureBuilder(
          future: _future,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              return ListView(children: [
                const SizedBox(height: 120),
                Center(child: Text('${snap.error}')),
              ]);
            }
            final list = (snap.data as List?) ?? [];
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                const Text('SFA & Salesman',
                    style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
                const Text('Kinerja periode $_period',
                    style: TextStyle(color: Colors.grey)),
                const SizedBox(height: 12),
                for (final s in list) _PerfCard(s as Map<String, dynamic>),
                const SizedBox(height: 80),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _PerfCard extends StatelessWidget {
  final Map<String, dynamic> s;
  const _PerfCard(this.s);
  @override
  Widget build(BuildContext context) {
    final ach = (s['achievement'] as num).toDouble();
    final color = ach >= 1 ? Colors.green : (ach >= 0.6 ? brand : (ach >= 0.3 ? Colors.orange : Colors.red));
    return Card(
      elevation: 0,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: Colors.grey.shade200)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(s['name'],
                          style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      Text('${s['code']} · ${s['area'] ?? '-'}',
                          style: const TextStyle(color: Colors.grey, fontSize: 12)),
                    ],
                  ),
                ),
                Text('${(ach * 100).toStringAsFixed(1)}%',
                    style: TextStyle(fontWeight: FontWeight.bold, color: color, fontSize: 18)),
              ],
            ),
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: LinearProgressIndicator(
                value: ach.clamp(0, 1).toDouble(),
                minHeight: 8,
                backgroundColor: Colors.grey.shade200,
                color: color,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                _kv('Target', rupiah(s['target'])),
                _kv('Realisasi', rupiah(s['realisasi'])),
                _kv('Komisi', rupiah(s['commission']), color: Colors.green.shade700),
              ],
            ),
            const SizedBox(height: 6),
            Text('Kunjungan: ${s['visitCount']} · Order: ${s['orderCount']}',
                style: const TextStyle(color: Colors.grey, fontSize: 12)),
          ],
        ),
      ),
    );
  }

  Widget _kv(String k, String v, {Color? color}) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(k, style: const TextStyle(color: Colors.grey, fontSize: 11)),
          Text(v, style: TextStyle(fontWeight: FontWeight.w600, color: color, fontSize: 13)),
        ],
      );
}

class _CheckInSheet extends StatefulWidget {
  const _CheckInSheet();
  @override
  State<_CheckInSheet> createState() => _CheckInSheetState();
}

class _CheckInSheetState extends State<_CheckInSheet> {
  List<dynamic> _salesmen = [];
  String? _salesmanId;
  String _purpose = 'KANVASING';
  final _customer = TextEditingController();
  final _result = TextEditingController();
  bool _saving = false;
  String? _error;

  LocationResult? _loc;
  bool _gettingLoc = false;
  Uint8List? _photo;

  Future<void> _captureGps() async {
    setState(() => _gettingLoc = true);
    try {
      final loc = await getCurrentLocation();
      setState(() => _loc = loc);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _gettingLoc = false);
    }
  }

  Future<void> _takePhoto() async {
    try {
      final x = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1024, imageQuality: 70);
      if (x != null) {
        final bytes = await x.readAsBytes();
        setState(() => _photo = bytes);
      }
    } catch (e) {
      setState(() => _error = e.toString());
    }
  }

  static const _purposes = {
    'KANVASING': 'Kanvasing',
    'TAKING_ORDER': 'Taking Order',
    'COLLECTION': 'Penagihan',
    'SURVEY': 'Survei',
  };

  bool get _isSalesman => auth.user?['role'] == 'salesman';

  @override
  void initState() {
    super.initState();
    if (_isSalesman) {
      // Salesman hanya bisa check-in atas namanya sendiri.
      _salesmanId = auth.user?['salesmanId'] as String?;
    } else {
      Api.get('/sfa/salesmen').then((d) => setState(() {
            _salesmen = d as List;
            if (_salesmen.isNotEmpty) _salesmanId = _salesmen.first['id'];
          }));
    }
  }

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await Api.post('/sfa/visits', body: {
        'salesmanId': _salesmanId,
        'customerName': _customer.text,
        'purpose': _purpose,
        'result': _result.text,
        if (_loc != null) 'lat': _loc!.lat,
        if (_loc != null) 'lng': _loc!.lng,
      });
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
          left: 20, right: 20, top: 20,
          bottom: MediaQuery.of(context).viewInsets.bottom + 20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Check-in Kunjungan',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 16),
          if (_isSalesman)
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                  color: brand.withOpacity(0.08),
                  borderRadius: BorderRadius.circular(8)),
              child: Text('Atas nama: ${auth.user?['fullName'] ?? '-'}',
                  style: const TextStyle(fontWeight: FontWeight.w600)),
            )
          else
            DropdownButtonFormField<String>(
              value: _salesmanId,
              decoration: const InputDecoration(labelText: 'Salesman', border: OutlineInputBorder()),
              items: [
                for (final s in _salesmen)
                  DropdownMenuItem(value: s['id'] as String, child: Text('${s['code']} — ${s['name']}')),
              ],
              onChanged: (v) => setState(() => _salesmanId = v),
            ),
          const SizedBox(height: 12),
          TextField(
            controller: _customer,
            decoration: const InputDecoration(labelText: 'Pelanggan / Lokasi', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: _purpose,
            decoration: const InputDecoration(labelText: 'Tujuan', border: OutlineInputBorder()),
            items: [
              for (final e in _purposes.entries)
                DropdownMenuItem(value: e.key, child: Text(e.value)),
            ],
            onChanged: (v) => setState(() => _purpose = v!),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _result,
            decoration: const InputDecoration(labelText: 'Hasil', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _gettingLoc ? null : _captureGps,
                  icon: _gettingLoc
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : Icon(_loc != null ? Icons.check_circle : Icons.my_location, color: _loc != null ? Colors.green : null),
                  label: Text(_loc != null ? 'Lokasi ✓' : 'Ambil GPS'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _takePhoto,
                  icon: Icon(_photo != null ? Icons.check_circle : Icons.camera_alt, color: _photo != null ? Colors.green : null),
                  label: Text(_photo != null ? 'Foto ✓' : 'Foto'),
                ),
              ),
            ],
          ),
          if (_loc != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('📍 ${_loc!.lat.toStringAsFixed(5)}, ${_loc!.lng.toStringAsFixed(5)} (±${_loc!.accuracy.toStringAsFixed(0)} m)',
                  style: const TextStyle(fontSize: 12, color: Colors.grey)),
            ),
          if (_photo != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Image.memory(_photo!, height: 90, width: double.infinity, fit: BoxFit.cover),
              ),
            ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(_error!, style: TextStyle(color: Colors.red.shade700, fontSize: 13)),
          ],
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _saving || _salesmanId == null ? null : _save,
              style: FilledButton.styleFrom(
                  backgroundColor: brand, padding: const EdgeInsets.symmetric(vertical: 14)),
              child: Text(_saving ? 'Menyimpan...' : 'Simpan Check-in'),
            ),
          ),
        ],
      ),
    );
  }
}
