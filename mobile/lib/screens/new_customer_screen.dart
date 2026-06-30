import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'package:http/http.dart' as http;
import '../api.dart';
import '../auth.dart';
import '../config.dart';
import '../widgets/address_picker.dart';

/// Daftar Pelanggan / Outlet Baru dari lapangan: alamat bertingkat + lokasi GPS + foto.
class NewCustomerScreen extends StatefulWidget {
  const NewCustomerScreen({super.key});
  @override
  State<NewCustomerScreen> createState() => _NewCustomerScreenState();
}

class _NewCustomerScreenState extends State<NewCustomerScreen> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _detail = TextEditingController();
  final _npwp = TextEditingController();
  String? _channel;
  Map<String, String?> _region = {};
  double? _lat, _lng;
  Uint8List? _photo;
  bool _saving = false, _gettingLoc = false;
  String? _error;

  static const _channels = ['SUPERMARKET', 'MINIMARKET', 'PASAR', 'GROSIR', 'APOTEK', 'TOKO_OBAT', 'SALON', 'RUMAH_SAKIT', 'KLINIK'];

  Future<void> _getLoc() async {
    setState(() { _gettingLoc = true; _error = null; });
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
        throw 'Izin lokasi ditolak';
      }
      final p = await Geolocator.getCurrentPosition(desiredAccuracy: LocationAccuracy.high);
      setState(() { _lat = p.latitude; _lng = p.longitude; });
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

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) { setState(() => _error = 'Nama wajib diisi'); return; }
    setState(() { _saving = true; _error = null; });
    try {
      final code = 'OUT-${DateTime.now().millisecondsSinceEpoch}';
      final res = await Api.post('/master/customers', body: {
        'code': code,
        'name': _name.text.trim(),
        'phone': _phone.text.trim(),
        if (_channel != null) 'channel': _channel,
        'address': _detail.text.trim(),
        if (_npwp.text.trim().isNotEmpty) 'npwp': _npwp.text.trim(),
        'provinceCode': _region['provinceCode'],
        'regencyCode': _region['regencyCode'],
        'districtCode': _region['districtCode'],
        'villageCode': _region['villageCode'],
        if (_lat != null) 'lat': _lat,
        if (_lng != null) 'lng': _lng,
      });
      final id = (res as Map)['id'];
      // Upload foto outlet bila ada.
      if (_photo != null && id != null) {
        final req = http.MultipartRequest('POST', Uri.parse('${Config.apiBase}/master/customers/$id/photo'));
        req.headers['Authorization'] = 'Bearer ${auth.token}';
        req.files.add(http.MultipartFile.fromBytes('photo', _photo!, filename: 'outlet.jpg'));
        await req.send();
      }
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Pelanggan baru tersimpan ✓')));
        Navigator.pop(context, true);
      }
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Daftar Pelanggan Baru')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(controller: _name, decoration: const InputDecoration(labelText: 'Nama Outlet / Pelanggan *', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Telepon', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            value: _channel,
            decoration: const InputDecoration(labelText: 'Segmen Outlet', border: OutlineInputBorder()),
            items: _channels.map((c) => DropdownMenuItem(value: c, child: Text(c.replaceAll('_', ' ')))).toList(),
            onChanged: (v) => setState(() => _channel = v),
          ),
          const SizedBox(height: 14),
          const Text('Wilayah', style: TextStyle(fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          AddressPicker(onChanged: (codes) => _region = codes),
          TextField(controller: _detail, decoration: const InputDecoration(labelText: 'Alamat Detail (jalan, no, RT/RW)', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _npwp, decoration: const InputDecoration(labelText: 'NPWP (opsional)', border: OutlineInputBorder())),
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: OutlinedButton.icon(
              onPressed: _gettingLoc ? null : _getLoc,
              icon: Icon(_lat != null ? Icons.check_circle : Icons.my_location, color: _lat != null ? Colors.green : null),
              label: Text(_lat != null ? 'Lokasi ✓' : (_gettingLoc ? 'Mengambil…' : 'Ambil GPS')),
            )),
            const SizedBox(width: 10),
            Expanded(child: OutlinedButton.icon(
              onPressed: _takePhoto,
              icon: Icon(_photo != null ? Icons.check_circle : Icons.camera_alt, color: _photo != null ? Colors.green : null),
              label: Text(_photo != null ? 'Foto ✓' : 'Foto Outlet'),
            )),
          ]),
          if (_lat != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('GPS: ${_lat!.toStringAsFixed(5)}, ${_lng!.toStringAsFixed(5)}', style: const TextStyle(fontSize: 12, color: Colors.grey))),
          if (_photo != null) Padding(padding: const EdgeInsets.only(top: 8), child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.memory(_photo!, height: 120, width: double.infinity, fit: BoxFit.cover))),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_error!, style: const TextStyle(color: Colors.red))),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _saving ? null : _save,
            child: Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(_saving ? 'Menyimpan…' : 'Simpan Pelanggan')),
          ),
        ],
      ),
    );
  }
}
