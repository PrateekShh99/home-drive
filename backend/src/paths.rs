use crate::models::{Breadcrumb, DriveInfo, QuickFolder};
use std::path::{Component, Path, PathBuf};
use sysinfo::{DiskKind, Disks};

#[cfg(not(windows))]
const IGNORED_FS_TYPES: &[&str] = &[
    "proc",
    "sysfs",
    "tmpfs",
    "devtmpfs",
    "devpts",
    "cgroup",
    "cgroup2",
    "pstore",
    "bpf",
    "debugfs",
    "tracefs",
    "securityfs",
    "hugetlbfs",
    "mqueue",
    "configfs",
    "fusectl",
    "autofs",
    "overlay",
    "squashfs",
    "nsfs",
    "rpc_pipefs",
];

#[cfg(not(windows))]
const IGNORED_MOUNT_PREFIXES: &[&str] = &[
    "/proc",
    "/sys",
    "/dev",
    "/run",
    "/snap",
    "/var/lib/docker",
    "/var/lib/containerd",
    "/boot/efi",
];

/// Normalizes a path string for consistent comparison / storage keys.
pub fn normalize_key(path: &Path) -> String {
    let cow = path.to_string_lossy();
    let raw = strip_verbatim_prefix(cow.as_ref());
    if cfg!(windows) {
        let mut s = raw.replace('/', "\\");
        if s.len() > 3 && s.ends_with('\\') {
            s.pop();
        }
        s.to_lowercase()
    } else {
        let mut s = raw.to_string();
        if s.len() > 1 && s.ends_with('/') {
            s.pop();
        }
        s
    }
}

pub fn display_path(path: &Path) -> String {
    let cow = path.to_string_lossy();
    let raw = strip_verbatim_prefix(cow.as_ref());
    if cfg!(windows) {
        let mut s = raw.replace('/', "\\");
        if s.len() == 2 && s.as_bytes()[1] == b':' {
            s.push('\\');
        }
        s
    } else {
        raw.to_string()
    }
}

fn strip_verbatim_prefix(s: &str) -> &str {
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return rest;
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return rest;
    }
    s
}

/// Lexically resolves `.` and `..` without touching disk (for non-existent target paths).
pub fn clean_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Prefix(p) => out.push(p.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            Component::Normal(c) => out.push(c),
        }
    }
    out
}

pub fn parse_allowed_roots() -> Vec<PathBuf> {
    let Ok(val) = std::env::var("HOMEDRIVE_ROOTS") else {
        return Vec::new();
    };
    val.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            let p = PathBuf::from(s);
            std::fs::canonicalize(&p)
                .map(|c| PathBuf::from(strip_verbatim_prefix(&c.to_string_lossy())))
                .unwrap_or_else(|_| clean_path(&p))
        })
        .collect()
}

pub fn parse_auto_roots() -> Vec<PathBuf> {
    let Ok(val) = std::env::var("HOMEDRIVE_AUTO_ROOTS") else {
        return Vec::new();
    };
    val.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| clean_path(Path::new(s)))
        .collect()
}

/// Discovers live mounted subdirectories under HOMEDRIVE_AUTO_ROOTS (e.g. CasaOS devmon USB mounts in /media/devmon).
#[cfg(target_os = "linux")]
pub fn discover_auto_mounts() -> Vec<PathBuf> {
    use std::os::unix::fs::MetadataExt;
    let parents = parse_auto_roots();
    if parents.is_empty() {
        return Vec::new();
    }
    let mut found = Vec::new();
    let mut seen = std::collections::HashSet::new();

    for parent in parents {
        let Ok(parent_meta) = std::fs::metadata(&parent) else {
            continue;
        };
        let parent_dev = parent_meta.dev();
        let Ok(rd) = std::fs::read_dir(&parent) else {
            continue;
        };
        for entry in rd.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') {
                continue;
            }
            let path = entry.path();
            let Ok(meta) = std::fs::metadata(&path) else {
                continue;
            };
            // Only treat genuine mountpoints (different st_dev than parent) as drives — never empty leftover dirs
            if meta.is_dir() && meta.dev() != parent_dev {
                let key = normalize_key(&path);
                if seen.insert(key) {
                    found.push(path);
                }
            }
        }
    }
    found.sort_by(|a, b| a.to_string_lossy().to_lowercase().cmp(&b.to_string_lossy().to_lowercase()));
    found
}

