import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { t, type LanguageCode } from "../../i18n";
import { iocContainer } from "../../models/ioc_container";
import { useAppState } from "../../state/app_state";
import { useAuthState } from "../../state/auth_state";
import styles from "./styles";
import { APP_SURFACE } from "@/app/styles/theme";
import { ICON_MARGIN } from "expo-router/build/react-navigation/elements/Header/HeaderIcon.js";
import LocalImagePicker from "../../components/local_image_picker";
import { uploadSelectedImageAsync } from '../../models/image_storage';

export default function ProfileLayout({
  language,
  onBack,
  onFavorites,
  mode = "pharmacist",
}: {
  language: LanguageCode;
  onBack: () => void;
  onFavorites?: () => void;
  mode?: "pharmacist" | "admin";
}) {
  const { favoriteStores, setLanguage } = useAppState();
  const { user, logout, updateProfile, changePassword } = useAuthState();
  const database = iocContainer.getDatabase();
  const [favoriteStoreItems, setFavoriteStoreItems] = useState<
    import("../../models/data_types").Store[]
  >([]);
  const [favoriteStoresLoading, setFavoriteStoresLoading] = useState(true);
  const [favoriteStoresError, setFavoriteStoresError] = useState("");
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(user?.fullName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [profilePicture, setProfilePicture] = useState(
    user?.profilePicture ?? "",
  );
  const [pharmacyName, setPharmacyName] = useState(user?.pharmacyName ?? "");
  const [pharmacyAddress, setPharmacyAddress] = useState(
    user?.pharmacyAddress ?? "",
  );
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";

  useEffect(() => {
    setFullName(user?.fullName ?? "");
    setEmail(user?.email ?? "");
    setPhone(user?.phone ?? "");
    setProfilePicture(user?.profilePicture ?? "");
    setPharmacyName(user?.pharmacyName ?? "");
    setPharmacyAddress(user?.pharmacyAddress ?? "");
  }, [user]);

  useEffect(() => {
    if (mode === "admin") {
      setFavoriteStoresLoading(false);
      setFavoriteStoreItems([]);
      setFavoriteStoresError("");
      return;
    }
    let active = true;
    const loadFavorites = async () => {
      setFavoriteStoresLoading(true);
      setFavoriteStoresError("");
      try {
        const stores = await Promise.all(
          favoriteStores.map((storeId) => database.getStoreByIdAsync(storeId)),
        );
        if (active)
          setFavoriteStoreItems(
            stores.filter(
              (store): store is import("../../models/data_types").Store =>
                Boolean(store),
            ),
          );
      } catch {
        if (active)
          setFavoriteStoresError(t("unableLoadFavoriteStores", language));
      } finally {
        if (active) setFavoriteStoresLoading(false);
      }
    };
    void loadFavorites();
    return () => {
      active = false;
    };
  }, [database, favoriteStores, language]);

  const cancelEdit = () => {
    setFullName(user?.fullName ?? "");
    setEmail(user?.email ?? "");
    setPhone(user?.phone ?? "");
    setProfilePicture(user?.profilePicture ?? "");
    setPharmacyName(user?.pharmacyName ?? "");
    setPharmacyAddress(user?.pharmacyAddress ?? "");
    setError("");
    setEditing(false);
  };

  const saveProfile = async () => {
    setError("");
    setFeedback("");
    if (
      !fullName.trim() ||
      !email.trim() ||
      !phone.trim() ||
      !pharmacyName.trim() ||
      !pharmacyAddress.trim()
    ) {
      setError(t("pleaseCompleteProfile", language));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError(t("invalidEmail", language));
      return;
    }
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) {
      setError(t("invalidPhone", language));
      return;
    }
    setSaving(true);
    try {
      const remoteProfilePicture = user?.id
        ? await uploadSelectedImageAsync(profilePicture, 'profile', user.id)
        : '';
      await updateProfile({
        fullName,
        email,
        phone,
        profilePicture: remoteProfilePicture,
        pharmacyName,
        pharmacyAddress,
      });
      setEditing(false);
      setFeedback(t("profileUpdated", language));
    } catch {
      setError(t("unableUpdateProfile", language));
    } finally {
      setSaving(false);
    }
  };

  const submitPassword = async () => {
    setError("");
    setPasswordLoading(true);
    try {
      await changePassword({ currentPassword, newPassword, confirmPassword });
      setPasswordVisible(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFeedback(t("passwordChanged", language));
    } catch {
      setError(t("unableUpdatePassword", language));
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <View style={[styles.container, { direction: textDirection }]}>
      <View
        style={[
          styles.profileHeader,
          mode === "admin" && {
            flexDirection: isArabic ? "row-reverse" : "row",
          },
        ]}
      >
        {mode === "admin" ? (
          <TouchableOpacity
            style={styles.adminBackButton}
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={t("back", language)}
          >
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        ) : null}
        <View style={styles.avatar}>
          {profilePicture ? (
            <Image source={{ uri: profilePicture }} style={styles.avatarImage} resizeMode="cover" />
          ) : (
            <Ionicons name="person-outline" size={34} color="#208AEF" />
          )}
        </View>
        <View style={styles.profileHeaderText}>
          <Text
            style={[
              styles.name,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {user?.fullName}
          </Text>
          <Text
            style={[
              styles.email,
              { textAlign, writingDirection: textDirection },
            ]}
          >
            {user?.email}
          </Text>
        </View>
        {!editing && mode === "pharmacist" ? (
          <TouchableOpacity
            style={styles.editButton}
            onPress={() => {
              setError("");
              setFeedback("");
              setEditing(true);
            }}
          >
            <Ionicons name="create-outline" size={18} color={APP_SURFACE} />
            <Text style={styles.editText}>{t("edit", language)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={styles.content}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          style={styles.content}
          contentContainerStyle={{ paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {error ? (
            <Text
              style={[
                styles.error,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {error}
            </Text>
          ) : null}
          {feedback ? (
            <Text
              style={[
                styles.success,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {feedback}
            </Text>
          ) : null}

          <View style={styles.panel}>
            <Text
              style={[
                styles.sectionTitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("personalInformation", language)}
            </Text>
            <Field
              language={language}
              label={t("profileFullNameRequired", language)}
              value={fullName}
              onChangeText={setFullName}
              editable={mode === "pharmacist" && editing}
            />
            <Field
              language={language}
              label={t("profileEmailRequired", language)}
              value={email}
              onChangeText={setEmail}
              editable={mode === "pharmacist" && editing}
              email
            />
            <Field
              language={language}
              label={t("profilePhoneRequired", language)}
              value={phone}
              onChangeText={setPhone}
              editable={mode === "pharmacist" && editing}
              phone
            />
            {mode === "pharmacist" ? (
              <LocalImagePicker
                language={language}
                label={t("profilePictureUrl", language)}
                value={profilePicture}
                onChange={setProfilePicture}
                editable={editing}
              />
            ) : null}
          </View>

          {mode === "pharmacist" ? (
            <View style={styles.panel}>
              <Text
                style={[
                  styles.sectionTitle,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("pharmacyInformation", language)}
              </Text>
              <Field
                language={language}
                label={t("pharmacyNameRequired", language)}
                value={pharmacyName}
                onChangeText={setPharmacyName}
                editable={editing}
              />
              <Field
                language={language}
                label={t("pharmacyAddressRequired", language)}
                value={pharmacyAddress}
                onChangeText={setPharmacyAddress}
                editable={editing}
                multiline
              />
            </View>
          ) : null}

          {editing ? (
            <View style={styles.editActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={cancelEdit}
              >
                <Text style={styles.cancelText}>{t("cancel", language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => void saveProfile()}
                disabled={saving}
              >
                <Text style={styles.saveText}>
                  {saving ? t("saving", language) : t("saveChanges", language)}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {mode === "pharmacist" ? (
            <View style={styles.panel}>
              <Text
                style={[
                  styles.sectionTitle,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("accountSettings", language)}
              </Text>
              <TouchableOpacity
                style={styles.settingRow}
                onPress={() => {
                  setError("");
                  setPasswordVisible(true);
                }}
              >
                <View style={styles.settingIcon}>
                  <Ionicons name="key-outline" size={20} color="#208AEF" />
                </View>
                <View style={styles.settingText}>
                  <Text
                    style={[
                      styles.settingTitle,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("changePassword", language)}
                  </Text>
                  <Text
                    style={[
                      styles.settingMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("updatePassword", language)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
              <TouchableOpacity style={styles.settingRow} onPress={onFavorites}>
                <View style={styles.settingIcon}>
                  <Ionicons name="heart-outline" size={20} color="#208AEF" />
                </View>
                <View style={styles.settingText}>
                  <Text
                    style={[
                      styles.settingTitle,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("favorites", language)}
                  </Text>
                  <Text
                    style={[
                      styles.settingMeta,
                      { textAlign, writingDirection: textDirection },
                    ]}
                  >
                    {t("savedProviderProducts", language)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.panel}>
            <Text
              style={[
                styles.sectionTitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("language", language)}
            </Text>
            <View style={styles.settingRow}>
              {(["en", "ar"] as const).map((code) => (
                <TouchableOpacity
                  key={code}
                  style={[
                    styles.editButton,
                    language === code && styles.saveButton,
                  ]}
                  onPress={() => setLanguage(code)}
                >
                  <Text
                    style={[
                      styles.editText,
                      language === code && styles.saveText,
                    ]}
                  >
                    {code === "en" ? "English" : "العربية"}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {mode === "pharmacist" ? (
            <View style={styles.panel}>
              <Text
                style={[
                  styles.sectionTitle,
                  { textAlign, writingDirection: textDirection },
                ]}
              >
                {t("favoriteStores", language)}
              </Text>
              {favoriteStoresLoading ? (
                <Text
                  style={[
                    styles.empty,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {t("loading", language)}
                </Text>
              ) : favoriteStoreItems.length === 0 ? (
                <Text
                  style={[
                    styles.empty,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {t("noFavoritesYet", language)}
                </Text>
              ) : (
                <FlatList
                  data={favoriteStoreItems}
                  keyExtractor={(item) => item.id}
                  scrollEnabled={false}
                  renderItem={({ item }) => (
                    <View style={styles.favoriteRow}>
                      <Text
                        style={[
                          styles.favoriteName,
                          { textAlign, writingDirection: textDirection },
                        ]}
                      >
                        {item.name}
                      </Text>
                      <Text
                        style={[
                          styles.favoriteMeta,
                          { textAlign, writingDirection: textDirection },
                        ]}
                      >
                        {item.address ?? t("localStoreFallback", language)}
                      </Text>
                    </View>
                  )}
                />
              )}
              {favoriteStoresError ? (
                <Text
                  style={[
                    styles.error,
                    { textAlign, writingDirection: textDirection },
                  ]}
                >
                  {favoriteStoresError}
                </Text>
              ) : null}
            </View>
          ) : null}

          <TouchableOpacity onPress={logout} style={styles.logoutButton}>
            <Ionicons name="log-out-outline" size={19} color="#BE123C" />
            <Text style={styles.logoutText}>{t("logout", language)}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={passwordVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text
              style={[
                styles.modalTitle,
                { textAlign, writingDirection: textDirection },
              ]}
            >
              {t("changePassword", language)}
            </Text>
            <Field
              language={language}
              label={t("currentPasswordRequired", language)}
              value={currentPassword}
              onChangeText={setCurrentPassword}
              editable
              password
            />
            <Field
              language={language}
              label={t("newPasswordRequired", language)}
              value={newPassword}
              onChangeText={setNewPassword}
              editable
              password
            />
            <Field
              language={language}
              label={t("confirmNewPasswordRequired", language)}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              editable
              password
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setPasswordVisible(false)}
              >
                <Text style={styles.cancelText}>{t("cancel", language)}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => void submitPassword()}
                disabled={passwordLoading}
              >
                <Text style={styles.saveText}>
                  {passwordLoading
                    ? t("saving", language)
                    : t("changePassword", language)}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Field({
  language,
  label,
  value,
  onChangeText,
  editable,
  email,
  phone,
  password,
  multiline,
}: {
  language: LanguageCode;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  email?: boolean;
  phone?: boolean;
  password?: boolean;
  multiline?: boolean;
}) {
  const isArabic = language === "ar";
  const textDirection = isArabic ? "rtl" : "ltr";
  const textAlign = isArabic ? "right" : "left";
  return (
    <View style={styles.field}>
      <Text
        style={[styles.label, { textAlign, writingDirection: textDirection }]}
      >
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        editable={editable}
        secureTextEntry={password}
        multiline={multiline}
        keyboardType={email ? "email-address" : phone ? "phone-pad" : "default"}
        style={[
          styles.input,
          editable && styles.inputEditable,
          multiline && styles.textArea,
          { textAlign, writingDirection: textDirection },
        ]}
        autoCapitalize={email ? "none" : "sentences"}
      />
    </View>
  );
}
