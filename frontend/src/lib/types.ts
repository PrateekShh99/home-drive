export type ViewMode = 'grid' | 'list' | 'columns' | 'media';
export type SortField = 'name' | 'modified' | 'size' | 'kind';
export type SortDir = 'asc' | 'desc';

export type FileKind =
  | 'folder'
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'archive'
  | 'code'
  | 'text'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'executable'
  | 'other';

export interface SystemInfo {
  hostname: string;
  osName: string;
  osArch: string;
  separator: string;
  isWindows: boolean;
  driveCount: number;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  memoryTotalBytes: number;
  memoryUsedBytes: number;
  uptimeSeconds: number;
  authEnabled: boolean;
  restrictedRoots: boolean;
  version: string;
}

export interface QuickFolder {
  name: string;
  path: string;
}

export interface DriveInfo {
  id: string;
  label: string;
  mountPoint: string;
  fsType: string;
  diskKind: string;
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  isRemovable: boolean;
  isCloud: boolean;
  isMounted?: boolean;
  thumbnailsEnabled: boolean;
  quickFolders: QuickFolder[];
}

export interface Breadcrumb {
  label: string;
  path: string;
  isDrive: boolean;
}

export interface EntryInfo {
  name: string;
  path: string;
  parent: string;
  extension: string;
  isDir: boolean;
  isSymlink: boolean;
  isHidden: boolean;
  sizeBytes: number;
  childCount: number | null;
  modifiedAt: string | null;
  createdAt: string | null;
  modifiedMs: number;
  mime: string;
  kind: FileKind;
  tags: string[];
  isPinned: boolean;
  readonly: boolean;
}

export interface ListResponse {
  path: string;
  parent: string | null;
  driveId: string | null;
  driveLabel: string | null;
  breadcrumbs: Breadcrumb[];
  entries: EntryInfo[];
  totalCount: number;
  folderCount: number;
  fileCount: number;
  totalSizeBytes: number;
  elapsedMs: number;
}

export interface SearchResponse {
  query: string;
  root: string;
  results: EntryInfo[];
  scanned: number;
  truncated: boolean;
  elapsedMs: number;
}

export interface HashResponse {
  path: string;
  algorithm: string;
  hash: string;
  sizeBytes: number;
  elapsedMs: number;
}

export interface TextPreviewResponse {
  path: string;
  name: string;
  content: string;
  truncated: boolean;
  sizeBytes: number;
  lineCount: number;
  language: string;
}

export interface TagDef {
  id: string;
  name: string;
  color: string;
}

export interface PinItem {
  path: string;
  label: string;
  icon: string | null;
  addedAt: string;
}

export interface RecentItem {
  path: string;
  name: string;
  kind: FileKind;
  isDir: boolean;
  visitedAt: string;
}

export type CloudProvider =
  | 'gdrive'
  | 'onedrive'
  | 'dropbox'
  | 's3'
  | 'nextcloud'
  | 'webdav'
  | 'custom';

export interface CloudConnection {
  id: string;
  name: string;
  provider: CloudProvider;
  webUrl?: string | null;
  mountPath?: string | null;
  rcloneRemote?: string | null;
}

export type FolderBlueprint =
  | 'files'
  | 'books'
  | 'movies'
  | 'movies-poster'
  | 'music'
  | 'photos'
  | 'docs';

export interface AppSettings {
  deviceName?: string | null;
  driveAliases: Record<string, string>;
  hiddenDrives: string[];
  driveLinks: Record<string, string>;
  mediaRoots: string[];
  cloudConnections?: CloudConnection[];
  folderBlueprints?: Record<string, FolderBlueprint>;
  defaultView?: ViewMode | null;
  defaultSort?: SortField | null;
  defaultSortDir?: SortDir | null;
  gridDensity?: 'compact' | 'comfortable' | 'large' | null;
  showExtensions?: boolean | null;
  autoSubLang?: string | null;
  autoplayVideo?: boolean | null;
}

export interface StateData {
  tags: TagDef[];
  tagAssignments: Record<string, string[]>;
  pins: PinItem[];
  recents: RecentItem[];
  folderColors: Record<string, string>;
  settings?: AppSettings;
}

export interface ArchiveEntry {
  index: number;
  name: string;
  sizeBytes: number;
  isDir: boolean;
  isImage: boolean;
}

export interface ArchiveListResponse {
  path: string;
  totalCount: number;
  totalUncompressedBytes: number;
  truncated: boolean;
  entries: ArchiveEntry[];
}

export interface CacheStatsResponse {
  thumbFiles: number;
  thumbBytes: number;
}

export interface AudioTrack {
  index: number;
  streamIndex: number;
  codec: string;
  language: string;
  title: string;
  channels: number;
  browserSafe: boolean;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  kind: 'embedded' | 'external';
  trackIndex: number | null;
  filePath: string | null;
  codec: string;
}

export interface MediaProbe {
  durationSeconds: number;
  width: number;
  height: number;
  container: string;
  videoCodec: string;
  audioCodec: string;
  bitRate: number;
  directPlaySafe: boolean;
  videoBrowserSafe: boolean;
  audioBrowserSafe: boolean;
  recommendedMode: 'direct' | 'remux' | 'transcode-audio' | 'transcode';
  audioTracks: AudioTrack[];
  subtitles: SubtitleTrack[];
}

export interface RichMetadata {
  category: 'ebook' | 'video' | 'audio' | 'image' | 'archive' | 'code' | 'folder' | 'none';
  title?: string;
  author?: string;
  description?: string;
  publisher?: string;
  year?: string;
  language?: string;
  genre?: string;
  series?: string;
  isbn?: string;
  pages?: number;
  chapters?: number;
  durationSeconds?: number;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
  audioChannels?: number;
  audioTrackCount?: number;
  subtitleCount?: number;
  fps?: string;
  bitRate?: number;
  sampleRate?: number;
  artist?: string;
  album?: string;
  track?: string;
  camera?: string;
  lens?: string;
  iso?: string;
  aperture?: string;
  shutterSpeed?: string;
  focalLength?: string;
  dateTaken?: string;
  gps?: string;
  itemCount?: number;
  uncompressedBytes?: number;
  lineCount?: number;
  wordCount?: number;
  totalBytes?: number;
  fileCount?: number;
  folderCount?: number;
  truncated?: boolean;
}

export interface TaggedEntriesResponse {
  tag: TagDef;
  entries: EntryInfo[];
}

export type TabRoute =
  | { type: 'home' }
  | { type: 'browse'; path: string }
  | { type: 'media' }
  | { type: 'large' }
  | { type: 'recents' }
  | { type: 'tag'; tagId: string };

export interface ExplorerTab {
  id: string;
  title: string;
  route: TabRoute;
  history: TabRoute[];
  historyIndex: number;
}
