import 'package:flutter/material.dart';
import '../api.dart';
import '../util.dart';
import '../widgets/ui.dart';
import 'take_order_screen.dart';

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key});
  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  late Future<dynamic> _future;

  @override
  void initState() {
    super.initState();
    _future = Api.get('/sales/orders');
  }

  Future<void> _refresh() async {
    setState(() => _future = Api.get('/sales/orders'));
    await _future;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TakeOrderScreen())).then((v) { if (v == true) _refresh(); }),
        icon: const Icon(Icons.add_shopping_cart),
        label: const Text('Buat Order'),
      ),
      body: RefreshIndicator(
      onRefresh: _refresh,
      child: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError) {
            return ListView(children: [const SizedBox(height: 120), Center(child: Text('${snap.error}'))]);
          }
          final list = (snap.data as List?) ?? [];
          return ListView(
            padding: EdgeInsets.zero,
            children: [
              const GreetingHeader(),
              const Padding(padding: EdgeInsets.fromLTRB(16, 16, 16, 6), child: Text('Daftar Sales Order', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16))),
              if (list.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 40),
                  child: Center(child: Text('Belum ada order', style: TextStyle(color: Colors.grey))),
                ),
              Padding(padding: const EdgeInsets.symmetric(horizontal: 16), child: Column(children: [
              for (final o in list)
                Card(
                  elevation: 0,
                  margin: const EdgeInsets.only(bottom: 10),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: BorderSide(color: Colors.grey.shade200)),
                  child: ListTile(
                    title: Text('${o['number']}  ·  ${o['customer']?['name'] ?? ''}',
                        style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                    subtitle: Text(fmtDate(o['createdAt'])),
                    trailing: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(rupiah(o['total']), style: const TextStyle(fontWeight: FontWeight.w600)),
                        const SizedBox(height: 2),
                        StatusChip(o['status']),
                      ],
                    ),
                  ),
                ),
              ])),
            ],
          );
        },
      ),
      ),
    );
  }
}
