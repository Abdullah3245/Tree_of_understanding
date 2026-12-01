// src/lib/privacy/index.ts — public API of the privacy kit (plan 50). main.tsx uses startNetworkMonitor,
// eraseIfRequested and applyStartupLock (PLAN D6); features import the rest from here or from the module directly.
export * from '@/lib/privacy/passcode'
export * from '@/lib/privacy/lock'
export * from '@/lib/privacy/fileLock'
export * from '@/lib/privacy/demo'
export * from '@/lib/privacy/actions'
export * from '@/lib/privacy/network'
export * from '@/lib/privacy/share'
