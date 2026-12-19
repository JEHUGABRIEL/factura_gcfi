import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

type MfaAssurance = { isAal2: boolean; loading: boolean }

export function useMfaAssurance(accessToken: string | undefined): MfaAssurance {
  const [result, setResult] = useState<{ accessToken: string; isAal2: boolean } | null>(null)

  useEffect(() => {
    let active = true
    if (!accessToken) return () => { active = false }
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (active) setResult({ accessToken, isAal2: !error && data?.currentLevel === 'aal2' })
    }).catch(() => {
      if (active) setResult({ accessToken, isAal2: false })
    })
    return () => { active = false }
  }, [accessToken])

  const isCurrentSession = Boolean(accessToken && result?.accessToken === accessToken)
  return {
    isAal2: isCurrentSession && result?.isAal2 === true,
    loading: Boolean(accessToken) && !isCurrentSession,
  }
}
