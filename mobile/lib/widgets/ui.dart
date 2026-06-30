import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../auth.dart';
import '../util.dart';
import 'notification_bell.dart';

/// Header sapaan ber-gradient (gaya aplikasi presensi): avatar + nama + role + tanggal.
class GreetingHeader extends StatelessWidget {
  final Widget? trailing;
  const GreetingHeader({super.key, this.trailing});

  @override
  Widget build(BuildContext context) {
    final u = auth.user ?? {};
    final name = (u['fullName'] ?? 'Pengguna').toString();
    final first = name.split(' ').first;
    final role = (u['role'] ?? '').toString();
    final today = DateFormat('EEEE, d MMMM yyyy', 'id').format(DateTime.now());
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 22),
      decoration: const BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [brandNavy, brand]),
        borderRadius: BorderRadius.only(bottomLeft: Radius.circular(28), bottomRight: Radius.circular(28)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          CircleAvatar(radius: 26, backgroundColor: Colors.white, child: Text(name.substring(0, 1).toUpperCase(), style: const TextStyle(color: brandNavy, fontWeight: FontWeight.bold, fontSize: 22))),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Halo, $first 👋', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 4),
            Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), decoration: BoxDecoration(color: Colors.white.withOpacity(0.22), borderRadius: BorderRadius.circular(20)),
              child: Text(role.toUpperCase(), style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold, letterSpacing: .5))),
          ])),
          const NotificationBell(),
          if (trailing != null) trailing!,
        ]),
        const SizedBox(height: 16),
        Row(children: [const Icon(Icons.calendar_today, color: Colors.white70, size: 14), const SizedBox(width: 6),
          Text(today, style: const TextStyle(color: Colors.white70, fontSize: 12.5))]),
      ]),
    );
  }
}

/// Kartu statistik berwarna (gradient).
class StatCard extends StatelessWidget {
  final String label, value;
  final IconData icon;
  final List<Color> colors;
  const StatCard(this.label, this.value, this.icon, this.colors, {super.key});
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: colors),
        boxShadow: [BoxShadow(color: colors.last.withOpacity(0.30), blurRadius: 12, offset: const Offset(0, 5))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(label, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w600)),
          Icon(icon, color: Colors.white70, size: 18),
        ]),
        const SizedBox(height: 10),
        FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft,
          child: Text(value, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w800))),
      ]),
    );
  }
}

/// Kartu aksi besar (ikon + judul + subjudul) bergaya tombol presensi.
class ActionCard extends StatelessWidget {
  final IconData icon;
  final String title, subtitle;
  final List<Color> colors;
  final VoidCallback onTap;
  const ActionCard({super.key, required this.icon, required this.title, required this.subtitle, required this.colors, required this.onTap});
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(18),
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: colors),
          boxShadow: [BoxShadow(color: colors.last.withOpacity(0.30), blurRadius: 12, offset: const Offset(0, 5))],
        ),
        child: Row(children: [
          Container(width: 46, height: 46, decoration: BoxDecoration(color: Colors.white.withOpacity(0.22), borderRadius: BorderRadius.circular(14)), child: Icon(icon, color: Colors.white, size: 26)),
          const SizedBox(width: 14),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
            const SizedBox(height: 2),
            Text(subtitle, style: const TextStyle(color: Colors.white70, fontSize: 12)),
          ])),
          const Icon(Icons.chevron_right, color: Colors.white),
        ]),
      ),
    );
  }
}

/// Kartu seksi (judul + isi).
class SectionCard extends StatelessWidget {
  final String title;
  final Widget child;
  const SectionCard({super.key, required this.title, required this.child});
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
            const SizedBox(height: 6),
            child,
          ]),
        ),
      );
}

String todayLong() => DateFormat('EEEE, d MMMM yyyy', 'id').format(DateTime.now());
