// src/App.tsx
// Root application component configuring providers, Firebase auth state, route guards, and routes.

import React, { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "@/components/theme-provider";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import { RoleBasedAuth } from "./components/RoleBasedAuth";

// Role-specific dashboards
import { ExecutiveDashboard } from "./components/executive/ExecutiveDashboard";
import { RefereeDashboard } from "./components/referee/RefereeDashboard";
import { CoachDashboard } from "./components/coach/CoachDashboard";
import { TeamManagerDashboard } from "./components/team_admin/TeamManagerDashboard";

// Firebase and role selector
import { auth, db } from "./lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import PrivacyPolicy from "./pages/privacy-policy";
import DataDeletion from "./pages/Deletion";
import { RoleSelector } from "./components/RoleSelector";

// Shared React Query client instance
const queryClient = new QueryClient();

const App = () => {
  // Stores Firestore user profile (or Firebase Auth user if no /users doc exists yet)
  const [user, setUser] = useState<any>(null);
  // Normalized role string from Firestore ("executive", "referee", "team_manager", "coach", or "guest")
  const [role, setRole] = useState<string | null>(null);
  // Prevents premature route redirects before the initial auth check completes
  const [loading, setLoading] = useState(true);

  /* ------------------------------------------------
     LISTEN TO FIREBASE AUTH & LOAD FIRESTORE ROLE
     ------------------------------------------------ */
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const userRef = doc(db, "users", currentUser.uid);
          const snap = await getDoc(userRef);

          if (snap.exists()) {
            const userData = snap.data();
            const normalizedRole = userData.role
              ?.trim()
              .toLowerCase()
              .replace(/\s+/g, "_");

            setUser(userData);
            setRole(normalizedRole || null);
          } else {
            // Signed in with Firebase Auth, but no Firestore /users profile yet
            setUser(currentUser);
            setRole("guest");
          }
        } catch (err) {
          console.error("Failed to load user profile:", err);
          setUser(currentUser);
          setRole(null);
        }
      } else {
        // Signed out
        setUser(null);
        setRole(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  /* ------------------------------------------------
     INITIAL AUTH LOADING SCREEN
     ------------------------------------------------ */
  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center text-gray-700 font-medium">
        Loading RefCentral...
      </div>
    );
  }

  /* ------------------------------------------------
     ROLE & APPROVAL ROUTE GUARD
     ------------------------------------------------ */
  const ProtectedRoute = ({
    children,
    allowedRole,
  }: {
    children: React.ReactNode;
    allowedRole: string;
  }) => {
    // Send unauthenticated visitors to the role selector
    if (!user) return <Navigate to="/select-role" replace />;

    // Block users whose role does not match or whose account is not approved
    if (role !== allowedRole || user?.approved !== true) {
      return <Navigate to="/login" replace />;
    }

    return (
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="mb-4">
          <h1 className="text-2xl font-bold text-gray-900">
            Welcome {user?.name || user?.displayName || "User"}{" "}
            <span className="text-emerald-600 text-base font-semibold">
              [{role?.toUpperCase()}]
            </span>
          </h1>
          <p className="text-gray-500">
            Manage your activities and reports via your personalized dashboard.
          </p>
        </div>
        {children}
      </div>
    );
  };

  return (
    <ThemeProvider defaultTheme="light">
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Routes>
              {/* Public landing page */}
              <Route path="/" element={<Index />} />

              {/* Legacy auth route (kept for backwards compatibility) */}
              <Route path="/auth" element={<Auth />} />

              {/* Legal and data pages */}
              <Route path="/privacy-policy" element={<PrivacyPolicy />} />
              <Route path="/data-deletion" element={<DataDeletion />} />

              {/* Role selector and role-based login / registration */}
              <Route path="/select-role" element={<RoleSelector />} />
              <Route path="/register" element={<RoleBasedAuth />} />
              <Route path="/login" element={<RoleBasedAuth />} />

              {/* Protected role-based dashboards */}
              <Route
                path="/dashboard/executive"
                element={
                  <ProtectedRoute allowedRole="executive">
                    <ExecutiveDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/referee"
                element={
                  <ProtectedRoute allowedRole="referee">
                    <RefereeDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/team_manager"
                element={
                  <ProtectedRoute allowedRole="team_manager">
                    <TeamManagerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/dashboard/coach"
                element={
                  <ProtectedRoute allowedRole="coach">
                    <CoachDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Fallback 404 route */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
};

export default App;