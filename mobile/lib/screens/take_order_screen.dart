import 'package:flutter/material.dart';
import '../api.dart';
import '../auth.dart';
import '../util.dart';

/// Sales/SFA: buat Sales Order langsung dari lapangan (taking order).
class TakeOrderScreen extends StatefulWidget {
  const TakeOrderScreen({super.key});
  @override
  State<TakeOrderScreen> createState() => _TakeOrderScreenState();
}

class _OrderLine { String? productId; double qty; double price; String? bonus; _OrderLine({this.productId, this.qty = 1, this.price = 0}); }

class _TakeOrderScreenState extends State<TakeOrderScreen> {
  List<dynamic> _customers = [], _warehouses = [], _products = [];
  String? _customerId, _warehouseId;
  bool _withTax = true, _loading = true, _saving = false;
  String? _error;
  final List<_OrderLine> _lines = [_OrderLine()];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final c = await Api.get('/master/customers', query: {'pageSize': '300'});
      final w = await Api.get('/master/warehouses');
      final p = await Api.get('/master/products', query: {'pageSize': '500'});
      setState(() { _customers = c as List; _warehouses = w as List; _products = p as List; _loading = false; });
    } catch (e) { setState(() { _error = e.toString(); _loading = false; }); }
  }

  double get _subtotal => _lines.fold(0, (s, l) => s + l.qty * l.price);
  double get _total => _subtotal + (_withTax ? _subtotal * 0.11 : 0);

  // Autofill harga dari price-list (per channel outlet + tier qty) + cek bonus promo.
  Future<void> _resolvePrice(_OrderLine l) async {
    if (l.productId == null || _customerId == null) return;
    try {
      final d = await Api.get('/sales/price', query: {'productId': l.productId!, 'customerId': _customerId!, 'qty': l.qty.toString()});
      if (mounted) setState(() => l.price = double.tryParse('${d['price']}') ?? l.price);
    } catch (_) {}
    try {
      final b = await Api.get('/sales/promo-check', query: {'productId': l.productId!, 'customerId': _customerId!, 'qty': l.qty.toString()});
      final list = (b as List?) ?? [];
      if (mounted) setState(() => l.bonus = list.isEmpty ? null : list.map((x) => 'gratis ${(x['qty'] as num).toInt()} (${x['promoName']})').join(', '));
    } catch (_) {}
  }

  Future<void> _save() async {
    if (_customerId == null || _warehouseId == null) { setState(() => _error = 'Pilih pelanggan & gudang'); return; }
    final items = _lines.where((l) => l.productId != null && l.qty > 0).map((l) => {'productId': l.productId, 'qty': l.qty, 'price': l.price}).toList();
    if (items.isEmpty) { setState(() => _error = 'Tambahkan minimal 1 produk'); return; }
    setState(() { _saving = true; _error = null; });
    try {
      final so = await Api.post('/sales/orders', body: {'customerId': _customerId, 'warehouseId': _warehouseId, 'withTax': _withTax, if (auth.user?['salesmanId'] != null) 'salesmanId': auth.user!['salesmanId'], 'items': items});
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Order ${(so as Map)['number']} dibuat (DRAFT)')));
        Navigator.pop(context, true);
      }
    } catch (e) { setState(() => _error = e.toString()); } finally { if (mounted) setState(() => _saving = false); }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Buat Order')),
      body: _loading ? const Center(child: CircularProgressIndicator()) : ListView(
        padding: const EdgeInsets.all(16),
        children: [
          DropdownButtonFormField<String>(
            value: _customerId, isExpanded: true, decoration: const InputDecoration(labelText: 'Pelanggan *', border: OutlineInputBorder()),
            items: _customers.map((c) => DropdownMenuItem(value: c['id'] as String, child: Text(c['name'], overflow: TextOverflow.ellipsis))).toList(),
            onChanged: (v) { setState(() => _customerId = v); for (final l in _lines) { _resolvePrice(l); } },
          ),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            value: _warehouseId, isExpanded: true, decoration: const InputDecoration(labelText: 'Gudang *', border: OutlineInputBorder()),
            items: _warehouses.map((w) => DropdownMenuItem(value: w['id'] as String, child: Text('${w['code']} — ${w['name']}', overflow: TextOverflow.ellipsis))).toList(),
            onChanged: (v) => setState(() => _warehouseId = v),
          ),
          const SizedBox(height: 14),
          Row(children: [
            const Expanded(child: Text('Item', style: TextStyle(fontWeight: FontWeight.bold))),
            if (_customerId != null) TextButton.icon(onPressed: _suggestFromStock, icon: const Icon(Icons.lightbulb_outline, size: 18), label: const Text('Saran cek stok')),
          ]),
          ..._lines.asMap().entries.map((e) => _lineRow(e.key, e.value)),
          TextButton.icon(onPressed: () => setState(() => _lines.add(_OrderLine())), icon: const Icon(Icons.add), label: const Text('Tambah Baris')),
          const Divider(),
          SwitchListTile(value: _withTax, onChanged: (v) => setState(() => _withTax = v), title: const Text('Kena PPN 11%'), contentPadding: EdgeInsets.zero),
          Align(alignment: Alignment.centerRight, child: Text('Total: ${rupiah(_total)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold))),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: Colors.red))),
          const SizedBox(height: 12),
          FilledButton(onPressed: _saving ? null : _save, child: Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(_saving ? 'Menyimpan…' : 'Simpan Order'))),
        ],
      ),
    );
  }

  // Isi baris order dari cek stok terakhir di outlet (utamakan yang stoknya rendah).
  Future<void> _suggestFromStock() async {
    if (_customerId == null) return;
    try {
      final d = await Api.get('/sfa/customers/$_customerId/stock-suggestion');
      if (!mounted) return;
      final list = ((d as List?) ?? []).where((x) => x['low'] == true).toList();
      final src = list.isEmpty ? ((d as List?) ?? []) : list;
      if (src.isEmpty) { ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Belum ada data cek stok untuk outlet ini'))); return; }
      setState(() {
        _lines.removeWhere((l) => l.productId == null);
        for (final s in src) {
          final q = double.tryParse('${s['suggestedQty']}') ?? 1;
          final l = _OrderLine(productId: s['productId'] as String, qty: q > 0 ? q : 1);
          _lines.add(l); _resolvePrice(l);
        }
        if (_lines.isEmpty) _lines.add(_OrderLine());
      });
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${src.length} produk dari cek stok terakhir')));
    } catch (e) { if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'))); }
  }

  Widget _lineRow(int i, _OrderLine l) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(flex: 3, child: DropdownButtonFormField<String>(
          value: l.productId, isExpanded: true, isDense: true, decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8), hintText: 'Produk'),
          items: _products.map((p) => DropdownMenuItem(value: p['id'] as String, child: Text(p['name'], overflow: TextOverflow.ellipsis))).toList(),
          onChanged: (v) { setState(() { l.productId = v; final p = _products.firstWhere((x) => x['id'] == v, orElse: () => null); if (p != null) l.price = double.tryParse('${p['salePrice']}') ?? 0; }); _resolvePrice(l); },
        )),
        const SizedBox(width: 6),
        SizedBox(width: 56, child: TextFormField(initialValue: '${l.qty.toInt()}', keyboardType: TextInputType.number, decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8), hintText: 'Qty'), onChanged: (v) { setState(() => l.qty = double.tryParse(v) ?? 0); _resolvePrice(l); })),
        const SizedBox(width: 6),
        SizedBox(width: 84, child: TextFormField(controller: TextEditingController(text: l.price.toInt().toString())..selection = TextSelection.collapsed(offset: l.price.toInt().toString().length), keyboardType: TextInputType.number, decoration: const InputDecoration(border: OutlineInputBorder(), contentPadding: EdgeInsets.symmetric(horizontal: 8, vertical: 8), hintText: 'Harga'), onChanged: (v) => setState(() => l.price = double.tryParse(v) ?? 0))),
        IconButton(onPressed: () => setState(() { if (_lines.length > 1) _lines.removeAt(i); }), icon: const Icon(Icons.close, size: 18, color: Colors.red)),
      ]),
      if (l.bonus != null) Padding(padding: const EdgeInsets.only(top: 2, left: 4), child: Text('🎁 ${l.bonus}', style: const TextStyle(color: Colors.green, fontSize: 11.5, fontWeight: FontWeight.w600))),
      ]),
    );
  }
}
