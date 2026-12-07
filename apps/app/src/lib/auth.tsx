// Sesión del usuario: guarda el token (web: localStorage; celular: almacenamiento seguro) y expone entrar/salir.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { api, ApiError, setSessionToken, type User } from "@/lib/api";

export const SESSION_KEY = "micolector.session";
const KEY = SESSION_KEY;

async function readToken(): Promise<string | null> {
  try {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(KEY) ?? null;
    return await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function writeToken(token: string | null) {
  try {
    if (Platform.OS === "web") {
      if (token) globalThis.localStorage?.setItem(KEY, token);
      else globalThis.localStorage?.removeItem(KEY);
    } else if (token) await SecureStore.setItemAsync(KEY, token);
    else await SecureStore.deleteItemAsync(KEY);
  } catch {
    // sin almacenamiento: la sesión dura solo esta visita
  }
}

interface AuthState {
  user: User | null;
  ready: boolean; // ya se revisó si había sesión guardada
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Cambia la contraseña con el link de restablecer y deja la sesión abierta. */
  resetPassword: (token: string, password: string) => Promise<void>;
  /** Actualiza los datos del usuario en pantalla (p. ej. después de cambiar el nombre). */
  updateUser: (u: User) => void;
  /** Olvida la sesión en este dispositivo sin llamar a la API (p. ej. después de borrar la cuenta). */
  forget: () => Promise<void>;
}

const Ctx = createContext<AuthState>({
  user: null, ready: false, login: async () => {}, register: async () => {}, logout: async () => {}, resetPassword: async () => {},
  updateUser: () => {}, forget: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    readToken().then(async (token) => {
      if (token) {
        setSessionToken(token);
        // Solo un 401 significa sesión vencida. Si falla la red o el servidor, se reintenta y la sesión se conserva.
        for (let attempt = 0; attempt < 3 && alive; attempt++) {
          try {
            const me = await api.me();
            if (alive) setUser(me);
            break;
          } catch (e) {
            if (e instanceof ApiError && e.status === 401) {
              setSessionToken(null);
              await writeToken(null);
              break;
            }
            await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          }
        }
      }
      if (alive) setReady(true);
    });
    return () => { alive = false; };
  }, []);

  const start = useCallback(async (r: { token: string; user: User }) => {
    setSessionToken(r.token);
    await writeToken(r.token);
    setUser(r.user);
  }, []);

  const value = useMemo<AuthState>(() => ({
    user,
    ready,
    login: async (email, password) => start(await api.login(email, password)),
    register: async (email, password, name) => start(await api.register(email, password, name)),
    resetPassword: async (token, password) => start(await api.resetPassword(token, password)),
    logout: async () => {
      await api.logout().catch(() => {});
      setSessionToken(null);
      await writeToken(null);
      setUser(null);
    },
    updateUser: setUser,
    forget: async () => {
      setSessionToken(null);
      await writeToken(null);
      setUser(null);
    },
  }), [user, ready, start]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  return useContext(Ctx);
}
