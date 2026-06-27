import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../api.dart';
import '../util.dart';

class TrackingScreen extends StatefulWidget {
  const TrackingScreen({super.key});
  @override
  State<TrackingScreen> createState() => _TrackingScreenState();
}

class _TrackingScreenState extends State<TrackingScreen> {
  late Future<List<dynamic>> _shipments;
  Map<String, dynamic>? _selected;
  List<dynamic> _positions = [];

  @override
  void initState() {
    super.initState();
    _shipments = Api.get('/logistics/shipments').then((d) => d as List);
  }

  Future<void> _select(Map<String, dynamic> s) async {
    final detail = await Api.get('/logistics/shipments/${s['id']}');
    setState(() {
      _selected = detail as Map<String, dynamic>;
      _positions = (detail['positions'] as List?) ?? [];
    });
  }

  @override
  Widget build(BuildContext context) {
    // Build map markers + route polyline from GPS positions.
    final points = _positions
        .map((p) => LatLng((p['lat'] as num).toDouble(), (p['lng'] as num).toDouble()))
        .toList();
    final center = points.isNotEmpty ? points.last : const LatLng(-6.2, 106.85); // default Jakarta

    return Column(
      children: [
        const Padding(
          padding: EdgeInsets.all(16),
          child: Row(
            children: [
              Text('Pelacakan Pengiriman', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            ],
          ),
        ),
        // Map
        Expanded(
          flex: 3,
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 16),
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: Colors.grey.shade300)),
            child: FlutterMap(
              options: MapOptions(initialCenter: center, initialZoom: 12),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'id.distriversa.erp_mobile',
                ),
                if (points.length > 1)
                  PolylineLayer(polylines: [
                    Polyline(points: points, strokeWidth: 4, color: brand),
                  ]),
                MarkerLayer(
                  markers: [
                    for (int i = 0; i < points.length; i++)
                      Marker(
                        point: points[i],
                        width: 36,
                        height: 36,
                        child: Icon(
                          i == points.length - 1 ? Icons.local_shipping : Icons.circle,
                          color: i == points.length - 1 ? brand : Colors.orange,
                          size: i == points.length - 1 ? 32 : 14,
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ),
        // Shipment list
        Expanded(
          flex: 2,
          child: FutureBuilder<List<dynamic>>(
            future: _shipments,
            builder: (context, snap) {
              if (!snap.hasData) return const Center(child: CircularProgressIndicator());
              final list = snap.data!;
              if (list.isEmpty) return const Center(child: Text('Belum ada pengiriman', style: TextStyle(color: Colors.grey)));
              return ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final s in list)
                    Card(
                      elevation: 0,
                      color: _selected?['id'] == s['id'] ? brand.withOpacity(0.08) : null,
                      shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: BorderSide(color: Colors.grey.shade200)),
                      child: ListTile(
                        leading: const Icon(Icons.local_shipping_outlined),
                        title: Text('${s['number']} · ${s['customer']?['name'] ?? ''}',
                            style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
                        subtitle: Text('Driver: ${s['driverName'] ?? '-'}'),
                        trailing: StatusChip(s['status'] == 'DELIVERED' ? 'RECEIVED' : s['status'] == 'IN_TRANSIT' ? 'CONFIRMED' : 'DRAFT'),
                        onTap: () => _select(s as Map<String, dynamic>),
                      ),
                    ),
                ],
              );
            },
          ),
        ),
      ],
    );
  }
}
