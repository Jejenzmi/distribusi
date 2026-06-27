import 'package:flutter/material.dart';
import '../auth.dart';
import '../util.dart';
import 'dashboard_screen.dart';
import 'sfa_screen.dart';
import 'orders_screen.dart';
import 'tracking_screen.dart';
import 'profile_screen.dart';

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

  /// Tabs depend on role. Salesman has no finance dashboard access.
  List<_Tab> get _tabs {
    final isSalesman = auth.user?['role'] == 'salesman';
    return [
      if (!isSalesman)
        const _Tab(DashboardScreen(), Icons.dashboard_outlined, Icons.dashboard, 'Dashboard'),
      const _Tab(SfaScreen(), Icons.assignment_ind_outlined, Icons.assignment_ind, 'SFA'),
      const _Tab(OrdersScreen(), Icons.shopping_cart_outlined, Icons.shopping_cart, 'Penjualan'),
      if (!isSalesman)
        const _Tab(TrackingScreen(), Icons.map_outlined, Icons.map, 'Lacak'),
      const _Tab(ProfileScreen(), Icons.person_outline, Icons.person, 'Profil'),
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
