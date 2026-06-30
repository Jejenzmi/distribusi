import 'package:flutter/material.dart';
import '../auth.dart';
import '../util.dart';
import 'dashboard_screen.dart';
import 'sfa_screen.dart';
import 'orders_screen.dart';
import 'tracking_screen.dart';
import 'profile_screen.dart';
import 'deliveries_screen.dart';
import 'journey_screen.dart';

class _Tab {
  final Widget screen;
  final IconData icon;
  final IconData activeIcon;
  final String label;
  const _Tab(this.screen, this.icon, this.activeIcon, this.label);
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  int _index = 0;

  /// Menu mengikuti PERAN (role):
  /// - salesman : SFA (kunjungan) + Penjualan (taking order) + Profil
  /// - driver   : Pengiriman (surat jalan, POD) + Lacak + Profil
  /// - admin/manager/staff : Dashboard + Penjualan + Lacak + Profil
  List<_Tab> get _tabs {
    final role = auth.user?['role'];
    if (role == 'salesman') {
      return const [
        _Tab(JourneyScreen(), Icons.route_outlined, Icons.route, 'Kunjungan'),
        _Tab(SfaScreen(), Icons.assignment_ind_outlined, Icons.assignment_ind, 'SFA'),
        _Tab(OrdersScreen(), Icons.shopping_cart_outlined, Icons.shopping_cart, 'Penjualan'),
        _Tab(ProfileScreen(), Icons.person_outline, Icons.person, 'Profil'),
      ];
    }
    if (role == 'driver') {
      return const [
        _Tab(DeliveriesScreen(), Icons.local_shipping_outlined, Icons.local_shipping, 'Pengiriman'),
        _Tab(TrackingScreen(), Icons.map_outlined, Icons.map, 'Lacak'),
        _Tab(ProfileScreen(), Icons.person_outline, Icons.person, 'Profil'),
      ];
    }
    // admin / manager / staff
    return const [
      _Tab(DashboardScreen(), Icons.dashboard_outlined, Icons.dashboard, 'Dashboard'),
      _Tab(OrdersScreen(), Icons.shopping_cart_outlined, Icons.shopping_cart, 'Penjualan'),
      _Tab(TrackingScreen(), Icons.map_outlined, Icons.map, 'Lacak'),
      _Tab(ProfileScreen(), Icons.person_outline, Icons.person, 'Profil'),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final tabs = _tabs;
    final index = _index.clamp(0, tabs.length - 1);
    return Scaffold(
      body: SafeArea(child: tabs[index].screen),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (i) => setState(() => _index = i),
        indicatorColor: brand.withOpacity(0.15),
        destinations: [
          for (final t in tabs)
            NavigationDestination(
                icon: Icon(t.icon), selectedIcon: Icon(t.activeIcon), label: t.label),
        ],
      ),
    );
  }
}
