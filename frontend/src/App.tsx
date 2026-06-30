import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./store/auth";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import PriceList from "./pages/PriceList";
import Promos from "./pages/Promos";
import Customers from "./pages/Customers";
import Vendors from "./pages/Vendors";
import Principals from "./pages/Principals";
import Warehouses from "./pages/Warehouses";
import Inventory from "./pages/Inventory";
import Sales from "./pages/Sales";
import Quotations from "./pages/Quotations";
import Reorder from "./pages/Reorder";
import Purchasing from "./pages/Purchasing";
import Returns from "./pages/Returns";
import PurchaseReturns from "./pages/PurchaseReturns";
import Accounts from "./pages/finance/Accounts";
import Journals from "./pages/finance/Journals";
import Receivables from "./pages/finance/Receivables";
import Tax from "./pages/Tax";
import Risk from "./pages/Risk";
import Logistics from "./pages/Logistics";
import Assets from "./pages/Assets";
import CRM from "./pages/CRM";
import SFA from "./pages/SFA";
import JourneyPlan from "./pages/JourneyPlan";
import WeeklySchedule from "./pages/WeeklySchedule";
import SfaKpi from "./pages/SfaKpi";
import Legal from "./pages/Legal";
import Portal from "./pages/Portal";
import Transfers from "./pages/Transfers";
import UomSetup from "./pages/UomSetup";
import Uoms from "./pages/Uoms";
import Categories from "./pages/Categories";
import Periods from "./pages/finance/Periods";
import Statements from "./pages/finance/Statements";
import Corrections from "./pages/finance/Corrections";
import BI from "./pages/BI";
import WMS from "./pages/WMS";
import Audit from "./pages/Audit";
import Users from "./pages/Users";
import SettingsPage from "./pages/Settings";
import PrintDoc from "./pages/PrintDoc";
import CashRecon from "./pages/CashRecon";
import OutletTargets from "./pages/OutletTargets";
import PrincipalClaims from "./pages/PrincipalClaims";

function Protected({ children }: { children: React.ReactNode }) {
  const token = useAuth((s) => s.accessToken);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/portal" element={<Portal />} />
      <Route path="/cetak/:type/:id" element={<Protected><PrintDoc /></Protected>} />
      <Route
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route path="/products" element={<Products />} />
        <Route path="/price-list" element={<PriceList />} />
        <Route path="/promos" element={<Promos />} />
        <Route path="/customers" element={<Customers />} />
        <Route path="/vendors" element={<Vendors />} />
        <Route path="/principals" element={<Principals />} />
        <Route path="/warehouses" element={<Warehouses />} />
        <Route path="/uom-setup" element={<UomSetup />} />
        <Route path="/uoms" element={<Uoms />} />
        <Route path="/categories" element={<Categories />} />
        <Route path="/inventory" element={<Inventory />} />
        <Route path="/wms" element={<WMS />} />
        <Route path="/transfers" element={<Transfers />} />
        <Route path="/sales" element={<Sales />} />
        <Route path="/quotations" element={<Quotations />} />
        <Route path="/reorder" element={<Reorder />} />
        <Route path="/purchasing" element={<Purchasing />} />
        <Route path="/returns" element={<Returns />} />
        <Route path="/purchase-returns" element={<PurchaseReturns />} />
        <Route path="/logistics" element={<Logistics />} />
        <Route path="/crm" element={<CRM />} />
        <Route path="/sfa" element={<SFA />} />
        <Route path="/journey" element={<JourneyPlan />} />
        <Route path="/journey-weekly" element={<WeeklySchedule />} />
        <Route path="/sfa-kpi" element={<SfaKpi />} />
        <Route path="/cash-recon" element={<CashRecon />} />
        <Route path="/outlet-targets" element={<OutletTargets />} />
        <Route path="/principal-claims" element={<PrincipalClaims />} />
        <Route path="/legal" element={<Legal />} />
        <Route path="/finance/accounts" element={<Accounts />} />
        <Route path="/finance/journals" element={<Journals />} />
        <Route path="/finance/receivables" element={<Receivables />} />
        <Route path="/finance/periods" element={<Periods />} />
        <Route path="/finance/statements" element={<Statements />} />
        <Route path="/finance/corrections" element={<Corrections />} />
        <Route path="/bi" element={<BI />} />
        <Route path="/assets" element={<Assets />} />
        <Route path="/tax" element={<Tax />} />
        <Route path="/risk" element={<Risk />} />
        <Route path="/audit" element={<Audit />} />
        <Route path="/users" element={<Users />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
