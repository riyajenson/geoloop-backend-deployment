import * as authService from '../services/authService.js'
import * as coinService from '../services/coinService.js'

function handleError(res, error) {
  const statusCode = error.statusCode || 500
  const message = error.message || 'Authentication failed. Please try again.'
  const code = error.code || 'AUTH_FAILED'

  return res.status(statusCode).json({
    success: false,
    message,
    code,
  })
}

// The coin bonus is extra; a failure here must not fail the login
async function addLoginCoins(result) {
  try {
    result.coinReward = await coinService.addCoinsOnLogin(result.user.id)
  } catch (coinError) {
    console.error('Failed to award coins on login:', coinError.message)
  }
}

export async function signup(req, res) {
  return res.status(400).json({
    success: false,
    message: 'Signup requires OTP verification. Use /auth/signup-init and /auth/signup-complete.',
    code: 'OTP_SIGNUP_REQUIRED',
  })
}

export async function login(req, res) {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: email and password',
        code: 'VALIDATION_ERROR',
      })
    }

    const result = await authService.login({ email, password })
    await addLoginCoins(result)

    return res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    return handleError(res, error)
  }
}

export async function google(req, res) {
  try {
    const { id_token: idToken } = req.body || {}

    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Missing required field: id_token',
        code: 'VALIDATION_ERROR',
      })
    }

    // Render sits behind Cloudflare, which sets this header itself
    const ip = req.get('cf-connecting-ip') || req.ip
    const result = await authService.loginWithGoogle({ idToken, ip })
    await addLoginCoins(result)

    return res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    return handleError(res, error)
  }
}

export async function logout(req, res) {
  try {
    const result = await authService.logout()

    return res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    return handleError(res, error)
  }
}
export async function refresh(req, res) {
  try {
    const { refresh_token } = req.body || {}

    if (!refresh_token) {
      return res.status(400).json({
        success: false,
        message: 'Missing refresh token',
        code: 'VALIDATION_ERROR',
      })
    }

    const result = await authService.refreshSession(refresh_token)

    return res.status(200).json({
      success: true,
      ...result,
    })
  } catch (error) {
    return handleError(res, error)
  }
}

export async function passwordResetRequest(req, res) {
  try {
    const { email } = req.body || {}

    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Missing required field: email',
        code: 'VALIDATION_ERROR',
      })
    }

    await authService.requestPasswordReset(email)

    return res.status(200).json({
      success: true,
      message: 'Password reset code dispatched to email',
    })
  } catch (error) {
    return handleError(res, error)
  }
}

export async function passwordResetComplete(req, res) {
  try {
    const { email, otpCode, newPassword } = req.body || {}

    if (!email || !otpCode || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields: email, otpCode, and newPassword',
        code: 'VALIDATION_ERROR',
      })
    }

    await authService.completePasswordReset(email, otpCode, newPassword)

    return res.status(200).json({
      success: true,
      message: 'Password updated successfully',
    })
  } catch (error) {
    return handleError(res, error)
  }
}