use crate::models::{PinItem, RecentItem, StateData, TagDef};
use crate::paths::normalize_key;
use chrono::Utc;
use std::path::{Path, PathBuf};
use tokio::sync::RwLock;
use uuid::Uuid;

pub struct StateStore {
    file_path: PathBuf,
    inner: RwLock<StateData>,
}

impl StateStore {
    pub fn load(data_dir: &Path) -> Self {
        let _ = std::fs::create_dir_all(data_dir);
        let file_path = data_dir.join("state.json");
        let data = std::fs::read_to_string(&file_path)
            .ok()
            .and_then(|txt| serde_json::from_str::<StateData>(&txt).ok())
            .unwrap_or_default();

        Self {
            file_path,
            inner: RwLock::new(data),
        }
    }

    async fn persist(&self, data: &StateData) -> Result<(), String> {
        let json = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
        let tmp = self.file_path.with_extension("json.tmp");
        tokio::fs::write(&tmp, json)
            .await
            .map_err(|e| e.to_string())?;
        tokio::fs::rename(&tmp, &self.file_path)
            .await
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub async fn snapshot(&self) -> StateData {
        self.inner.read().await.clone()
    }

    pub async fn create_tag(&self, name: String, color: String) -> Result<TagDef, String> {
        let mut guard = self.inner.write().await;
        let id = name
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let id = if id.is_empty() || guard.tags.iter().any(|t| t.id == id) {
            format!("tag-{}", &Uuid::new_v4().to_string()[..8])
        } else {
            id
        };
        let tag = TagDef {
            id,
            name: name.trim().to_string(),
            color,
        };
        guard.tags.push(tag.clone());
        self.persist(&guard).await?;
        Ok(tag)
    }

    pub async fn delete_tag(&self, tag_id: &str) -> Result<StateData, String> {
        let mut guard = self.inner.write().await;
        guard.tags.retain(|t| t.id != tag_id);
        for list in guard.tag_assignments.values_mut() {
            list.retain(|id| id != tag_id);
        }
        guard.tag_assignments.retain(|_, list| !list.is_empty());
        self.persist(&guard).await?;
        Ok(guard.clone())
    }

    pub async fn assign_tag(
        &self,
        path: &Path,
        tag_id: &str,
        assigned: bool,
    ) -> Result<Vec<String>, String> {
        let mut guard = self.inner.write().await;
        if assigned && !guard.tags.iter().any(|t| t.id == tag_id) {
            return Err("Tag not found".into());
        }
        let key = normalize_key(path);
        let list = guard.tag_assignments.entry(key.clone()).or_default();
        if assigned {
            if !list.iter().any(|id| id == tag_id) {
                list.push(tag_id.to_string());
            }
        } else {
            list.retain(|id| id != tag_id);
        }
        let result = list.clone();
        if result.is_empty() {
            guard.tag_assignments.remove(&key);
        }
        self.persist(&guard).await?;
        Ok(result)
    }

    pub async fn add_pin(
        &self,
        display: String,
        path: &Path,
        label: String,
        icon: Option<String>,
    ) -> Result<Vec<PinItem>, String> {
        let mut guard = self.inner.write().await;
        let key = normalize_key(path);
        if !guard
            .pins
            .iter()
            .any(|p| normalize_key(Path::new(&p.path)) == key)
        {
            guard.pins.push(PinItem {
                path: display,
                label,
                icon,
                added_at: Utc::now().to_rfc3339(),
            });
            self.persist(&guard).await?;
        }
        Ok(guard.pins.clone())
    }

    pub async fn remove_pin(&self, path: &Path) -> Result<Vec<PinItem>, String> {
        let mut guard = self.inner.write().await;
        let key = normalize_key(path);
        guard
            .pins
            .retain(|p| normalize_key(Path::new(&p.path)) != key);
        self.persist(&guard).await?;
        Ok(guard.pins.clone())
    }

    pub async fn push_recent(
        &self,
        display: String,
        path: &Path,
        name: String,
        kind: String,
        is_dir: bool,
    ) -> Result<Vec<RecentItem>, String> {
        let mut guard = self.inner.write().await;
        let key = normalize_key(path);
        guard
            .recents
            .retain(|r| normalize_key(Path::new(&r.path)) != key);
        guard.recents.insert(
            0,
            RecentItem {
                path: display,
                name,
                kind,
                is_dir,
                visited_at: Utc::now().to_rfc3339(),
            },
        );
        guard.recents.truncate(40);
        self.persist(&guard).await?;
        Ok(guard.recents.clone())
    }

    pub async fn update_settings(
        &self,
        settings: crate::models::AppSettings,
    ) -> Result<crate::models::AppSettings, String> {
        let mut guard = self.inner.write().await;
        guard.settings = settings;
        let out = guard.settings.clone();
        self.persist(&guard).await?;
        Ok(out)
    }

    pub async fn clear_recents(&self) -> Result<Vec<RecentItem>, String> {
        let mut guard = self.inner.write().await;
        guard.recents.clear();
        self.persist(&guard).await?;
        Ok(Vec::new())
    }

    pub async fn set_folder_color(
        &self,
        path: &Path,
        color: Option<String>,
    ) -> Result<std::collections::HashMap<String, String>, String> {
        let mut guard = self.inner.write().await;
        let key = normalize_key(path);
        match color.as_deref().map(str::trim) {
            Some(c) if !c.is_empty() && c != "blue" => {
                guard.folder_colors.insert(key, c.to_string());
            }
            _ => {
                guard.folder_colors.remove(&key);
            }
        }
        let result = guard.folder_colors.clone();
        self.persist(&guard).await?;
        Ok(result)
    }

    pub async fn remove_path_refs(&self, path: &Path) {
        let mut guard = self.inner.write().await;
        let key = normalize_key(path);
        let changed_tags = guard.tag_assignments.remove(&key).is_some();
        let changed_colors = guard.folder_colors.remove(&key).is_some();
        let before_pins = guard.pins.len();
        guard
            .pins
            .retain(|p| normalize_key(Path::new(&p.path)) != key);
        let before_recents = guard.recents.len();
        guard
            .recents
            .retain(|r| normalize_key(Path::new(&r.path)) != key);
        if changed_tags
            || changed_colors
            || guard.pins.len() != before_pins
            || guard.recents.len() != before_recents
        {
            let _ = self.persist(&guard).await;
        }
    }
}