#[cfg(not(target_os = "linux"))]
pub fn discover_auto_mounts() -> Vec<PathBuf> {
    Vec::new()
}

pub fn effective_roots(allowed_roots: &[PathBuf]) -> Vec<PathBuf> {
    if allowed_roots.is_empty() {
        return Vec::new();
    }
    let mut all = allowed_roots.to_vec();
    let mut seen: std::collections::HashSet<String> = all.iter().map(|p| normalize_key(p)).collect();
    for m in discover_auto_mounts() {
        if seen.insert(normalize_key(&m)) {
            all.push(m);
        }
    }
    all
}

pub fn resolve_and_validate(raw: &str, allowed_roots: &[PathBuf]) -> Result<PathBuf, (u16, String)> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err((400, "Path cannot be empty".into()));
    }

    // Handle bare Windows drive letter like "D:" -> "D:\"
    let candidate_str = if cfg!(windows)
        && trimmed.len() == 2
        && trimmed.as_bytes()[0].is_ascii_alphabetic()
        && trimmed.as_bytes()[1] == b':'
    {
        format!(r"{}\", trimmed.to_uppercase())
    } else {
        trimmed.to_string()
    };

    let candidate = clean_path(Path::new(&candidate_str));
    if !candidate.is_absolute() {
        return Err((400, "Path must be absolute".into()));
    }

    let resolved = if candidate.exists() {
        let canon = std::fs::canonicalize(&candidate)
            .map_err(|e| (400, format!("Cannot access path: {e}")))?;
        PathBuf::from(strip_verbatim_prefix(&canon.to_string_lossy()))
    } else {
        candidate
    };

    let eff_roots = effective_roots(allowed_roots);
    if !eff_roots.is_empty() {
        let ok = eff_roots.iter().any(|root| path_is_within(&resolved, root));
        if !ok {
            return Err((403, "Path is outside allowed HOMEDRIVE_ROOTS".into()));
        }
    }

    Ok(resolved)
}

pub fn path_is_within(target: &Path, root: &Path) -> bool {
    let t = normalize_key(target);
    let r = normalize_key(root);
    if t == r {
        return true;
    }
    let sep = if cfg!(windows) { '\\' } else { '/' };
    if r.ends_with(sep) {
        t.starts_with(&r)
    } else {
        t.starts_with(&format!("{r}{sep}"))
    }
}

pub fn parse_no_thumb_roots() -> Vec<PathBuf> {
    let Ok(val) = std::env::var("HOMEDRIVE_NO_THUMB_ROOTS") else {
        return Vec::new();
    };
    val.split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            let p = PathBuf::from(s);
            std::fs::canonicalize(&p)
                .map(|c| {
                    let cow = c.to_string_lossy();
                    PathBuf::from(strip_verbatim_prefix(cow.as_ref()))
                })
                .unwrap_or_else(|_| clean_path(&p))
        })
        .collect()
}

pub fn is_cloud_mount(mount_point: &str, fs_type: &str, no_thumb_roots: &[PathBuf]) -> bool {
    let fs_l = fs_type.to_lowercase();
    if fs_l.contains("rclone")
        || fs_l.contains("gdrive")
        || fs_l.contains("s3fs")
        || fs_l.contains("sshfs")
        || fs_l.contains("webdav")
        || fs_l.contains("davfs")
    {
        return true;
    }
    let mp_l = mount_point.to_lowercase();
    if mp_l.contains("google_drive")
        || mp_l.contains("google-drive")
        || mp_l.contains("gdrive")
        || mp_l.contains("rclone")
        || mp_l.contains("onedrive")
        || mp_l.contains("dropbox")
    {
        return true;
    }
    let p = Path::new(mount_point);
    no_thumb_roots.iter().any(|r| path_is_within(p, r))
}

