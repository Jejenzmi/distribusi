import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;
import '../api.dart';
import '../auth.dart';
import '../config.dart';
import '../util.dart';
import '../services/location.dart';
import '../widgets/ui.dart';
import 'stock_check_sheet.dart';
import 'collection_sheet.dart';

/// Salesman: rute kunjungan hari ini (ditentukan SPV). Check-in/out divalidasi radius GPS + foto.
class JourneyScreen extends StatefulWidget {
  const JourneyScreen({super.key});
  @override
  State<JourneyScreen> createState() => _JourneyScreenState();
}

class _JourneyScreenState extends State<JourneyScreen> {
  late Future<dynamic> _future;
  int _radius = 100;
  bool _busy = false;
  bool _showMap = false;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<dynamic> _load() async {
    final d = await Api.get('/sfa/plans/today');
    _radius = (d['radiusMeters'] ?? 100) as int;
    return (d['plans'] as List?) ?? [];
  }

  void _reload() => setState(() => _future = _load());
  void _toast(String m) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m))); }

  Future<void> _checkin(Map p) async {
    setState(() => _busy = true);
    try {
      final l = await getCurrentLocation();
      await Api.post('/sfa/plans/${p['id']}/checkin', body: {'lat': l.lat, 'lng': l.lng});
      _toast('Check-in berhasil ✓'); _reload();
    } catch (e) { _toast(e.toString().replaceAll('Exception: ', '')); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _checkout(Map p) async {
    final note = await _askNote();
    setState(() => _busy = true);
    try {
      final l = await getCurrentLocation();
      await Api.post('/sfa/plans/${p['id']}/checkout', body: {'lat': l.lat, 'lng': l.lng, if (note != null) 'result': note});
      _toast('Check-out — kunjungan selesai ✓'); _reload();
    } catch (e) { _toast(e.toString().replaceAll('Exception: ', '')); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _photo(Map p) async {
    final x = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1024, imageQuality: 70);
    if (x == null) return;
    setState(() => _busy = true);
    try {
      final bytes = await x.readAsBytes();
      final req = http.MultipartRequest('POST', Uri.parse('${Config.apiBase}/sfa/plans/${p['id']}/photo'));
      req.headers['Authorization'] = 'Bearer ${auth.token}';
      req.files.add(http.MultipartFile.fromBytes('photo', Uint8List.fromList(bytes), filename: 'visit.jpg'));
      final r = await req.send();
      _toast(r.statusCode < 300 ? 'Foto bukti terkirim ✓' : 'Gagal unggah foto');
    } catch (e) { _toast(e.toString()); } finally { if (mounted) setState(() => _busy = false); }
  }

  Future<String?> _askNote() async {
    final c = TextEditingController();
    return showDialog<String>(context: context, builder: (_) => AlertDialog(
      title: const Text('Hasil Kunjungan'),
      content: TextField(controller: c, decoration: const InputDecoration(hintText: 'mis. order diambil / tutup / restock', border: OutlineInputBorder())),
      actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Lewati')), FilledButton(onPressed: () => Navigator.pop(context, c.text.trim()), child: const Text('Check-out'))],
    ));
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: () async => _reload(),
      child: FutureBuilder(
        future: _future,
        builder: (_, snap) {
          if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
          if (snap.hasError) return ListView(children: [const SizedBox(height: 120), Center(child: Text('${snap.error}'.replaceAll('Exception: ', '')))]);
          final plans = (snap.data as List?) ?? [];
          final done = plans.where((p) => p['status'] == 'DONE').length;
          return ListView(
            padding: EdgeInsets.zero,
            children: [
              const GreetingHeader(),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const WorkdayCard(),
                  const SizedBox(height: 14),
                  Row(children: [
                    const Expanded(child: Text('Kunjungan Hari Ini', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
                    Container(padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4), decoration: BoxDecoration(color: brand.withOpacity(.1), borderRadius: BorderRadius.circular(20)),
                      child: Text('$done/${plans.length} selesai', style: const TextStyle(color: brand, fontWeight: FontWeight.bold, fontSize: 12))),
                  ]),
                  Row(children: [
                    Expanded(child: Text('Check-in maksimal $_radius m dari outlet', style: const TextStyle(color: Colors.grey, fontSize: 12))),
                    SegmentedButton<bool>(
                      style: const ButtonStyle(visualDensity: VisualDensity.compact),
                      segments: const [ButtonSegment(value: false, label: Text('Daftar')), ButtonSegment(value: true, label: Text('Peta'))],
                      selected: {_showMap}, onSelectionChanged: (s) => setState(() => _showMap = s.first),
                    ),
                  ]),
                  const SizedBox(height: 12),
                  if (plans.isEmpty)
                    const Padding(padding: EdgeInsets.symmetric(vertical: 40), child: Center(child: Text('Belum ada rute kunjungan hari ini.\nHubungi SPV/Team Leader.', textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)))),
                  if (_showMap && plans.isNotEmpty) _map(plans),
                  if (!_showMap) ...plans.map((p) => _card(p as Map)),
                ]),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _map(List plans) {
    final pts = plans.where((p) => (p['customer']?['lat']) != null).toList();
    final markers = pts.map((p) {
      final c = p['customer'] as Map;
      final done = p['status'] == 'DONE';
      return Marker(
        width: 40, height: 40, point: LatLng((c['lat'] as num).toDouble(), (c['lng'] as num).toDouble()),
        child: Icon(Icons.location_on, color: done ? Colors.green : brand, size: 38),
      );
    }).toList();
    final center = markers.isNotEmpty ? markers.first.point : const LatLng(-6.2, 106.85);
    return Container(
      height: 380,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: pts.isEmpty
          ? const Center(child: Text('Outlet belum punya titik GPS', style: TextStyle(color: Colors.grey)))
          : FlutterMap(
              options: MapOptions(initialCenter: center, initialZoom: 12),
              children: [
                TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'id.distriversa.erp_mobile'),
                MarkerLayer(markers: markers),
              ],
            ),
    );
  }

  Widget _card(Map p) {
    final st = p['status'] as String;
    final cust = p['customer'] as Map? ?? {};
    final hasGps = cust['lat'] != null;
    final color = st == 'DONE' ? Colors.green : st == 'CHECKED_IN' ? brand : Colors.grey;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(cust['name'] ?? '-', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15))),
            Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3), decoration: BoxDecoration(color: color.withOpacity(.15), borderRadius: BorderRadius.circular(20)),
              child: Text(st == 'DONE' ? 'Selesai' : st == 'CHECKED_IN' ? 'Di Lokasi' : 'Belum', style: TextStyle(color: color, fontSize: 11, fontWeight: FontWeight.bold))),
          ]),
          if (cust['address'] != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(cust['address'], style: const TextStyle(color: Colors.grey, fontSize: 12.5))),
          if (!hasGps) const Padding(padding: EdgeInsets.only(top: 4), child: Text('⚠ Outlet belum punya titik GPS (radius tak divalidasi)', style: TextStyle(color: Colors.orange, fontSize: 11))),
          if (p['checkInAt'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Check-in ${_t(p['checkInAt'])}${p['checkInDistanceM'] != null ? ' · ${p['checkInDistanceM']}m' : ''}${p['checkOutAt'] != null ? ' → out ${_t(p['checkOutAt'])}' : ''}', style: const TextStyle(fontSize: 11.5, color: Colors.black54))),
          const SizedBox(height: 10),
          if (st == 'PLANNED') SizedBox(width: double.infinity, child: FilledButton.icon(onPressed: _busy ? null : () => _checkin(p), icon: const Icon(Icons.login), label: const Text('Check-in'))),
          if (st == 'CHECKED_IN') Column(children: [
            Row(children: [
              Expanded(child: OutlinedButton.icon(onPressed: () => showStockCheck(context, p['id'] as String), icon: const Icon(Icons.inventory_2_outlined, size: 18), label: const Text('Cek Stok'))),
              const SizedBox(width: 8),
              Expanded(child: OutlinedButton.icon(onPressed: () => showCollection(context, p['customerId'] as String, p['id'] as String), icon: const Icon(Icons.payments_outlined, size: 18), label: const Text('Tagih'))),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              Expanded(child: OutlinedButton.icon(onPressed: _busy ? null : () => _photo(p), icon: const Icon(Icons.camera_alt, size: 18), label: const Text('Foto'))),
              const SizedBox(width: 8),
              Expanded(child: FilledButton.icon(onPressed: _busy ? null : () => _checkout(p), icon: const Icon(Icons.logout, size: 18), label: const Text('Check-out'))),
            ]),
          ]),
          if (st == 'DONE') const Text('✓ Kunjungan selesai', style: TextStyle(color: Colors.green, fontWeight: FontWeight.w600)),
        ]),
      ),
    );
  }

  String _t(dynamic iso) { final d = DateTime.tryParse('$iso'); return d == null ? '-' : '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}'; }
}

