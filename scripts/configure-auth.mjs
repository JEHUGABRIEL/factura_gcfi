#!/usr/bin/env node
import process from 'node:process'

const API_BASE = 'https://api.supabase.com/v1'

function readEnv(name) {
  const value = process.env[name]
  return typeof value === 'string' ? value.trim() : ''
}

function requiredEnv(name) {
  const value = readEnv(name)
  if (!value) throw new Error(`Variable manquante : ${name}`)
  return value
}

function positiveInt(name, fallback) {
  const value = readEnv(name)
  if (!value) return fallback
  const parsed = Number.parseInt(value, 10)
  if (!Number.isFinite(parsed) || parsed < 1) {
    throw new Error(`${name} doit être un entier positif.`)
  }
  return parsed
}

function normalizeUrl(value) {
  return value.replace(/\/+$/, '')
}

function mergeRedirects(currentValue, additions) {
  const current = (currentValue ?? '')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)
  const merged = [...current]

  for (const url of additions) {
    if (url && !merged.includes(url)) merged.push(url)
  }

  return merged.join(',')
}

function publicConfig(config) {
  return {
    site_url: config.site_url,
    mailer_autoconfirm: config.mailer_autoconfirm,
    mailer_allow_unverified_email_sign_ins:
      config.mailer_allow_unverified_email_sign_ins,
    mailer_otp_exp: config.mailer_otp_exp,
    mfa_totp_enroll_enabled: config.mfa_totp_enroll_enabled,
    mfa_totp_verify_enabled: config.mfa_totp_verify_enabled,
    rate_limit_token_refresh: config.rate_limit_token_refresh,
    rate_limit_email_sent: config.rate_limit_email_sent,
    smtp_host: config.smtp_host,
    smtp_port: config.smtp_port,
    smtp_user: config.smtp_user,
    smtp_admin_email: config.smtp_admin_email,
    smtp_sender_name: config.smtp_sender_name,
    uri_allow_list: config.uri_allow_list,
  }
}

async function request(path, accessToken, init = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Supabase Management API ${response.status} : ${detail}`)
  }

  return response.json()
}

async function main() {
  if (process.argv.includes('--help')) {
    console.log(
      'Usage : npm run auth:configure -- [--apply]\n' +
        'Variables : SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF,\n' +
        'AUTH_SITE_URL, AUTH_REDIRECT_URLS, AUTH_SMTP_HOST, AUTH_SMTP_PORT,\n' +
        'AUTH_SMTP_USER, AUTH_SMTP_PASS, AUTH_SMTP_ADMIN_EMAIL,\n' +
        'AUTH_SMTP_SENDER_NAME. Sans --apply, rien n’est modifié.',
    )
    return
  }

  const accessToken = requiredEnv('SUPABASE_ACCESS_TOKEN')
  const projectRef = requiredEnv('SUPABASE_PROJECT_REF')
  const apply = process.argv.includes('--apply')
  const siteUrl = normalizeUrl(readEnv('AUTH_SITE_URL'))
  const redirectUrls = readEnv('AUTH_REDIRECT_URLS')
    .split(',')
    .map((url) => url.trim())
    .filter(Boolean)

  const current = await request(
    `/projects/${projectRef}/config/auth`,
    accessToken,
  )

  const desired = {
    mailer_autoconfirm: false,
    mailer_allow_unverified_email_sign_ins: false,
    mailer_otp_exp: positiveInt('AUTH_OTP_EXP', 3600),
    mfa_totp_enroll_enabled: true,
    mfa_totp_verify_enabled: true,
    rate_limit_token_refresh: positiveInt('AUTH_RATE_LIMIT_TOKEN', 25),
    rate_limit_email_sent: positiveInt('AUTH_RATE_LIMIT_EMAIL', 3),
  }

  if (siteUrl) desired.site_url = siteUrl

  const redirects = [...redirectUrls]
  if (siteUrl) redirects.push(`${siteUrl}/reset-password`)
  redirects.push(
    'http://localhost:5173/reset-password',
    'http://localhost:4173/reset-password',
  )
  const uriAllowList = mergeRedirects(current.uri_allow_list, redirects)
  if (uriAllowList) desired.uri_allow_list = uriAllowList

  const smtpHost = readEnv('AUTH_SMTP_HOST')
  const smtpPort = readEnv('AUTH_SMTP_PORT')
  const smtpUser = readEnv('AUTH_SMTP_USER')
  const smtpPass = readEnv('AUTH_SMTP_PASS')
  const smtpAdminEmail = readEnv('AUTH_SMTP_ADMIN_EMAIL')
  const smtpSenderName = readEnv('AUTH_SMTP_SENDER_NAME')

  if (smtpHost || smtpPort || smtpUser || smtpPass || smtpAdminEmail) {
    if (!smtpHost || !smtpPort || !smtpUser || !smtpPass || !smtpAdminEmail) {
      throw new Error(
        'SMTP incomplet : renseignez host, port, user, pass et email expéditeur.',
      )
    }

    desired.smtp_host = smtpHost
    desired.smtp_port = smtpPort
    desired.smtp_user = smtpUser
    desired.smtp_pass = smtpPass
    desired.smtp_admin_email = smtpAdminEmail
    if (smtpSenderName) desired.smtp_sender_name = smtpSenderName
  }

  console.log('Configuration actuelle :')
  console.log(JSON.stringify(publicConfig(current), null, 2))
  console.log('\nConfiguration demandée :')
  console.log(
    JSON.stringify(
      {
        ...desired,
        smtp_pass: desired.smtp_pass ? '***' : undefined,
      },
      null,
      2,
    ),
  )

  if (!apply) {
    console.log('\nDry-run : relancez avec --apply pour modifier le projet.')
    return
  }

  const updated = await request(
    `/projects/${projectRef}/config/auth`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(desired),
    },
  )

  console.log('\nConfiguration appliquée :')
  console.log(JSON.stringify(publicConfig(updated), null, 2))
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
