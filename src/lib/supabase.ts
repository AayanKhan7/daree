interface UserRecord {
  id: string;
  email: string;
  password?: string;
  role?: string;
  username?: string;
  plan?: string;
  created_at?: string;
}

const safeLocalStorage = {
  getItem: (key: string): string | null => {
    if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
      return localStorage.getItem(key);
    }
    return null;
  },
  setItem: (key: string, value: string): void => {
    if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
    }
  },
  removeItem: (key: string): void => {
    if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
      localStorage.removeItem(key);
    }
  }
};

const getUsers = (): UserRecord[] => {
  try {
    const raw = safeLocalStorage.getItem("dare_mock_users");
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error("Failed to parse mock users:", e);
  }

  // Seed default admin if empty
  const defaultAdmin: UserRecord = {
    id: "admin-id-123",
    email: "admin@local.test",
    password: "password123",
    role: "admin",
    username: "admin",
    plan: "pro",
    created_at: new Date().toISOString()
  };
  const list = [defaultAdmin];
  safeLocalStorage.setItem("dare_mock_users", JSON.stringify(list));
  return list;
};

const saveUsers = (list: UserRecord[]) => {
  safeLocalStorage.setItem("dare_mock_users", JSON.stringify(list));
};

const getSession = () => {
  try {
    const raw = safeLocalStorage.getItem("dare_mock_session");
    if (raw) return JSON.parse(raw);
  } catch (e) {
    console.error("Failed to parse mock session:", e);
  }
  return null;
};

const saveSession = (session: any) => {
  if (session) {
    safeLocalStorage.setItem("dare_mock_session", JSON.stringify(session));
  } else {
    safeLocalStorage.removeItem("dare_mock_session");
  }
};

const listeners = new Set<(event: string, session: any) => void>();

const notifyListeners = (event: string, session: any) => {
  listeners.forEach((cb) => {
    try {
      cb(event, session);
    } catch (e) {
      console.error("Auth listener callback error:", e);
    }
  });
};

const genId = () => Math.random().toString(36).slice(2, 10);

const supabase = {
  auth: {
    signUp: async (params: any) => {
      const email = params?.email;
      const password = params?.password;
      const meta = params?.options?.data || {};
      const role = meta.role || "user";
      const username = meta.username || (email ? email.split("@")[0] : "user");
      const plan = meta.plan || "free";

      const list = getUsers();
      if (list.some((u) => u.email === email)) {
        return { data: { user: null }, error: { message: "User already exists" } };
      }

      const id = genId();
      const newUser: UserRecord = {
        id,
        email,
        password,
        role,
        username,
        plan,
        created_at: new Date().toISOString(),
      };
      list.push(newUser);
      saveUsers(list);

      const user = {
        id,
        email,
        user_metadata: { role, username, plan },
      };
      const session = { user };
      saveSession(session);
      notifyListeners("SIGNED_IN", session);

      return { data: { user }, error: null };
    },

    signInWithPassword: async ({ email, password }: { email: string; password?: string }) => {
      const list = getUsers();
      const found = list.find((u) => u.email === email && u.password === password);
      if (!found) {
        return { data: null, error: { message: "Invalid credentials" } };
      }

      const session = {
        user: {
          id: found.id,
          email: found.email,
          user_metadata: {
            role: found.role,
            username: found.username,
            plan: found.plan,
          },
        },
      };
      saveSession(session);
      notifyListeners("SIGNED_IN", session);

      return { data: { session }, error: null };
    },

    signOut: async () => {
      saveSession(null);
      notifyListeners("SIGNED_OUT", null);
      return { error: null };
    },

    getSession: async () => {
      const session = getSession();
      return { data: { session }, error: null };
    },

    onAuthStateChange: (cb: any) => {
      listeners.add(cb);
      // Trigger callback with current session initially to align with Supabase behavior
      const session = getSession();
      cb("INITIAL_SESSION", session);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              listeners.delete(cb);
            },
          },
        },
      };
    },
  },

  from: (table: string) => ({
    insert: async (obj: any) => {
      if (table === "users") {
        const list = getUsers();
        const existingIdx = list.findIndex((u) => u.id === obj.id || u.email === obj.email);
        const userObj: UserRecord = {
          id: obj.id || genId(),
          email: obj.email,
          role: obj.role || "user",
          username: obj.username || (obj.email ? obj.email.split("@")[0] : "user"),
          plan: obj.plan || "free",
          created_at: obj.created_at || new Date().toISOString(),
        };
        if (existingIdx >= 0) {
          list[existingIdx] = { ...list[existingIdx], ...userObj };
        } else {
          list.push(userObj);
        }
        saveUsers(list);
      }
      return { error: null };
    },
    select: async () => {
      const list = getUsers();
      return { data: list, error: null };
    },
  }),
};

// Expose runtime helpers for browser console debug
try {
  if (typeof window !== "undefined") {
    (window as any).__seedAdmin = (email: string, password: string) => {
      const list = getUsers();
      const existing = list.find((u) => u.email === email);
      if (existing) {
        existing.password = password;
        existing.role = "admin";
        saveUsers(list);
        console.log("Updated admin", email);
        return existing;
      }
      const id = genId();
      const newAdmin: UserRecord = {
        id,
        email,
        password,
        role: "admin",
        username: email.split("@")[0]
      };
      list.push(newAdmin);
      saveUsers(list);
      console.log("Seeded admin", email);
      return newAdmin;
    };
    (window as any).__getMockUsers = () => getUsers();
    (window as any).__getSession = () => getSession();
  }
} catch (e) {
  // ignore
}

export { supabase };
