import 'package:flutter/material.dart';
import '../api.dart';

/// Pemilih alamat bertingkat (Provinsi → Kab/Kota → Kecamatan → Desa/Kelurahan)
/// memakai master wilayah dari API/DB yang sama dengan web (/regions/*).
/// Pakai: AddressPicker(onChanged: (codes) { ... }) — codes berisi 4 kode wilayah.
class AddressPicker extends StatefulWidget {
  final void Function(Map<String, String?> codes) onChanged;
  final Map<String, String?>? initial;
  const AddressPicker({super.key, required this.onChanged, this.initial});

  @override
  State<AddressPicker> createState() => _AddressPickerState();
}

class _AddressPickerState extends State<AddressPicker> {
  List<dynamic> _prov = [], _kab = [], _kec = [], _desa = [];
  String? _provCode, _kabCode, _kecCode, _desaCode;
  bool _loadingKab = false, _loadingKec = false, _loadingDesa = false;

  @override
  void initState() {
    super.initState();
    _provCode = widget.initial?['provinceCode'];
    _kabCode = widget.initial?['regencyCode'];
    _kecCode = widget.initial?['districtCode'];
    _desaCode = widget.initial?['villageCode'];
    _loadProvinces();
  }

  void _emit() => widget.onChanged({
        'provinceCode': _provCode,
        'regencyCode': _kabCode,
        'districtCode': _kecCode,
        'villageCode': _desaCode,
      });

  Future<void> _loadProvinces() async {
    final d = await Api.get('/regions/provinces');
    setState(() => _prov = d as List);
    if (_provCode != null) _loadChildren(_provCode!, 'kab');
  }

  Future<void> _loadChildren(String code, String level) async {
    setState(() {
      if (level == 'kab') _loadingKab = true;
      if (level == 'kec') _loadingKec = true;
      if (level == 'desa') _loadingDesa = true;
    });
    final d = await Api.get('/regions/children/$code') as List;
    setState(() {
      if (level == 'kab') { _kab = d; _loadingKab = false; if (_kabCode != null) _loadChildren(_kabCode!, 'kec'); }
      if (level == 'kec') { _kec = d; _loadingKec = false; if (_kecCode != null) _loadChildren(_kecCode!, 'desa'); }
      if (level == 'desa') { _desa = d; _loadingDesa = false; }
    });
  }

  Widget _dd(String label, List<dynamic> items, String? value, bool loading, void Function(String?) onSel) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: DropdownButtonFormField<String>(
        value: value,
        isExpanded: true,
        decoration: InputDecoration(
          labelText: loading ? '$label (memuat…)' : label,
          border: const OutlineInputBorder(),
          contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        ),
        items: items.map((r) => DropdownMenuItem(value: r['code'] as String, child: Text(r['name'], overflow: TextOverflow.ellipsis))).toList(),
        onChanged: items.isEmpty ? null : onSel,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _dd('Provinsi', _prov, _provCode, false, (v) {
          setState(() { _provCode = v; _kabCode = _kecCode = _desaCode = null; _kab = _kec = _desa = []; });
          if (v != null) _loadChildren(v, 'kab');
          _emit();
        }),
        _dd('Kabupaten / Kota', _kab, _kabCode, _loadingKab, (v) {
          setState(() { _kabCode = v; _kecCode = _desaCode = null; _kec = _desa = []; });
          if (v != null) _loadChildren(v, 'kec');
          _emit();
        }),
        _dd('Kecamatan', _kec, _kecCode, _loadingKec, (v) {
          setState(() { _kecCode = v; _desaCode = null; _desa = []; });
          if (v != null) _loadChildren(v, 'desa');
          _emit();
        }),
        _dd('Desa / Kelurahan', _desa, _desaCode, _loadingDesa, (v) {
          setState(() => _desaCode = v);
          _emit();
        }),
      ],
    );
  }
}
