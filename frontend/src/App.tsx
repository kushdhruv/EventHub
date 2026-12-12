import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { apiClient } from './lib/api';
import { clearQueryCache } from './lib/query-cache';
import type { UserDto } from './lib/types';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { BookingsPage } from './pages/BookingsPage';
import { EventsPage } from './pages/EventsPage';
import { NotificationsPage } from './pages/NotificationsPage';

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
    clearQueryCache();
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

  function completeAuth(res: { user: UserDto; token: string }) {
    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setToken(res.token);
    setUser(res.user);
  }

  async function handleLogin(input: { email: string; password: string }) {
    completeAuth(await apiClient.login(input));
  }

  async function handleRegister(input: {
    name: string;
    email: string;
    password: string;
  }) {
    completeAuth(await apiClient.register(input));
  }

  async function handleExternalLogin(provider: 'GOOGLE' | 'GITHUB') {
    const profile =
      provider === 'GOOGLE'
        ? {
            providerSubject: 'google-demo-1001',
            email: 'explorer.google@eventhub.local',
            name: 'Rohan Kapoor',
          }
        : {
            providerSubject: 'github-demo-2001',
            email: 'builder.github@eventhub.local',
            name: 'Meera Iyer',
          };
    completeAuth(await apiClient.externalDemoLogin(provider, profile));
  }

  if (initializing) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-6 text-sm text-stone-600">
        Restoring EventHub session...
      </main>
    );
  }

  if (!token || !user) {
    return (
      <AuthPage
        onLogin={handleLogin}
        onRegister={handleRegister}
        onExternalLogin={handleExternalLogin}
      />
    );
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#FAF9F6] text-stone-950">
        <Navbar user={user} onLogout={handleLogout} />
        <Routes>
          <Route
            path="/"
            element={
              <EventsPage
                preferredCurrency={user.preferredCurrency ?? 'INR'}
                onChangeCurrency={async (nextCurrency) => {
                  const updated = await apiClient.updatePreferredCurrency(
                    token,
                    nextCurrency,
                  );
                  setUser(updated);
                }}
                onSearch={(params) => apiClient.searchEvents(token, params)}
                onLoadRecommendations={(currency) =>
                  apiClient.getRecommendations(token, currency)
                }
                onTrackView={(eventId, category) =>
                  apiClient
                    .trackAnalytics(token, {
                      eventType: 'EVENT_VIEW',
                      eventId,
                      category,
                    })
                    .catch(() => undefined)
                }
                onLoadOptions={(eventId) =>
                  apiClient.getEventOptions(token, eventId)
                }
                onBook={(eventId, tickets, idempotencyKey, options) =>
                  apiClient.createBooking(
                    token,
                    eventId,
                    tickets,
                    idempotencyKey,
                    options,
                  )
                }
                onReserve={(eventId, tickets, idempotencyKey, options) =>
                  apiClient.reserveBooking(
                    token,
                    eventId,
                    tickets,
                    idempotencyKey,
                    options,
                  )
                }
                onJoinWaitlist={(eventId, tickets, categoryId) =>
                  apiClient.joinWaitlist(token, eventId, tickets, categoryId)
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
                onLoadTickets={(bookingId) =>
                  apiClient.listTickets(token, bookingId)
                }
                onInitiatePayment={(bookingId, idempotencyKey) =>
                  apiClient.initiatePayment(token, bookingId, idempotencyKey)
                }
                onRequestRefund={(bookingId, payload, idempotencyKey) =>
                  apiClient.requestRefund(token, bookingId, payload, idempotencyKey)
                }
                onLoadWaitlist={() => apiClient.listWaitlist(token)}
                onLeaveWaitlist={(entryId) =>
                  apiClient.leaveWaitlist(token, entryId)
                }
              />
            }
          />
          <Route
            path="/notifications"
            element={
              <NotificationsPage
                onLoadNotifications={() => apiClient.listNotifications(token)}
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
                  onCreateCategory={(eventId, payload) =>
                    apiClient.createCategory(token, eventId, payload)
                  }
                  onGenerateSeats={(eventId, payload) =>
                    apiClient.generateSeats(token, eventId, payload)
                  }
                  onLoadAnalyticsSummary={() =>
                    apiClient.getAnalyticsSummary(token)
                  }
                  onVerifyTicket={(qrPayloadToken) =>
                    apiClient.verifyTicket(token, qrPayloadToken)
                  }
                  onReconcilePayments={() => apiClient.reconcilePayments(token)}
                  onRunBackgroundJobs={() => apiClient.runBackgroundJobs(token)}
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
