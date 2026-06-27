import 'package:geolocator/geolocator.dart';

class LocationResult {
  final double lat;
  final double lng;
  final double accuracy;
  LocationResult(this.lat, this.lng, this.accuracy);
}

/// Get current device GPS position, requesting permission as needed.
/// Throws a human-readable message on failure.
Future<LocationResult> getCurrentLocation() async {
  final serviceOn = await Geolocator.isLocationServiceEnabled();
  if (!serviceOn) throw 'Layanan lokasi (GPS) tidak aktif';

  var perm = await Geolocator.checkPermission();
  if (perm == LocationPermission.denied) {
    perm = await Geolocator.requestPermission();
  }
  if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) {
    throw 'Izin lokasi ditolak';
  }

  final pos = await Geolocator.getCurrentPosition(
    desiredAccuracy: LocationAccuracy.high,
  );
  return LocationResult(pos.latitude, pos.longitude, pos.accuracy);
}