/// Checks whether a cloud mount directory actually has a live FUSE/network mount (Linux) or non-empty contents.
fn is_cloud_path_mounted(mount_point: &Path) -> bool {
    #[cfg(target_os = "linux")]
    {
        if let Ok(mounts) = std::fs::read_to_string("/proc/mounts") {
            let target = normalize_key(mount_point);
            for line in mounts.lines() {
                let mut cols = line.split_whitespace();
                let _dev = cols.next();
                let Some(mp) = cols.next() else { continue };
                let fs = cols.next().unwrap_or("");
                let unescaped = mp.replace("\\040", " ").replace("\\011", "\t");
                if normalize_key(Path::new(&unescaped)) == target {
                    let fs_l = fs.to_lowercase();
                    if fs_l.contains("fuse")
                        || fs_l.contains("rclone")
                        || fs_l.contains("s3fs")
                        || fs_l.contains("sshfs")
                        || fs_l.contains("davfs")
                        || fs_l.contains("cifs")
                        || fs_l.contains("nfs")
                    {
                        return true;
                    }
                }
            }
        }
    }
    // Also treat non-empty directory as mounted (covers bind mounts from host rclone mounts)
    std::fs::read_dir(mount_point)
        .map(|mut rd| rd.next().is_some())
        .unwrap_or(false)
}

fn parse_drive_labels() -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    let Ok(val) = std::env::var("HOMEDRIVE_DRIVE_LABELS") else {
        return map;
    };
    for pair in val.split(',') {
        let Some((k, v)) = pair.split_once(':') else {
            continue;
        };
        let key = k.trim();
        let label = v.trim();
        if !key.is_empty() && !label.is_empty() {
            map.insert(normalize_key(Path::new(key)), label.to_string());
        }
    }
    map
}

