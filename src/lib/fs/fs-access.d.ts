// src/lib/fs/fs-access.d.ts — ambient types for the Chromium-only parts of the File System Access API that
// TypeScript 6's lib.dom does not ship (verified: lib.dom has entries()/values()/resolve()/isSameEntry()/createWritable(),
// but not the members below). A script file (no import/export) so the declarations are global.
type FileSystemPermissionMode = 'read' | 'readwrite'
interface FileSystemHandlePermissionDescriptor {
  mode?: FileSystemPermissionMode
}
interface FileSystemHandle {
  queryPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
  requestPermission(descriptor?: FileSystemHandlePermissionDescriptor): Promise<PermissionState>
}
interface DirectoryPickerOptions {
  id?: string
  mode?: FileSystemPermissionMode
  startIn?: 'desktop' | 'documents' | 'downloads' | 'music' | 'pictures' | 'videos' | FileSystemHandle
}
interface Window {
  showDirectoryPicker?(options?: DirectoryPickerOptions): Promise<FileSystemDirectoryHandle>
}
interface DataTransferItem {
  getAsFileSystemHandle?(): Promise<FileSystemFileHandle | FileSystemDirectoryHandle | null>
}
interface FileSystemChangeRecord {
  readonly type: 'appeared' | 'disappeared' | 'modified' | 'moved' | 'unknown' | 'errored'
  readonly root: FileSystemHandle
  readonly changedHandle: FileSystemHandle | null
  readonly relativePathComponents: string[]
  readonly relativePathMovedFrom: string[] | null
}
declare class FileSystemObserver {
  constructor(callback: (records: FileSystemChangeRecord[], observer: FileSystemObserver) => void)
  observe(handle: FileSystemHandle, options?: { recursive?: boolean }): Promise<void>
  unobserve(handle: FileSystemHandle): void
  disconnect(): void
}
