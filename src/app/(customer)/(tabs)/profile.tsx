import { Avatar } from '../../../components/avatar';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  Card,
  Field,
  Label,
  OutlineButton,
  PrimaryButton,
  Screen,
  Subtitle,
  Title,
} from '../../../components/ui';
import { customAlert } from '../../../components/custom-alert';
import { theme } from '../../../constants/autocares-theme';
import { ChangePasswordMenuItem } from '../../../components/change-password-menu-item';
import { ThemeSelector } from '../../../components/theme-selector';
import { useAppTheme } from '../../../providers/theme-provider';
import { updateProfile } from '../../../lib/profiles';
import { useAuth } from '../../../providers/auth-provider';

export default function CustomerProfile() {
  const { theme } = useAppTheme();
  const { profile, user, signOut, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [saving, setSaving] = useState(false);

  async function handleAvatarPicked(uri: string) {
    if (!user) return;
    const { error } = await updateProfile(user.id, { avatar_url: uri });
    if (error) {
      customAlert.error('Upload Failed', error);
      return;
    }
    await refreshProfile();
    customAlert.success('Success', 'Profile photo updated successfully!');
  }

  async function save() {
    if (!user) return;
    setSaving(true);
    const { error } = await updateProfile(user.id, {
      full_name: fullName.trim(),
      phone: phone.trim(),
    });
    setSaving(false);
    if (error) {
      customAlert.error('Save failed', error);
      return;
    }
    await refreshProfile();
    customAlert.success('Saved', 'Profile updated successfully.');
  }

  function logout() {
    customAlert.confirm(
      'Sign Out',
      'Are you sure you want to sign out of your AutoCares account?',
      async () => {
        await signOut();
        router.replace('/login');
      },
      undefined,
      'Sign Out',
      'Cancel',
      true
    );
  }

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <Title>Account Profile</Title>
        <Subtitle>Manage personal details and roadside preferences</Subtitle>

        {/* User Card */}
        <Card style={styles.userCard}>
          <Avatar
            url={profile?.avatar_url}
            name={profile?.full_name || user?.email}
            size={72}
            editable={true}
            onImagePicked={handleAvatarPicked}
          />
          <View style={styles.userInfo}>
            <Text style={[styles.userName, { color: theme.colors.text }]}>{profile?.full_name || 'Driver'}</Text>
            <Text style={[styles.userEmail, { color: theme.colors.muted }]}>{user?.email}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>CUSTOMER</Text>
            </View>
          </View>
        </Card>

        {/* Edit Details */}
        <Card>
          <Label>Full Name</Label>
          <Field value={fullName} onChangeText={setFullName} placeholder="Enter your full name" />

          <Label>Phone Number</Label>
          <Field
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="03001234567"
          />

          <PrimaryButton
            label={saving ? 'Saving Changes…' : 'Save Profile'}
            onPress={save}
            disabled={saving}
          />
        </Card>

        {/* Appearance & Theme */}
        <ThemeSelector />

        {/* Account Security */}
        <ChangePasswordMenuItem />

        {/* Account Shortcuts */}
        <Card style={styles.linksCard}>
          <Text style={[styles.linksTitle, { color: theme.colors.text }]}>Quick Shortcuts</Text>
          <OutlineButton label="My Vehicles & Garage" onPress={() => router.push('/(customer)/vehicles')} />
          <OutlineButton label="Notifications & Alerts" onPress={() => router.push('/(customer)/notifications')} />
          <OutlineButton label="OBD-II Bluetooth Diagnostics" onPress={() => router.push('/(customer)/obd-ii')} />
          <OutlineButton label="Help Center & FAQs" onPress={() => router.push('/(customer)/help')} />
          <OutlineButton label="Contact Support" onPress={() => router.push('/(customer)/support')} />
        </Card>

        <PrimaryButton label="Sign Out" onPress={logout} danger />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingBottom: 36,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    marginBottom: 14,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.colors.primaryLight,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.primaryDark,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
  },
  userEmail: {
    fontSize: 13,
    color: theme.colors.muted,
    marginTop: 1,
  },
  roleBadge: {
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 6,
  },
  roleText: {
    color: theme.colors.primaryDark,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  linksCard: {
    marginTop: 4,
    marginBottom: 16,
    gap: 4,
  },
  linksTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 6,
  },
});
