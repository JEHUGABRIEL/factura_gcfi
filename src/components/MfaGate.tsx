import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { isMfaChallengeRequired } from '../lib/mfa'
import { supabase } from '../lib/supabase'
import { isTestSessionEnabled } from '../lib/testSession'
import { useAuthStore } from '../store/auth'
import Loading from '../pages/Loading'

export default function MfaGate({ children }: { children: ReactNode }) {
  const session = useAuthStore((state) => state.session)
  const profileLoading = useAuthStore((state) => state.profileLoading)
  const navigate = useNavigate()
  const [checkedAccessToken, setCheckedAccessToken] = useState<string | null>(
    null,
  )

  const skipCheck = !session || isTestSessionEnabled
  const checking =
    Boolean(session) && !skipCheck && checkedAccessToken !== session.access_token

  useEffect(() => {
    if (!session || isTestSessionEnabled) return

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
          navigate('/mfa', { replace: true })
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
  }, [session, navigate])

  if (skipCheck) return <>{children}</>
  if (profileLoading || checking) return <Loading />

  return <>{children}</>
}
