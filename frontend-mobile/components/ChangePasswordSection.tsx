import { useRef, useState } from 'react';
import {
  findNodeHandle,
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
import type { ScrollView as ScrollViewType, TextInput as TextInputType } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isAxiosError } from 'axios';
import { api } from '@/api/client';
import { palette, radius, spacing } from '@/constants/resqTheme';
import { getRememberedCredentials, saveRememberedCredentials } from '@/utils/secureStorage';
import { passwordPolicyError } from '@/utils/passwordPolicy';
import { HouseholdButton } from '@/components/household/HouseholdUI';

const emptyForm = { current_password: '', password: '', password_confirmation: '' };
type PasswordField = keyof typeof emptyForm;

export function ChangePasswordSection({
  accountIdentifiers,
  standaloneButton = false,
  settingsRow = false,
  pairedActions = false,
  pairedUpdateTone = 'primary',
  showPasswordRequirements = false,
}: {
  accountIdentifiers: (string | undefined)[];
  standaloneButton?: boolean;
  settingsRow?: boolean;
  pairedActions?: boolean;
  pairedUpdateTone?: 'primary' | 'nav';
  showPasswordRequirements?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<PasswordField, string>>>({});
  const [message, setMessage] = useState('');
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const submitting = useRef(false);
  const scrollRef = useRef<ScrollViewType | null>(null);
  const inputRefs = useRef<Partial<Record<PasswordField, TextInputType | null>>>({});

  function openModal() {
    setForm(emptyForm);
    setError('');
    setFieldErrors({});
    setMessage('');
    setVisible({});
    setOpen(true);
  }

  function closeModal() {
    if (submitting.current) return;
    setOpen(false);
    setForm(emptyForm);
    setError('');
    setFieldErrors({});
    setVisible({});
  }

  function updateField(field: PasswordField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      if (field === 'password') delete next.password_confirmation;
      return next;
    });
  }

  function scrollFieldIntoView(field: PasswordField) {
    requestAnimationFrame(() => {
      const input = inputRefs.current[field];
      const nodeHandle = input ? findNodeHandle(input) : null;
      if (nodeHandle != null) {
        scrollRef.current?.scrollResponderScrollNativeHandleToKeyboard(nodeHandle, spacing.lg, true);
      }
    });
  }

  async function submit() {
    if (submitting.current) return;
    setError('');
    setMessage('');
    const validationErrors: Partial<Record<PasswordField, string>> = {};
    if (!form.current_password.trim()) {
      validationErrors.current_password = 'Current password is required.';
    }
    if (!form.password.trim()) {
      validationErrors.password = 'New password is required.';
    } else {
      const policyError = passwordPolicyError(form.password);
      if (policyError) validationErrors.password = policyError;
      else if (form.password === form.current_password) validationErrors.password = 'Choose a different new password.';
    }
    if (!form.password_confirmation.trim()) {
      validationErrors.password_confirmation = 'Confirm new password is required.';
    } else if (form.password !== form.password_confirmation) {
      validationErrors.password_confirmation = 'New password and confirmation do not match.';
    }
    if (Object.keys(validationErrors).length) {
      setFieldErrors(validationErrors);
      return;
    }
    setFieldErrors({});

    submitting.current = true;
    setSaving(true);
    try {
      const response = await api.patch('/profile/password', form);
      let successMessage = response.data.message || 'Password changed successfully.';
      try {
        const saved = await getRememberedCredentials();
        if (saved && accountIdentifiers.some((id) => id && id.toLowerCase() === saved.login.toLowerCase())) {
          await saveRememberedCredentials(saved.login, form.password, true);
        }
      } catch {
        successMessage = 'Password changed successfully. Remembered credentials could not be updated; use your new password next time you sign in.';
      }

      setForm(emptyForm);
      setError('');
      setFieldErrors({});
      setVisible({});
      setMessage(successMessage);
      setOpen(false);
    } catch (failure: unknown) {
      if (isAxiosError<{ errors?: Record<string, unknown>; message?: string }>(failure)) {
        const details = failure.response?.data?.errors;
        const mappedErrors: Partial<Record<PasswordField, string>> = {};
        if (details) {
          for (const field of Object.keys(emptyForm) as PasswordField[]) {
            const value = details[field];
            const detail = typeof value === 'string'
              ? value
              : Array.isArray(value) ? value.find((item): item is string => typeof item === 'string') : null;
            if (detail) mappedErrors[field] = detail;
          }
        }

        if (Object.keys(mappedErrors).length) {
          setFieldErrors(mappedErrors);
        } else {
          const serverMessage = failure.response?.data?.message;
          if (serverMessage === 'Current password is incorrect.') {
            setFieldErrors({ current_password: serverMessage });
          } else if (serverMessage === 'Choose a different new password.') {
            setFieldErrors({ password: serverMessage });
          } else {
            const detail = details ? Object.values(details).flat().find((value) => typeof value === 'string') : null;
            setError(typeof detail === 'string'
              ? detail
              : serverMessage || 'Unable to change password. Check your connection and try again.');
          }
        }
      } else {
        setError('Unable to change password. Check your connection and try again.');
      }
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  const fields: { key: PasswordField; label: string; autoComplete: 'current-password' | 'new-password' }[] = [
    { key: 'current_password', label: 'Current password', autoComplete: 'current-password' },
    { key: 'password', label: 'New password', autoComplete: 'new-password' },
    { key: 'password_confirmation', label: 'Confirm new password', autoComplete: 'new-password' },
  ];

  return (
    <>
      <View style={settingsRow ? styles.settingsForm : styles.card}>
        {message ? <Text accessibilityRole="alert" style={styles.success}>{message}</Text> : null}
        {standaloneButton ? (
          <HouseholdButton
            label="Change password"
            icon="lock-closed-outline"
            tone={pairedActions ? 'primary' : 'nav'}
            layout={settingsRow ? 'settings' : 'default'}
            onPress={openModal}
          />
        ) : (
          <Pressable accessibilityRole="button" onPress={openModal} style={styles.button}>
            <Text style={styles.buttonText}>Change password</Text>
          </Pressable>
        )}
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={closeModal}>
        <KeyboardAvoidingView
          style={styles.modalKeyboard}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            ref={scrollRef}
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            keyboardShouldPersistTaps="always"
            keyboardDismissMode="none"
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          >
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text accessibilityRole="header" style={styles.title}>Change password</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close change password"
                  disabled={saving}
                  onPress={closeModal}
                  style={styles.closeButton}
                >
                  <Ionicons name="close-outline" size={24} color={palette.textSoft} />
                </Pressable>
              </View>

              {fields.map(({ key, label, autoComplete }, index) => (
                <View key={key} style={styles.field}>
                  <View style={[styles.passwordInput, fieldErrors[key] ? styles.passwordInputInvalid : null]}>
                    <TextInput
                      ref={(input) => { inputRefs.current[key] = input; }}
                      accessibilityLabel={label}
                      accessibilityHint={fieldErrors[key]}
                      placeholder={label}
                      placeholderTextColor={palette.textSoft}
                      secureTextEntry={!visible[key]}
                      autoCapitalize="none"
                      autoCorrect={false}
                      spellCheck={false}
                      autoComplete={autoComplete}
                      textContentType={key === 'current_password' ? 'password' : 'newPassword'}
                      returnKeyType={index === fields.length - 1 ? 'done' : 'next'}
                      blurOnSubmit={index === fields.length - 1}
                      editable={!saving}
                      value={form[key]}
                      style={styles.input}
                      maxLength={key === 'current_password' ? 255 : 128}
                      onFocus={() => scrollFieldIntoView(key)}
                      onSubmitEditing={() => {
                        const nextField = fields[index + 1];
                        if (nextField) inputRefs.current[nextField.key]?.focus();
                        else submit();
                      }}
                      onChangeText={(value) => updateField(key, value)}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${visible[key] ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
                      accessibilityState={{ selected: Boolean(visible[key]) }}
                      disabled={saving}
                      onPress={() => setVisible((current) => ({ ...current, [key]: !current[key] }))}
                      style={styles.eyeButton}
                    >
                      <Ionicons name={visible[key] ? 'eye-off-outline' : 'eye-outline'} size={20} color={palette.textSoft} />
                    </Pressable>
                  </View>
                  {fieldErrors[key] ? (
                    <Text accessibilityRole="alert" style={styles.error}>{fieldErrors[key]}</Text>
                  ) : null}
                  {key === 'password' && showPasswordRequirements ? (
                    <Text style={styles.requirements}>
                      Password requirements: 8–128 characters, at least one uppercase letter, one number, and one symbol.
                    </Text>
                  ) : null}
                </View>
              ))}

              {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
              {pairedActions ? (
                <View style={styles.actionRow}>
                  <View style={styles.actionButton}>
                    <HouseholdButton label="Cancel" tone="light" disabled={saving} onPress={closeModal} />
                  </View>
                  <View style={styles.actionButton}>
                    <HouseholdButton
                      label={saving ? 'Updating...' : 'Update password'}
                      tone={pairedUpdateTone}
                      disabled={saving}
                      onPress={submit}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.actionColumn}>
                  <HouseholdButton
                    label={saving ? 'Updating...' : 'Update password'}
                    icon="save-outline"
                    tone="nav"
                    disabled={saving}
                    onPress={submit}
                  />
                  <Pressable accessibilityRole="button" disabled={saving} onPress={closeModal} style={styles.cancelButton}>
                    <Text style={styles.label}>Cancel</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, padding: spacing.lg, borderWidth: 1, borderColor: palette.border, borderRadius: radius.lg, backgroundColor: palette.card },
  settingsForm: { gap: spacing.sm },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  actionButton: { flex: 1 },
  actionColumn: { gap: spacing.sm },
  modalKeyboard: { flex: 1, backgroundColor: '#00000066' },
  modalScroll: { flex: 1 },
  modalScrollContent: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg },
  modalCard: { width: '100%', maxWidth: 520, alignSelf: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: palette.card },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  closeButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 18, fontWeight: '800', color: palette.text },
  field: { gap: spacing.xs },
  label: { color: palette.textSoft, fontWeight: '700' },
  requirements: { color: palette.textSoft, fontSize: 12, lineHeight: 18 },
  passwordInput: { minHeight: 44, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: palette.border, borderRadius: radius.md, backgroundColor: palette.page },
  passwordInputInvalid: { borderColor: palette.unsafe },
  input: { flex: 1, minHeight: 44, paddingHorizontal: spacing.md, color: palette.text },
  eyeButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 44, padding: spacing.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.navActive, borderRadius: radius.md },
  buttonText: { color: '#fff', fontWeight: '800' },
  cancelButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  error: { color: palette.unsafe },
  success: { color: palette.safe },
});
