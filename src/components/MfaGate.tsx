import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { authReturnState } from '../lib/authDestination'
import { isMfaChallengeRequired } from '../lib/mfa'
import { supabase } from '../lib/supabase'
import { isTestSessionEnabled } from '../lib/testSession'
import { useAuthStore } from '../store/auth'
import Loading from '../pages/Loading'

export default function MfaGate({ children }: { children: ReactNode }) {
  const session = useAuthStore((state) => state.session)
  const profileLoading = useAuthStore((state) => state.profileLoading)
  const navigate = useNavigate()
  const location = useLocation()
  const [checkedAccessToken, setCheckedAccessToken] = useState<string | null>(
    null,
  )

  const skipCheck = !session || isTestSessionEnabled
  const checking =
    Boolean(session) && !skipCheck && checkedAccessToken !== session.access_token

  useEffect(() => {
    if (!session || isTestSessionEnabled || checkedAccessToken === session.access_token) return

    let cancelled = false

    supabase.auth.mfa
      .getAuthenticatorAssuranceLevel()
      .then(({ data, error }) => {
        if (cancelled) return

        if (
          !error &&
          data &&
          isMfaChallengeRequired(data.currentLevel, data.nextLevel)
        ) {
          navigate('/mfa', { replace: true, state: authReturnState(location) })
          return
        }

        setCheckedAccessToken(session.access_token)
      })
      .catch(() => {
        if (!cancelled) setCheckedAccessToken(session.access_token)
      })

    return () => {
      cancelled = true
    }
  }, [session, navigate, location, checkedAccessToken])

  if (skipCheck) return <>{children}</>
  if (profileLoading || checking) return <Loading />

  return <>{children}</>
}
