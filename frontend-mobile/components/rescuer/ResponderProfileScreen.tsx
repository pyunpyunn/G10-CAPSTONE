import { api } from '@/api/client';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { palette, radius, shadow, spacing } from '@/constants/resqTheme';
import { getRememberedCredentials, saveRememberedCredentials } from '@/utils/secureStorage';
import { passwordPolicyError } from '@/utils/passwordPolicy';
import { ActionButton, SectionHeader, StatusBadge } from './RescuerUI';

type ProfileProps = {
  profile: any;
  onSaveProfile: (payload: ProfileForm) => Promise<boolean>;
  onLogout: () => void;
};

type ProfileForm = {
  username: string;
  first_name: string;
  middle_initial: string;
  last_name: string;
  email: string;
  contact_number: string;
  emergency_contact_name: string;
  emergency_contact_number: string;
  blood_type: string;
  address: string;
  skills: string;
};

type PasswordForm = {
  current_password: string;
  password: string;
  password_confirmation: string;
};

const emptyPasswordForm: PasswordForm = {
  current_password: '',
  password: '',
  password_confirmation: '',
};

export function ResponderProfileScreen({ profile, onSaveProfile, onLogout }: ProfileProps) {
  const user = profile?.user || {};
  const responder = profile?.responder || {};
  const initials = makeInitials(responder.full_name || user.full_name || user.username || 'R');
  const [isEditing, setIsEditing] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [passwordForm, setPasswordForm] = useState<PasswordForm>(emptyPasswordForm);
  const [passwordVisible, setPasswordVisible] = useState<Record<keyof PasswordForm, boolean>>({
    current_password: false,
    password: false,
    password_confirmation: false,
  });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const passwordSavePending = useRef(false);
  const savePending = useRef(false);
  const canSubmitPassword = Boolean(
    passwordForm.current_password.trim()
      && passwordForm.password.trim()
      && passwordForm.password_confirmation.trim(),
  );
  const [form, setForm] = useState<ProfileForm>(() => profileForm(user, responder));

  useEffect(() => {
    if (isEditing || saving) return;
    const currentUser = profile?.user || {};
    const currentResponder = profile?.responder || {};

    setForm(profileForm(currentUser, currentResponder));
  }, [profile, isEditing, saving]);

  async function handleSave() {
    if (savePending.current) return;
    savePending.current = true;
    setSaving(true);
    setSaveMessage('');

    try {
      if (await onSaveProfile(form)) {
        setIsEditing(false);
        setSaveMessage('Profile updated successfully.');
      }
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }

  function cancelEditing() {
    if (savePending.current) return;
    setForm(profileForm(user, responder));
    setIsEditing(false);
    setSaveMessage('');
  }

  function openPasswordChange() {
    setPasswordForm(emptyPasswordForm);
    setPasswordError('');
    setSaveMessage('');
    setIsChangingPassword(true);
  }

  function cancelPasswordChange() {
    if (passwordSavePending.current) return;
    setPasswordForm(emptyPasswordForm);
    setPasswordError('');
    setIsChangingPassword(false);
  }

  async function handlePasswordSave() {
    if (passwordSavePending.current) return;
    setPasswordError('');
    if (!passwordForm.current_password) {
      setPasswordError('Current password is required.');
      return;
    }

    const policyError = passwordPolicyError(passwordForm.password);
    if (policyError) {
      setPasswordError(policyError);
      return;
    }
    if (passwordForm.password !== passwordForm.password_confirmation) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    if (passwordForm.password === passwordForm.current_password) {
      setPasswordError('Choose a different new password.');
      return;
    }

    passwordSavePending.current = true;
    setPasswordSaving(true);
    try {
      const response = await api.patch('/profile/password', passwordForm);
      let successMessage = response.data.message || 'Password changed successfully.';

      try {
        const saved = await getRememberedCredentials();
        const accountIdentifiers = [user.user_id, user.username, user.email, responder.responder_code]
          .filter((identifier): identifier is string => typeof identifier === 'string');
        if (saved && accountIdentifiers.some((identifier) => identifier.toLowerCase() === saved.login.toLowerCase())) {
          await saveRememberedCredentials(saved.login, passwordForm.password, true);
        }
      } catch {
        successMessage = 'Password changed successfully. Remembered credentials could not be updated; use your new password next time you sign in.';
      }

      setPasswordForm(emptyPasswordForm);
      setIsChangingPassword(false);
      setSaveMessage(successMessage);
    } catch (failure: any) {
      const errors = failure.response?.data?.errors;
      const detail = errors ? Object.values(errors).flat()[0] : null;
      setPasswordError(typeof detail === 'string'
        ? detail
        : failure.response?.data?.message || 'Unable to change password. Check your connection and try again.');
    } finally {
      passwordSavePending.current = false;
      setPasswordSaving(false);
    }
  }

  if (isChangingPassword) {
    const passwordFields: { key: keyof PasswordForm; label: string }[] = [
      { key: 'current_password', label: 'Current password' },
      { key: 'password', label: 'New password' },
      { key: 'password_confirmation', label: 'Confirm new password' },
    ];

    return (
      <View style={styles.stack}>
        <View style={styles.card}>
          <SectionHeader
            title="Change password"
            action={(
              <Pressable
                style={styles.iconButton}
                onPress={cancelPasswordChange}
                disabled={passwordSaving}
                accessibilityRole="button"
                accessibilityState={{ disabled: passwordSaving }}
                accessibilityLabel="Back to profile"
              >
                <Ionicons name="arrow-back" size={18} color={palette.navActive} />
              </Pressable>
            )}
          />
          <View style={styles.formGrid}>
            {passwordFields.map(({ key, label }) => (
              <PasswordInput
                key={key}
                label={label}
                value={passwordForm[key]}
                visible={passwordVisible[key]}
                editable={!passwordSaving}
                onChangeText={(value) => setPasswordForm((current) => ({ ...current, [key]: value }))}
                onToggleVisibility={() => setPasswordVisible((current) => ({ ...current, [key]: !current[key] }))}
              />
            ))}
          </View>
          <Text style={styles.passwordRequirements}>
            Use 8–128 characters with an uppercase letter, a number, and a symbol.
          </Text>
          {passwordError ? <Text accessibilityRole="alert" style={styles.passwordError}>{passwordError}</Text> : null}
          <View style={styles.actionRow}>
            <ActionButton label="Cancel" icon="close" tone="light" disabled={passwordSaving} onPress={cancelPasswordChange} />
            <ActionButton
              label={passwordSaving ? 'Updating...' : 'Update password'}
              icon="save-outline"
              loading={passwordSaving}
              disabled={passwordSaving || !canSubmitPassword}
              onPress={handlePasswordSave}
            />
          </View>
        </View>
      </View>
    );
  }

  if (isEditing) {
    return (
      <View style={styles.stack}>
        <View style={styles.card}>
          <SectionHeader
            title="Edit profile"
            action={(
              <Pressable
                style={styles.iconButton}
                onPress={cancelEditing}
                disabled={saving}
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                accessibilityLabel="Back to profile"
              >
                <Ionicons name="arrow-back" size={18} color={palette.navActive} />
              </Pressable>
            )}
          />
          <View style={styles.formGrid}>
            <ProfileInput label="Username" value={form.username} onChangeText={(value) => updateForm(setForm, 'username', value)} />
            <ProfileInput label="First name" value={form.first_name} onChangeText={(value) => updateForm(setForm, 'first_name', value)} />
            <ProfileInput label="MI" value={form.middle_initial} onChangeText={(value) => updateForm(setForm, 'middle_initial', value)} />
            <ProfileInput label="Last name" value={form.last_name} onChangeText={(value) => updateForm(setForm, 'last_name', value)} />
            <ProfileInput label="Email" value={form.email} onChangeText={(value) => updateForm(setForm, 'email', value)} keyboardType="email-address" />
            <ProfileInput label="Mobile" value={form.contact_number} onChangeText={(value) => updateForm(setForm, 'contact_number', value)} keyboardType="phone-pad" />
            <ProfileInput label="Emergency contact name" value={form.emergency_contact_name} onChangeText={(value) => updateForm(setForm, 'emergency_contact_name', value)} />
            <ProfileInput label="Emergency contact mobile" value={form.emergency_contact_number} onChangeText={(value) => updateForm(setForm, 'emergency_contact_number', value)} keyboardType="phone-pad" />
            <ProfileInput label="Blood type" value={form.blood_type} onChangeText={(value) => updateForm(setForm, 'blood_type', value)} />
            <ProfileInput label="Address" value={form.address} onChangeText={(value) => updateForm(setForm, 'address', value)} multiline />
            <ProfileInput label="Skills" value={form.skills} onChangeText={(value) => updateForm(setForm, 'skills', value)} multiline />
          </View>
          <View style={styles.actionRow}>
            <ActionButton label="Cancel" icon="close" tone="light" disabled={saving} onPress={cancelEditing} />
            <ActionButton label={saving ? 'Saving...' : 'Save profile'} icon="save-outline" loading={saving} disabled={saving} onPress={handleSave} />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      {saveMessage ? <Text accessibilityRole="alert" style={styles.success}>{saveMessage}</Text> : null}
      <View style={styles.hero}>
        <View style={styles.heroIdentity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.heroText}>
            <Text style={styles.role}>Verified rescuer</Text>
            <Text style={styles.name}>{responder.full_name || user.full_name || 'Responder'}</Text>
            <Text style={styles.meta}>
              @{user.username || 'username'} · {responder.responder_code || 'No account ID'} · {responder.team_name || 'No team'}
            </Text>
          </View>
          <View style={styles.heroStatus}>
            <StatusBadge label={responder.duty_status || 'Stand-by'} tone={responder.duty_status || 'neutral'} />
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <SectionHeader
          title="Account"
          action={
            <Pressable
              style={styles.iconButton}
              onPress={() => setIsEditing(true)}
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
            >
              <Ionicons name="create-outline" size={18} color={palette.navActive} />
            </Pressable>
          }
        />
        <InfoRow label="Account ID" value={responder.responder_code || 'Not recorded'} />
        <InfoRow label="Username" value={user.username ? `@${user.username}` : 'Not recorded'} />
        <InfoRow label="Role" value={user.role?.role_name || 'Rescuer'} />
        <InfoRow label="Email" value={user.email || 'Not recorded'} />
        <InfoRow label="Mobile" value={user.contact_number || responder.contact_number || 'Not recorded'} />
      </View>

      <View style={styles.card}>
        <SectionHeader title="Responder details" />
        <InfoRow label="Team" value={responder.team_name || 'Unassigned'} />
        <InfoRow label="Team code" value={responder.team_code || 'Not recorded'} />
        <InfoRow label="Title" value={responder.title || 'Responder'} />
        <InfoRow label="Blood type" value={responder.blood_type || 'Unknown'} />
        <InfoRow label="Skills" value={responder.skills || 'Not recorded'} />
      </View>

      <View style={styles.card}>
        <SectionHeader title="Emergency contact" />
        <InfoRow label="Name" value={responder.emergency_contact_name || 'Not recorded'} />
        <InfoRow label="Mobile" value={responder.emergency_contact_number || 'Not recorded'} />
      </View>

      <ActionButton label="Change password" icon="lock-closed-outline" onPress={openPasswordChange} />

      <ActionButton label="Log out" icon="log-out-outline" tone="danger" onPress={onLogout} />
    </View>
  );
}

function PasswordInput({
  label,
  value,
  visible,
  editable,
  onChangeText,
  onToggleVisibility,
}: {
  label: string;
  value: string;
  visible: boolean;
  editable: boolean;
  onChangeText: (value: string) => void;
  onToggleVisibility: () => void;
}) {
  const autoComplete = label === 'Current password' ? 'current-password' : 'new-password';

  return (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <View style={styles.passwordInput}>
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={!visible}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect={false}
          editable={editable}
          maxLength={label === 'Current password' ? 255 : 128}
          style={styles.passwordTextInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={onToggleVisibility}
          style={styles.passwordVisibilityButton}
        >
          <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={palette.textSoft} />
        </Pressable>
      </View>
    </View>
  );
}

function ProfileInput({
  label,
  value,
  onChangeText,
  keyboardType = 'default',
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  keyboardType?: 'default' | 'email-address' | 'phone-pad';
  multiline?: boolean;
}) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        autoCapitalize="none"
        multiline={multiline}
        style={[styles.input, multiline && styles.textArea]}
        placeholderTextColor={palette.textSoft}
      />
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <View style={styles.infoValueWrap}>
        <Ionicons name="ellipse" size={6} color={palette.navMuted} />
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
  );
}

function updateForm(
  setForm: Dispatch<SetStateAction<ProfileForm>>,
  key: keyof ProfileForm,
  value: string
) {
  setForm((current) => ({ ...current, [key]: value }));
}

function profileForm(user: any, responder: any): ProfileForm {
  const fullName = responder.full_name || user.full_name || '';
  const parts = splitName(fullName);
  const firstName = user.first_name || parts.first_name;
  const lastName = user.last_name || parts.last_name;

  return {
    username: user.username || '',
    first_name: firstName,
    middle_initial: middleInitialFromName(fullName, firstName, lastName),
    last_name: lastName,
    email: user.email || '',
    contact_number: user.contact_number || responder.contact_number || '',
    emergency_contact_name: responder.emergency_contact_name || '',
    emergency_contact_number: responder.emergency_contact_number || '',
    blood_type: responder.blood_type === 'Unknown' ? '' : responder.blood_type || '',
    address: responder.address || '',
    skills: responder.skills || '',
  };
}

function middleInitialFromName(fullName: string, firstName: string, lastName: string) {
  let middle = fullName.trim();

  if (firstName) {
    middle = middle.replace(new RegExp(`^${escapeRegExp(firstName)}\\s+`, 'i'), '');
  }

  if (lastName) {
    middle = middle.replace(new RegExp(`\\s+${escapeRegExp(lastName)}$`, 'i'), '');
  }

  middle = middle.replace('.', '').trim();

  return middle ? `${middle[0].toUpperCase()}.` : '';
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitName(name: string) {
  const parts = name.split(' ').filter(Boolean);

  if (parts.length <= 1) {
    return { first_name: parts[0] || '', last_name: '' };
  }

  return {
    first_name: parts.slice(0, -1).join(' '),
    last_name: parts[parts.length - 1],
  };
}

function makeInitials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.md,
  },
  hero: {
    gap: spacing.sm,
    borderRadius: radius.lg,
    padding: spacing.lg,
    backgroundColor: palette.navActive,
    ...shadow,
  },
  heroIdentity: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  heroStatus: {
    alignSelf: 'flex-start',
  },
  avatar: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ffffff66',
    borderRadius: 31,
    backgroundColor: '#ffffff1f',
  },
  avatarText: {
    color: '#fff',
    fontSize: 21,
    fontWeight: '900',
  },
  heroText: {
    flex: 1,
    minWidth: 0,
  },
  role: {
    color: palette.navMuted,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  name: {
    marginTop: 3,
    color: '#fff',
    fontSize: 22,
    fontWeight: '900',
  },
  meta: {
    marginTop: 3,
    color: palette.navText,
    fontSize: 12,
    fontWeight: '800',
  },
  card: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    backgroundColor: palette.card,
  },
  iconButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    backgroundColor: palette.page,
  },
  formGrid: {
    gap: spacing.sm,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    color: palette.textSoft,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    color: palette.text,
    backgroundColor: palette.page,
    fontSize: 14,
    fontWeight: '800',
  },
  passwordInput: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: palette.border,
    borderRadius: radius.md,
    backgroundColor: palette.page,
  },
  passwordTextInput: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    color: palette.text,
  },
  passwordVisibilityButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passwordRequirements: {
    color: palette.textSoft,
    fontSize: 12,
    lineHeight: 18,
  },
  passwordError: {
    color: palette.unsafe,
    fontSize: 13,
  },
  textArea: {
    minHeight: 82,
    paddingTop: spacing.sm,
    textAlignVertical: 'top',
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: palette.border,
    paddingTop: spacing.sm,
  },
  infoLabel: {
    width: 104,
    flexShrink: 0,
    color: palette.textSoft,
    fontSize: 12,
    fontWeight: '800',
  },
  infoValueWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  infoValue: {
    flexShrink: 1,
    color: palette.text,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'right',
  },
  success: {
    color: palette.safe,
    fontSize: 13,
    fontWeight: '700',
  },
});
