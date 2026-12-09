import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageProvider } from "@/i18n/LanguageContext";
import Index from "./pages/Index.tsx";
import ScrollToTop from "./components/ScrollToTop";
import { TenantProvider } from "@/admin/TenantContext";
import AdminGuard from "@/components/admin/AdminGuard";
import AdminAccessGate from "@/components/admin/AdminAccessGate";

// Code-split sub-pages and the chatbot to reduce the initial JS bundle.
// These are not needed on the landing page ("/") for first paint.
const Impressum = lazy(() => import("./pages/Impressum.tsx"));
const Datenschutz = lazy(() => import("./pages/Datenschutz.tsx"));
const AGB = lazy(() => import("./pages/AGB.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const Unsubscribe = lazy(() => import("./pages/Unsubscribe.tsx"));
const Empfehlen = lazy(() => import("./pages/Empfehlen.tsx"));
const WohnmobilBrandenburg = lazy(() => import("./pages/WohnmobilBrandenburg.tsx"));
const Reisetipps = lazy(() => import("./pages/Reisetipps.tsx"));
const Reisetipp = lazy(() => import("./pages/Reisetipp.tsx"));
const QrRedirect = lazy(() => import("./pages/QrRedirect.tsx"));
const AdminLogin = lazy(() => import("./pages/AdminLogin.tsx"));
const AdminChatbotStats = lazy(() => import("./pages/AdminChatbotStats.tsx"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard.tsx"));
const AdminRentals = lazy(() => import("./pages/admin/AdminRentals.tsx"));
const AdminRentalWizard = lazy(() => import("./pages/admin/AdminRentalWizard.tsx"));
const AdminCalendar = lazy(() => import("./pages/admin/AdminCalendar.tsx"));
const AdminCustomers = lazy(() => import("./pages/admin/AdminCustomers.tsx"));
const AdminVehicles = lazy(() => import("./pages/admin/AdminVehicles.tsx"));
const AdminInventory = lazy(() => import("./pages/admin/AdminInventory.tsx"));
const AdminRentalDetail = lazy(() => import("./pages/admin/AdminRentalDetail.tsx"));
const AdminRentalEdit = lazy(() => import("./pages/admin/AdminRentalEdit.tsx"));
const AdminInspection = lazy(() => import("./pages/admin/AdminInspection.tsx"));
const AdminTenantSettings = lazy(() => import("./pages/admin/AdminTenantSettings.tsx"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers.tsx"));
const FloatingChatbot = lazy(() => import("./components/FloatingChatbot"));

/** Der öffentliche Chatbot darf im Vermieter-Backend nicht erscheinen. */
const PublicChatbot = () => {
  const { pathname } = useLocation();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return null;
  return <FloatingChatbot />;
};

const queryClient = new QueryClient();


const App = () => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ScrollToTop />
          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/impressum" element={<Impressum />} />
              <Route path="/datenschutz" element={<Datenschutz />} />
              <Route path="/agb" element={<AGB />} />
              <Route path="/unsubscribe" element={<Unsubscribe />} />
              <Route path="/empfehlen" element={<Empfehlen />} />
              <Route path="/refer" element={<Empfehlen />} />
              <Route path="/wohnmobil-brandenburg" element={<WohnmobilBrandenburg />} />
              <Route path="/reisetipps" element={<Reisetipps />} />
              <Route path="/reisetipps/:slug" element={<Reisetipp />} />
              <Route path="/qr/:source" element={<QrRedirect />} />
              <Route path="/admin/login" element={<AdminAccessGate><AdminLogin /></AdminAccessGate>} />
              <Route path="/admin/chatbot-stats" element={<AdminAccessGate><AdminChatbotStats /></AdminAccessGate>} />
              <Route
                path="/admin/*"
                element={
                  <AdminAccessGate>
                  <TenantProvider>
                    <AdminGuard>
                      <Routes>
                        <Route path="/" element={<AdminDashboard />} />
                        <Route path="mietvertraege" element={<AdminRentals />} />
                        <Route path="mietvertrag/neu" element={<AdminRentalWizard />} />
                        <Route path="mietvertrag/:id" element={<AdminRentalDetail />} />
                        <Route path="mietvertrag/:id/bearbeiten" element={<AdminRentalEdit />} />
                        <Route
                          path="mietvertrag/:id/uebergabe"
                          element={<AdminInspection mode="handover" />}
                        />
                        <Route
                          path="mietvertrag/:id/rueckgabe"
                          element={<AdminInspection mode="return" />}
                        />
                        <Route path="kalender" element={<AdminCalendar />} />
                        <Route path="kunden" element={<AdminCustomers />} />
                        <Route path="fahrzeuge" element={<AdminVehicles />} />
                        <Route path="inventar" element={<AdminInventory />} />
<Route path="mandant" element={<AdminTenantSettings />} />
                        <Route path="benutzer" element={<AdminUsers />} />
                        <Route path="*" element={<NotFound />} />
                      </Routes>
                    </AdminGuard>
                  </TenantProvider>
                  </AdminAccessGate>
                }
              />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
            <PublicChatbot />
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

export default App;
