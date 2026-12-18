"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

export type UserRole = "owner" | "kasir" | null;

interface AuthRoleState {
  /** Firebase Auth user object (null = not logged in) */
  user: User | null;
  /** Role from Firestore `users/{uid}.role` */
  role: UserRole;
  /** True while auth state or role is still loading */
  loading: boolean;
}

/**
 * Hook that listens to Firebase Auth state and reads the user's role
 * from the Firestore `users` collection (document ID = uid).
 *
 * Firestore document shape:
 * ```
 * users/{uid} → { name: string, email: string, role: "owner" | "kasir" }
 * ```
 */
export function useAuthRole(): AuthRoleState {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setLoading(true);
      setUser(firebaseUser);
      setRole(null);

      if (firebaseUser) {
        try {
          const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
          if (userDoc.exists()) {
            const data = userDoc.data();
            const normalizedRole =
              typeof data.role === "string"
                ? data.role.trim().toLowerCase()
                : "";
            setRole(
              normalizedRole === "owner" || normalizedRole === "kasir"
                ? normalizedRole
                : null
            );
          } else {
            // Document doesn't exist yet — no role assigned
            setRole(null);
          }
        } catch (error) {
          console.error("Error fetching user role:", error);
          setRole(null);
        }
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return { user, role, loading };
}
