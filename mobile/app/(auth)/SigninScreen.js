import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { evaluatePassword, validatePasswordStrong } from '../../lib/passwordPolicy';
import * as api from '../../api';

export default function SigninScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { login, isLoading } = useAuth();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // ─── Forgot Password State ──────────────────────────────────────
  const [resetVisible, setResetVisible] = useState(false);
  const [resetStep, setResetStep] = useState(1); // 1=email, 2=otp, 3=new password
  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetShowPassword, setResetShowPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetLoading, setResetLoading] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);
  const otpInputRef = useRef(null);

  useEffect(() => {
    if (resetVisible && resetStep === 2) {
      const focusTimer = setTimeout(() => {
        otpInputRef.current?.focus();
      }, 300);
      return () => clearTimeout(focusTimer);
    }
    return undefined;
  }, [resetVisible, resetStep]);

  // ─── Login Handler ──────────────────────────────────────────────
  async function handleLogin() {
    if (!email || !password) {
      toast.error('Email and password are required');
      return;
    }
    const result = await login(email, password);
    if (result.success) {
      const username = result.user?.user_metadata?.username || 'Explorer';
      toast.success(`Welcome back, ${username}!`);
      router.replace('/(tabs)/DashboardScreen');
    } else {
      const msg = result.error || 'Login failed';
      if (msg.startsWith('Network error')) {
        toast.warning("Can't reach the server — is it running?");
      } else if (msg.startsWith('Account temporarily locked')) {
        toast.warning(msg);
      } else {
        toast.error(msg);
      }
    }
  }

  // ─── Forgot Password Handlers ───────────────────────────────────
  function openResetModal() {
    setResetEmail(email || '');
    setResetOtp('');
    setResetNewPassword('');
    setResetConfirmPassword('');
    setResetShowPassword(false);
    setResetError('');
    setResetStep(1);
    setResetVisible(true);
  }

  function closeResetModal() {
    if (resetLoading || isResendingOtp) return;
    setResetVisible(false);
    setResetError('');
  }

  function handleOtpChange(value) {
    setResetOtp(value.replace(/\D/g, '').slice(0, 4));
    setResetError('');
  }

  async function handleSendResetOtp() {
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setResetError('Please enter your email address');
      return;
    }

    setResetLoading(true);
    setResetError('');
    try {
      await api.requestPasswordReset(cleanEmail);
      setResetEmail(cleanEmail);
      setResetOtp('');
      setResetStep(2);
      toast.success('Reset code sent to your email');
    } catch (err) {
      setResetError(err.message || 'Failed to send reset code');
    } finally {
      setResetLoading(false);
    }
  }

  async function handleResendResetOtp() {
    if (isResendingOtp) return;

    setIsResendingOtp(true);
    setResetError('');
    try {
      await api.requestPasswordReset(resetEmail);
      setResetOtp('');
      toast.success('New reset code sent');
      setTimeout(() => otpInputRef.current?.focus(), 200);
    } catch (err) {
      setResetError(err.message || 'Could not resend code');
    } finally {
      setIsResendingOtp(false);
    }
  }

  async function handleVerifyAndReset() {
    if (resetOtp.length !== 4) {
      setResetError('Enter the 4-digit code');
      return;
    }

    setResetError('');
    setResetStep(3);
  }

  async function handleCompleteReset() {
    if (!resetNewPassword) {
      setResetError('Please enter a new password');
      return;
    }

    if (resetNewPassword !== resetConfirmPassword) {
      setResetError('Passwords do not match');
      return;
    }

    const pw = validatePasswordStrong(resetNewPassword, { email: resetEmail });
    if (!pw.valid) {
      setResetError(pw.message);
      return;
    }

    setResetLoading(true);
    setResetError('');
    try {
      await api.completePasswordReset(resetEmail, resetOtp, resetNewPassword);
      setResetVisible(false);
      toast.success('Password reset successfully! Sign in with your new password.');
    } catch (err) {
      const msg = err.message || 'Failed to reset password';
      // If OTP was invalid/expired, go back to step 2
      if (
        msg.includes('OTP') ||
        msg.includes('expired') ||
        msg.includes('Invalid') ||
        msg.includes('not found')
      ) {
        setResetStep(2);
        setResetOtp('');
      }
      setResetError(msg);
    } finally {
      setResetLoading(false);
    }
  }

  // ─── Reset Modal Step Content ───────────────────────────────────
  function renderResetStepContent() {
    if (resetStep === 1) {
      return (
        <>
          <View style={styles.resetStepHeader}>
            <View style={[styles.resetStepIcon, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="mail-outline" size={22} color={colors.accent} />
            </View>
            <Pressable
              onPress={closeResetModal}
              disabled={resetLoading}
              style={[styles.resetCloseBtn, { backgroundColor: colors.card }]}
            >
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </View>

          <Text style={[styles.resetTitle, { color: colors.textPrimary }]}>Reset Password</Text>
          <Text style={[styles.resetSubtitle, { color: colors.textSecondary }]}>
            Enter your email and we&apos;ll send you a reset code.
          </Text>

          <View style={[styles.resetInputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Ionicons name="mail-outline" size={18} color={colors.textMuted} style={styles.resetInputIcon} />
            <TextInput
              placeholder="Your email address"
              placeholderTextColor={colors.textMuted}
              style={[styles.resetInput, { color: colors.textPrimary }]}
              value={resetEmail}
              onChangeText={(v) => { setResetEmail(v); setResetError(''); }}
              autoCapitalize="none"
              keyboardType="email-address"
              autoFocus
            />
          </View>

          {!!resetError && <Text style={[styles.resetErrorText, { color: colors.danger }]}>{resetError}</Text>}

          <Pressable
            onPress={handleSendResetOtp}
            disabled={resetLoading}
            style={({ pressed }) => [
              styles.resetPrimaryBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed || resetLoading ? 0.78 : 1,
              },
            ]}
          >
            {resetLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.resetPrimaryBtnText}>Send Reset Code</Text>
            )}
          </Pressable>
        </>
      );
    }

    if (resetStep === 2) {
      return (
        <>
          <View style={styles.resetStepHeader}>
            <Pressable
              onPress={() => { setResetStep(1); setResetError(''); }}
              style={[styles.resetBackBtn, { backgroundColor: colors.card }]}
            >
              <Ionicons name="arrow-back" size={18} color={colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={closeResetModal}
              disabled={resetLoading || isResendingOtp}
              style={[styles.resetCloseBtn, { backgroundColor: colors.card }]}
            >
              <Ionicons name="close" size={18} color={colors.textMuted} />
            </Pressable>
          </View>

          <Text style={[styles.resetTitle, { color: colors.textPrimary }]}>Enter Reset Code</Text>
          <Text style={[styles.resetSubtitle, { color: colors.textSecondary }]}>
            Enter the 4-digit code sent to {resetEmail}.
          </Text>

          <Pressable onPress={() => otpInputRef.current?.focus()} style={styles.otpInputRow}>
            {[0, 1, 2, 3].map((index) => (
              <View
                key={index}
                style={[
                  styles.otpDigitBox,
                  {
                    backgroundColor: colors.card,
                    borderColor: resetOtp[index] ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text style={[styles.otpDigit, { color: colors.textPrimary }]}>
                  {resetOtp[index] || ''}
                </Text>
              </View>
            ))}
            <TextInput
              ref={otpInputRef}
              value={resetOtp}
              onChangeText={handleOtpChange}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={4}
              caretHidden
              style={styles.otpHiddenInput}
            />
          </Pressable>

          {!!resetError && <Text style={[styles.resetErrorText, { color: colors.danger }]}>{resetError}</Text>}

          <Pressable
            onPress={handleVerifyAndReset}
            disabled={resetLoading || resetOtp.length !== 4}
            style={({ pressed }) => [
              styles.resetPrimaryBtn,
              {
                backgroundColor: colors.accent,
                opacity: pressed || resetLoading || resetOtp.length !== 4 ? 0.78 : 1,
              },
            ]}
          >
            {resetLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.resetPrimaryBtnText}>Continue</Text>
            )}
          </Pressable>

          <Pressable
            onPress={handleResendResetOtp}
            disabled={resetLoading || isResendingOtp}
            style={styles.resendButton}
          >
            {isResendingOtp ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <Text style={[styles.resendText, { color: colors.accent }]}>Resend Code</Text>
            )}
          </Pressable>
        </>
      );
    }

    // Step 3 — New password
    return (
      <>
        <View style={styles.resetStepHeader}>
          <Pressable
            onPress={() => { setResetStep(2); setResetError(''); }}
            style={[styles.resetBackBtn, { backgroundColor: colors.card }]}
          >
            <Ionicons name="arrow-back" size={18} color={colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={closeResetModal}
            disabled={resetLoading}
            style={[styles.resetCloseBtn, { backgroundColor: colors.card }]}
          >
            <Ionicons name="close" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        <Text style={[styles.resetTitle, { color: colors.textPrimary }]}>New Password</Text>
        <Text style={[styles.resetSubtitle, { color: colors.textSecondary }]}>
          Choose a strong password for your account.
        </Text>

        <View style={[styles.resetInputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} style={styles.resetInputIcon} />
          <TextInput
            placeholder="New password"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!resetShowPassword}
            style={[styles.resetInput, { color: colors.textPrimary }]}
            value={resetNewPassword}
            onChangeText={(v) => { setResetNewPassword(v); setResetError(''); }}
            autoFocus
          />
          <Pressable onPress={() => setResetShowPassword(!resetShowPassword)} style={styles.eyeButton}>
            <Ionicons name={resetShowPassword ? 'eye-outline' : 'eye-off-outline'} size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        {resetNewPassword.length > 0 && (
          <View style={styles.checklist}>
            {evaluatePassword(resetNewPassword).map(rule => (
              <View key={rule.key} style={styles.checkRow}>
                <Ionicons
                  name={rule.met ? 'checkmark-circle' : 'ellipse-outline'}
                  size={16}
                  color={rule.met ? (colors.success || '#10b981') : colors.textMuted}
                />
                <Text style={[styles.checkText, { color: rule.met ? colors.textPrimary : colors.textMuted }]}>
                  {rule.label}
                </Text>
              </View>
            ))}
          </View>
        )}

        <View style={[styles.resetInputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.textMuted} style={styles.resetInputIcon} />
          <TextInput
            placeholder="Confirm new password"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!resetShowPassword}
            style={[styles.resetInput, { color: colors.textPrimary }]}
            value={resetConfirmPassword}
            onChangeText={(v) => { setResetConfirmPassword(v); setResetError(''); }}
          />
        </View>

        {!!resetError && <Text style={[styles.resetErrorText, { color: colors.danger }]}>{resetError}</Text>}

        <Pressable
          onPress={handleCompleteReset}
          disabled={resetLoading}
          style={({ pressed }) => [
            styles.resetPrimaryBtn,
            {
              backgroundColor: colors.accent,
              opacity: pressed || resetLoading ? 0.78 : 1,
            },
          ]}
        >
          {resetLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.resetPrimaryBtnText}>Reset Password</Text>
          )}
        </Pressable>
      </>
    );
  }

  // ─── Main Render ────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={[styles.yellowBlob, { backgroundColor: colors.warning, opacity: 0.25 }]} />

      <View style={[styles.globeWrap, { backgroundColor: colors.accent }]}>
        <Ionicons name="globe-outline" size={32} color="#fff" />
      </View>

      <Text style={[styles.title, { color: colors.accent }]}>GeoLoop</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>Explore. Connect. Navigate.</Text>

      <View style={styles.gradientBar}>
        <View style={[styles.gradientSegment, { backgroundColor: '#c0092e', flex: 2 }]} />
        <View style={[styles.gradientSegment, { backgroundColor: '#f4c700', flex: 1 }]} />
        <View style={[styles.gradientSegment, { backgroundColor: '#e87400', flex: 0.5 }]} />
      </View>

      <View style={[styles.loginCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>Email</Text>
        <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="mail-outline" size={18} color={colors.textMuted} style={styles.inputIcon} />
          <TextInput
            placeholder="explorer@geoloop.io"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { color: colors.textPrimary }]}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        <View style={styles.passwordLabelRow}>
          <Text style={[styles.fieldLabel, { color: colors.textPrimary }]}>Password</Text>
          <Pressable onPress={openResetModal}><Text style={[styles.forgotText, { color: colors.accent }]}>Forgot?</Text></Pressable>
        </View>
        <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} style={styles.inputIcon} />
          <TextInput
            placeholder="••••••"
            placeholderTextColor={colors.textMuted}
            secureTextEntry={!showPassword}
            style={[styles.input, { color: colors.textPrimary }]}
            value={password}
            onChangeText={setPassword}
          />
          <Pressable onPress={() => setShowPassword(!showPassword)} style={styles.eyeButton}>
            <Ionicons name={showPassword ? 'eye-outline' : 'eye-off-outline'} size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        <Pressable
          onPress={handleLogin}
          disabled={isLoading}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.accent, opacity: pressed ? 0.88 : 1 },
          ]}
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.primaryButtonText}>Sign In</Text>
              <Text style={styles.buttonIcon}></Text>
            </>
          )}
        </Pressable>

        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
          <Text style={[styles.dividerText, { color: colors.textMuted }]}>Ready to play?</Text>
          <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        </View>

        <Pressable onPress={() => router.push('/(auth)/SignupScreen')}>
          <Text style={[styles.createText, { color: colors.textSecondary }]}>
            New to the loop?{'  '}
            <Text style={[styles.createLink, { color: colors.accent }]}>Create an Account</Text>
          </Text>
        </Pressable>
      </View>

    </ScrollView>

    {/* ═══ Forgot Password Modal ═══ */}
    <Modal
      visible={resetVisible}
      transparent
      animationType="fade"
      onRequestClose={closeResetModal}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <Pressable style={styles.modalBackdrop} onPress={closeResetModal} />
        <View style={[styles.resetCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {/* Step indicator */}
          <View style={styles.stepIndicatorRow}>
            {[1, 2, 3].map((step) => (
              <View
                key={step}
                style={[
                  styles.stepDot,
                  {
                    backgroundColor: resetStep >= step ? colors.accent : colors.border,
                  },
                ]}
              />
            ))}
          </View>
          {renderResetStepContent()}
        </View>
      </KeyboardAvoidingView>
    </Modal>

    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },
  content: { alignItems: 'center', paddingTop: 60, paddingHorizontal: 24, paddingBottom: 60 },
  yellowBlob: { position: 'absolute', top: 60, left: -40, width: 140, height: 140, borderRadius: 999 },
  globeWrap: {
    width: 60, height: 60, borderRadius: 999, alignItems: 'center', justifyContent: 'center', marginBottom: 14,
    shadowColor: '#c0092e', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.25, shadowRadius: 12, elevation: 6,
  },
  title: { fontSize: 40, fontWeight: '900', fontStyle: 'italic', letterSpacing: 0.5, marginBottom: 2 },
  subtitle: { fontSize: 17, fontWeight: '500', marginBottom: 18 },
  gradientBar: { width: '100%', height: 5, flexDirection: 'row', borderRadius: 999, overflow: 'hidden', marginBottom: 22 },
  gradientSegment: { height: '100%' },
  loginCard: {
    width: '100%', borderRadius: 24, borderWidth: 1, padding: 22,
    shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.06, shadowRadius: 16, elevation: 4,
  },
  fieldLabel: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, height: 52, paddingHorizontal: 14, marginBottom: 18 },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 15, fontWeight: '500' },
  eyeButton: { padding: 4 },
  passwordLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  forgotText: { fontSize: 13, fontWeight: '700' },
  primaryButton: {
    height: 58, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 4,
    shadowColor: '#c0092e', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 16, elevation: 6,
  },
  primaryButtonText: { color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: 0.3 },
  buttonIcon: { fontSize: 18 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 20, gap: 12 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 13, fontWeight: '500' },
  createText: { fontSize: 14, fontWeight: '500', textAlign: 'center' },
  createLink: { fontWeight: '800' },

  // ─── Modal ────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(26, 10, 18, 0.42)',
  },
  resetCard: {
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 22,
    elevation: 10,
  },
  stepIndicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 16,
  },
  stepDot: {
    width: 32,
    height: 4,
    borderRadius: 2,
  },
  resetStepHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  resetStepIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBackBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetTitle: {
    fontSize: 22,
    fontWeight: '900',
    marginBottom: 8,
  },
  resetSubtitle: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
    marginBottom: 18,
  },
  resetInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    height: 52,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  resetInputIcon: { marginRight: 10 },
  resetInput: { flex: 1, fontSize: 15, fontWeight: '500' },
  resetErrorText: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 12,
  },
  resetPrimaryBtn: {
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    shadowColor: '#c0092e',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 14,
    elevation: 5,
  },
  resetPrimaryBtnText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '900',
  },

  // ─── OTP Input ────────────────────────────────────────────────
  otpInputRow: {
    position: 'relative',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  otpDigitBox: {
    flex: 1,
    height: 58,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigit: {
    fontSize: 24,
    fontWeight: '900',
  },
  otpHiddenInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
  },
  resendButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  resendText: {
    fontSize: 14,
    fontWeight: '900',
  },

  // ─── Password Checklist ───────────────────────────────────────
  checklist: { marginBottom: 14, paddingHorizontal: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  checkText: { fontSize: 13, marginLeft: 8, fontWeight: '500' },
});
