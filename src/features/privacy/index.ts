// @/features/privacy — PLAN §2 contract: PrivacyGate({children}), LockScreen, ShareMapDialog, ShareLinkBanner,
// NetworkPanel, useLockAvailable, lockNow. The rest is for the shell (W8), the file panel (W2), Library (W4) and Lab (W7).
export { PrivacyGate, type PrivacyGateProps } from '@/features/privacy/PrivacyGate'
export { LockScreen } from '@/features/privacy/LockScreen'
export { ShareMapDialog, type ShareMapDialogProps } from '@/features/privacy/ShareMapDialog'
export { ShareLinkBanner, type ShareLinkBannerProps } from '@/features/privacy/ShareLinkBanner'
export { NetworkPanel, type NetworkPanelProps } from '@/features/privacy/NetworkPanel'
export { goToSettings, isLockShortcut, lockNow, useLockAvailable } from '@/features/privacy/lockActions'

export { usePrivacyShortcuts } from '@/features/privacy/usePrivacyShortcuts'
export { useDemoRouteGuard } from '@/features/privacy/useDemoRouteGuard'
export {
  PasscodeInput,
  type PasscodeInputHandle,
  type PasscodeInputProps,
} from '@/features/privacy/PasscodeInput'
export {
  PasscodeDialog,
  type PasscodeDialogMode,
  type PasscodeDialogProps,
} from '@/features/privacy/PasscodeDialog'
export { DemoModeSwitch, type DemoModeSwitchProps } from '@/features/privacy/DemoModeSwitch'
export { BlurredPreview, type BlurredPreviewProps } from '@/features/privacy/BlurredPreview'
export { FilePrivacyToggles, type FilePrivacyTogglesProps } from '@/features/privacy/FilePrivacyToggles'
export { PrivacyCard, type PrivacyCardProps } from '@/features/privacy/PrivacyCard'
export { PrivacyStatusButton, type PrivacyStatusButtonProps } from '@/features/privacy/PrivacyStatusButton'
export { DemoSettings } from '@/features/privacy/DemoSettings'
export { LockSettings } from '@/features/privacy/LockSettings'
export { SettingNote, SettingRow, type SettingRowProps } from '@/features/privacy/SettingRow'
export { DEMO_COPY, LOCK_SHORTCUT, SYNC_COPY } from '@/features/privacy/copy'
export { FileLockDialogHost } from '@/features/privacy/FileLockDialog'
export {
  openFileLockDialog,
  closeFileLockDialog,
  useFileLockDialog,
  type FileLockDialogMode,
} from '@/features/privacy/fileLockDialogStore'
export { FILE_LOCK_COPY } from '@/features/privacy/copy'
