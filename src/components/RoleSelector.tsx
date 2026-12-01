// src/components/auth/RoleSelector.tsx
// Allows users to pick their role on RefCentral and proceed to registration or login.

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { UserRole } from "../types";
import { Card } from "./ui/Card";
import { Button } from "./ui/Button";
import { motion } from "framer-motion";

export const RoleSelector: React.FC = () => {
  // Tracks the currently selected role card before navigating to auth
  const [selected, setSelected] = useState<UserRole | null>(null);
  const navigate = useNavigate();

  // Available roles and their summary descriptions for the UI cards
  const roles = [
    {
      role: "executive" as UserRole,
      title: "Executive",
      desc: "Manage fixtures, referees and overall rugby operations",
      icon: "⚖️",
    },
    {
      role: "referee" as UserRole,
      title: "Referee",
      desc: "View appointments, verify teams and manage match reports",
      icon: "🎽",
    },
    {
      role: "team_manager" as UserRole,
      title: "Team Manager",
      desc: "Manage players, team documents, teamsheets and team administration",
      icon: "👔",
    },
    {
      role: "coach" as UserRole,
      title: "Coach",
      desc: "Manage squad selection, team preparation and match information",
      icon: "📋",
    },
  ];

  // Updates the selected role state when a card is clicked
  const handleSelect = (role: UserRole) => {
    setSelected(role);
  };

  // Converts snake_case role keys (e.g. "team_manager") into readable labels ("Team Manager")
  const getRoleTitle = (role: UserRole) => {
    return role
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  // Stores the chosen role in sessionStorage and navigates to /register or /login
  const goTo = (path: "register" | "login") => {
    if (!selected) {
      alert("Please select a role first.");
      return;
    }

    sessionStorage.setItem("pendingRole", selected);
    navigate(`/${path}?role=${selected}`);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-12 text-center">
      {/* Page heading and instructions */}
      <h2 className="text-3xl font-bold mb-3 text-gray-900">
        Select Your Role
      </h2>

      <p className="text-gray-600 mb-8">
        Choose the role you will use on RefCentral.
      </p>

      {/* Role selection cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        {roles.map(({ role, title, desc, icon }) => (
          <motion.div
            key={role}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.97 }}
          >
            <Card
              onClick={() => handleSelect(role)}
              className={`
                text-center
                cursor-pointer
                border-2
                rounded-xl
                transition-all
                duration-200
                hover:shadow-md
                p-6
                h-full
                flex
                flex-col
                justify-between
                ${selected === role
                  ? "border-emerald-600 shadow-lg bg-emerald-50"
                  : "border-gray-200 hover:border-emerald-400"
                }
              `}
            >
              <div>
                <div className="text-6xl mb-4">{icon}</div>
                <h3 className="text-xl font-bold text-gray-900 mb-2">
                  {title}
                </h3>
                <p className="text-gray-600 text-sm leading-relaxed">{desc}</p>
              </div>

              {/* Visual confirmation badge on the active card */}
              {selected === role && (
                <p className="mt-5 text-sm font-semibold text-emerald-600">
                  Selected ✓
                </p>
              )}
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Registration and sign-in action buttons shown once a role is chosen */}
      {selected && (
        <motion.div
          className="flex flex-col md:flex-row justify-center gap-4"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Button
            onClick={() => goTo("register")}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 rounded-lg"
          >
            📝 Register as {getRoleTitle(selected)}
          </Button>

          <Button
            onClick={() => goTo("login")}
            className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-6 py-3 rounded-lg"
          >
            🔑 Sign in as {getRoleTitle(selected)}
          </Button>
        </motion.div>
      )}
    </div>
  );
};