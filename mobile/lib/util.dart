import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

final _idr = NumberFormat.decimalPattern('id');

String rupiah(dynamic n) {
  final v = (n is num) ? n : num.tryParse(n.toString()) ?? 0;
  return 'Rp ${_idr.format(v.round())}';
}

String fmtDate(dynamic iso) {
  if (iso == null) return '-';
  final d = DateTime.tryParse(iso.toString());
  return d == null ? '-' : DateFormat('d MMM yyyy', 'id').format(d);
}

const brand = Color(0xFF0E7490); // teal-navy DBM (lebih segar)
const brandNavy = Color(0xFF13284B);
const brandTeal = Color(0xFF1AA6A0);

Color statusColor(String s) {
  switch (s) {
    case 'INVOICED':
    case 'RECEIVED':
    case 'DELIVERED':
    case 'PAID':
      return Colors.green;
    case 'CONFIRMED':
    case 'IN_TRANSIT':
      return brand;
    case 'CANCELLED':
    case 'UNPAID':
      return Colors.red;
    case 'PARTIAL':
      return Colors.orange;
    default:
      return Colors.grey;
  }
}

class StatusChip extends StatelessWidget {
  final String value;
  const StatusChip(this.value, {super.key});
  @override
  Widget build(BuildContext context) {
    final c = statusColor(value);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: c.withOpacity(0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(value,
          style: TextStyle(color: c, fontSize: 11, fontWeight: FontWeight.w600)),
    );
  }
}
