import 'package:flutter/material.dart';
import '../api.dart';
import '../util.dart';
import '../widgets/ui.dart';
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
            padding: EdgeInsets.zero,
            children: [
              const GreetingHeader(),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  ActionCard(
                    icon: Icons.qr_code_scanner, title: 'Scan Produk', subtitle: 'Tembak barcode/QR (scanner Zebra)',
                    colors: const [brandTeal, brand],
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ScanProductScreen())),
                  ),
                  const SizedBox(height: 16),
                  GridView.count(
                    crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(),
                    childAspectRatio: 1.55, mainAxisSpacing: 12, crossAxisSpacing: 12,
                    children: [
                      StatCard('Total Penjualan', rupiah(f['salesTotal']), Icons.trending_up, const [Color(0xFF2563EB), Color(0xFF1D4ED8)]),
                      StatCard('Piutang (AR)', rupiah(f['arOutstanding']), Icons.account_balance_wallet, const [Color(0xFFF59E0B), Color(0xFFD97706)]),
                      StatCard('Hutang (AP)', rupiah(f['apOutstanding']), Icons.receipt_long, const [Color(0xFFF43F5E), Color(0xFFE11D48)]),
                      StatCard('Produk', '${c['products']}', Icons.inventory_2, const [Color(0xFF0D9488), Color(0xFF0E7490)]),
                    ],
                  ),
                  const SizedBox(height: 14),
                  SectionCard(
                    title: 'Sales Order Terbaru',
                    child: recent.isEmpty
                        ? const _Empty()
                        : Column(children: [
                            for (final o in recent)
                              ListTile(
                                dense: true, contentPadding: EdgeInsets.zero,
                                title: Text(o['number']), subtitle: Text(o['customer']),
                                trailing: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisAlignment: MainAxisAlignment.center, children: [
                                  Text(rupiah(o['total']), style: const TextStyle(fontWeight: FontWeight.w600)),
                                  StatusChip(o['status']),
                                ]),
                              ),
                          ]),
                  ),
                  const SizedBox(height: 12),
                  SectionCard(
                    title: '⚠️ Stok Menipis (EWS)',
                    child: low.isEmpty
                        ? const _Empty(msg: 'Semua stok aman ✓')
                        : Column(children: [
                            for (final s in low)
                              ListTile(
                                dense: true, contentPadding: EdgeInsets.zero,
                                title: Text(s['product']), subtitle: Text(s['warehouse']),
                                trailing: Text('${s['qty']} / min ${s['minStock']}', style: TextStyle(color: Colors.red.shade600, fontWeight: FontWeight.w600)),
                              ),
                          ]),
                  ),
                ]),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  final String msg;
  const _Empty({this.msg = 'Belum ada data'});
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Center(child: Text(msg, style: const TextStyle(color: Colors.grey))));
}

class _ErrorView extends StatelessWidget {
  final String message;
  final Future<void> Function() onRetry;
  const _ErrorView({required this.message, required this.onRetry});
  @override
  Widget build(BuildContext context) {
    return ListView(children: [
      const SizedBox(height: 120),
      Icon(Icons.cloud_off, size: 48, color: Colors.grey.shade400),
      const SizedBox(height: 12),
      Center(child: Text(message, textAlign: TextAlign.center)),
      const SizedBox(height: 12),
      Center(child: FilledButton(onPressed: onRetry, child: const Text('Coba lagi'))),
    ]);
  }
}
