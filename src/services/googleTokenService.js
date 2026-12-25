import { OAuth2Client } from 'google-auth-library'
import { settings } from '../config/settings.js'
import { AuthAppError } from '../utils/authErrors.js'

export const googleClient = new OAuth2Client()

// Checks the signature, audience, issuer and expiry of a Google ID token.
// Never log errors from verifyIdToken: their messages can contain the token.
export async function verifyGoogleIdToken(idToken) {
  const audience = settings.googleAuth.clientIds
  if (!audience.length) {
    console.error('[google-auth] GOOGLE_WEB_CLIENT_ID is not set')
    throw new AuthAppError('Google sign-in is not available right now.', 503, 'GOOGLE_AUTH_NOT_CONFIGURED')
  }

  let payload
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience })
    payload = ticket.getPayload()
  } catch (error) {
    if (/verification certificates/i.test(error?.message || '')) {
      console.error('[google-auth] could not fetch Google signing certificates')
      throw new AuthAppError('Unable to reach Google. Please try again later.', 503, 'NETWORK_ERROR')
    }
    throw new AuthAppError('Invalid or expired Google sign-in. Please try again.', 401, 'INVALID_GOOGLE_TOKEN')
  }

  // Accounts are linked by email, so an unverified one must never get through
  if (!payload?.sub || !payload.email || payload.email_verified !== true) {
    throw new AuthAppError('Your Google email address is not verified.', 401, 'GOOGLE_EMAIL_NOT_VERIFIED')
  }

  return payload
}