pub fn list_drives(allowed_roots: &[PathBuf], no_thumb_roots: &[PathBuf]) -> Vec<DriveInfo> {
    let disks = Disks::new_with_refreshed_list();
    let custom_labels = parse_drive_labels();
    let mut drives = Vec::new();
    let mut seen = std::collections::HashSet::new();

    let eff_roots = effective_roots(allowed_roots);
    if !eff_roots.is_empty() {
        let auto_keys: std::collections::HashSet<String> = discover_auto_mounts()
            .into_iter()
            .map(|p| normalize_key(&p))
            .collect();
        for root in &eff_roots {
            let key = normalize_key(root);
            if !seen.insert(key.clone()) {
                continue;
            }
            let matching_disk = disks
                .list()
                .iter()
                .filter(|d| path_is_within(root, d.mount_point()))
                .max_by_key(|d| d.mount_point().to_string_lossy().len());

            let (fs_type, disk_kind, total, avail, removable) = match matching_disk {
                Some(d) => (
                    d.file_system().to_string_lossy().to_string(),
                    kind_label(d.kind()).to_string(),
                    d.total_space(),
                    d.available_space(),
                    d.is_removable() || auto_keys.contains(&key),
                ),
                None => ("".into(), "Mount".into(), 0, 0, auto_keys.contains(&key)),
            };

            let mount_str = display_path(root);
            let is_cloud = is_cloud_mount(&mount_str, &fs_type, no_thumb_roots);
            let label = custom_labels.get(&key).cloned().unwrap_or_else(|| {
                root.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| mount_str.clone())
            });

            drives.push(DriveInfo {
                id: key,
                label,
                mount_point: mount_str,
                fs_type: if fs_type.is_empty() { "FS".into() } else { fs_type },
                disk_kind: if is_cloud { "Cloud".into() } else { disk_kind },
                total_bytes: total,
                available_bytes: avail,
                used_bytes: total.saturating_sub(avail),
                is_removable: removable,
                is_cloud,
                is_mounted: if is_cloud { is_cloud_path_mounted(root) } else { true },
                thumbnails_enabled: !is_cloud,
                // Never hit remote FUSE/rclone APIs just to render landing-page chips
                quick_folders: if is_cloud {
                    Vec::new()
                } else {
                    read_quick_folders(root, &eff_roots)
                },
            });
        }
        drives.sort_by(|a, b| a.mount_point.to_lowercase().cmp(&b.mount_point.to_lowercase()));
        return drives;
    }

    for disk in disks.list() {
        let mp = disk.mount_point();
        let mp_str = display_path(mp);
        let fs = disk.file_system().to_string_lossy().to_lowercase();

        #[cfg(not(windows))]
        {
            if IGNORED_FS_TYPES.contains(&fs.as_str()) {
                continue;
            }
            if IGNORED_MOUNT_PREFIXES
                .iter()
                .any(|p| mp_str == *p || mp_str.starts_with(&format!("{p}/")))
            {
                continue;
            }
            if disk.total_space() == 0 {
                continue;
            }
        }

        let key = normalize_key(mp);
        if !seen.insert(key.clone()) {
            continue;
        }

        let raw_name = disk.name().to_string_lossy().trim().to_string();
        let label = make_drive_label(&raw_name, &mp_str);
        let total = disk.total_space();
        let avail = disk.available_space();
        let is_cloud = is_cloud_mount(&mp_str, &fs, no_thumb_roots);

        drives.push(DriveInfo {
            id: key,
            label,
            mount_point: mp_str,
            fs_type: if fs.is_empty() {
                "FS".into()
            } else {
                fs.to_uppercase()
            },
            disk_kind: if is_cloud {
                "Cloud".into()
            } else {
                kind_label(disk.kind()).to_string()
            },
            total_bytes: total,
            available_bytes: avail,
            used_bytes: total.saturating_sub(avail),
            is_removable: disk.is_removable(),
            is_cloud,
            is_mounted: if is_cloud { is_cloud_path_mounted(mp) } else { true },
            thumbnails_enabled: !is_cloud,
            quick_folders: if is_cloud { Vec::new() } else { read_quick_folders(mp, allowed_roots) },
        });
    }

    drives.sort_by(|a, b| a.mount_point.to_lowercase().cmp(&b.mount_point.to_lowercase()));
    drives
}

fn kind_label(kind: DiskKind) -> &'static str {
    match kind {
        DiskKind::SSD => "SSD",
        DiskKind::HDD => "HDD",
        DiskKind::Unknown(_) => "Drive",
    }
}

fn make_drive_label(raw_name: &str, mount_point: &str) -> String {
    if cfg!(windows) {
        let letter = mount_point.trim_end_matches('\\');
        if raw_name.is_empty() {
            format!("Local Disk ({letter})")
        } else {
            format!("{raw_name} ({letter})")
        }
    } else if !raw_name.is_empty() && !raw_name.starts_with("/dev/") {
        raw_name.to_string()
    } else if mount_point == "/" {
        "System Root".into()
    } else {
        Path::new(mount_point)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| mount_point.to_string())
    }
}

