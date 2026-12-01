// src/components/AppLayout.tsx
// Main layout wrapper handling auth state, push notifications, header/footer, and routes.

import React, { useEffect, useState } from "react";
import { useNavigate, Routes, Route } from "react-router-dom";
import { Hero } from "./Hero";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { Features } from "./Features";
import { Stats } from "./Stats";
import { Testimonials } from "./Testimonials";
import { AboutSection } from "./AboutSection";
import { RoleBasedAuth } from "./RoleBasedAuth";
import { RoleSelector } from "./RoleSelector";
import { ExecutiveDashboard } from "./executive/ExecutiveDashboard";
import { RefereeDashboard } from "./referee/RefereeDashboard";
import { CoachDashboard } from "./coach/CoachDashboard";
import { TeamManagerDashboard } from "./team_admin/TeamManagerDashboard";
import { onAuthStateChanged, signOut, getRedirectResult } from "firebase/auth";
import { auth, db, requestPushPermissionAndSaveToken } from "../lib/firebase";
import { doc, getDoc } from "firebase/firestore";

const AppLayout: React.FC = () => {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isApproved, setIsApproved] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const navigate = useNavigate();

  /* ------------------------------------------------
     AUTH STATE + PUSH NOTIFICATION SETUP
     ------------------------------------------------ */
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          // Fetch user profile from Firestore /users/{uid}
          const userRef = doc(db, "users", user.uid);
          const snap = await getDoc(userRef);

          if (snap.exists()) {
            const data = snap.data();
            const normalizedRole = data.role
              ?.trim()
              .toLowerCase()
              .replace(/\s+/g, "_");

            setUserRole(normalizedRole || null);
            setIsApproved(Boolean(data.approved));

            // Request push notifications after sign-in
            await requestPushPermissionAndSaveToken(user.uid);
          }
        } catch (err) {
          console.error("Auth check failed:", err);
        }
      } else {
        setUserRole(null);
        setIsApproved(false);
      }

      setCheckingAuth(false);
    });

    return () => unsub();
  }, []);

  /* ------------------------------------------------
     HANDLE OAUTH REDIRECT RESULT (IF USED)
     ------------------------------------------------ */
  useEffect(() => {
    getRedirectResult(auth)
      .then((result) => {
        if (result) {
          console.log("Redirect signed-in user:", result.user.uid);
        }
      })
      .catch((error) => {
        console.error("Redirect Error:", error.code);
      });
  }, []);

  /* ------------------------------------------------
     SIGN OUT & RESET STATE
     ------------------------------------------------ */
  const handleLogout = async () => {
    await signOut(auth);
    setUserRole(null);
    setIsApproved(false);
    sessionStorage.removeItem("pendingRole");
    navigate("/");
  };

  // Show loading indicator while checking initial Firebase session
  if (checkingAuth) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-600">
        Checking authentication...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Top navigation header with current role and sign-out action */}
      <Header
        role={(isApproved ? userRole : null) as any}
        onLogout={handleLogout}
      />

      <main className="flex-1 w-full">
        <Routes>
          {/* Public landing page: "Access Dashboard" opens RoleSelector */}
          <Route
            path="/"
            element={
              <>
                <Hero onGetStarted={() => navigate("/select-role")} />
                <Stats />
                <AboutSection />
                <Features />
                <Testimonials />
              </>
            }
          />

          {/* Role selection & role-based login/registration routes */}
          <Route path="/select-role" element={<RoleSelector />} />
          <Route path="/register" element={<RoleBasedAuth />} />
          <Route path="/login" element={<RoleBasedAuth />} />
          <Route path="/auth" element={<RoleBasedAuth />} />

          {/* Role-specific dashboards */}
          <Route path="/dashboard/executive" element={<ExecutiveDashboard />} />
          <Route path="/dashboard/referee" element={<RefereeDashboard />} />
          <Route
            path="/dashboard/team_manager"
            element={<TeamManagerDashboard />}
          />
          <Route path="/dashboard/coach" element={<CoachDashboard />} />
        </Routes>
      </main>

      <Footer />
    </div>
  );
};

export default AppLayout;