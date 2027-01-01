use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub hostname: String,
    pub os_name: String,
    pub os_arch: String,
    pub separator: String,
    pub is_windows: bool,
    pub drive_count: usize,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub memory_total_bytes: u64,
    pub memory_used_bytes: u64,
    pub uptime_seconds: u64,
    pub auth_enabled: bool,
    pub restricted_roots: bool,
    pub version: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickFolder {
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriveInfo {
    pub id: String,
    pub label: String,
    pub mount_point: String,
    pub fs_type: String,
    pub disk_kind: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub used_bytes: u64,
    pub is_removable: bool,
    pub is_cloud: bool,
    pub is_mounted: bool,
    pub thumbnails_enabled: bool,
    pub quick_folders: Vec<QuickFolder>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Breadcrumb {
    pub label: String,
    pub path: String,
    pub is_drive: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryInfo {
    pub name: String,
    pub path: String,
    pub parent: String,
    pub extension: String,
    pub is_dir: bool,
    pub is_symlink: bool,
    pub is_hidden: bool,
    pub size_bytes: u64,
    pub child_count: Option<usize>,
    pub modified_at: Option<String>,
    pub created_at: Option<String>,
    pub modified_ms: i64,
    pub mime: String,
    pub kind: String,
    pub tags: Vec<String>,
    pub is_pinned: bool,
    pub readonly: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListResponse {
    pub path: String,
    pub parent: Option<String>,
    pub drive_id: Option<String>,
    pub drive_label: Option<String>,
    pub breadcrumbs: Vec<Breadcrumb>,
    pub entries: Vec<EntryInfo>,
    pub total_count: usize,
    pub folder_count: usize,
    pub file_count: usize,
    pub total_size_bytes: u64,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub query: String,
    pub root: String,
    pub results: Vec<EntryInfo>,
    pub scanned: usize,
    pub truncated: bool,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HashResponse {
    pub path: String,
    pub algorithm: String,
    pub hash: String,
    pub size_bytes: u64,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextPreviewResponse {
    pub path: String,
    pub name: String,
    pub content: String,
    pub truncated: bool,
    pub size_bytes: u64,
    pub line_count: usize,
    pub language: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagDef {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinItem {
    pub path: String,
    pub label: String,
    pub icon: Option<String>,
    pub added_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentItem {
    pub path: String,
    pub name: String,
    pub kind: String,
    pub is_dir: bool,
    pub visited_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct CloudConnection {
    pub id: String,
    pub name: String,
    /// "gdrive" | "onedrive" | "dropbox" | "s3" | "nextcloud" | "webdav" | "custom"
    pub provider: String,
    pub web_url: Option<String>,
    pub mount_path: Option<String>,
    pub rclone_remote: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub device_name: Option<String>,
    /// Normalized mount point -> custom label
    pub drive_aliases: HashMap<String, String>,
    /// Normalized mount points hidden from Home & Sidebar
    pub hidden_drives: Vec<String>,
    /// Normalized mount point -> external web URL (e.g. https://drive.google.com)
    pub drive_links: HashMap<String, String>,
    /// Custom folders scanned by the Media tab (empty = all local drives)
    pub media_roots: Vec<String>,
    /// User-configured cloud links & rclone remotes
    pub cloud_connections: Vec<CloudConnection>,
    /// Normalized folder path -> layout blueprint ("files" | "books" | "movies" | "movies-poster" | "music" | "photos" | "docs")
    pub folder_blueprints: HashMap<String, String>,
    pub default_view: Option<String>,
    pub default_sort: Option<String>,
    pub default_sort_dir: Option<String>,
    pub grid_density: Option<String>,
    pub show_extensions: Option<bool>,
    pub auto_sub_lang: Option<String>,
    pub autoplay_video: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StateData {
    pub tags: Vec<TagDef>,
    /// Normalized path string -> list of tag IDs
    pub tag_assignments: HashMap<String, Vec<String>>,
    pub pins: Vec<PinItem>,
    pub recents: Vec<RecentItem>,
    /// Normalized folder path -> color preset id ("purple" | "green" | etc.)
    #[serde(default)]
    pub folder_colors: HashMap<String, String>,
    #[serde(default)]
    pub settings: AppSettings,
}

impl Default for StateData {
    fn default() -> Self {
        Self {
            tags: vec![
                TagDef {
                    id: "favorites".into(),
                    name: "Favorites".into(),
                    color: "#f59e0b".into(),
                },
                TagDef {
                    id: "work".into(),
                    name: "Work".into(),
                    color: "#3b82f6".into(),
                },
                TagDef {
                    id: "media".into(),
                    name: "Media".into(),
                    color: "#a855f7".into(),
                },
                TagDef {
                    id: "important".into(),
                    name: "Important".into(),
                    color: "#ef4444".into(),
                },
                TagDef {
                    id: "archive".into(),
                    name: "Archive".into(),
                    color: "#10b981".into(),
                },
            ],
            tag_assignments: HashMap::new(),
            pins: Vec::new(),
            recents: Vec::new(),
            folder_colors: HashMap::new(),
            settings: AppSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UploadResult {
    pub uploaded: Vec<EntryInfo>,
    pub count: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PathBody {
    pub path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MkdirBody {
    pub parent: String,
    pub name: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RenameBody {
    pub path: String,
    pub new_path: Option<String>,
    pub new_name: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CopyBody {
    pub sources: Vec<String>,
    pub destination: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MoveBody {
    pub sources: Vec<String>,
    pub destination: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteBody {
    pub paths: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTagBody {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssignTagBody {
    pub path: String,
    pub tag_id: String,
    pub assigned: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddPinBody {
    pub path: String,
    pub label: Option<String>,
    pub icon: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddRecentBody {
    pub path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderColorBody {
    pub path: String,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveEntry {
    pub index: usize,
    pub name: String,
    pub size_bytes: u64,
    pub is_dir: bool,
    pub is_image: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArchiveListResponse {
    pub path: String,
    pub total_count: usize,
    pub total_uncompressed_bytes: u64,
    pub truncated: bool,
    pub entries: Vec<ArchiveEntry>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStatsResponse {
    pub thumb_files: usize,
    pub thumb_bytes: u64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtractArchiveBody {
    pub path: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaggedEntriesResponse {
    pub tag: TagDef,
    pub entries: Vec<EntryInfo>,
}