fn read_quick_folders(mount: &Path, skip_roots: &[PathBuf]) -> Vec<QuickFolder> {
    let Ok(rd) = std::fs::read_dir(mount) else {
        return Vec::new();
    };
    let mount_key = normalize_key(mount);
    let skip_keys: std::collections::HashSet<String> = skip_roots
        .iter()
        .map(|r| normalize_key(r))
        .filter(|k| k != &mount_key)
        .collect();
    let mut folders: Vec<QuickFolder> = rd
        .flatten()
        .filter_map(|e| {
            let child_path = e.path();
            if skip_keys.contains(&normalize_key(&child_path)) {
                return None;
            }
            let name = e.file_name().to_string_lossy().to_string();
            if name.starts_with('.')
                || name.starts_with('$')
                || matches!(
                    name.as_str(),
                    "System Volume Information"
                        | "Recovery"
                        | "PerfLogs"
                        | "lost+found"
                        | "Windows"
                        | "Config.Msi"
                        | "__pycache__"
                        | "node_modules"
                        | "target"
                )
            {
                return None;
            }
            let meta = std::fs::symlink_metadata(&child_path).ok()?;
            if !meta.is_dir() || crate::fs_ops::is_hidden_entry(&name, &meta) {
                return None;
            }
            Some(QuickFolder {
                name,
                path: display_path(&child_path),
            })
        })
        .collect();
    folders.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    folders.truncate(5);
    folders
}

pub fn find_drive_for_path(path: &Path, drives: &[DriveInfo]) -> Option<DriveInfo> {
    drives
        .iter()
        .filter(|d| path_is_within(path, Path::new(&d.mount_point)))
        .max_by_key(|d| d.mount_point.len())
        .cloned()
}

pub fn build_breadcrumbs(path: &Path, drives: &[DriveInfo]) -> Vec<Breadcrumb> {
    let mut crumbs = Vec::new();
    let drive = find_drive_for_path(path, drives);

    if let Some(d) = drive {
        let root = Path::new(&d.mount_point);
        crumbs.push(Breadcrumb {
            label: d.label.clone(),
            path: d.mount_point.clone(),
            is_drive: true,
        });

        let full_str = display_path(path);
        let root_str = display_path(root);
        let sep = if cfg!(windows) { '\\' } else { '/' };

        let rel = if normalize_key(path) == normalize_key(root) {
            ""
        } else {
            let trimmed = full_str
                .get(root_str.len()..)
                .unwrap_or("")
                .trim_start_matches(sep);
            trimmed
        };

        let mut acc = PathBuf::from(&root_str);
        for seg in rel.split(sep).filter(|s| !s.is_empty()) {
            acc.push(seg);
            crumbs.push(Breadcrumb {
                label: seg.to_string(),
                path: display_path(&acc),
                is_drive: false,
            });
        }
        return crumbs;
    }

    // Fallback if no matching drive
    let full = display_path(path);
    let sep = if cfg!(windows) { '\\' } else { '/' };
    let mut acc = PathBuf::new();
    for (i, comp) in path.components().enumerate() {
        acc.push(comp.as_os_str());
        let label = match comp {
            Component::Prefix(p) => p.as_os_str().to_string_lossy().to_string(),
            Component::RootDir => {
                if cfg!(windows) {
                    continue;
                }
                "/".to_string()
            }
            _ => comp.as_os_str().to_string_lossy().to_string(),
        };
        if !label.is_empty() && !(i == 0 && label == sep.to_string() && cfg!(windows)) {
            crumbs.push(Breadcrumb {
                label,
                path: display_path(&acc),
                is_drive: i == 0,
            });
        }
    }
    if crumbs.is_empty() {
        crumbs.push(Breadcrumb {
            label: full.clone(),
            path: full,
            is_drive: true,
        });
    }
    crumbs
}

pub fn parent_path(path: &Path, allowed_roots: &[PathBuf]) -> Option<String> {
    let eff_roots = effective_roots(allowed_roots);
    if !eff_roots.is_empty()
        && eff_roots
            .iter()
            .any(|r| normalize_key(r) == normalize_key(path))
    {
        return None;
    }
    let parent = path.parent()?;
    if !eff_roots.is_empty() && !eff_roots.iter().any(|r| path_is_within(parent, r)) {
        return None;
    }
    let p_str = display_path(parent);
    if p_str == display_path(path) {
        return None;
    }
    Some(p_str)
}
