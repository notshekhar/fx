import { usePrimarySettings, useUpdatePrimarySettings } from "../../../hooks/useSettings";
import { CUSTOM_AVATAR } from "../../avatars/faces";
import { ProfilePicturePicker } from "../../avatars/ProfilePicturePicker";
import { Switch } from "../../ui/switch";
import { SettingsRow } from "../settingsLayout";
import { searchableSetting } from "../settingsSearch";

export function ProfilePictureSettings() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <>
      <SettingsRow
        {...searchableSetting("profile-picture")}
        description="The face beside your messages in the chat, or a picture of your own."
        control={
          <ProfilePicturePicker
            value={settings.profileAvatar}
            image={settings.profileImage}
            onChange={(profileAvatar) => updateSettings({ profileAvatar })}
            onUpload={(profileImage) => updateSettings({ profileAvatar: CUSTOM_AVATAR, profileImage })}
          />
        }
      />

      <SettingsRow
        {...searchableSetting("show-profile-picture")}
        description="Show your picture beside your messages and the input."
        control={
          <Switch
            checked={settings.showProfileAvatar}
            onCheckedChange={(checked) => updateSettings({ showProfileAvatar: Boolean(checked) })}
            aria-label="Show your profile picture in the chat"
          />
        }
      />
    </>
  );
}
