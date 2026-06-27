import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../services/zebra_scanner.dart';

/// Scan barcode/QR produk pakai scanner hardware Zebra (DataWedge) — tekan tombol
/// scan fisik. Juga mendukung input keystroke / ketik manual sebagai cadangan.
class ScanProductScreen extends StatefulWidget {
  const ScanProductScreen({super.key});
  @override
  State<ScanProductScreen> createState() => _ScanProductScreenState();
}

class _ScanProductScreenState extends State<ScanProductScreen> {
  final _field = TextEditingController();
  final _focus = FocusNode();
  StreamSubscription? _sub;
  Map<String, dynamic>? _product;
  String? _error, _lastCode;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    // Hasil scan dari hardware Zebra (intent broadcast).
    _sub = ZebraScanner.instance.scans.listen((r) {
      if (r.data.isNotEmpty) _lookup(r.data);
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    _field.dispose();
    _focus.dispose();
    super.dispose();
  }

  Future<void> _lookup(String code) async {
    final c = code.trim();
    if (c.isEmpty) return;
    setState(() { _loading = true; _error = null; _lastCode = c; });
    try {
      final p = await Api.get('/master/products/by-barcode/${Uri.encodeComponent(c)}');
      setState(() => _product = p as Map<String, dynamic>);
    } catch (e) {
      setState(() { _product = null; _error = e.toString(); });
    } finally {
      _field.clear();
      _focus.requestFocus();
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = _product;
    return Scaffold(
      appBar: AppBar(title: const Text('Scan Produk')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Card(
              color: Color(0xFFEFF6FF),
              child: Padding(
                padding: EdgeInsets.all(12),
                child: Row(children: [
                  Icon(Icons.qr_code_scanner, color: Color(0xFF1D4ED8)),
                  SizedBox(width: 10),
                  Expanded(child: Text('Tekan tombol scan fisik Zebra untuk menembak barcode/QR. Atau ketik kode lalu Enter.', style: TextStyle(fontSize: 12))),
                ]),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _field,
              focusNode: _focus,
              autofocus: true,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                labelText: 'Barcode / SKU',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.barcode_reader),
              ),
              onSubmitted: _lookup,
            ),
            const SizedBox(height: 16),
            if (_loading) const Center(child: CircularProgressIndicator()),
            if (_error != null && !_loading)
              Card(color: const Color(0xFFFEF2F2), child: Padding(
                padding: const EdgeInsets.all(14),
                child: Text('Kode "$_lastCode": $_error', style: const TextStyle(color: Colors.red)),
              )),
            if (p != null && !_loading) _result(p),
          ],
        ),
      ),
    );
  }

  Widget _result(Map<String, dynamic> p) {
    final stock = (p['stock'] as List?) ?? [];
    final totalQty = stock.fold<num>(0, (s, x) => s + (num.tryParse('${x['qty']}') ?? 0));
    String rp(v) => 'Rp ${(num.tryParse('$v') ?? 0).toStringAsFixed(0)}';
    return Card(
      elevation: 2,
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(p['name'] ?? '-', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Text('SKU ${p['sku'] ?? '-'}  ·  Barcode ${p['barcode'] ?? '-'}', style: const TextStyle(color: Colors.grey, fontSize: 12)),
            const Divider(height: 20),
            _kv('Merek', p['brand'] ?? '-'),
            _kv('Prinsipal', (p['principal']?['name']) ?? '-'),
            _kv('Harga Jual', rp(p['salePrice'])),
            _kv('Total Stok', '${totalQty.toStringAsFixed(0)} ${p['uom']?['code'] ?? ''}'),
            const SizedBox(height: 8),
            const Text('Stok per gudang:', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
            const SizedBox(height: 4),
            if (stock.isEmpty) const Text('Belum ada stok.', style: TextStyle(color: Colors.grey, fontSize: 13)),
            ...stock.map((s) => Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Text(s['warehouse']?['name'] ?? '-', style: const TextStyle(fontSize: 13)),
                Text((num.tryParse('${s['qty']}') ?? 0).toStringAsFixed(0), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
              ]),
            )),
          ],
        ),
      ),
    );
  }

  Widget _kv(String k, String v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(k, style: const TextStyle(color: Colors.grey, fontSize: 13)),
          Flexible(child: Text(v, textAlign: TextAlign.right, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600))),
        ]),
      );
}
