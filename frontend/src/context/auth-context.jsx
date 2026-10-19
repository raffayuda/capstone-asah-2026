import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api, endpoints } from '@/lib/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true

    async function restoreSession() {
      try {
        const response = await api.get(endpoints.session)
        if (active) setUser(response?.user ?? null)
      } catch {
        if (active) setUser(null)
      } finally {
        if (active) setLoading(false)
      }
    }

    restoreSession()

    return () => {
      active = false
    }
  }, [])

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isOwner: user?.role === 'OWNER',
      async login(email, password) {
        const response = await api.post(endpoints.signIn, { email, password })
        const user = response?.user ?? null
        setUser(user)
        return user
      },
      async logout() {
        try {
          await api.post(endpoints.signOut)
        } finally {
          setUser(null)
          navigate('/login', { replace: true })
        }
      },
    }),
    [user, loading, navigate],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth harus dipakai di dalam AuthProvider')
  }

  return context
}