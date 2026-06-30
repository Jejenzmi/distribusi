import 'package:flutter/material.dart';
import '../api.dart';
import '../util.dart';

/// Cek stok outlet (shelf stock) saat kunjungan → POST /sfa/plans/:id/stock-check.
Future<void> showStockCheck(BuildContext context, String planId) async {
  await showModalBottomSheet(
    context: context, isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (_) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: _StockCheckSheet(planId: planId),
    ),
  );
}

class _StockCheckSheet extends StatefulWidget {
  final String planId;
  const _StockCheckSheet({required this.planId});
  @override
  State<_StockCheckSheet> createState() => _StockCheckSheetState();
}

class _StockCheckSheetState extends State<_StockCheckSheet> {
  List _products = [];
  final List<Map<String, dynamic>> _rows = [];
  bool _loading = true, _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final p = await Api.get('/master/products');
      final ex = await Api.get('/sfa/plans/${widget.planId}/stock-check');
      if (!mounted) return;
      setState(() {
        _products = p as List;
        for (final e in (ex as List)) {
          _rows.add({'productId': e['productId'], 'qty': (e['qty'] as num).toDouble()});
        }
        if (_rows.isEmpty) _rows.add({'productId': null, 'qty': 1.0});
        _loading = false;
      });
    } catch (_) { if (mounted) setState(() => _loading = false); }
  }

  Future<void> _save() async {
    final items = _rows.where((r) => r['productId'] != null).map((r) => {'productId': r['productId'], 'qty': r['qty']}).toList();
    setState(() => _saving = true);
    try {
      await Api.post('/sfa/plans/${widget.planId}/stock-check', body: {'items': items});
      if (mounted) { Navigator.pop(context); ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Cek stok tersimpan ✓'))); }
    } catch (e) {
      if (mounted) { setState(() => _saving = false); ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
    }
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      expand: false, initialChildSize: .7, maxChildSize: .95,
      builder: (_, ctrl) => Column(children: [
        const SizedBox(height: 10),
        Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.grey.shade300, borderRadius: BorderRadius.circular(2))),
        const Padding(padding: EdgeInsets.all(16), child: Row(children: [Icon(Icons.inventory_2_outlined, color: brand), SizedBox(width: 8), Text('Cek Stok Outlet', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17))])),
        Expanded(child: _loading ? const Center(child: CircularProgressIndicator()) : ListView(controller: ctrl, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
          ..._rows.asMap().entries.map((e) {
            final i = e.key; final r = e.value;
            return Padding(padding: const EdgeInsets.only(bottom: 10), child: Row(children: [
              Expanded(flex: 3, child: DropdownButtonFormField<String>(
                value: r['productId'], isExpanded: true,
                decoration: const InputDecoration(labelText: 'Produk', isDense: true),
                items: _products.map<DropdownMenuItem<String>>((p) => DropdownMenuItem(value: p['id'] as String, child: Text(p['name'] ?? '', overflow: TextOverflow.ellipsis))).toList(),
                onChanged: (v) => setState(() => r['productId'] = v),
              )),
              const SizedBox(width: 8),
              SizedBox(width: 70, child: TextFormField(
                initialValue: r['qty'].toString(), keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Qty', isDense: true),
                onChanged: (v) => r['qty'] = double.tryParse(v) ?? 0,
              )),
              IconButton(onPressed: () => setState(() => _rows.removeAt(i)), icon: const Icon(Icons.close, size: 18, color: Colors.grey)),
            ]));
          }),
          TextButton.icon(onPressed: () => setState(() => _rows.add({'productId': null, 'qty': 1.0})), icon: const Icon(Icons.add), label: const Text('Tambah produk')),
        ])),
        SafeArea(child: Padding(padding: const EdgeInsets.all(16), child: SizedBox(width: double.infinity, child: FilledButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Menyimpan…' : 'Simpan Cek Stok'))))),
      ]),
    );
  }
}
