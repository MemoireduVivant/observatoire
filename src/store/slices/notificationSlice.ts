// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StateCreator } from 'zustand'

export interface Notification {
  id: string
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
  duration: number
  /**
   * Un seul bouton d'action, facultatif (story `backlog-visites-4-etat-visiteur`, D4-3 : « Revenir à
   * ma vue de départ » après l'abandon d'une visite). Le clic exécute `surClic`, puis ferme le toast.
   */
  action?: { libelle: string; surClic: () => void }
}

export interface NotificationSlice {
  notifications: Notification[]
  notify: (n: Omit<Notification, 'id' | 'duration'> & { duration?: number }) => void
  dismissNotification: (id: string) => void
}

// crypto.randomUUID() n'est disponible qu'en secure context (HTTPS/localhost).
// Fallback explicite pour les déploiements HTTP (IP interne, preview) où crypto.randomUUID est undefined.
function generateNotificationId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export const createNotificationSlice: StateCreator<NotificationSlice, [], [], NotificationSlice> = (set) => {
  // Timers hors du state Zustand pour éviter les fuites mémoire
  const timers = new Map<string, ReturnType<typeof setTimeout>>()

  return {
    notifications: [],

    notify: (n) => {
      const id = generateNotificationId()
      const notification: Notification = { ...n, id, duration: n.duration ?? 5000 }
      set((state) => ({ notifications: [...state.notifications, notification] }))
      const t = setTimeout(() => {
        timers.delete(id)
        set((state) => ({ notifications: state.notifications.filter((x) => x.id !== id) }))
      }, notification.duration)
      timers.set(id, t)
    },

    dismissNotification: (id) => {
      const t = timers.get(id)
      if (t !== undefined) { clearTimeout(t); timers.delete(id) }
      set((state) => ({ notifications: state.notifications.filter((x) => x.id !== id) }))
    },
  }
}
