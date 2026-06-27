import 'package:flutter/material.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'auth.dart';
import 'util.dart';
import 'screens/login_screen.dart';
import 'screens/home_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('id');
  await auth.load();
  runApp(const ErpApp());
}

class ErpApp extends StatelessWidget {
  const ErpApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ERP Distribusi',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: brand),
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xFFF1F5F9),
      ),
      home: ListenableBuilder(
        listenable: auth,
        builder: (_, __) => auth.isLoggedIn ? const HomeScreen() : const LoginScreen(),
      ),
    );
  }
}
