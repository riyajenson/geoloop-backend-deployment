import dns from 'dns'
import nodemailer from 'nodemailer'
import { settings } from '../config/settings.js'

// Render can't route IPv6 to Gmail SMTP — force IPv4
dns.setDefaultResultOrder('ipv4first')

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'

let smtpTransporter

function getSmtpTransporter() {
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      },
      connectionTimeout: settings.email.timeoutMs,
    })
  }
  return smtpTransporter
}

function getSender() {
  return process.env.EMAIL_FROM || process.env.EMAIL_USER
}

async function sendViaSmtp({ to, subject, html, text, fromName }) {
  await getSmtpTransporter().sendMail({
    from: `"${fromName}" <${getSender()}>`,
    to,
    subject,
    html,
    text,
  })
}

async function sendViaBrevo({ to, subject, html, text, fromName }) {
  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: {
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: fromName, email: getSender() },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(settings.email.timeoutMs),
  })

  if (!response.ok) {
    let brevoMessage = ''
    try {
      brevoMessage = (await response.json())?.message || ''
    } catch {
      // non-JSON error body
    }
    const error = new Error(`Brevo responded ${response.status}: ${brevoMessage}`)
    error.statusCode = response.status
    throw error
  }
}

export async function sendEmail({ to, subject, html, text, fromName = 'GeoLoop' }) {
  const transport = (process.env.EMAIL_TRANSPORT || 'smtp').toLowerCase()

  try {
    if (transport === 'brevo') {
      await sendViaBrevo({ to, subject, html, text, fromName })
    } else {
      await sendViaSmtp({ to, subject, html, text, fromName })
    }
  } catch (error) {
    // Only the status/message — never the payload, OTP or credentials
    console.error(`EMAIL ERROR (${transport}):`, error.message)

    const clientError = new Error('Failed to send email. Please try again later.')
    clientError.statusCode = 502
    clientError.code = 'EMAIL_SEND_FAILED'
    throw clientError
  }
}

export const sendOtpEmail = (email, otp) =>
  sendEmail({
    to: email,
    subject: 'GeoLoop OTP',
    text: `Your GeoLoop OTP is ${otp}. It expires in ${settings.otp.expiryMinutes} minutes.`,
    html: `
      <div>
        <h2>GeoLoop Verification</h2>
        <p>Your OTP is:</p>
        <h1>${otp}</h1>
        <p>OTP expires in ${settings.otp.expiryMinutes} minutes</p>
      </div>
    `,
  })
