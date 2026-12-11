import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { apiClient } from './lib/api';
import type { UserDto } from './lib/types';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { BookingsPage } from './pages/BookingsPage';
import { EventsPage } from './pages/EventsPage';

const TOKEN_STORAGE_KEY = 'eventhub_token';

export function App() {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  );
  const [user, setUser] = useState<UserDto | null>(null);
  const [initializing, setInitializing] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)),
  );

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (!token) {
      setInitializing(false);
      return;
    }

    let cancelled = false;
    apiClient
      .getMe(token)
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          handleLogout();
        }
      })
      .finally(() => {
        if (!cancelled) {
          setInitializing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token, handleLogout]);

  async function handleLogin(input: { email: string; password: string }) {
    const res = await apiClient.login(input);
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
  }

  async function handleRegister(input: {
    name: string;
    email: string;
    password: string;
  }) {
    const res = await apiClient.register(input);
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
  }

  if (initializing) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-sm text-slate-600">
        Restoring EventHub session...
      </main>
    );
  }

  if (!token || !user) {
    return <AuthPage onLogin={handleLogin} onRegister={handleRegister} />;
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-50">
        <Navbar user={user} onLogout={handleLogout} />
        <Routes>
          <Route
            path="/"
            element={
              <EventsPage
                onSearch={(params) => apiClient.searchEvents(token, params)}
                onBook={(eventId, tickets, idempotencyKey) =>
                  apiClient.createBooking(token, eventId, tickets, idempotencyKey)
                }
              />
            }
          />
          <Route
            path="/bookings"
            element={
              <BookingsPage
                onLoadBookings={() => apiClient.listBookings(token)}
                onCancelBooking={(bookingId) =>
                  apiClient.cancelBooking(token, bookingId)
                }
              />
            }
          />
          <Route
            path="/admin"
            element={
              user.role === 'ADMIN' ? (
                <AdminPage
                  onLoadEvents={async () =>
                    (
                      await apiClient.searchEvents(token, {
                        includePast: 'true',
                        limit: 100,
                      })
                    ).items
                  }
                  onCreateEvent={(payload) =>
                    apiClient.createEvent(token, payload)
                  }
                  onUpdateEvent={(id, payload) =>
                    apiClient.updateEvent(token, id, payload)
                  }
                  onAddInventory={(id, seats) =>
                    apiClient.addInventory(token, id, seats)
                  }
                  onDeleteEvent={(id) => apiClient.deleteEvent(token, id)}
                />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