/// Kartu absen mulai/akhir kerja + setoran harian.
class WorkdayCard extends StatefulWidget {
  const WorkdayCard({super.key});
  @override
  State<WorkdayCard> createState() => _WorkdayCardState();
}

class _WorkdayCardState extends State<WorkdayCard> {
  Map? _s;
  bool _loading = true, _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try { final d = await Api.get('/sfa/workday/today'); if (mounted) setState(() { _s = d as Map?; _loading = false; }); }
    catch (_) { if (mounted) setState(() => _loading = false); }
  }

  Future<void> _start() async {
    setState(() => _busy = true);
    try {
      double? lat, lng;
      try { final l = await getCurrentLocation(); lat = l.lat; lng = l.lng; } catch (_) {}
      await Api.post('/sfa/workday/start', body: {if (lat != null) 'lat': lat, if (lng != null) 'lng': lng});
      await _load();
    } catch (e) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  Future<void> _end() async {
    final depCtrl = TextEditingController(text: '0');
    final noteCtrl = TextEditingController();
    final ok = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
      title: const Text('Akhiri Hari & Setoran'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        TextField(controller: depCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Setoran tunai (Rp)', border: OutlineInputBorder())),
        const SizedBox(height: 10),
        TextField(controller: noteCtrl, decoration: const InputDecoration(labelText: 'Catatan', border: OutlineInputBorder())),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Batal')), FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Selesai'))],
    ));
    if (ok != true) return;
    setState(() => _busy = true);
    try {
      double? lat, lng;
      try { final l = await getCurrentLocation(); lat = l.lat; lng = l.lng; } catch (_) {}
      await Api.post('/sfa/workday/end', body: {'depositAmount': double.tryParse(depCtrl.text) ?? 0, 'note': noteCtrl.text, if (lat != null) 'lat': lat, if (lng != null) 'lng': lng});
      await _load();
    } catch (e) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
    finally { if (mounted) setState(() => _busy = false); }
  }

  String _t(dynamic iso) { final d = DateTime.tryParse('$iso'); return d == null ? '-' : '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}'; }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const SizedBox.shrink();
    final started = _s?['startAt'] != null;
    final ended = _s?['endAt'] != null;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), gradient: LinearGradient(colors: ended ? [Colors.grey.shade500, Colors.grey.shade600] : [brandTeal, brand])),
      child: Row(children: [
        Icon(ended ? Icons.check_circle : started ? Icons.timelapse : Icons.play_circle_fill, color: Colors.white, size: 36),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(ended ? 'Hari kerja selesai' : started ? 'Sedang bekerja' : 'Belum mulai kerja', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 14)),
          Text(started ? 'Mulai ${_t(_s!['startAt'])}${ended ? ' · selesai ${_t(_s!['endAt'])}' : ''}' : 'Tekan tombol untuk absen mulai', style: const TextStyle(color: Colors.white70, fontSize: 11.5)),
        ])),
        if (!started) FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: brand), onPressed: _busy ? null : _start, child: const Text('Mulai')),
        if (started && !ended) FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: brand), onPressed: _busy ? null : _end, child: const Text('Akhiri')),
      ]),
    );
  }
}
