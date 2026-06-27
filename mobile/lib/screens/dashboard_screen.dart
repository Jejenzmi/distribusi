import 'package:flutter/material.dart';
import '../api.dart';
import '../util.dart';
import 'scan_product_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});
  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  late Future<dynamic> _future;

  @override
  void initState() {
    super.initState();
    _future = Api.get('/reports/dashboard');
  }

  Future<void> _refresh() async {
    setState(() => _future = Api.get('/reports/dashboard'));
    await _future;
  }

  @override
  Widget build(BuildContext context) {
    return RefreshIndicator(
      onRefresh: _refresh,
      child: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError) {
            return _ErrorView(message: '${snap.error}', onRetry: _refresh);
          }
          final d = snap.data as Map<String, dynamic>;
          final f = d['finance'] as Map<String, dynamic>;
          final c = d['counts'] as Map<String, dynamic>;
          final low = (d['lowStock'] as List?) ?? [];
          final recent = (d['recentSalesOrders'] as List?) ?? [];

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              const Text('Dashboard',
                  style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
              const Text('Ringkasan operasional & keuangan',
                  style: TextStyle(color: Colors.grey)),
              const SizedBox(height: 16),
              InkWell(
                onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ScanProductScreen())),
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(14),
                    gradient: LinearGradient(colors: [brand, const Color(0xFF1D4ED8)]),
                  ),
                  child: const Row(children: [
                    Icon(Icons.qr_code_scanner, color: Colors.white, size: 32),
                    SizedBox(width: 14),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('Scan Produk', style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.bold)),
                      Text('Tembak barcode/QR dgn scanner Zebra', style: TextStyle(color: Colors.white70, fontSize: 12)),
                    ])),
                    Icon(Icons.chevron_right, color: Colors.white),
                  ]),
                ),
              ),
              const SizedBox(height: 16),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                childAspectRatio: 1.7,
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                children: [
                  _Stat('Total Penjualan', rupiah(f['salesTotal']), brand),
                  _Stat('Piutang (AR)', rupiah(f['arOutstanding']), Colors.orange.shade700),
                  _Stat('Hutang (AP)', rupiah(f['apOutstanding']), Colors.red.shade600),
                  _Stat('Produk', '${c['products']}', Colors.blueGrey),
                ],
              ),
              const SizedBox(height: 8),
              _Section(
                title: 'Sales Order Terbaru',
                child: recent.isEmpty
                    ? const _Empty()
                    : Column(
                        children: [
                          for (final o in recent)
                            ListTile(
                              dense: true,
                              contentPadding: EdgeInsets.zero,
                              title: Text(o['number']),
                              subtitle: Text(o['customer']),
                              trailing: Column(
                                crossAxisAlignment: CrossAxisAlignment.end,
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(rupiah(o['total']),
                                      style: const TextStyle(fontWeight: FontWeight.w600)),
                                  StatusChip(o['status']),
                                ],
                              ),
                            ),
                        ],
                      ),
              ),
              _Section(
                title: '⚠️ Stok Menipis (EWS)',
                child: low.isEmpty
                    ? const _Empty(msg: 'Semua stok aman')
                    : Column(
                        children: [
                          for (final s in low)
                            ListTile(
                              dense: true,
                              contentPadding: EdgeInsets.zero,
                              title: Text(s['product']),
                              subtitle: Text(s['warehouse']),
                              trailing: Text('${s['qty']} / min ${s['minStock']}',
                                  style: TextStyle(
                                      color: Colors.red.shade600,
                                      fontWeight: FontWeight.w600)),
                            ),
                        ],
                      ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  final String label, value;
  final Color color;
  const _Stat(this.label, this.value, this.color);
  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: Colors.grey.shade200)),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(label, style: const TextStyle(fontSize: 12, color: Colors.grey)),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value,
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.bold, color: color)),
            ),
          ],
        ),
      ),
    );
  }
}

class _Section extends StatelessWidget {
  final String title;
  final Widget child;
  const _Section({required this.title, required this.child});
  @override
  Widget build(BuildContext context) {
    return Card(
      elevation: 0,
      margin: const EdgeInsets.only(top: 12),
      shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: Colors.grey.shade200)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            child,
          ],
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  final String msg;
  const _Empty({this.msg = 'Belum ada data'});
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Center(child: Text(msg, style: const TextStyle(color: Colors.grey))),
      );
}

class _ErrorView extends StatelessWidget {
  final String message;
  final Future<void> Function() onRetry;
  const _ErrorView({required this.message, required this.onRetry});
  @override
  Widget build(BuildContext context) {
    return ListView(
      children: [
        const SizedBox(height: 120),
        Icon(Icons.cloud_off, size: 48, color: Colors.grey.shade400),
        const SizedBox(height: 12),
        Center(child: Text(message, textAlign: TextAlign.center)),
        const SizedBox(height: 12),
        Center(child: FilledButton(onPressed: onRetry, child: const Text('Coba lagi'))),
      ],
    );
  }
}
