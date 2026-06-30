import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../api.dart';
import '../util.dart';

final _rp = NumberFormat.decimalPattern('id');

/// Penagihan lapangan: daftar faktur outstanding outlet → catat pembayaran.
Future<void> showCollection(BuildContext context, String customerId, String? planId) async {
  await showModalBottomSheet(
    context: context, isScrollControlled: true,
    shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
    builder: (_) => Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: _CollectionSheet(customerId: customerId, planId: planId),
    ),
  );
}

class _CollectionSheet extends StatefulWidget {
  final String customerId;
  final String? planId;
  const _CollectionSheet({required this.customerId, required this.planId});
  @override
  State<_CollectionSheet> createState() => _CollectionSheetState();
}

class _CollectionSheetState extends State<_CollectionSheet> {
  List _invoices = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await Api.get('/sfa/customers/${widget.customerId}/invoices');
      if (!mounted) return;
      setState(() { _invoices = (d as List); _loading = false; });
    } catch (_) { if (mounted) setState(() => _loading = false); }
  }

  Future<void> _pay(Map inv) async {
    final outstanding = (inv['outstanding'] as num).toDouble();
    final amountCtrl = TextEditingController(text: outstanding.toStringAsFixed(0));
    String method = 'CASH';
    final ok = await showDialog<bool>(context: context, builder: (_) => StatefulBuilder(builder: (_, setD) => AlertDialog(
      title: Text('Bayar ${inv['number']}'),
      content: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('Sisa tagihan: Rp ${_rp.format(outstanding)}', style: const TextStyle(color: Colors.grey, fontSize: 13)),
        const SizedBox(height: 12),
        TextField(controller: amountCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Nominal diterima (Rp)', border: OutlineInputBorder())),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(value: method, decoration: const InputDecoration(labelText: 'Metode', border: OutlineInputBorder()),
          items: const [DropdownMenuItem(value: 'CASH', child: Text('Tunai')), DropdownMenuItem(value: 'TRANSFER', child: Text('Transfer')), DropdownMenuItem(value: 'GIRO', child: Text('Giro'))],
          onChanged: (v) => setD(() => method = v ?? 'CASH')),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Batal')), FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Terima'))],
    )));
    if (ok != true) return;
    final amount = double.tryParse(amountCtrl.text) ?? 0;
    if (amount <= 0) return;
    try {
      await Api.post('/sfa/collections', body: {'invoiceId': inv['id'], 'amount': amount, 'method': method, if (widget.planId != null) 'visitPlanId': widget.planId});
      if (mounted) { ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Penagihan Rp ${_rp.format(amount)} tercatat ✓'))); _load(); }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'.replaceAll('Exception: ', ''))));
    }
  }

  @override
  Widget build(BuildContext context) {
    return DraggableScrollableSheet(
      expand: false, initialChildSize: .65, maxChildSize: .92,
      builder: (_, ctrl) => Column(children: [
        const SizedBox(height: 10),
        Container(width: 40, height: 4, decoration: BoxDecoration(color: Colors.grey.shade300, borderRadius: BorderRadius.circular(2))),
        const Padding(padding: EdgeInsets.all(16), child: Row(children: [Icon(Icons.payments_outlined, color: brand), SizedBox(width: 8), Text('Penagihan Outlet', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 17))])),
        Expanded(child: _loading ? const Center(child: CircularProgressIndicator()) : _invoices.isEmpty
            ? const Center(child: Text('Tidak ada faktur tertunggak 🎉', style: TextStyle(color: Colors.grey)))
            : ListView.separated(controller: ctrl, padding: const EdgeInsets.symmetric(horizontal: 16), itemCount: _invoices.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (_, i) {
                  final inv = _invoices[i] as Map;
                  final due = DateTime.tryParse('${inv['dueDate']}');
                  final overdue = due != null && due.isBefore(DateTime.now());
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(inv['number'], style: const TextStyle(fontWeight: FontWeight.bold)),
                    subtitle: Text('Sisa Rp ${_rp.format((inv['outstanding'] as num))}${due != null ? ' · jatuh tempo ${DateFormat('d/M').format(due)}' : ''}',
                      style: TextStyle(color: overdue ? Colors.red : Colors.grey, fontSize: 12.5)),
                    trailing: FilledButton(onPressed: () => _pay(inv), child: const Text('Tagih')),
                  );
                })),
        const SafeArea(child: SizedBox(height: 8)),
      ]),
    );
  }
}
