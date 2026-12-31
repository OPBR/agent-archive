// Agent Archive — Tauri backend (v0.2)
//
// Design: the Rust side is deliberately thin. It owns only what a browser
// cannot do — reading local files, and owning the local SQLite cache.
// Parsing lives in TypeScript (src/lib/parsers/*), the single source of
// truth, so a format change is fixed in one place.
//
// Commands:
//   list_log_files      — enumerate allow-listed agent logs + change stamps
//   read_log_file       — read one allow-listed log (read-only, 50 MB cap)
//   load_cache_snapshot — summaries + per-source parse state
//   cache_sessions      — write one batch of parsed summaries/search text
//   prune_cache         — drop cache rows for sources that disappeared
//   search_messages     — message-level FTS5 search
//   write_export        — write frontend-generated Markdown into a chosen folder
//   set_tray_locale     — update the tray menu labels when the UI language changes
//
// Privacy: no telemetry, no API keys, no session uploads. The updater plugin
// contacts the Cloudflare R2 mirror first, with GitHub Releases as a fallback,
// once at launch and again only when the user explicitly checks or installs an
// update; session data is never sent. The SQLite cache lives in the app's
// local data directory and contains only the user's own session text, exactly
// as it appears in their local logs. It is disposable and can be deleted at any
// time.
//
// Lifecycle: closing the main window hides it to the system tray when the tray
// is available; the tray menu can restore it or quit the process. A second
// launch focuses the existing window instead of starting another instance.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod chat;
mod workspace_git;

use portable_pty::{ChildKiller, CommandBuilder, MasterPty, NativePtySystem, PtySize, PtySystem};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent};
use walkdir::WalkDir;

const DB_SCHEMA_VERSION: i64 = 4;
const SNAPSHOT_DB_SCHEMA_VERSION: i64 = 1;
const DEFAULT_SNAPSHOT_MAX_BYTES: i64 = 2 * 1024 * 1024 * 1024;
const MAX_FILE_BYTES: u64 = 50 * 1024 * 1024;
const MAX_MESSAGE_CHARS: usize = 16_000;
const TERMINAL_TOOLS: &[&str] = &[
    "claude", "codex", "opencode", "kimi", "gemini", "copilot", "grok",
];
static TERMINAL_COUNTER: AtomicU64 = AtomicU64::new(1);

fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LogFile {
    agent: String,
    path: String,
    stamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    witness: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    meta_path: Option<String>,
    /// On-disk size of a file-backed source, in bytes.
    #[serde(skip_serializing_if = "Option::is_none")]
    size_bytes: Option<i64>,
    /// On-disk size of an optional sidecar file, in bytes.
    #[serde(skip_serializing_if = "Option::is_none")]
    meta_bytes: Option<i64>,
    /// Physical database path for SQLite-backed virtual sources.
    #[serde(skip_serializing_if = "Option::is_none")]
    database_path: Option<String>,
    /// On-disk size of the physical SQLite database, in bytes.
    #[serde(skip_serializing_if = "Option::is_none")]
    database_bytes: Option<i64>,
    /// True for a source that only exists in the local snapshot store.
    #[serde(default, skip_serializing_if = "is_false")]
    snapshot: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotSettings {
    auto_enabled: bool,
    max_bytes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotStats {
    count: i64,
    source_bytes: i64,
    stored_bytes: i64,
    updated_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotSaveInput {
    source_key: String,
    agent: String,
    #[serde(default)]
    sidecar_path: Option<String>,
    original_stamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnapshotBatchResult {
    saved_keys: Vec<String>,
    skipped: usize,
    paused_by_limit: bool,
    stored_bytes: i64,
    max_bytes: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionSummaryRow {
    source_key: String,
    // The frontend SessionSummary uses `id`, while the cache column is
    // `session_id`; keep the JSON contract aligned with SessionSummary.
    #[serde(rename = "id")]
    session_id: String,
    agent: String,
    title: String,
    project: String,
    cwd: String,
    started_at: String,
    updated_at: String,
    message_count: i64,
    user_message_count: i64,
    code_block_count: i64,
    file_path: String,
    source_stamp: String,
    parser_version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SourceStateRow {
    source_key: String,
    source_stamp: String,
    parser_version: i64,
    ok: bool,
    skipped_lines: i64,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheSnapshot {
    summaries: Vec<SessionSummaryRow>,
    sources: Vec<SourceStateRow>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheSession {
    #[serde(default)]
    user_times: Vec<Option<i64>>,
    session_id: String,
    agent: String,
    title: String,
    project: String,
    cwd: String,
    started_at: String,
    updated_at: String,
    message_count: i64,
    user_message_count: i64,
    #[serde(default)]
    code_block_count: i64,
    file_path: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachedMessage {
    message_id: String,
    message_index: i64,
    role: String,
    text: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheWrite {
    source_key: String,
    source_stamp: String,
    parser_version: i64,
    ok: bool,
    #[serde(default)]
    skipped_lines: i64,
    session: Option<CacheSession>,
    #[serde(default)]
    messages: Vec<CachedMessage>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MessageHit {
    session_id: String,
    message_id: String,
    message_index: i64,
    score: f64,
    /// Safe HTML: escaped text with <mark> around matches.
    snippet: String,
    title: String,
    agent: String,
}

fn home_dir() -> PathBuf {
    // On Windows, prefer USERPROFILE: shells like Git Bash export HOME as a
    // POSIX path ("/c/Users/x") that does not resolve for native code.
    #[cfg(windows)]
    {
        if let Some(h) = std::env::var_os("USERPROFILE") {
            return PathBuf::from(h);
        }
    }
    std::env::var_os("HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("USERPROFILE").map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn grok_home() -> PathBuf {
    std::env::var_os("GROK_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| home_dir().join(".grok"))
}

fn source_roots() -> Vec<(&'static str, PathBuf)> {
    let home = home_dir();
    let mut roots: Vec<(&'static str, PathBuf)> = vec![
        ("claude-code", home.join(".claude").join("projects")),
        ("codex", home.join(".codex").join("sessions")),
        ("grok-build", home.join(".cursor").join("projects")),
        ("grok-build", grok_home().join("sessions")),
        ("antigravity", home.join(".gemini")),
        ("workbuddy", home.join(".workbuddy").join("projects")),
        ("openclaw", home.join(".openclaw").join("agents")),
        ("codebuddy", home.join(".codebuddy").join("projects")),
        ("kimi", home.join(".kimi-code").join("sessions")),
    ];
    add_variant_roots(&mut roots, &home, "workbuddy", ".workbuddy", "projects");
    add_variant_roots(&mut roots, &home, "openclaw", ".openclaw", "agents");
    add_variant_roots(&mut roots, &home, "codebuddy", ".codebuddy", "projects");
    roots.retain(|(_, root)| root.is_dir());
    roots
}

/// Some agents keep per-install data in ~/.<name>-<variant> (for example
/// ~/.workbuddy-ai and ~/.openclaw-autoclaw). Discover those roots without
/// walking the whole home directory; backups and key fallbacks are skipped.
fn add_variant_roots(
    roots: &mut Vec<(&'static str, PathBuf)>,
    home: &Path,
    agent: &'static str,
    prefix: &str,
    sub: &str,
) {
    let Ok(entries) = fs::read_dir(home) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !name.starts_with(prefix) || name.contains("backup") || name.contains("fallback") {
            continue;
        }
        let candidate = entry.path().join(sub);
        if candidate.is_dir() && !roots.iter().any(|(_, root)| root == &candidate) {
            roots.push((agent, candidate));
        }
    }
}

/// Resolve `.` and `..` lexically without touching the filesystem. This keeps
/// symlinked agent directories working while making `..` segments unable to
/// escape the home directory.
fn normalize_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for component in path.components() {
        match component {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

fn is_allowed_log(path: &Path) -> bool {
    is_allowed_log_in(&home_dir(), path)
}

fn is_allowed_grok_log_in(home: &Path, path: &Path) -> bool {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        name.as_str(),
        "updates.jsonl" | "chat_history.jsonl" | "summary.json"
    ) {
        return false;
    }
    if path
        .components()
        .any(|c| c.as_os_str().eq_ignore_ascii_case("subagents"))
    {
        return false;
    }
    let home_grok = normalize_path(&home.join(".grok").join("sessions"));
    if path.strip_prefix(&home_grok).is_ok() {
        return true;
    }
    if let Some(env_home) = std::env::var_os("GROK_HOME") {
        let env_root = normalize_path(&PathBuf::from(env_home).join("sessions"));
        if path.strip_prefix(&env_root).is_ok() {
            return true;
        }
    }
    false
}

fn is_allowed_log_in(home: &Path, path: &Path) -> bool {
    let home = normalize_path(home);
    let path = normalize_path(path);
    if is_allowed_grok_log_in(&home, &path) {
        return true;
    }
    let Ok(relative) = path.strip_prefix(&home) else {
        return false;
    };
    let Some(first) = relative.components().next() else {
        return false;
    };
    let dir = first.as_os_str().to_string_lossy().to_ascii_lowercase();
    // Grok has its own narrower allow-list above; do not fall through to the
    // generic .jsonl rule for its directory.
    if dir == ".grok" || !is_allowed_agent_dir(&dir) {
        return false;
    }
    let file = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let under_chats = path
        .components()
        .any(|c| c.as_os_str().eq_ignore_ascii_case("chats"));
    let gemini_chat = dir == ".gemini"
        && under_chats
        && file.starts_with("session-")
        && (file.ends_with(".json") || file.ends_with(".jsonl"));
    file.ends_with(".jsonl")
        || (dir == ".dsh" && file.ends_with(".jsonl.zstd"))
        || (dir == ".copilot" && file == "session-store.db")
        || gemini_chat
}

/// Exact agent directory names, plus `-variant` suffixes for tools that keep
/// per-install data (for example `.workbuddy-ai` and `.kimi-code`).
fn is_allowed_agent_dir(dir: &str) -> bool {
    matches!(
        dir,
        ".claude" | ".codex" | ".cursor" | ".gemini" | ".grok" | ".dsh" | ".copilot"
    ) || [".workbuddy", ".openclaw", ".codebuddy", ".kimi"]
        .iter()
        .any(|prefix| {
            dir == *prefix
                || dir
                    .strip_prefix(prefix)
                    .is_some_and(|rest| rest.starts_with('-'))
        })
}

fn is_skipped_walk_dir(name: &std::ffi::OsStr) -> bool {
    matches!(
        name.to_string_lossy().as_ref(),
        "node_modules" | ".git" | "target" | "dist" | "build"
    )
}

/// Walk one source root without descending into dependency/build directories.
fn walk_entries(root: &Path) -> impl Iterator<Item = walkdir::DirEntry> {
    WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            entry.file_type().is_file() || !is_skipped_walk_dir(entry.file_name())
        })
        .flatten()
}

/// Gemini CLI keeps resumeable chats under ~/.gemini/tmp/<slug>/chats/. They
/// are plain JSON documents, so they are listed explicitly rather than through
/// the generic .jsonl scan.
fn list_gemini_files() -> Vec<PathBuf> {
    let root = home_dir().join(".gemini").join("tmp");
    if !root.is_dir() {
        return Vec::new();
    }
    walk_entries(&root)
        .filter(|entry| entry.file_type().is_file())
        .map(|entry| entry.into_path())
        .filter(|path| {
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            let parent = path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("");
            parent.eq_ignore_ascii_case("chats")
                && name.starts_with("session-")
                && (name.ends_with(".json") || name.ends_with(".jsonl"))
        })
        .collect()
}

/// DeepSeek Harness stores one directory per session, with a generation number
/// in the file name (`session.v3.jsonl.zstd`). Pick the newest generation per
/// directory so old copies are not shown twice.
fn list_dsh_files() -> Vec<PathBuf> {
    let root = home_dir().join(".dsh").join("sessions");
    if !root.is_dir() {
        return Vec::new();
    }
    let mut by_dir: BTreeMap<PathBuf, Vec<PathBuf>> = BTreeMap::new();
    for entry in walk_entries(&root) {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        if !name.starts_with("session") || name == "session.lock" {
            continue;
        }
        if name.ends_with(".jsonl") || name.ends_with(".jsonl.zstd") {
            if let Some(parent) = path.parent() {
                by_dir
                    .entry(parent.to_path_buf())
                    .or_default()
                    .push(path.to_path_buf());
            }
        }
    }
    by_dir
        .into_values()
        .filter_map(|files| {
            files.into_iter().max_by_key(|path| {
                let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                let base = name.trim_end_matches(".zstd").trim_end_matches(".jsonl");
                let generation = base
                    .strip_prefix("session.v")
                    .and_then(|n| n.parse::<u32>().ok())
                    .unwrap_or(0);
                let mtime = fs::metadata(path).and_then(|m| m.modified()).ok();
                let compressed = name.ends_with(".zstd");
                (generation, mtime, compressed)
            })
        })
        .collect()
}

fn read_zstd_text(path: &Path) -> Result<String, String> {
    let file = fs::File::open(path).map_err(|e| format!("cannot open {path:?}: {e}"))?;
    let decoder = zstd::stream::read::Decoder::new(BufReader::new(file))
        .map_err(|e| format!("cannot decode {path:?}: {e}"))?;
    let mut text = String::new();
    decoder
        .take(MAX_FILE_BYTES)
        .read_to_string(&mut text)
        .map_err(|e| format!("cannot read {path:?}: {e}"))?;
    Ok(text)
}

/// OpenCode keeps every session in one SQLite database. Paths are handed to
/// the frontend as `opencode://<session-id>` so the existing
/// list -> read -> parse pipeline still works without exposing .db binaries to
/// the parsers.
fn opencode_db_path() -> Option<PathBuf> {
    let home = home_dir();
    let mut candidates = vec![home
        .join(".local")
        .join("share")
        .join("opencode")
        .join("opencode.db")];
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        candidates.insert(0, PathBuf::from(xdg).join("opencode").join("opencode.db"));
    }
    candidates.push(
        home.join("AppData")
            .join("Local")
            .join("opencode")
            .join("opencode.db"),
    );
    // macOS native installs keep app data under Library/Application Support.
    candidates.push(
        home.join("Library")
            .join("Application Support")
            .join("opencode")
            .join("opencode.db"),
    );
    candidates.into_iter().find(|p| p.is_file())
}

fn opencode_connection() -> Option<Connection> {
    let path = opencode_db_path()?;
    let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()?;
    let _ = conn.busy_timeout(Duration::from_millis(5000));
    Some(conn)
}

fn list_opencode_sessions() -> Vec<(String, i64)> {
    let Some(conn) = opencode_connection() else {
        return Vec::new();
    };
    let mut stmt = match conn
        .prepare("SELECT id, time_updated FROM session WHERE time_archived IS NULL ORDER BY time_updated DESC")
    {
        Ok(s) => s,
        Err(_) => match conn.prepare("SELECT id, time_updated FROM session ORDER BY time_updated DESC") {
            Ok(s) => s,
            Err(_) => return Vec::new(),
        },
    };
    let rows = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, Option<i64>>(1)?.unwrap_or(0),
        ))
    });
    let Ok(rows) = rows else {
        return Vec::new();
    };
    rows.flatten().collect()
}

/// GitHub Copilot CLI stores sessions and turns in a single SQLite database
/// (`~/.copilot/session-store.db`). Like OpenCode, it is exposed through a
/// pseudo-path so the file-based read pipeline stays unchanged.
fn copilot_db_path() -> Option<PathBuf> {
    let home = home_dir();
    let path = home.join(".copilot").join("session-store.db");
    path.is_file().then_some(path)
}

fn list_copilot_sessions() -> Vec<(String, String)> {
    let Some(path) = copilot_db_path() else {
        return Vec::new();
    };
    let Ok(conn) = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY) else {
        return Vec::new();
    };
    let _ = conn.busy_timeout(Duration::from_millis(5000));
    let mut stmt = match conn.prepare(
        "SELECT id, COALESCE(updated_at, created_at) FROM sessions ORDER BY updated_at DESC",
    ) {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let Ok(rows) = stmt.query_map([], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, Option<String>>(1)?.unwrap_or_default(),
        ))
    }) else {
        return Vec::new();
    };
    rows.flatten().collect()
}

fn read_copilot_session(id: &str) -> Result<String, String> {
    if id.is_empty()
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!("invalid Copilot session id: {id}"));
    }
    let path = copilot_db_path().ok_or_else(|| "Copilot database not found".to_string())?;
    let conn = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("cannot open Copilot database: {e}"))?;
    let _ = conn.busy_timeout(Duration::from_millis(5000));
    let (sid, cwd, branch, summary, created, updated) = conn
        .query_row(
            "SELECT id, cwd, branch, summary, created_at, updated_at
             FROM sessions WHERE id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    row.get::<_, Option<String>>(3)?.unwrap_or_default(),
                    row.get::<_, Option<String>>(4)?.unwrap_or_default(),
                    row.get::<_, Option<String>>(5)?.unwrap_or_default(),
                ))
            },
        )
        .map_err(|e| format!("cannot read Copilot session {id}: {e}"))?;
    let mut stmt = conn
        .prepare(
            "SELECT user_message, assistant_response, timestamp, turn_index
             FROM turns WHERE session_id = ?1 ORDER BY turn_index LIMIT 5000",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![id], |row| {
            Ok(json!({
                "user_message": row.get::<_, Option<String>>(0)?.unwrap_or_default(),
                "assistant_response": row.get::<_, Option<String>>(1)?.unwrap_or_default(),
                "timestamp": row.get::<_, Option<String>>(2)?.unwrap_or_default(),
                "turn_index": row.get::<_, Option<i64>>(3)?.unwrap_or(0),
            }))
        })
        .map_err(|e| e.to_string())?;
    let turns: Vec<Value> = rows.flatten().collect();
    let payload = json!({
        "session": {
            "id": sid,
            "cwd": cwd,
            "branch": branch,
            "summary": summary,
            "created_at": created,
            "updated_at": updated,
        },
        "turns": turns,
    });
    serde_json::to_string(&payload).map_err(|e| e.to_string())
}

fn read_opencode_session(id: &str) -> Result<String, String> {
    if id.is_empty()
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err(format!("invalid OpenCode session id: {id}"));
    }
    let conn = opencode_connection().ok_or_else(|| "OpenCode database not found".to_string())?;
    let (sid, title, directory, created, updated) = conn
        .query_row(
            "SELECT id, title, directory, time_created, time_updated FROM session WHERE id = ?1",
            params![id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, i64>(3)?,
                    row.get::<_, i64>(4)?,
                ))
            },
        )
        .map_err(|e| format!("cannot read OpenCode session {id}: {e}"))?;

    // One query for messages + their first 200 parts. The old implementation
    // issued one part query per message (N+1), which dominated cold scans.
    let mut stmt = conn
        .prepare(
            "WITH msgs AS (
               SELECT id, time_created, data FROM message
               WHERE session_id = ?1 ORDER BY time_created, id LIMIT 2000
             )
             SELECT m.id, m.time_created, m.data, p.data
             FROM msgs m
             LEFT JOIN (
               SELECT message_id, data, time_created, id,
                      ROW_NUMBER() OVER (
                        PARTITION BY message_id ORDER BY time_created, id
                      ) AS rn
               FROM part
               WHERE message_id IN (SELECT id FROM msgs)
             ) p ON p.message_id = m.id AND p.rn <= 200
             ORDER BY m.time_created, m.id, p.rn",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut by_id: Vec<(String, i64, Value, Vec<Value>)> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    for row in rows.flatten() {
        let (mid, time_created, data, part) = row;
        let slot = match index.get(&mid) {
            Some(&i) => i,
            None => {
                let i = by_id.len();
                by_id.push((
                    mid.clone(),
                    time_created,
                    serde_json::from_str(&data).unwrap_or(Value::Null),
                    Vec::new(),
                ));
                index.insert(mid, i);
                i
            }
        };
        if let Some(p) = part {
            by_id[slot]
                .3
                .push(serde_json::from_str(&p).unwrap_or(Value::Null));
        }
    }
    let messages: Vec<Value> = by_id
        .into_iter()
        .map(|(mid, time_created, data, parts)| {
            json!({
                "id": mid,
                "time_created": time_created,
                "data": data,
                "parts": parts,
            })
        })
        .collect();

    let payload = json!({
        "session": {
            "id": sid,
            "title": title,
            "directory": directory,
            "time_created": created,
            "time_updated": updated,
        },
        "messages": messages,
    });
    serde_json::to_string(&payload).map_err(|e| e.to_string())
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn file_stamp(path: &Path) -> String {
    match fs::metadata(path) {
        Ok(meta) => {
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis())
                .unwrap_or(0);
            format!("f:{mtime}:{}", meta.len())
        }
        Err(_) => "f:0:0".to_string(),
    }
}

fn file_witness(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let mtime = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()?
        .as_millis();
    Some(format!("{mtime}:{}", meta.len()))
}

fn file_log(agent: &str, path: PathBuf) -> LogFile {
    let size_bytes = fs::metadata(&path).ok().map(|meta| meta.len() as i64);
    LogFile {
        agent: agent.to_string(),
        path: path.to_string_lossy().to_string(),
        stamp: file_stamp(&path),
        witness: None,
        meta_path: None,
        size_bytes,
        meta_bytes: None,
        database_path: None,
        database_bytes: None,
        snapshot: false,
    }
}

/// Grok Build CLI session files live one level below an encoded-cwd folder;
/// prefer updates.jsonl and fall back to chat_history.jsonl when needed.
fn grok_meta_path(path: &Path) -> Option<String> {
    let name = path.file_name().and_then(|n| n.to_str())?;
    if !matches!(name, "updates.jsonl" | "chat_history.jsonl") {
        return None;
    }
    let summary = path.parent()?.join("summary.json");
    summary
        .is_file()
        .then(|| summary.to_string_lossy().to_string())
}

fn list_log_files_blocking() -> Vec<LogFile> {
    let mut out: Vec<LogFile> = Vec::new();
    for (agent, root) in source_roots() {
        if !root.exists() {
            continue;
        }
        let antigravity_tmp = (agent == "antigravity").then(|| root.join("tmp"));
        let walker = WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .filter_entry(move |entry| {
                if !entry.file_type().is_dir() {
                    return true;
                }
                if is_skipped_walk_dir(entry.file_name()) {
                    return false;
                }
                if let Some(tmp) = &antigravity_tmp {
                    if entry.path() == tmp.as_path() {
                        return false;
                    }
                }
                true
            });
        for entry in walker.flatten() {
            let path = entry.path();
            if !entry.file_type().is_file() {
                continue;
            }
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            // Codex: only rollout files; Grok Build: desktop transcripts
            // (formerly Cursor) plus CLI session updates.
            let rel = path.to_string_lossy();
            if agent == "codex" && !rel.contains("rollout-") {
                continue;
            }
            let mut meta_path: Option<String> = None;
            if agent == "grok-build" {
                let fname = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                let is_cli = matches!(fname, "updates.jsonl" | "chat_history.jsonl");
                if is_cli {
                    if rel.contains("subagents") {
                        continue;
                    }
                    if fname == "chat_history.jsonl" {
                        let updates = path.with_file_name("updates.jsonl");
                        if updates.is_file() {
                            continue;
                        }
                    }
                    meta_path = grok_meta_path(path);
                } else if !rel.contains("agent-transcripts") {
                    continue;
                }
            }
            // Claude Code writes per-subagent transcripts under
            // <session>/subagents/*.jsonl — internals of a session, not
            // sessions a user starts, so they are not listed.
            if agent == "claude-code" && rel.contains("subagents") {
                continue;
            }
            // WorkBuddy writes one undo/redo journal per session; it is not a
            // transcript and would duplicate the session if parsed.
            if agent == "workbuddy" && rel.ends_with(".file-rollback.ndjson") {
                continue;
            }
            // Gemini CLI chats are listed separately with their .json files.
            if agent == "antigravity" && path.components().any(|c| c.as_os_str() == "chats") {
                continue;
            }
            // OpenClaw keeps cron/channel JSONL next to session transcripts.
            if agent == "openclaw" && !rel.contains("sessions") {
                continue;
            }
            // Kimi stores subagents beside the main agent; only the main wire
            // is the user-facing session.
            if agent == "kimi" {
                let is_main_wire = path.file_name().and_then(|n| n.to_str()) == Some("wire.jsonl")
                    && path
                        .parent()
                        .and_then(|p| p.file_name())
                        .and_then(|n| n.to_str())
                        == Some("main");
                if !is_main_wire {
                    continue;
                }
            }
            let mut lf = file_log(agent, path.to_path_buf());
            lf.meta_bytes = meta_path
                .as_deref()
                .and_then(|p| fs::metadata(p).ok())
                .map(|meta| meta.len() as i64);
            lf.meta_path = meta_path;
            out.push(lf);
        }
    }

    let opencode_db = opencode_db_path();
    let opencode_witness = opencode_db.as_deref().and_then(file_witness);
    let opencode_bytes = opencode_db
        .as_deref()
        .and_then(|path| fs::metadata(path).ok())
        .map(|meta| meta.len() as i64);
    let opencode_path = opencode_db
        .as_ref()
        .map(|path| path.to_string_lossy().to_string());
    for (id, updated) in list_opencode_sessions() {
        out.push(LogFile {
            agent: "opencode".to_string(),
            path: format!("opencode://{id}"),
            stamp: format!("v:{updated}"),
            witness: opencode_witness.clone(),
            meta_path: None,
            size_bytes: None,
            meta_bytes: None,
            database_path: opencode_path.clone(),
            database_bytes: opencode_bytes,
            snapshot: false,
        });
    }
    for path in list_dsh_files() {
        out.push(file_log("dsh", path));
    }
    for path in list_gemini_files() {
        out.push(file_log("gemini", path));
    }
    let copilot_db = copilot_db_path();
    let copilot_witness = copilot_db.as_deref().and_then(file_witness);
    let copilot_bytes = copilot_db
        .as_deref()
        .and_then(|path| fs::metadata(path).ok())
        .map(|meta| meta.len() as i64);
    let copilot_path = copilot_db
        .as_ref()
        .map(|path| path.to_string_lossy().to_string());
    for (id, updated) in list_copilot_sessions() {
        out.push(LogFile {
            agent: "copilot".to_string(),
            path: format!("copilot://{id}"),
            stamp: format!("v:{updated}"),
            witness: copilot_witness.clone(),
            meta_path: None,
            size_bytes: None,
            meta_bytes: None,
            database_path: copilot_path.clone(),
            database_bytes: copilot_bytes,
            snapshot: false,
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

fn read_log_file_blocking(path: &str) -> Result<String, String> {
    if let Some(id) = path.strip_prefix("opencode://") {
        return read_opencode_session(id);
    }
    if let Some(id) = path.strip_prefix("copilot://") {
        return read_copilot_session(id);
    }
    let p = PathBuf::from(path);
    if !is_allowed_log(&p) {
        return Err(format!(
            "refusing to read file outside the known agent log locations: {path}"
        ));
    }
    if p.to_string_lossy().ends_with(".jsonl.zstd") {
        return read_zstd_text(&p);
    }
    let meta = fs::metadata(&p).map_err(|e| format!("cannot stat {path}: {e}"))?;
    if meta.len() > MAX_FILE_BYTES {
        return Err(format!("file over 50 MB, skipped: {path}"));
    }
    fs::read_to_string(&p).map_err(|e| format!("cannot read {path}: {e}"))
}

fn db_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("agent-archive.db"))
}

fn open_db(app: &tauri::AppHandle) -> Result<Connection, String> {
    open_db_at(&db_path(app)?)
}

fn open_db_at(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.busy_timeout(Duration::from_millis(5000))
        .map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")
        .map_err(|e| e.to_string())?;
    migrate(&conn)?;
    Ok(conn)
}

fn snapshot_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("snapshots.db"))
}

fn create_snapshot_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS snapshots (
            source_key     TEXT PRIMARY KEY,
            agent          TEXT NOT NULL,
            content        BLOB NOT NULL,
            sidecar        BLOB,
            sidecar_path   TEXT,
            original_stamp TEXT NOT NULL,
            source_size    INTEGER NOT NULL,
            stored_size    INTEGER NOT NULL,
            captured_at    TEXT NOT NULL,
            updated_at     TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_snapshots_sidecar_path ON snapshots(sidecar_path);
         CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
         );",
    )
    .map_err(|e| e.to_string())?;
    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if version != SNAPSHOT_DB_SCHEMA_VERSION {
        conn.pragma_update(None, "user_version", SNAPSHOT_DB_SCHEMA_VERSION)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn open_snapshot_db_at(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.busy_timeout(Duration::from_millis(5000))
        .map_err(|e| e.to_string())?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;")
        .map_err(|e| e.to_string())?;
    create_snapshot_schema(&conn)?;
    Ok(conn)
}

fn open_snapshot_db(app: &AppHandle) -> Result<Connection, String> {
    open_snapshot_db_at(&snapshot_db_path(app)?)
}

fn open_snapshot_db_if_exists(app: &AppHandle) -> Option<Connection> {
    let path = snapshot_db_path(app).ok()?;
    if !path.exists() {
        return None;
    }
    open_snapshot_db_at(&path).ok()
}

fn setting_value(conn: &Connection, key: &str) -> Result<Option<String>, String> {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn snapshot_settings_in(conn: &Connection) -> Result<SnapshotSettings, String> {
    let auto_enabled = setting_value(conn, "auto_enabled")?
        .map(|value| value == "true")
        .unwrap_or(false);
    let max_bytes = match setting_value(conn, "max_bytes")? {
        Some(value) if value == "null" => None,
        Some(value) => value.parse::<i64>().ok().map(|bytes| bytes.max(0)),
        None => Some(DEFAULT_SNAPSHOT_MAX_BYTES),
    };
    Ok(SnapshotSettings {
        auto_enabled,
        max_bytes,
    })
}

fn set_snapshot_settings_in(
    conn: &Connection,
    settings: SnapshotSettings,
) -> Result<SnapshotSettings, String> {
    let auto_enabled = settings.auto_enabled;
    let max_bytes = settings.max_bytes.map(|bytes| bytes.max(0));
    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('auto_enabled', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![if auto_enabled { "true" } else { "false" }],
    )
    .map_err(|e| e.to_string())?;
    let max_value = max_bytes
        .map(|bytes| bytes.to_string())
        .unwrap_or_else(|| "null".to_string());
    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('max_bytes', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![max_value],
    )
    .map_err(|e| e.to_string())?;
    Ok(SnapshotSettings {
        auto_enabled,
        max_bytes,
    })
}

fn snapshot_stats_in(conn: &Connection) -> Result<SnapshotStats, String> {
    conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(source_size), 0), COALESCE(SUM(stored_size), 0), MAX(updated_at)
         FROM snapshots",
        [],
        |row| {
            Ok(SnapshotStats {
                count: row.get(0)?,
                source_bytes: row.get(1)?,
                stored_bytes: row.get(2)?,
                updated_at: row.get(3)?,
            })
        },
    )
    .map_err(|e| e.to_string())
}

fn snapshot_keys_in(conn: &Connection) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare("SELECT source_key FROM snapshots ORDER BY source_key")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut keys = Vec::new();
    for row in rows {
        keys.push(row.map_err(|e| e.to_string())?);
    }
    Ok(keys)
}

fn zstd_encode_text(text: &str) -> Result<Vec<u8>, String> {
    zstd::stream::encode_all(text.as_bytes(), 3)
        .map_err(|e| format!("cannot compress snapshot: {e}"))
}

fn zstd_decode_text(blob: &[u8]) -> Result<String, String> {
    let decoder = zstd::stream::read::Decoder::new(blob)
        .map_err(|e| format!("cannot decode snapshot: {e}"))?;
    let mut bytes = Vec::new();
    decoder
        .take(MAX_FILE_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("cannot read snapshot: {e}"))?;
    if bytes.len() as u64 > MAX_FILE_BYTES {
        return Err("snapshot content exceeds 50 MB".to_string());
    }
    String::from_utf8(bytes).map_err(|e| format!("snapshot is not UTF-8: {e}"))
}

fn snapshot_content_in(conn: &Connection, source_key: &str) -> Result<Option<String>, String> {
    let blob: Option<Vec<u8>> = conn
        .query_row(
            "SELECT content FROM snapshots WHERE source_key = ?1",
            params![source_key],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    match blob {
        Some(blob) => Ok(Some(zstd_decode_text(&blob)?)),
        None => Ok(None),
    }
}

fn snapshot_sidecar_in(conn: &Connection, sidecar_path: &str) -> Result<Option<String>, String> {
    let blob: Option<Vec<u8>> = conn
        .query_row(
            "SELECT sidecar FROM snapshots
             WHERE sidecar_path = ?1 AND sidecar IS NOT NULL
             LIMIT 1",
            params![sidecar_path],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    match blob {
        Some(blob) => Ok(Some(zstd_decode_text(&blob)?)),
        None => Ok(None),
    }
}

fn snapshot_family_key(agent: &str, path: &str) -> Option<String> {
    let file = Path::new(path).file_name()?.to_str()?;
    let is_family = match agent {
        "dsh" => {
            file.starts_with("session")
                && (file.ends_with(".jsonl") || file.ends_with(".jsonl.zstd"))
        }
        "grok-build" => matches!(file, "updates.jsonl" | "chat_history.jsonl"),
        _ => false,
    };
    if !is_family {
        return None;
    }
    Path::new(path)
        .parent()
        .map(|parent| parent.to_string_lossy().to_string())
}

fn list_snapshot_sources(
    conn: &Connection,
    live_paths: &HashSet<String>,
    live_families: &HashSet<String>,
) -> Result<Vec<LogFile>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT source_key, agent, original_stamp, sidecar_path, updated_at
             FROM snapshots ORDER BY source_key",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, String>(4)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        let (source_key, agent, original_stamp, sidecar_path, updated_at) =
            row.map_err(|e| e.to_string())?;
        if live_paths.contains(&source_key) {
            continue;
        }
        if let Some(family) = snapshot_family_key(&agent, &source_key) {
            if live_families.contains(&family) {
                continue;
            }
        }
        out.push(LogFile {
            agent,
            path: source_key,
            stamp: format!("snapshot:{updated_at}:{original_stamp}"),
            witness: None,
            meta_path: sidecar_path,
            size_bytes: None,
            meta_bytes: None,
            database_path: None,
            database_bytes: None,
            snapshot: true,
        });
    }
    Ok(out)
}

struct PreparedSnapshot {
    input: SnapshotSaveInput,
    content_blob: Vec<u8>,
    sidecar_blob: Option<Vec<u8>>,
    source_size: i64,
    stored_size: i64,
}

fn flush_snapshot_batch(
    conn: &mut Connection,
    batch: &mut Vec<PreparedSnapshot>,
    limit: Option<i64>,
    now: &str,
    saved_keys: &mut Vec<String>,
) -> Result<bool, String> {
    if batch.is_empty() {
        return Ok(false);
    }
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let mut total_stored: i64 = tx
        .query_row(
            "SELECT COALESCE(SUM(stored_size), 0) FROM snapshots",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    let mut paused = false;
    for item in batch.drain(..) {
        let previous: i64 = tx
            .query_row(
                "SELECT stored_size FROM snapshots WHERE source_key = ?1",
                params![&item.input.source_key],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .unwrap_or(0);
        if let Some(limit) = limit {
            if total_stored - previous + item.stored_size > limit {
                paused = true;
                break;
            }
        }
        tx.execute(
            "INSERT INTO snapshots
               (source_key, agent, content, sidecar, sidecar_path, original_stamp,
                source_size, stored_size, captured_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)
             ON CONFLICT(source_key) DO UPDATE SET
               agent = excluded.agent,
               content = excluded.content,
               sidecar = excluded.sidecar,
               sidecar_path = excluded.sidecar_path,
               original_stamp = excluded.original_stamp,
               source_size = excluded.source_size,
               stored_size = excluded.stored_size,
               updated_at = excluded.updated_at",
            params![
                &item.input.source_key,
                &item.input.agent,
                &item.content_blob,
                &item.sidecar_blob,
                &item.input.sidecar_path,
                &item.input.original_stamp,
                item.source_size,
                item.stored_size,
                now
            ],
        )
        .map_err(|e| e.to_string())?;
        total_stored = total_stored - previous + item.stored_size;
        saved_keys.push(item.input.source_key.clone());
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(paused)
}

fn save_snapshots_core<F>(
    conn: &mut Connection,
    inputs: &[SnapshotSaveInput],
    enforce_limit: bool,
    mut read: F,
) -> Result<SnapshotBatchResult, String>
where
    F: FnMut(&SnapshotSaveInput) -> Result<(String, Option<String>), String>,
{
    let settings = snapshot_settings_in(conn)?;
    let limit = if enforce_limit {
        settings.max_bytes
    } else {
        None
    };
    let now = now_millis().to_string();
    let mut saved_keys = Vec::new();
    let mut paused_by_limit = false;
    let mut batch: Vec<PreparedSnapshot> = Vec::new();
    let mut batch_bytes = 0usize;

    for input in inputs {
        let Ok((content, sidecar)) = read(input) else {
            continue;
        };
        if content.len() as u64 > MAX_FILE_BYTES {
            continue;
        }
        if sidecar
            .as_deref()
            .is_some_and(|text| text.len() as u64 > MAX_FILE_BYTES)
        {
            continue;
        }
        let content_blob = zstd_encode_text(&content)?;
        let sidecar_blob = match sidecar.as_deref() {
            Some(text) => Some(zstd_encode_text(text)?),
            None => None,
        };
        let source_size = content.len() as i64
            + sidecar
                .as_deref()
                .map(|text| text.len() as i64)
                .unwrap_or(0);
        let stored_size = content_blob.len() as i64
            + sidecar_blob
                .as_ref()
                .map(|blob| blob.len() as i64)
                .unwrap_or(0);
        batch_bytes += stored_size as usize;
        batch.push(PreparedSnapshot {
            input: input.clone(),
            content_blob,
            sidecar_blob,
            source_size,
            stored_size,
        });
        if batch.len() >= 16 || batch_bytes >= 16 * 1024 * 1024 {
            if flush_snapshot_batch(conn, &mut batch, limit, &now, &mut saved_keys)? {
                paused_by_limit = true;
                break;
            }
            batch_bytes = 0;
        }
    }
    if !paused_by_limit && !batch.is_empty() {
        paused_by_limit = flush_snapshot_batch(conn, &mut batch, limit, &now, &mut saved_keys)?;
    }
    let stored_bytes: i64 = conn
        .query_row(
            "SELECT COALESCE(SUM(stored_size), 0) FROM snapshots",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    let skipped = inputs.len().saturating_sub(saved_keys.len());
    Ok(SnapshotBatchResult {
        saved_keys,
        skipped,
        paused_by_limit,
        stored_bytes,
        max_bytes: settings.max_bytes,
    })
}

fn read_live_snapshot_input(input: &SnapshotSaveInput) -> Result<(String, Option<String>), String> {
    let content = read_log_file_blocking(&input.source_key)?;
    let sidecar = match input.sidecar_path.as_deref() {
        Some(path) if !path.is_empty() => read_log_file_blocking(path).ok(),
        _ => None,
    };
    Ok((content, sidecar))
}

fn delete_snapshot_in(conn: &Connection, source_key: &str) -> Result<SnapshotStats, String> {
    conn.execute(
        "DELETE FROM snapshots WHERE source_key = ?1",
        params![source_key],
    )
    .map_err(|e| e.to_string())?;
    let stats = snapshot_stats_in(conn)?;
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
    Ok(snapshot_stats_in(conn).unwrap_or(stats))
}

fn clear_snapshots_in(conn: &Connection) -> Result<SnapshotStats, String> {
    conn.execute("DELETE FROM snapshots", [])
        .map_err(|e| e.to_string())?;
    let stats = snapshot_stats_in(conn)?;
    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;");
    Ok(snapshot_stats_in(conn).unwrap_or(stats))
}

fn migrate(conn: &Connection) -> Result<(), String> {
    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if version == DB_SCHEMA_VERSION {
        return Ok(());
    }
    // The cache is disposable. Drop every derived table, including the old
    // v0.1 cache, and rebuild from source logs in the background.
    conn.execute_batch(
        "DROP TABLE IF EXISTS messages_fts;
         DROP TABLE IF EXISTS messages;
         DROP TABLE IF EXISTS session_cache;
         DROP TABLE IF EXISTS source_state;
         DROP TABLE IF EXISTS sessions_fts;
         DROP TABLE IF EXISTS sessions;",
    )
    .map_err(|e| e.to_string())?;
    create_schema(conn)?;
    conn.pragma_update(None, "user_version", DB_SCHEMA_VERSION)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn create_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS source_state (
            source_key     TEXT PRIMARY KEY,
            source_stamp   TEXT NOT NULL,
            parser_version INTEGER NOT NULL,
            ok             INTEGER NOT NULL,
            skipped_lines  INTEGER NOT NULL DEFAULT 0,
            updated_at     TEXT NOT NULL
         );
         CREATE TABLE IF NOT EXISTS session_cache (
            source_key         TEXT PRIMARY KEY,
            session_id         TEXT NOT NULL UNIQUE,
            agent              TEXT NOT NULL,
            title              TEXT NOT NULL,
            project            TEXT NOT NULL,
            cwd                TEXT NOT NULL,
            started_at         TEXT NOT NULL,
            updated_at         TEXT NOT NULL,
            message_count      INTEGER NOT NULL,
            user_message_count INTEGER NOT NULL,
            code_block_count   INTEGER NOT NULL DEFAULT 0,
            file_path          TEXT NOT NULL,
            source_stamp       TEXT NOT NULL,
            parser_version     INTEGER NOT NULL,
            indexed_at         TEXT NOT NULL,
            user_times         TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_session_cache_updated ON session_cache(updated_at DESC);
         CREATE INDEX IF NOT EXISTS idx_session_cache_agent   ON session_cache(agent);
         CREATE TABLE IF NOT EXISTS messages (
            rowid         INTEGER PRIMARY KEY AUTOINCREMENT,
            source_key    TEXT NOT NULL,
            session_id    TEXT NOT NULL,
            message_id    TEXT NOT NULL,
            message_index INTEGER NOT NULL,
            role          TEXT NOT NULL,
            text          TEXT NOT NULL,
            search_text   TEXT NOT NULL
         );
         CREATE INDEX IF NOT EXISTS idx_messages_source  ON messages(source_key);
         CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
         CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
            search_text,
            content='messages',
            content_rowid='rowid',
            tokenize='unicode61 remove_diacritics 2'
         );
         CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
            INSERT INTO messages_fts(rowid, search_text) VALUES (new.rowid, new.search_text);
         END;
         CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
            INSERT INTO messages_fts(messages_fts, rowid, search_text)
            VALUES ('delete', old.rowid, old.search_text);
         END;
         CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
            INSERT INTO messages_fts(messages_fts, rowid, search_text)
            VALUES ('delete', old.rowid, old.search_text);
            INSERT INTO messages_fts(rowid, search_text) VALUES (new.rowid, new.search_text);
         END;",
    )
    .map_err(|e| e.to_string())
}

fn load_snapshot_in(conn: &Connection) -> Result<CacheSnapshot, String> {
    let mut summary_stmt = conn
        .prepare(
            "SELECT source_key, session_id, agent, title, project, cwd, started_at,
                    updated_at, message_count, user_message_count, code_block_count,
                    file_path, source_stamp, parser_version
             FROM session_cache ORDER BY updated_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let summaries = summary_stmt
        .query_map([], |row| {
            Ok(SessionSummaryRow {
                source_key: row.get(0)?,
                session_id: row.get(1)?,
                agent: row.get(2)?,
                title: row.get(3)?,
                project: row.get(4)?,
                cwd: row.get(5)?,
                started_at: row.get(6)?,
                updated_at: row.get(7)?,
                message_count: row.get(8)?,
                user_message_count: row.get(9)?,
                code_block_count: row.get(10)?,
                file_path: row.get(11)?,
                source_stamp: row.get(12)?,
                parser_version: row.get(13)?,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    let mut source_stmt = conn
        .prepare(
            "SELECT source_key, source_stamp, parser_version, ok, skipped_lines, updated_at
             FROM source_state",
        )
        .map_err(|e| e.to_string())?;
    let sources = source_stmt
        .query_map([], |row| {
            Ok(SourceStateRow {
                source_key: row.get(0)?,
                source_stamp: row.get(1)?,
                parser_version: row.get(2)?,
                ok: row.get::<_, i64>(3)? != 0,
                skipped_lines: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .flatten()
        .collect();

    Ok(CacheSnapshot { summaries, sources })
}

fn truncate_chars(value: &str, max: usize) -> String {
    if value.chars().count() <= max {
        value.to_string()
    } else {
        value.chars().take(max).collect()
    }
}

fn cache_sessions_in(conn: &mut Connection, writes: &[CacheWrite]) -> Result<usize, String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let now = now_millis().to_string();
    let mut message_stmt = tx
        .prepare(
            "INSERT INTO messages
               (source_key, session_id, message_id, message_index, role, text, search_text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        )
        .map_err(|e| e.to_string())?;
    let mut insert_count = 0usize;
    for write in writes {
        tx.execute(
            "INSERT INTO source_state
               (source_key, source_stamp, parser_version, ok, skipped_lines, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(source_key) DO UPDATE SET
               source_stamp=excluded.source_stamp,
               parser_version=excluded.parser_version,
               ok=excluded.ok,
               skipped_lines=excluded.skipped_lines,
               updated_at=excluded.updated_at",
            params![
                write.source_key,
                write.source_stamp,
                write.parser_version,
                write.ok,
                write.skipped_lines,
                now
            ],
        )
        .map_err(|e| e.to_string())?;

        // External-content FTS5 cannot be UPDATEd/REPLACEd directly. Deleting
        // the content rows fires the triggers that remove the old index rows.
        tx.execute(
            "DELETE FROM messages WHERE source_key = ?1",
            params![write.source_key],
        )
        .map_err(|e| e.to_string())?;

        let Some(session) = &write.session else {
            tx.execute(
                "DELETE FROM session_cache WHERE source_key = ?1",
                params![write.source_key],
            )
            .map_err(|e| e.to_string())?;
            continue;
        };

        // A session id belongs to exactly one source. If a variant root now
        // owns it, drop the stale copy first instead of failing the UNIQUE
        // constraint (and losing the whole batch).
        tx.execute(
            "DELETE FROM messages WHERE session_id = ?1 AND source_key <> ?2",
            params![session.session_id, write.source_key],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "DELETE FROM session_cache WHERE session_id = ?1 AND source_key <> ?2",
            params![session.session_id, write.source_key],
        )
        .map_err(|e| e.to_string())?;

        let title = normalize_search_text(&truncate_chars(&session.title, 240));
        if !title.trim().is_empty() {
            let title_search = fold_search_text(&title);
            message_stmt
                .execute(params![
                    write.source_key,
                    session.session_id,
                    "",
                    -1_i64,
                    "title",
                    title,
                    title_search
                ])
                .map_err(|e| e.to_string())?;
            insert_count += 1;
        }
        for message in &write.messages {
            let text = normalize_search_text(&truncate_chars(&message.text, MAX_MESSAGE_CHARS));
            if text.trim().is_empty() {
                continue;
            }
            let search_text = fold_search_text(&text);
            message_stmt
                .execute(params![
                    write.source_key,
                    session.session_id,
                    message.message_id,
                    message.message_index,
                    message.role,
                    text,
                    search_text
                ])
                .map_err(|e| e.to_string())?;
            insert_count += 1;
        }

        tx.execute(
            "INSERT INTO session_cache
               (source_key, session_id, agent, title, project, cwd, started_at,
                updated_at, message_count, user_message_count, code_block_count,
                file_path, source_stamp, parser_version, indexed_at, user_times)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
             ON CONFLICT(source_key) DO UPDATE SET
               session_id=excluded.session_id,
               agent=excluded.agent,
               title=excluded.title,
               project=excluded.project,
               cwd=excluded.cwd,
               started_at=excluded.started_at,
               updated_at=excluded.updated_at,
               message_count=excluded.message_count,
               user_message_count=excluded.user_message_count,
               code_block_count=excluded.code_block_count,
               file_path=excluded.file_path,
               source_stamp=excluded.source_stamp,
               parser_version=excluded.parser_version,
               indexed_at=excluded.indexed_at, user_times=excluded.user_times",
            params![
                write.source_key,
                session.session_id,
                session.agent,
                session.title,
                session.project,
                session.cwd,
                session.started_at,
                session.updated_at,
                session.message_count,
                session.user_message_count,
                session.code_block_count,
                session.file_path,
                write.source_stamp,
                write.parser_version,
                now,
                serde_json::to_string(&session.user_times).map_err(|e| e.to_string())?
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    drop(message_stmt);
    tx.commit().map_err(|e| e.to_string())?;
    Ok(insert_count)
}

fn prune_cache_in(conn: &mut Connection, keep: &[String]) -> Result<usize, String> {
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute_batch(
        "CREATE TEMP TABLE IF NOT EXISTS keep_sources (source_key TEXT PRIMARY KEY);
         DELETE FROM keep_sources;",
    )
    .map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare("INSERT OR IGNORE INTO keep_sources (source_key) VALUES (?1)")
            .map_err(|e| e.to_string())?;
        for key in keep {
            stmt.execute(params![key]).map_err(|e| e.to_string())?;
        }
    }
    tx.execute(
        "DELETE FROM messages WHERE source_key NOT IN (SELECT source_key FROM keep_sources)",
        [],
    )
    .map_err(|e| e.to_string())?;
    let removed = tx
        .execute(
            "DELETE FROM session_cache WHERE source_key NOT IN (SELECT source_key FROM keep_sources)",
            [],
        )
        .map_err(|e| e.to_string())?;
    tx.execute(
        "DELETE FROM source_state WHERE source_key NOT IN (SELECT source_key FROM keep_sources)",
        [],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(removed)
}

fn is_cjk(c: char) -> bool {
    matches!(
        c as u32,
        0x3400..=0x4DBF
            | 0x4E00..=0x9FFF
            | 0xF900..=0xFAFF
            | 0x3040..=0x30FF
            | 0xAC00..=0xD7AF
            | 0x20000..=0x2FA1F
    )
}

/// Make CJK sequences and camelCase identifiers token-searchable with the
/// unicode61 tokenizer by inserting zero-width spaces. The display path strips
/// U+200B from snippets, so this only affects the index.
fn normalize_search_text(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    let mut out = String::with_capacity(value.len() + value.len() / 4);
    for (i, &c) in chars.iter().enumerate() {
        if i > 0 {
            let prev = chars[i - 1];
            let break_cjk = is_cjk(prev) && is_cjk(c);
            let break_camel = (prev.is_lowercase() || prev.is_ascii_digit()) && c.is_uppercase();
            let break_acronym = prev.is_uppercase()
                && c.is_uppercase()
                && chars.get(i + 1).is_some_and(|next| next.is_lowercase());
            if break_cjk || break_camel || break_acronym {
                out.push('\u{200B}');
            }
        }
        out.push(c);
    }
    out
}

/// Lowercase Latin letters with diacritics, including Vietnamese vowels and
/// đ/Đ (which unicode61 does not fold to d). Non-Latin text is untouched.
fn fold_latin_char(c: char) -> char {
    match c {
        'à' | 'á' | 'ả' | 'ã' | 'ạ' | 'ă' | 'ằ' | 'ắ' | 'ẳ' | 'ẵ' | 'ặ' | 'â' | 'ầ' | 'ấ' | 'ẩ'
        | 'ẫ' | 'ậ' | 'ä' | 'å' | 'ā' => 'a',
        'ç' | 'ć' | 'č' | 'ĉ' | 'ċ' => 'c',
        'đ' | 'ð' | 'ď' => 'd',
        'è' | 'é' | 'ẻ' | 'ẽ' | 'ẹ' | 'ê' | 'ề' | 'ế' | 'ể' | 'ễ' | 'ệ' | 'ë' | 'ē' | 'ĕ' | 'ė'
        | 'ę' | 'ě' => 'e',
        'ğ' | 'ĝ' | 'ġ' | 'ģ' => 'g',
        'ì' | 'í' | 'ỉ' | 'ĩ' | 'ị' | 'î' | 'ï' | 'ī' | 'ĭ' | 'į' => 'i',
        'ł' | 'ĺ' | 'ļ' | 'ľ' => 'l',
        'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
        'ò' | 'ó' | 'ỏ' | 'õ' | 'ọ' | 'ô' | 'ồ' | 'ố' | 'ổ' | 'ỗ' | 'ộ' | 'ơ' | 'ờ' | 'ớ' | 'ở'
        | 'ỡ' | 'ợ' | 'ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => 'o',
        'ŕ' | 'ŗ' | 'ř' => 'r',
        'ś' | 'ŝ' | 'ş' | 'š' => 's',
        'ţ' | 'ť' | 'ŧ' => 't',
        'ù' | 'ú' | 'ủ' | 'ũ' | 'ụ' | 'ư' | 'ừ' | 'ứ' | 'ử' | 'ữ' | 'ự' | 'û' | 'ü' | 'ū' | 'ŭ'
        | 'ů' | 'ű' | 'ų' => 'u',
        'ý' | 'ÿ' | 'ỳ' | 'ỷ' | 'ỹ' | 'ỵ' => 'y',
        'ź' | 'ż' | 'ž' => 'z',
        _ => c,
    }
}

/// Fold text while keeping a map back to original char indexes so snippets
/// can quote the original accented text.
fn fold_chars(value: &str) -> (Vec<char>, Vec<usize>, Vec<usize>) {
    let original: Vec<char> = value.chars().collect();
    let mut folded = Vec::with_capacity(original.len());
    let mut starts = Vec::with_capacity(original.len());
    let mut ends = Vec::with_capacity(original.len());
    for (index, &c) in original.iter().enumerate() {
        for lower in c.to_lowercase() {
            if ('\u{0300}'..='\u{036f}').contains(&lower) {
                continue;
            }
            folded.push(fold_latin_char(lower));
            starts.push(index);
            ends.push(index + 1);
        }
    }
    (folded, starts, ends)
}

fn fold_search_text(value: &str) -> String {
    fold_chars(value).0.into_iter().collect()
}

/// Quote every user term and add a prefix wildcard. FTS5 treats the quoted
/// text as literal, so operators or quotes in the query cannot break it.
fn build_fts_query(query: &str) -> Option<String> {
    let mut terms = Vec::new();
    for raw in query.split_whitespace() {
        let cleaned: String = raw
            .chars()
            .filter(|c| *c != '"' && !c.is_control())
            .collect();
        let normalized = fold_search_text(&normalize_search_text(cleaned.trim()));
        let trimmed = normalized.trim_matches('\u{200B}').trim();
        if trimmed.is_empty() {
            continue;
        }
        terms.push(format!("\"{trimmed}\"*"));
    }
    if terms.is_empty() {
        None
    } else {
        Some(terms.join(" OR "))
    }
}

fn render_snippet(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for c in raw.chars() {
        match c {
            '\u{200B}' => {}
            '\u{1f}' => out.push_str("<mark>"),
            '\u{1e}' => out.push_str("</mark>"),
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

/// Build a highlighted excerpt from the original display text, matching with
/// the same folded terms as the FTS query.
fn build_snippet(display: &str, query: &str) -> String {
    let original: Vec<char> = display.chars().collect();
    let (folded, starts, ends) = fold_chars(display);
    let terms: Vec<Vec<char>> = query
        .split_whitespace()
        .map(|raw| {
            let cleaned: String = raw
                .chars()
                .filter(|c| *c != '"' && !c.is_control())
                .collect();
            fold_search_text(&normalize_search_text(cleaned.trim()))
        })
        .map(|term| term.chars().collect::<Vec<char>>())
        .filter(|term| !term.is_empty())
        .collect();

    let mut ranges: Vec<(usize, usize)> = Vec::new();
    for term in &terms {
        if term.len() > folded.len() {
            continue;
        }
        let mut i = 0;
        while i + term.len() <= folded.len() && ranges.len() < 500 {
            if folded[i..i + term.len()] == term[..] {
                let start = starts[i];
                let end = ends[i + term.len() - 1];
                ranges.push((start, end));
                i += term.len();
            } else {
                i += 1;
            }
        }
    }
    ranges.sort();
    ranges.dedup();
    ranges.sort_by_key(|range| (range.0, std::cmp::Reverse(range.1)));
    let mut merged: Vec<(usize, usize)> = Vec::new();
    for (start, end) in ranges {
        if let Some(last) = merged.last_mut() {
            if start < last.1 {
                last.1 = last.1.max(end);
                continue;
            }
        }
        merged.push((start, end));
    }

    let radius = 80usize;
    let first = merged.first().map(|range| range.0).unwrap_or(0);
    let start = first.saturating_sub(radius);
    let end = (first + radius * 2).min(original.len());
    let mut raw = String::new();
    if start > 0 {
        raw.push('…');
    }
    let mut cursor = start;
    for &(range_start, range_end) in &merged {
        if range_end <= start || range_start >= end {
            continue;
        }
        let from = range_start.max(start).max(cursor);
        let to = range_end.min(end);
        if to <= from {
            continue;
        }
        raw.extend(&original[cursor..from]);
        raw.push('\u{1f}');
        raw.extend(&original[from..to]);
        raw.push('\u{1e}');
        cursor = to;
    }
    raw.extend(&original[cursor..end]);
    if end < original.len() {
        raw.push('…');
    }
    render_snippet(&raw)
}

fn search_messages_in(
    conn: &Connection,
    query: &str,
    limit: Option<i64>,
) -> Result<Vec<MessageHit>, String> {
    let Some(fts_query) = build_fts_query(query) else {
        return Ok(Vec::new());
    };
    let limit = limit.unwrap_or(100).clamp(1, 500);
    let mut stmt = conn
        .prepare(
            "SELECT m.session_id, m.message_id, m.message_index,
                    bm25(messages_fts) AS score,
                    m.text,
                    COALESCE(s.title, ''), COALESCE(s.agent, '')
             FROM messages_fts
             JOIN messages m ON m.rowid = messages_fts.rowid
             LEFT JOIN session_cache s ON s.session_id = m.session_id
             WHERE messages_fts MATCH ?1
             ORDER BY bm25(messages_fts) + CASE m.role WHEN 'user' THEN -0.75 ELSE 0 END
             LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![fts_query, limit], |row| {
            let display: String = row.get(4)?;
            Ok(MessageHit {
                session_id: row.get(0)?,
                message_id: row.get(1)?,
                message_index: row.get(2)?,
                score: row.get(3)?,
                snippet: build_snippet(&display, query),
                title: row.get(5)?,
                agent: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
async fn list_log_files(app: tauri::AppHandle) -> Vec<LogFile> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut out = list_log_files_blocking();
        if let Some(conn) = open_snapshot_db_if_exists(&app) {
            let live_paths: HashSet<String> = out.iter().map(|file| file.path.clone()).collect();
            let live_families: HashSet<String> = out
                .iter()
                .filter_map(|file| snapshot_family_key(&file.agent, &file.path))
                .collect();
            if let Ok(snapshots) = list_snapshot_sources(&conn, &live_paths, &live_families) {
                out.extend(snapshots);
            }
        }
        out.sort_by(|a, b| a.path.cmp(&b.path));
        out
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn read_log_file(
    app: tauri::AppHandle,
    path: String,
    allow_snapshot: bool,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || match read_log_file_blocking(&path) {
        Ok(text) => Ok(text),
        Err(live_err) if !allow_snapshot => Err(live_err),
        Err(live_err) => {
            let Some(conn) = open_snapshot_db_if_exists(&app) else {
                return Err(live_err);
            };
            match snapshot_content_in(&conn, &path) {
                Ok(Some(text)) => Ok(text),
                Err(err) => Err(err),
                Ok(None) => match snapshot_sidecar_in(&conn, &path) {
                    Ok(Some(text)) => Ok(text),
                    Err(err) => Err(err),
                    Ok(None) => Err(live_err),
                },
            }
        }
    })
    .await
    .map_err(|e| format!("read task failed: {e}"))?
}

#[tauri::command]
async fn snapshot_get_settings(app: tauri::AppHandle) -> Result<SnapshotSettings, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        snapshot_settings_in(&conn)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn snapshot_set_settings(
    app: tauri::AppHandle,
    settings: SnapshotSettings,
) -> Result<SnapshotSettings, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        set_snapshot_settings_in(&conn, settings)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn snapshot_stats(app: tauri::AppHandle) -> Result<SnapshotStats, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        snapshot_stats_in(&conn)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn list_snapshot_keys(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        snapshot_keys_in(&conn)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn save_snapshots(
    app: tauri::AppHandle,
    inputs: Vec<SnapshotSaveInput>,
    enforce_limit: bool,
) -> Result<SnapshotBatchResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = open_snapshot_db(&app)?;
        save_snapshots_core(&mut conn, &inputs, enforce_limit, read_live_snapshot_input)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn delete_snapshot(
    app: tauri::AppHandle,
    source_key: String,
) -> Result<SnapshotStats, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        delete_snapshot_in(&conn, &source_key)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn clear_snapshots(app: tauri::AppHandle) -> Result<SnapshotStats, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_snapshot_db(&app)?;
        clear_snapshots_in(&conn)
    })
    .await
    .map_err(|e| format!("snapshot task failed: {e}"))?
}

#[tauri::command]
async fn load_cache_snapshot(app: tauri::AppHandle) -> Result<CacheSnapshot, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_db(&app)?;
        load_snapshot_in(&conn)
    })
    .await
    .map_err(|e| format!("cache task failed: {e}"))?
}

#[tauri::command]
async fn cache_sessions(app: tauri::AppHandle, writes: Vec<CacheWrite>) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = open_db(&app)?;
        cache_sessions_in(&mut conn, &writes)
    })
    .await
    .map_err(|e| format!("cache task failed: {e}"))?
}

#[tauri::command]
async fn prune_cache(
    app: tauri::AppHandle,
    keep_source_keys: Vec<String>,
) -> Result<usize, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut conn = open_db(&app)?;
        prune_cache_in(&mut conn, &keep_source_keys)
    })
    .await
    .map_err(|e| format!("cache task failed: {e}"))?
}

#[tauri::command]
async fn search_messages(
    app: tauri::AppHandle,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<MessageHit>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let conn = open_db(&app)?;
        search_messages_in(&conn, &query, limit)
    })
    .await
    .map_err(|e| format!("search task failed: {e}"))?
}

fn rewind_times_in(conn: &Connection) -> Result<Vec<(String, String, String)>, String> {
    let mut stmt = conn
        .prepare("SELECT source_key, source_stamp, user_times FROM session_cache")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn rewind_times(app: tauri::AppHandle) -> Result<Vec<(String, String, String)>, String> {
    tauri::async_runtime::spawn_blocking(move || rewind_times_in(&open_db(&app)?))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn save_rewind(app: tauri::AppHandle, year: u16, png: Vec<u8>) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    if !png.starts_with(&[137, 80, 78, 71, 13, 10, 26, 10]) || png.len() > 16 * 1024 * 1024 {
        return Err("Invalid PNG".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("PNG", &["png"])
            .set_file_name(format!("Agent-Archive-Rewind-{year}.png"))
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        if !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("png"))
        {
            return Err("Expected PNG".into());
        }
        let parent = path
            .parent()
            .ok_or("Missing output folder")?
            .canonicalize()
            .map_err(|e| e.to_string())?;
        if parent
            .components()
            .any(|c| is_allowed_agent_dir(&c.as_os_str().to_string_lossy().to_ascii_lowercase()))
            || path.is_symlink()
        {
            return Err("Choose a regular file outside agent data directories".into());
        }
        fs::write(path, png).map_err(|e| e.to_string())?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_export_file(dir: &str, filename: &str, content: &str) -> Result<String, String> {
    if dir.trim().is_empty() {
        return Err("invalid export folder".to_string());
    }
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains(':')
        || filename.contains("..")
        || filename.contains('\0')
    {
        return Err("invalid filename".to_string());
    }
    let path = PathBuf::from(dir).join(filename);
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
async fn write_export(dir: String, filename: String, content: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || write_export_file(&dir, &filename, &content))
        .await
        .map_err(|e| format!("export task failed: {e}"))?
}

fn open_in_terminal_blocking(cwd: &str, command: &str) -> Result<(), String> {
    if cwd.trim().is_empty() {
        return Err("session has no working directory".to_string());
    }
    if command.trim().is_empty() {
        return Err("empty resume command".to_string());
    }
    let cwd_path = PathBuf::from(cwd);
    if !cwd_path.is_dir() {
        return Err(format!("working directory does not exist: {cwd}"));
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("powershell")
            .args(["-NoExit", "-Command", command])
            .current_dir(&cwd_path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("cannot launch PowerShell: {e}"))
    }

    #[cfg(target_os = "macos")]
    {
        let escaped = command.replace('\\', "\\\\").replace('"', "\\\"");
        let script =
            format!("tell application \"Terminal\"\nactivate\ndo script \"{escaped}\"\nend tell");
        Command::new("osascript")
            .arg("-e")
            .arg(script)
            .current_dir(&cwd_path)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("cannot launch Terminal: {e}"))
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let hold = format!("{command}; exec bash");
        let candidates: Vec<(&str, Vec<&str>)> = vec![
            ("xdg-terminal-exec", vec!["bash", "-lc", &hold]),
            ("gnome-terminal", vec!["--", "bash", "-lc", &hold]),
            ("konsole", vec!["-e", "bash", "-lc", &hold]),
            ("xfce4-terminal", vec!["--command", &hold]),
            ("xterm", vec!["-e", "bash", "-lc", &hold]),
        ];
        let mut last_error = "no terminal emulator found".to_string();
        for (program, args) in candidates {
            match Command::new(program)
                .args(args)
                .current_dir(&cwd_path)
                .spawn()
            {
                Ok(_) => return Ok(()),
                Err(e) => last_error = format!("{program}: {e}"),
            }
        }
        Err(last_error)
    }
}

#[tauri::command]
async fn open_in_terminal(cwd: String, command: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open_in_terminal_blocking(&cwd, &command))
        .await
        .map_err(|e| format!("terminal task failed: {e}"))?
}

struct TerminalOutputState {
    attached: bool,
    buffer: Vec<u8>,
}

struct TerminalHandle {
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    #[cfg_attr(not(windows), allow(dead_code))]
    pid: Option<u32>,
    output: Arc<Mutex<TerminalOutputState>>,
}

#[derive(Default)]
struct TerminalManager {
    sessions: Arc<Mutex<HashMap<String, TerminalHandle>>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TerminalLaunchRequest {
    tool: String,
    shell: Option<String>,
    args: Vec<String>,
    cwd: String,
    cols: u16,
    rows: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalInfo {
    id: String,
    pid: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalOutputEvent {
    id: String,
    data: Vec<u8>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalExitEvent {
    id: String,
    code: u32,
    success: bool,
    error: Option<String>,
}

fn find_terminal_program(tool: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    #[cfg(windows)]
    let extensions: Vec<String> = {
        let mut exts: Vec<String> = std::env::var("PATHEXT")
            .unwrap_or_default()
            .split(';')
            .filter(|ext| !ext.is_empty())
            .map(|ext| ext.to_ascii_lowercase())
            .collect();
        for fallback in [".exe", ".cmd", ".bat", ".com", ".ps1"] {
            if !exts.iter().any(|ext| ext == fallback) {
                exts.push(fallback.to_string());
            }
        }
        exts
    };
    #[cfg(not(windows))]
    let extensions: Vec<String> = vec![String::new()];
    for dir in std::env::split_paths(&path_var) {
        for ext in &extensions {
            let candidate = dir.join(format!("{tool}{ext}"));
            if executable_file(&candidate) {
                return Some(candidate);
            }
        }
    }
    None
}

#[cfg(windows)]
fn quote_powershell(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn terminal_command(program: &Path, args: &[String], cwd: &Path) -> Result<CommandBuilder, String> {
    #[cfg(windows)]
    {
        let is_script = program
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| matches!(ext.to_ascii_lowercase().as_str(), "cmd" | "bat" | "ps1"));
        if is_script {
            let quoted_program = quote_powershell(&program.to_string_lossy());
            let quoted_args = args
                .iter()
                .map(|arg| quote_powershell(arg))
                .collect::<Vec<_>>()
                .join(" ");
            let command = if quoted_args.is_empty() {
                format!("& {quoted_program}")
            } else {
                format!("& {quoted_program} {quoted_args}")
            };
            let mut builder = CommandBuilder::new("powershell.exe");
            builder.args(["-NoLogo", "-NoProfile", "-Command", command.as_str()]);
            builder.cwd(cwd);
            return Ok(builder);
        }
    }
    let mut builder = CommandBuilder::new(program);
    builder.args(args);
    builder.cwd(cwd);
    #[cfg(unix)]
    {
        builder.env("TERM", "xterm-256color");
        builder.env("COLORTERM", "truecolor");
    }
    Ok(builder)
}

// Ordinary terminals accept only a shell profile, never a command string or startup arguments.
fn shell_program(profile: &str) -> Option<PathBuf> {
    let path = Path::new(profile);
    if path.is_absolute() {
        let name = path.file_name()?.to_str()?.to_ascii_lowercase();
        #[cfg(windows)]
        let allowed = [
            "powershell.exe",
            "pwsh.exe",
            "cmd.exe",
            "bash.exe",
            "wsl.exe",
            "nu.exe",
            "fish.exe",
            "zsh.exe",
        ];
        #[cfg(not(windows))]
        let allowed = [
            "sh", "bash", "zsh", "fish", "nu", "pwsh", "dash", "ksh", "tcsh",
        ];
        return (allowed.contains(&name.as_str()) && executable_file(path))
            .then(|| path.to_owned());
    }
    #[cfg(windows)]
    {
        if profile == "git-bash" {
            let git =
                find_terminal_program("git").and_then(|p| Some(p.parent()?.parent()?.to_owned()));
            return [
                git,
                std::env::var_os("ProgramFiles").map(|p| PathBuf::from(p).join("Git")),
            ]
            .into_iter()
            .flatten()
            .map(|p| p.join("bin/bash.exe"))
            .find(|p| p.is_absolute() && executable_file(p));
        }
        if !matches!(profile, "powershell" | "cmd" | "wsl" | "pwsh") {
            return None;
        }
    }
    #[cfg(not(windows))]
    if !matches!(profile, "bash" | "zsh" | "fish" | "sh" | "pwsh") {
        return None;
    }
    let program = find_terminal_program(profile).filter(|p| p.is_absolute())?;
    #[cfg(windows)]
    if !program.extension()?.eq_ignore_ascii_case("exe") {
        return None;
    }
    Some(program)
}

fn launch_program(request: &TerminalLaunchRequest) -> Result<PathBuf, String> {
    let tool = request.tool.trim();
    if tool == "shell" && request.args.is_empty() {
        return request
            .shell
            .as_deref()
            .and_then(shell_program)
            .ok_or_else(|| "Shell not found or unsupported".to_string());
    }
    if !TERMINAL_TOOLS.contains(&tool) || request.shell.is_some() {
        return Err(format!("unsupported terminal tool: {}", request.tool));
    }
    find_terminal_program(tool).ok_or_else(|| {
        format!("{tool} CLI was not found on PATH. Install it or open a system terminal.")
    })
}

fn terminal_start_blocking(
    app: &AppHandle,
    request: TerminalLaunchRequest,
) -> Result<TerminalInfo, String> {
    let program = launch_program(&request)?;
    let cwd_text = request.cwd.trim();
    if cwd_text.is_empty() {
        return Err("session has no working directory".to_string());
    }
    let cwd = PathBuf::from(cwd_text);
    if !cwd.is_dir() {
        return Err(format!("working directory does not exist: {cwd_text}"));
    }
    if request.args.len() > 16 || request.args.iter().any(|arg| arg.contains('\0')) {
        return Err("invalid terminal arguments".to_string());
    }
    let command = terminal_command(&program, &request.args, &cwd)?;
    let rows = request.rows.clamp(4, 200);
    let cols = request.cols.clamp(20, 400);
    let pty_system = NativePtySystem::default();
    let pair = pty_system
        .openpty(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("cannot open terminal: {e}"))?;
    let mut child = pair
        .slave
        .spawn_command(command)
        .map_err(|e| format!("cannot start {}: {e}", request.tool))?;
    drop(pair.slave);
    let mut reader = match pair.master.try_clone_reader() {
        Ok(reader) => reader,
        Err(e) => {
            let mut killer = child.clone_killer();
            let _ = killer.kill();
            return Err(format!("cannot read terminal: {e}"));
        }
    };
    let writer = match pair.master.take_writer() {
        Ok(writer) => writer,
        Err(e) => {
            let mut killer = child.clone_killer();
            let _ = killer.kill();
            return Err(format!("cannot write terminal: {e}"));
        }
    };
    let killer = child.clone_killer();
    let pid = child.process_id();
    let id = format!(
        "term-{}-{}",
        now_millis(),
        TERMINAL_COUNTER.fetch_add(1, Ordering::Relaxed)
    );

    let output = Arc::new(Mutex::new(TerminalOutputState {
        attached: false,
        buffer: Vec::new(),
    }));
    let manager = app.state::<TerminalManager>();
    let sessions = manager.sessions.clone();
    {
        let mut map = sessions
            .lock()
            .map_err(|_| "terminal state lock failed".to_string())?;
        map.insert(
            id.clone(),
            TerminalHandle {
                master: Mutex::new(pair.master),
                writer: Mutex::new(writer),
                killer: Mutex::new(killer),
                pid,
                output: output.clone(),
            },
        );
    }

    let output_app = app.clone();
    let output_id = id.clone();
    let reader_output = output;
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    let data = buf[..n].to_vec();
                    let attached = match reader_output.lock() {
                        Ok(mut state) => {
                            if state.attached {
                                true
                            } else {
                                state.buffer.extend_from_slice(&data);
                                if state.buffer.len() > 256 * 1024 {
                                    let overflow = state.buffer.len() - 256 * 1024;
                                    state.buffer.drain(..overflow);
                                }
                                false
                            }
                        }
                        Err(_) => break,
                    };
                    if attached {
                        let _ = output_app.emit(
                            "terminal-output",
                            TerminalOutputEvent {
                                id: output_id.clone(),
                                data,
                            },
                        );
                    }
                }
                Err(_) => break,
            }
        }
    });

    let exit_app = app.clone();
    let exit_id = id.clone();
    let exit_sessions = sessions.clone();
    std::thread::spawn(move || {
        let result = child.wait();
        if let Ok(mut map) = exit_sessions.lock() {
            map.remove(&exit_id);
        }
        let (code, success, error) = match result {
            Ok(status) => (status.exit_code(), status.success(), None),
            Err(err) => (1, false, Some(err.to_string())),
        };
        let _ = exit_app.emit(
            "terminal-exit",
            TerminalExitEvent {
                id: exit_id,
                code,
                success,
                error,
            },
        );
    });

    Ok(TerminalInfo { id, pid })
}

fn terminate_terminal_handle(handle: &TerminalHandle) {
    #[cfg(windows)]
    if let Some(pid) = handle.pid {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .status();
    }
    if let Ok(mut killer) = handle.killer.lock() {
        let _ = killer.kill();
    }
}

fn terminal_stop_in(manager: &TerminalManager, id: &str) -> Result<(), String> {
    let mut sessions = manager
        .sessions
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    if let Some(handle) = sessions.get(id) {
        terminate_terminal_handle(handle);
    }
    sessions.remove(id);
    Ok(())
}

fn terminal_stop_all(app: &AppHandle) {
    let Some(manager) = app.try_state::<TerminalManager>() else {
        return;
    };
    if let Ok(mut sessions) = manager.sessions.lock() {
        for (_, handle) in sessions.drain() {
            terminate_terminal_handle(&handle);
        }
    };
}

#[tauri::command]
async fn terminal_start(
    app: AppHandle,
    request: TerminalLaunchRequest,
) -> Result<TerminalInfo, String> {
    tauri::async_runtime::spawn_blocking(move || terminal_start_blocking(&app, request))
        .await
        .map_err(|e| format!("terminal task failed: {e}"))?
}

#[tauri::command]
fn terminal_attach(app: AppHandle, id: String) -> Result<Vec<u8>, String> {
    let manager = app.state::<TerminalManager>();
    let sessions = manager
        .sessions
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    let handle = sessions
        .get(&id)
        .ok_or_else(|| "terminal is not running".to_string())?;
    let mut state = handle
        .output
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    state.attached = true;
    Ok(std::mem::take(&mut state.buffer))
}

#[tauri::command]
fn terminal_write(app: AppHandle, id: String, data: String) -> Result<(), String> {
    let manager = app.state::<TerminalManager>();
    let sessions = manager
        .sessions
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    let handle = sessions
        .get(&id)
        .ok_or_else(|| "terminal is not running".to_string())?;
    let mut writer = handle
        .writer
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    writer
        .write_all(data.as_bytes())
        .and_then(|_| writer.flush())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_resize(app: AppHandle, id: String, rows: u16, cols: u16) -> Result<(), String> {
    let manager = app.state::<TerminalManager>();
    let sessions = manager
        .sessions
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    let handle = sessions
        .get(&id)
        .ok_or_else(|| "terminal is not running".to_string())?;
    let master = handle
        .master
        .lock()
        .map_err(|_| "terminal state lock failed".to_string())?;
    master
        .resize(PtySize {
            rows: rows.clamp(4, 200),
            cols: cols.clamp(20, 400),
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn terminal_stop(app: AppHandle, id: String) -> Result<(), String> {
    let manager = app.state::<TerminalManager>();
    terminal_stop_in(&manager, &id)
}

fn mcp_cli_candidates(app: &AppHandle) -> Vec<PathBuf> {
    let name = if cfg!(windows) { "aa.exe" } else { "aa" };
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(PathBuf::from))
        .unwrap_or_else(|| PathBuf::from("."));
    let mut candidates = vec![exe_dir.join(name)];
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join(name));
        candidates.push(resource_dir.join("binaries").join(name));
    }
    candidates.push(exe_dir.join("binaries").join(name));
    // Development runs from src-tauri/target/debug; the standalone build and
    // sidecar live in the repository root.
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let repo_root = manifest_dir.parent().map(Path::to_path_buf);
    if let Some(root) = &repo_root {
        candidates.push(root.join("dist-cli").join(name));
        candidates.push(root.join("src-tauri").join("binaries").join(name));
        if let Ok(entries) = fs::read_dir(root.join("src-tauri").join("binaries")) {
            for entry in entries.flatten() {
                let file = entry.path();
                let file_name = file.file_name().and_then(|n| n.to_str()).unwrap_or("");
                let sidecar_name = file_name.starts_with("aa-")
                    && if cfg!(windows) {
                        file_name.ends_with(".exe")
                    } else {
                        !file_name.contains('.')
                    };
                if sidecar_name {
                    candidates.push(file);
                }
            }
        }
    }
    candidates
}

fn find_mcp_cli(app: &AppHandle) -> Option<PathBuf> {
    mcp_cli_candidates(app)
        .into_iter()
        .find(|path| path.is_file())
}

fn executable_file(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        meta.is_file() && meta.permissions().mode() & 0o111 != 0
    }
    #[cfg(not(unix))]
    {
        meta.is_file()
    }
}

fn find_on_path(name: &str, path_var: Option<&std::ffi::OsStr>) -> bool {
    let Some(paths) = path_var else {
        return false;
    };
    let extensions: Vec<String> = if cfg!(windows) {
        let from_env = std::env::var("PATHEXT").unwrap_or_default();
        let mut exts: Vec<String> = from_env
            .split(';')
            .filter(|ext| !ext.is_empty())
            .map(|ext| ext.to_ascii_lowercase())
            .collect();
        for fallback in [".exe", ".cmd", ".bat", ".ps1"] {
            if !exts.iter().any(|ext| ext == fallback) {
                exts.push(fallback.to_string());
            }
        }
        exts
    } else {
        Vec::new()
    };
    for dir in std::env::split_paths(paths) {
        if extensions.is_empty() {
            if executable_file(&dir.join(name)) {
                return true;
            }
        } else {
            for ext in &extensions {
                if executable_file(&dir.join(format!("{name}{ext}"))) {
                    return true;
                }
            }
        }
    }
    false
}

fn command_on_path(name: &str) -> bool {
    let path_var = std::env::var_os("PATH");
    find_on_path(name, path_var.as_deref())
}

fn detect_mcp_clients_blocking() -> Vec<String> {
    let home = home_dir();
    let mut found = Vec::new();
    if command_on_path("claude") {
        found.push("claude");
    }
    if command_on_path("codex") {
        found.push("codex");
    }
    // The desktop app is installed as an application, not necessarily a CLI.
    if home.join(".cursor").is_dir() {
        found.push("grok-desktop");
    }
    if command_on_path("grok") {
        found.push("grok");
    }
    if command_on_path("opencode") {
        found.push("opencode");
    }
    if command_on_path("kimi") {
        found.push("kimi");
    }
    if command_on_path("gemini") {
        found.push("gemini");
    }
    if command_on_path("copilot") {
        found.push("copilot");
    }
    found.into_iter().map(str::to_string).collect()
}

#[tauri::command]
fn detect_mcp_clients() -> Vec<String> {
    detect_mcp_clients_blocking()
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalTools {
    agents: Vec<String>,
    shells: Vec<String>,
    home: Option<String>,
}

const LOCAL_AGENT_COMMANDS: &[(&str, &str)] = &[
    ("claude-code", "claude"),
    ("codex", "codex"),
    ("gemini", "gemini"),
    ("opencode", "opencode"),
    ("kimi", "kimi"),
    ("copilot", "copilot"),
    ("grok-build", "grok"),
];

fn detect_local_agents_with<F: Fn(&str) -> bool>(has: F) -> Vec<String> {
    LOCAL_AGENT_COMMANDS
        .iter()
        .filter(|(_, command)| has(command))
        .map(|(agent, _)| (*agent).to_string())
        .collect()
}

fn detect_local_shells() -> Vec<String> {
    #[cfg(windows)]
    let profiles = ["powershell", "cmd", "pwsh", "git-bash", "wsl"];
    #[cfg(not(windows))]
    let profiles = ["bash", "zsh", "fish", "sh", "pwsh"];
    profiles
        .iter()
        .filter(|profile| shell_program(profile).is_some())
        .map(|profile| (*profile).to_string())
        .collect()
}

#[tauri::command]
fn detect_local_tools() -> LocalTools {
    LocalTools {
        agents: detect_local_agents_with(command_on_path),
        shells: detect_local_shells(),
        home: Some(home_dir().to_string_lossy().into_owned()),
    }
}

const MAX_PROJECT_FILES: usize = 4000;

fn ignored_project_dir(name: &str) -> bool {
    matches!(
        name,
        ".git"
            | "node_modules"
            | "target"
            | "dist"
            | "build"
            | ".next"
            | ".nuxt"
            | ".turbo"
            | ".cache"
            | "__pycache__"
            | ".venv"
            | "venv"
    )
}

fn list_project_files_blocking(cwd: &str) -> Vec<String> {
    let root = Path::new(cwd);
    if !root.is_absolute() || !root.is_dir() {
        return Vec::new();
    }
    let mut files = Vec::new();
    let walker = WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            entry.depth() == 0
                || !(entry.file_type().is_dir()
                    && entry.file_name().to_str().is_some_and(ignored_project_dir))
        });
    for entry in walker.flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let Ok(relative) = entry.path().strip_prefix(root) else {
            continue;
        };
        let Some(path) = relative.to_str() else {
            continue;
        };
        let normalized = path.replace('\\', "/");
        if normalized.is_empty() || normalized.len() > 512 {
            continue;
        }
        files.push(normalized);
        if files.len() >= MAX_PROJECT_FILES {
            break;
        }
    }
    files
}

#[tauri::command]
fn list_project_files(cwd: String) -> Vec<String> {
    list_project_files_blocking(&cwd)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpConnectResult {
    path: String,
    config_path: String,
    mode: String,
    backed_up: bool,
    changed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpDisconnectResult {
    config_path: String,
    backed_up: bool,
    changed: bool,
}

fn mcp_stable_cli_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|e| format!("cannot resolve app data dir: {e}"))?
        .join("bin");
    fs::create_dir_all(&dir).map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
    let name = if cfg!(windows) { "aa.exe" } else { "aa" };
    Ok(dir.join(name))
}

fn mcp_prepare_cli_blocking(app: &AppHandle) -> Result<String, String> {
    let source = find_mcp_cli(app).ok_or_else(|| {
        "bundled aa executable not found; build it with pnpm cli:build:sidecar".to_string()
    })?;
    let target = mcp_stable_cli_path(app)?;
    let needs_copy = match (fs::metadata(&source), fs::metadata(&target)) {
        (Ok(src), Ok(dst)) => {
            dst.len() != src.len()
                || match (src.modified(), dst.modified()) {
                    (Ok(src_time), Ok(dst_time)) => src_time > dst_time,
                    _ => true,
                }
        }
        (Ok(_), Err(_)) => true,
        _ => false,
    };
    if needs_copy {
        let tmp = target.with_file_name(format!(
            "{}.tmp",
            target.file_name().and_then(|n| n.to_str()).unwrap_or("aa")
        ));
        fs::copy(&source, &tmp).map_err(|e| format!("cannot copy aa executable: {e}"))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&tmp, fs::Permissions::from_mode(0o755));
        }
        if target.exists() {
            if let Err(e) = fs::remove_file(&target) {
                let _ = fs::remove_file(&tmp);
                if target.is_file() {
                    // A client may be running the stable executable (common on
                    // Windows). Keep the working older copy instead of failing
                    // the whole connect flow.
                    return Ok(target.to_string_lossy().to_string());
                }
                return Err(format!("cannot replace {}: {e}", target.display()));
            }
        }
        if let Err(e) = fs::rename(&tmp, &target) {
            let _ = fs::remove_file(&tmp);
            if target.is_file() {
                return Ok(target.to_string_lossy().to_string());
            }
            return Err(format!("cannot install aa executable: {e}"));
        }
    }
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
async fn mcp_prepare_cli(app: AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || mcp_prepare_cli_blocking(&app))
        .await
        .map_err(|e| format!("mcp prepare task failed: {e}"))?
}

fn agent_home(home: &Path, var: &str, default_parts: &[&str]) -> PathBuf {
    if home == home_dir() {
        if let Some(value) = std::env::var_os(var) {
            return PathBuf::from(value);
        }
    }
    let mut path = home.to_path_buf();
    for part in default_parts {
        path = path.join(part);
    }
    path
}

fn grok_home_for(home: &Path) -> PathBuf {
    if home == home_dir() {
        if let Some(value) = std::env::var_os("GROK_HOME") {
            return PathBuf::from(value);
        }
    }
    home.join(".grok")
}

/// Returns (config path, writer mode). Only known client config locations are
/// ever written to.
fn mcp_config_target(client_id: &str, home: &Path) -> Result<(PathBuf, &'static str), String> {
    match client_id {
        "claude" => {
            let path = if home == home_dir() {
                std::env::var_os("CLAUDE_CONFIG_DIR")
                    .map(|d| PathBuf::from(d).join(".claude.json"))
                    .unwrap_or_else(|| home.join(".claude.json"))
            } else {
                home.join(".claude.json")
            };
            Ok((path, "json"))
        }
        "codex" => Ok((home.join(".codex").join("config.toml"), "toml")),
        "grok-desktop" => Ok((home.join(".cursor").join("mcp.json"), "json")),
        "grok" => Ok((grok_home_for(home).join("config.toml"), "toml")),
        "opencode" => {
            if home == home_dir() {
                if let Some(file) = std::env::var_os("OPENCODE_CONFIG") {
                    return Ok((PathBuf::from(file), "opencode"));
                }
            }
            let dir = if home == home_dir() {
                if let Some(dir) = std::env::var_os("OPENCODE_CONFIG_DIR") {
                    PathBuf::from(dir)
                } else {
                    std::env::var_os("XDG_CONFIG_HOME")
                        .map(PathBuf::from)
                        .unwrap_or_else(|| home.join(".config"))
                        .join("opencode")
                }
            } else {
                home.join(".config").join("opencode")
            };
            for name in ["opencode.jsonc", "opencode.json", "config.json"] {
                let candidate = dir.join(name);
                if candidate.is_file() {
                    return Ok((candidate, "opencode"));
                }
            }
            Ok((dir.join("opencode.json"), "opencode"))
        }
        "kimi" => Ok((
            agent_home(home, "KIMI_CODE_HOME", &[".kimi-code"]).join("mcp.json"),
            "json",
        )),
        "gemini" => Ok((home.join(".gemini").join("settings.json"), "json")),
        "copilot" => Ok((
            agent_home(home, "COPILOT_HOME", &[".copilot"]).join("mcp-config.json"),
            "json",
        )),
        _ => Err(format!("unsupported MCP client: {client_id}")),
    }
}

fn backup_config_file(path: &Path) -> Result<bool, String> {
    if !path.is_file() {
        return Ok(false);
    }
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "invalid config filename".to_string())?;
    let backup = path.with_file_name(format!("{name}.bak"));
    fs::copy(path, &backup).map_err(|e| format!("cannot back up {}: {e}", path.display()))?;
    Ok(true)
}

fn write_text_atomic(path: &Path, content: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("cannot create {}: {e}", parent.display()))?;
    }
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "invalid config filename".to_string())?;
    let tmp = path.with_file_name(format!("{name}.aa-tmp"));
    fs::write(&tmp, content).map_err(|e| format!("cannot write {}: {e}", tmp.display()))?;
    #[cfg(windows)]
    if path.exists() {
        // Stage the old file instead of deleting it first, so a failed swap
        // cannot leave the user without a config file.
        let old = path.with_file_name(format!("{name}.aa-old"));
        let _ = fs::remove_file(&old);
        if let Err(e) = fs::rename(path, &old) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("cannot replace {}: {e}", path.display()));
        }
        if let Err(e) = fs::rename(&tmp, path) {
            let _ = fs::rename(&old, path);
            let _ = fs::remove_file(&tmp);
            return Err(format!("cannot replace {}: {e}", path.display()));
        }
        let _ = fs::remove_file(&old);
        return Ok(());
    }
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("cannot replace {}: {e}", path.display())
    })
}

fn read_config_json(path: &Path) -> Result<serde_json::Map<String, Value>, String> {
    if !path.exists() {
        return Ok(serde_json::Map::new());
    }
    let text =
        fs::read_to_string(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
    if text.trim().is_empty() {
        return Ok(serde_json::Map::new());
    }
    let value: Value = serde_json::from_str(&text).map_err(|e| {
        format!(
            "{} is not valid JSON ({e}); copy the snippet manually",
            path.display()
        )
    })?;
    value
        .as_object()
        .cloned()
        .ok_or_else(|| format!("{} must contain a JSON object", path.display()))
}

fn json_entry(cli_path: &str) -> Value {
    json!({ "command": cli_path, "args": ["mcp"] })
}

fn json_merge_server(
    root: &mut serde_json::Map<String, Value>,
    _client_id: &str,
    cli_path: &str,
    remove: bool,
) -> bool {
    let servers = root
        .entry("mcpServers".to_string())
        .or_insert_with(|| json!({}));
    let Some(servers) = servers.as_object_mut() else {
        return false;
    };
    if remove {
        return servers.remove("agent-archive").is_some();
    }
    servers.insert("agent-archive".to_string(), json_entry(cli_path));
    true
}

fn json_has_server(root: &serde_json::Map<String, Value>, _client_id: &str) -> bool {
    root.get("mcpServers")
        .and_then(Value::as_object)
        .is_some_and(|servers| servers.contains_key("agent-archive"))
}

const TOML_HEADER: &str = "[mcp_servers.agent-archive]";

fn toml_has_server(text: &str) -> bool {
    text.lines().any(|line| line.trim() == TOML_HEADER)
}

fn toml_remove_server(text: &str) -> (String, bool) {
    let mut out: Vec<&str> = Vec::new();
    let mut skipping = false;
    let mut removed = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed == TOML_HEADER {
            skipping = true;
            removed = true;
            continue;
        }
        if skipping {
            if trimmed.starts_with('[') {
                skipping = false;
            } else {
                continue;
            }
        }
        out.push(line);
    }
    let mut result = out.join("\n");
    if !result.is_empty() && !result.ends_with('\n') {
        result.push('\n');
    }
    (result, removed)
}

fn toml_merge_server(text: &str, cli_path: &str) -> String {
    let (mut base, _) = toml_remove_server(text);
    while base.ends_with("\n\n") {
        base.pop();
    }
    if !base.is_empty() && !base.ends_with('\n') {
        base.push('\n');
    }
    if !base.is_empty() {
        base.push('\n');
    }
    base.push_str(&format!(
        "{TOML_HEADER}\ncommand = {}\nargs = [\"mcp\"]\n",
        serde_json::to_string(cli_path).unwrap_or_else(|_| "\"aa\"".to_string())
    ));
    base
}

fn mcp_connect_blocking(app: &AppHandle, client_id: &str) -> Result<McpConnectResult, String> {
    let cli_path = mcp_prepare_cli_blocking(app)?;
    let home = home_dir();
    let (config_path, mode) = mcp_config_target(client_id, &home)?;
    let config_display = config_path.to_string_lossy().to_string();
    let backed_up = backup_config_file(&config_path)?;
    let changed = match mode {
        "opencode" => {
            return Err("OpenCode JSONC configs are edited by the app's JSONC editor".to_string())
        }
        "json" => {
            let mut root = read_config_json(&config_path)?;
            if json_merge_server(&mut root, client_id, &cli_path, false) {
                let text = serde_json::to_string_pretty(&Value::Object(root))
                    .map_err(|e| e.to_string())?;
                write_text_atomic(&config_path, &format!("{text}\n"))?;
                true
            } else {
                return Err(format!(
                    "{} has an incompatible shape; copy the snippet manually",
                    config_path.display()
                ));
            }
        }
        "toml" => {
            let text = if config_path.exists() {
                fs::read_to_string(&config_path)
                    .map_err(|e| format!("cannot read {}: {e}", config_path.display()))?
            } else {
                String::new()
            };
            let next = toml_merge_server(&text, &cli_path);
            write_text_atomic(&config_path, &next)?;
            true
        }
        _ => return Err("unsupported config format".to_string()),
    };
    Ok(McpConnectResult {
        path: cli_path,
        config_path: config_display,
        mode: mode.to_string(),
        backed_up,
        changed,
    })
}

fn mcp_disconnect_blocking(client_id: &str) -> Result<McpDisconnectResult, String> {
    let home = home_dir();
    let (config_path, mode) = mcp_config_target(client_id, &home)?;
    let config_display = config_path.to_string_lossy().to_string();
    if !config_path.exists() {
        return Ok(McpDisconnectResult {
            config_path: config_display,
            backed_up: false,
            changed: false,
        });
    }
    let backed_up = backup_config_file(&config_path)?;
    let changed = match mode {
        "opencode" => {
            return Err("OpenCode JSONC configs are edited by the app's JSONC editor".to_string())
        }
        "json" => {
            let mut root = read_config_json(&config_path)?;
            if json_merge_server(&mut root, client_id, "", true) {
                let text = serde_json::to_string_pretty(&Value::Object(root))
                    .map_err(|e| e.to_string())?;
                write_text_atomic(&config_path, &format!("{text}\n"))?;
                true
            } else {
                false
            }
        }
        "toml" => {
            let text = fs::read_to_string(&config_path)
                .map_err(|e| format!("cannot read {}: {e}", config_path.display()))?;
            let (next, removed) = toml_remove_server(&text);
            if removed {
                write_text_atomic(&config_path, &next)?;
            }
            removed
        }
        _ => return Err("unsupported config format".to_string()),
    };
    Ok(McpDisconnectResult {
        config_path: config_display,
        backed_up,
        changed,
    })
}

fn mcp_connection_state_blocking(client_id: &str) -> Result<bool, String> {
    let home = home_dir();
    let (config_path, mode) = mcp_config_target(client_id, &home)?;
    if !config_path.exists() {
        return Ok(false);
    }
    match mode {
        "opencode" => Err("OpenCode state is checked by the app's JSONC editor".to_string()),
        "json" => {
            let text = fs::read_to_string(&config_path)
                .map_err(|e| format!("cannot read {}: {e}", config_path.display()))?;
            let value: Value = match serde_json::from_str(&text) {
                Ok(v) => v,
                Err(_) => return Ok(false),
            };
            Ok(value
                .as_object()
                .is_some_and(|root| json_has_server(root, client_id)))
        }
        "toml" => {
            let text = fs::read_to_string(&config_path)
                .map_err(|e| format!("cannot read {}: {e}", config_path.display()))?;
            Ok(toml_has_server(&text))
        }
        _ => Ok(false),
    }
}

#[tauri::command]
async fn mcp_connect_client(app: AppHandle, client_id: String) -> Result<McpConnectResult, String> {
    tauri::async_runtime::spawn_blocking(move || mcp_connect_blocking(&app, &client_id))
        .await
        .map_err(|e| format!("mcp connect task failed: {e}"))?
}

#[tauri::command]
async fn mcp_disconnect_client(client_id: String) -> Result<McpDisconnectResult, String> {
    tauri::async_runtime::spawn_blocking(move || mcp_disconnect_blocking(&client_id))
        .await
        .map_err(|e| format!("mcp disconnect task failed: {e}"))?
}

#[tauri::command]
fn mcp_connection_state(client_id: String) -> Result<bool, String> {
    mcp_connection_state_blocking(&client_id)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpClientConfigInfo {
    path: String,
    exists: bool,
    content: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McpWriteConfigResult {
    path: String,
    backed_up: bool,
}

fn mcp_read_client_config_blocking(client_id: &str) -> Result<McpClientConfigInfo, String> {
    let home = home_dir();
    let (path, _) = mcp_config_target(client_id, &home)?;
    let exists = path.is_file();
    let content = if exists {
        Some(
            fs::read_to_string(&path)
                .map_err(|e| format!("cannot read {}: {e}", path.display()))?,
        )
    } else {
        None
    };
    Ok(McpClientConfigInfo {
        path: path.to_string_lossy().to_string(),
        exists,
        content,
    })
}

fn mcp_write_client_config_blocking(
    client_id: &str,
    content: &str,
) -> Result<McpWriteConfigResult, String> {
    if content.len() > 5 * 1024 * 1024 {
        return Err("config content is unexpectedly large".to_string());
    }
    let home = home_dir();
    let (path, _) = mcp_config_target(client_id, &home)?;
    let backed_up = backup_config_file(&path)?;
    write_text_atomic(&path, content)?;
    Ok(McpWriteConfigResult {
        path: path.to_string_lossy().to_string(),
        backed_up,
    })
}

#[tauri::command]
async fn mcp_read_client_config(client_id: String) -> Result<McpClientConfigInfo, String> {
    tauri::async_runtime::spawn_blocking(move || mcp_read_client_config_blocking(&client_id))
        .await
        .map_err(|e| format!("mcp read config task failed: {e}"))?
}

#[tauri::command]
async fn mcp_write_client_config(
    client_id: String,
    content: String,
) -> Result<McpWriteConfigResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        mcp_write_client_config_blocking(&client_id, &content)
    })
    .await
    .map_err(|e| format!("mcp write config task failed: {e}"))?
}

struct TrayState {
    show_item: MenuItem<tauri::Wry>,
    quit_item: MenuItem<tauri::Wry>,
}

struct TrayLabels {
    show: &'static str,
    quit: &'static str,
}

fn tray_labels(locale: &str) -> TrayLabels {
    if locale.eq_ignore_ascii_case("zh") {
        TrayLabels {
            show: "显示窗口",
            quit: "退出",
        }
    } else {
        TrayLabels {
            show: "Show window",
            quit: "Quit",
        }
    }
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let labels = tray_labels("en");
    let show_item = MenuItem::with_id(app, "tray-show", labels.show, true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "tray-quit", labels.quit, true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show_item, &quit_item])?;
    let mut builder = TrayIconBuilder::with_id("main-tray")
        .menu(&menu)
        .tooltip("Agent Archive")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "tray-show" => show_main_window(app),
            "tray-quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    app.manage(TrayState {
        show_item,
        quit_item,
    });
    Ok(())
}

#[tauri::command]
fn set_tray_locale(app: AppHandle, locale: String) -> Result<(), String> {
    let Some(state) = app.try_state::<TrayState>() else {
        return Ok(());
    };
    let labels = tray_labels(&locale);
    state
        .show_item
        .set_text(labels.show)
        .map_err(|e| e.to_string())?;
    state
        .quit_item
        .set_text(labels.quit)
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(TerminalManager::default())
        .manage(chat::Chats::default())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app);
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            // A missing tray (typically Linux without AppIndicator) degrades to
            // the normal close-quits behavior instead of failing startup.
            let _ = setup_tray(app);
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if window.app_handle().try_state::<TrayState>().is_some() {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            list_log_files,
            read_log_file,
            snapshot_get_settings,
            snapshot_set_settings,
            snapshot_stats,
            list_snapshot_keys,
            save_snapshots,
            delete_snapshot,
            clear_snapshots,
            load_cache_snapshot,
            cache_sessions,
            prune_cache,
            search_messages,
            rewind_times,
            save_rewind,
            write_export,
            open_in_terminal,
            chat::chat_start,
            workspace_git::chat_branch,
            workspace_git::chat_branches,
            workspace_git::chat_fetch_branches,
            workspace_git::chat_switch_branch,
            chat::chat_write,
            chat::chat_stop,
            terminal_start,
            terminal_attach,
            terminal_write,
            terminal_resize,
            terminal_stop,
            detect_mcp_clients,
            detect_local_tools,
            list_project_files,
            mcp_prepare_cli,
            mcp_connect_client,
            mcp_disconnect_client,
            mcp_connection_state,
            mcp_read_client_config,
            mcp_write_client_config,
            set_tray_locale
        ])
        .build(tauri::generate_context!())
        .expect("error while building Agent Archive")
        .run(|app, event| {
            if let RunEvent::Exit = &event {
                chat::stop_all(app);
                terminal_stop_all(app);
            }
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = event {
                show_main_window(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_home() -> PathBuf {
        std::env::temp_dir().join("agent-archive-allow-list-test")
    }

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        create_schema(&conn).unwrap();
        conn
    }

    fn write_for(
        key: &str,
        session_id: &str,
        title: &str,
        messages: &[(&str, i64, &str, &str)],
    ) -> CacheWrite {
        CacheWrite {
            source_key: key.to_string(),
            source_stamp: "f:1:1".to_string(),
            parser_version: 1,
            ok: true,
            skipped_lines: 0,
            session: Some(CacheSession {
                user_times: vec![Some(123), None],
                session_id: session_id.to_string(),
                agent: "claude-code".to_string(),
                title: title.to_string(),
                project: "demo".to_string(),
                cwd: "/demo".to_string(),
                started_at: "2026-01-01T00:00:00Z".to_string(),
                updated_at: "2026-01-02T00:00:00Z".to_string(),
                message_count: messages.len() as i64,
                user_message_count: 1,
                code_block_count: 0,
                file_path: key.to_string(),
            }),
            messages: messages
                .iter()
                .map(|(id, index, role, text)| CachedMessage {
                    message_id: (*id).to_string(),
                    message_index: *index,
                    role: (*role).to_string(),
                    text: (*text).to_string(),
                })
                .collect(),
        }
    }

    #[test]
    fn allows_known_agent_directories_and_formats() {
        let home = test_home();
        for relative in [
            ".claude/projects/p/session.jsonl",
            ".codex/sessions/2026/rollout-1.jsonl",
            ".cursor/projects/p/agent-transcripts/session.jsonl",
            ".gemini/tmp/demo/chats/session-1.json",
            ".gemini/tmp/demo/chats/session-1.jsonl",
            ".dsh/sessions/--p--/s/session.v3.jsonl",
            ".dsh/sessions/--p--/s/session.v3.jsonl.zstd",
            ".workbuddy/projects/p/session.jsonl",
            ".workbuddy-ai/projects/p/session.jsonl",
            ".openclaw/agents/a/sessions/s.jsonl",
            ".openclaw-autoclaw/agents/a/sessions/s.jsonl",
            ".codebuddy/projects/p/session.jsonl",
            ".kimi-code/sessions/w/s/agents/main/wire.jsonl",
            ".copilot/session-store.db",
            ".grok/sessions/a/updates.jsonl",
        ] {
            assert!(
                is_allowed_log_in(&home, &home.join(relative)),
                "{relative} should be readable"
            );
        }
    }

    #[test]
    fn rejects_parent_directory_traversal() {
        let home = test_home();
        for relative in [
            ".claude/../../outside/evil.jsonl",
            ".workbuddy/../../../outside/evil.jsonl",
            ".gemini/tmp/demo/chats/../../../../../outside/session-1.json",
        ] {
            assert!(
                !is_allowed_log_in(&home, &home.join(relative)),
                "{relative} must not escape the home directory"
            );
        }
    }

    #[test]
    fn rejects_unknown_prefixes_and_formats() {
        let home = test_home();
        for relative in [
            ".pictures/photo.jsonl",
            ".qwen/session.jsonl",
            "notes.jsonl",
            ".gemini/tmp/demo/other.json",
            ".copilot/other.db",
            ".claude/notes.txt",
            ".grok/other.jsonl",
            ".grok/sessions/a/other.jsonl",
        ] {
            assert!(
                !is_allowed_log_in(&home, &home.join(relative)),
                "{relative} should be rejected"
            );
        }
        let outside = std::env::temp_dir().join("agent-archive-outside.jsonl");
        assert!(!is_allowed_log_in(&home, &outside));
    }

    #[test]
    fn normalizes_cjk_and_camel_case_boundaries() {
        let normalized = normalize_search_text("我的会话 openCode HTTPRequest");
        assert!(normalized.contains("我\u{200B}的\u{200B}会\u{200B}话"));
        assert!(normalized.contains("open\u{200B}Code"));
        assert!(normalized.contains("HTTP\u{200B}Request"));
    }

    #[test]
    fn builds_safe_prefix_queries() {
        assert_eq!(
            build_fts_query("openCode").as_deref(),
            Some("\"open\u{200B}code\"*")
        );
        assert_eq!(
            build_fts_query("auth 我的").as_deref(),
            Some("\"auth\"* OR \"我\u{200B}的\"*")
        );
        assert_eq!(build_fts_query("  \"  "), None);
        // User OR/AND are treated as literal terms, not FTS operators.
        assert_eq!(
            build_fts_query("foo OR bar").as_deref(),
            Some("\"foo\"* OR \"or\"* OR \"bar\"*")
        );
    }

    #[test]
    fn folds_vietnamese_diacritics_and_d_stroke() {
        assert_eq!(
            fold_search_text("Quyết định ở Đà Nẵng"),
            "quyet dinh o da nang"
        );
    }

    #[test]
    fn fts_roundtrip_supports_prefix_cjk_and_title_hits() {
        let mut conn = memory_db();
        let write = write_for(
            "s1",
            "s1",
            "我的会话",
            &[
                ("m1", 0, "user", "openCode authentication 我的项目"),
                ("m2", 1, "assistant", "plain reply"),
            ],
        );
        assert!(cache_sessions_in(&mut conn, &[write]).unwrap() >= 3);

        for query in ["我的", "项目", "openCode", "open", "auth", "我的会话"] {
            let hits = search_messages_in(&conn, query, None).unwrap();
            assert!(!hits.is_empty(), "query {query} should match");
        }
        let title_hit = search_messages_in(&conn, "会话", None).unwrap();
        assert!(title_hit.iter().any(|h| h.message_index == -1));
        assert!(title_hit.iter().all(|h| !h.snippet.contains('\u{200B}')));
    }

    #[test]
    fn fts_roundtrip_folds_vietnamese_diacritics_and_keeps_display_accents() {
        let mut conn = memory_db();
        let write = write_for(
            "s-vi",
            "s-vi",
            "Quyết định bảo mật",
            &[(
                "m1",
                0,
                "user",
                "Quyết định về bảo mật và đồng tiền ở Đà Nẵng, rồi kiểm tra checkout endpoint.",
            )],
        );
        assert!(cache_sessions_in(&mut conn, &[write]).unwrap() >= 2);

        for query in [
            "quyet",
            "quyết",
            "dinh",
            "định",
            "bao mat",
            "dong tien",
            "da nang",
            "checkout",
        ] {
            let hits = search_messages_in(&conn, query, None).unwrap();
            assert!(!hits.is_empty(), "query {query} should match");
        }
        let hit = search_messages_in(&conn, "dinh", None)
            .unwrap()
            .into_iter()
            .find(|hit| hit.message_index == 0)
            .unwrap();
        assert!(
            hit.snippet.contains("<mark>định</mark>"),
            "snippet: {}",
            hit.snippet
        );
        assert!(hit.snippet.contains("Quyết"), "snippet: {}", hit.snippet);
        assert!(!hit.snippet.contains('\u{200B}'));
        let title_hit = search_messages_in(&conn, "quyet", None)
            .unwrap()
            .into_iter()
            .find(|hit| hit.message_index == -1)
            .unwrap();
        assert!(
            title_hit.snippet.contains("Quyết"),
            "snippet: {}",
            title_hit.snippet
        );
    }

    fn memory_snapshot_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        create_snapshot_schema(&conn).unwrap();
        conn
    }

    #[test]
    #[ignore = "requires an interactive system shell and native PTY support"]
    fn workspace_shell_pty_smoke() {
        let program = shell_program(if cfg!(windows) { "cmd" } else { "sh" }).unwrap();
        let command = terminal_command(&program, &[], &std::env::temp_dir()).unwrap();
        let pair = NativePtySystem::default()
            .openpty(PtySize::default())
            .unwrap();
        let mut child = pair.slave.spawn_command(command).unwrap();
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().unwrap();
        let mut writer = pair.master.take_writer().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            while let Ok(n) = reader.read(&mut buf) {
                if n == 0 || tx.send(buf[..n].to_vec()).is_err() {
                    break;
                }
            }
        });
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(10);
        let mut sent = false;
        let mut bytes = Vec::new();
        let mut ready = false;
        while let Ok(chunk) =
            rx.recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
        {
            bytes.extend_from_slice(&chunk);
            let text = String::from_utf8_lossy(&bytes);
            if text.contains("\x1b[6n") {
                writer.write_all(b"\x1b[1;1R").unwrap();
                bytes.clear();
            } else if !sent && (!cfg!(windows) || text.contains('>')) {
                if cfg!(windows) {
                    writer.write_all(b"echo work^space-ok\r").unwrap();
                } else {
                    writer.write_all(b"echo work'space-ok'\r").unwrap();
                }
                writer.flush().unwrap();
                sent = true;
            } else if text.contains("workspace-ok") {
                ready = true;
                break;
            }
            if std::time::Instant::now() >= deadline {
                break;
            }
        }
        let _ = child.kill();
        child.wait().unwrap();
        assert!(
            ready,
            "shell did not print marker (input sent: {sent}, output bytes: {})",
            bytes.len()
        );
    }

    #[test]
    fn workspace_shell_rejects_commands_and_paths_to_other_tools() {
        let mut req = TerminalLaunchRequest {
            tool: "shell".into(),
            shell: Some(if cfg!(windows) { "cmd" } else { "sh" }.into()),
            args: vec!["-c".into()],
            cwd: String::new(),
            cols: 80,
            rows: 24,
        };
        assert!(launch_program(&req).is_err());
        req.args.clear();
        assert!(launch_program(&req).unwrap().is_absolute());
        for invalid in ["../bash", "bash -c", "not-a-shell", "cmd.exe /c"] {
            assert!(shell_program(invalid).is_none());
        }
        req.tool = "claude".into();
        assert!(launch_program(&req).is_err());
    }

    #[test]
    fn terminal_commands_use_structured_arguments() {
        let cwd = if cfg!(windows) {
            PathBuf::from("C:\\Windows")
        } else {
            PathBuf::from("/tmp")
        };
        let program = if cfg!(windows) {
            PathBuf::from("C:\\tools\\codex.exe")
        } else {
            PathBuf::from("/usr/local/bin/codex")
        };
        let command = terminal_command(
            &program,
            &["resume".to_string(), "abc-123".to_string()],
            &cwd,
        )
        .unwrap();
        let argv = command.get_argv();
        assert_eq!(argv[0], program.as_os_str());
        assert_eq!(argv[1].to_string_lossy(), "resume");
        assert_eq!(argv[2].to_string_lossy(), "abc-123");
    }

    #[cfg(windows)]
    #[test]
    fn terminal_commands_wrap_windows_scripts_in_powershell() {
        let command = terminal_command(
            Path::new("C:\\tools\\claude.cmd"),
            &["--resume".to_string(), "id".to_string()],
            Path::new("C:\\Windows"),
        )
        .unwrap();
        let argv = command.get_argv();
        assert_eq!(argv[0].to_string_lossy(), "powershell.exe");
        assert_eq!(
            argv[4].to_string_lossy(),
            "& 'C:\\tools\\claude.cmd' '--resume' 'id'"
        );
    }

    #[test]
    fn snapshot_settings_default_and_roundtrip() {
        let conn = memory_snapshot_db();
        assert_eq!(
            snapshot_settings_in(&conn).unwrap().max_bytes,
            Some(DEFAULT_SNAPSHOT_MAX_BYTES)
        );
        assert!(!snapshot_settings_in(&conn).unwrap().auto_enabled);
        let saved = set_snapshot_settings_in(
            &conn,
            SnapshotSettings {
                auto_enabled: true,
                max_bytes: None,
            },
        )
        .unwrap();
        assert!(saved.auto_enabled);
        assert_eq!(saved.max_bytes, None);
        let loaded = snapshot_settings_in(&conn).unwrap();
        assert!(loaded.auto_enabled);
        assert_eq!(loaded.max_bytes, None);
    }

    #[test]
    fn snapshot_saves_reads_and_falls_back_to_snapshot_sources() {
        let mut conn = memory_snapshot_db();
        let input = SnapshotSaveInput {
            source_key: "/logs/session-a.jsonl".to_string(),
            agent: "codex".to_string(),
            sidecar_path: Some("/logs/summary.json".to_string()),
            original_stamp: "f:1:2".to_string(),
        };
        let content = "Quyết định về bảo mật";
        let sidecar = "{\"title\":\"Quyết định\"}";
        let result = save_snapshots_core(&mut conn, std::slice::from_ref(&input), true, |_| {
            Ok((content.to_string(), Some(sidecar.to_string())))
        })
        .unwrap();
        assert_eq!(result.saved_keys, vec![input.source_key.clone()]);
        assert!(!result.paused_by_limit);
        assert!(result.stored_bytes > 0);
        assert_eq!(
            snapshot_content_in(&conn, &input.source_key)
                .unwrap()
                .unwrap(),
            content
        );
        assert_eq!(
            snapshot_sidecar_in(&conn, "/logs/summary.json")
                .unwrap()
                .unwrap(),
            sidecar
        );
        let stats = snapshot_stats_in(&conn).unwrap();
        assert_eq!(stats.count, 1);
        assert_eq!(
            stats.source_bytes,
            content.len() as i64 + sidecar.len() as i64
        );
        assert_eq!(
            snapshot_keys_in(&conn).unwrap(),
            vec![input.source_key.clone()]
        );

        let snapshots = list_snapshot_sources(&conn, &HashSet::new(), &HashSet::new()).unwrap();
        assert_eq!(snapshots.len(), 1);
        assert!(snapshots[0].snapshot);
        assert_eq!(snapshots[0].path, input.source_key);
        assert_eq!(
            snapshots[0].meta_path.as_deref(),
            Some("/logs/summary.json")
        );
        assert!(list_snapshot_sources(
            &conn,
            &HashSet::from([input.source_key.clone()]),
            &HashSet::new()
        )
        .unwrap()
        .is_empty());

        let after_delete = delete_snapshot_in(&conn, &input.source_key).unwrap();
        assert_eq!(after_delete.count, 0);
        assert!(snapshot_content_in(&conn, &input.source_key)
            .unwrap()
            .is_none());
    }

    #[test]
    fn snapshot_sources_skip_superseded_source_families() {
        let mut conn = memory_snapshot_db();
        let input = SnapshotSaveInput {
            source_key: "/logs/.dsh/sessions/--project--/session-1/session.v1.jsonl".to_string(),
            agent: "dsh".to_string(),
            sidecar_path: None,
            original_stamp: "f:1:2".to_string(),
        };
        save_snapshots_core(&mut conn, std::slice::from_ref(&input), false, |_| {
            Ok(("old generation".to_string(), None))
        })
        .unwrap();
        let family = HashSet::from(["/logs/.dsh/sessions/--project--/session-1".to_string()]);
        assert!(list_snapshot_sources(&conn, &HashSet::new(), &family)
            .unwrap()
            .is_empty());
        assert_eq!(
            snapshot_family_key("grok-build", "/logs/.grok/sessions/a/updates.jsonl").as_deref(),
            Some("/logs/.grok/sessions/a")
        );
        assert_eq!(
            snapshot_family_key("claude-code", "/logs/.claude/updates.jsonl"),
            None
        );
    }

    #[test]
    fn snapshot_skips_oversize_content_and_keeps_previous_copy() {
        let mut conn = memory_snapshot_db();
        let input = SnapshotSaveInput {
            source_key: "/logs/opencode-session".to_string(),
            agent: "opencode".to_string(),
            sidecar_path: None,
            original_stamp: "v:1".to_string(),
        };
        let first = save_snapshots_core(&mut conn, std::slice::from_ref(&input), false, |_| {
            Ok(("small snapshot".to_string(), None))
        })
        .unwrap();
        assert_eq!(first.saved_keys.len(), 1);

        let mut huge = Some("x".repeat((MAX_FILE_BYTES + 1) as usize));
        let skipped = save_snapshots_core(&mut conn, std::slice::from_ref(&input), false, |_| {
            Ok((huge.take().expect("oversize content"), None))
        })
        .unwrap();
        assert!(skipped.saved_keys.is_empty());
        assert_eq!(skipped.skipped, 1);
        assert_eq!(
            snapshot_content_in(&conn, &input.source_key)
                .unwrap()
                .unwrap(),
            "small snapshot"
        );
    }

    #[test]
    fn snapshot_enforces_auto_limit_but_manual_can_override() {
        let mut conn = memory_snapshot_db();
        set_snapshot_settings_in(
            &conn,
            SnapshotSettings {
                auto_enabled: true,
                max_bytes: Some(1),
            },
        )
        .unwrap();
        let input = SnapshotSaveInput {
            source_key: "/logs/large.jsonl".to_string(),
            agent: "claude-code".to_string(),
            sidecar_path: None,
            original_stamp: "f:1:2".to_string(),
        };
        let content = "x".repeat(4096);
        let paused = save_snapshots_core(&mut conn, std::slice::from_ref(&input), true, |_| {
            Ok((content.clone(), None))
        })
        .unwrap();
        assert!(paused.paused_by_limit);
        assert_eq!(paused.stored_bytes, 0);
        assert!(snapshot_keys_in(&conn).unwrap().is_empty());

        let manual = save_snapshots_core(&mut conn, std::slice::from_ref(&input), false, |_| {
            Ok((content.clone(), None))
        })
        .unwrap();
        assert!(!manual.paused_by_limit);
        assert_eq!(manual.saved_keys, vec![input.source_key.clone()]);
        assert!(manual.stored_bytes > 0);
        assert_eq!(snapshot_stats_in(&conn).unwrap().count, 1);
    }

    #[test]
    fn snapshot_clear_removes_all_rows() {
        let mut conn = memory_snapshot_db();
        let inputs = ["/logs/a.jsonl", "/logs/b.jsonl"].map(|source_key| SnapshotSaveInput {
            source_key: source_key.to_string(),
            agent: "claude-code".to_string(),
            sidecar_path: None,
            original_stamp: "f:1:2".to_string(),
        });
        save_snapshots_core(&mut conn, &inputs, false, |_| {
            Ok(("hello".to_string(), None))
        })
        .unwrap();
        assert_eq!(snapshot_stats_in(&conn).unwrap().count, 2);
        assert_eq!(clear_snapshots_in(&conn).unwrap().count, 0);
        assert!(snapshot_keys_in(&conn).unwrap().is_empty());
    }

    #[test]
    fn rewind_replaces_times_without_exposing_text() {
        let mut conn = memory_db();
        let mut row = write_for("src", "id", "secret", &[("m", 0, "user", "private")]);
        cache_sessions_in(&mut conn, std::slice::from_ref(&row)).unwrap();
        assert_eq!(
            rewind_times_in(&conn).unwrap(),
            vec![("src".into(), "f:1:1".into(), "[123,null]".into())]
        );
        row.session.as_mut().unwrap().user_times = vec![Some(456)];
        cache_sessions_in(&mut conn, &[row]).unwrap();
        assert_eq!(rewind_times_in(&conn).unwrap()[0].2, "[456]");
        prune_cache_in(&mut conn, &[]).unwrap();
        assert!(rewind_times_in(&conn).unwrap().is_empty());
    }

    #[test]
    fn reindex_replaces_old_messages() {
        let mut conn = memory_db();
        cache_sessions_in(
            &mut conn,
            &[write_for(
                "s1",
                "s1",
                "first",
                &[("m1", 0, "user", "zebra")],
            )],
        )
        .unwrap();
        assert!(!search_messages_in(&conn, "zebra", None).unwrap().is_empty());

        cache_sessions_in(
            &mut conn,
            &[write_for("s1", "s1", "second", &[("m1", 0, "user", "yak")])],
        )
        .unwrap();
        assert!(search_messages_in(&conn, "zebra", None).unwrap().is_empty());
        assert!(!search_messages_in(&conn, "yak", None).unwrap().is_empty());
    }

    #[test]
    fn snapshot_json_matches_frontend_summary_shape() {
        let mut conn = memory_db();
        cache_sessions_in(
            &mut conn,
            &[write_for(
                "s1",
                "sess-1",
                "Snapshot shape",
                &[("m1", 0, "user", "hello")],
            )],
        )
        .unwrap();
        let snapshot = load_snapshot_in(&conn).unwrap();
        let json = serde_json::to_value(&snapshot).unwrap();
        let summary = &json["summaries"][0];
        assert_eq!(summary["id"], "sess-1");
        assert!(summary.get("sessionId").is_none());
        assert_eq!(summary["sourceKey"], "s1");
        assert_eq!(summary["sourceStamp"], "f:1:1");
        assert_eq!(summary["parserVersion"], 1);
        assert_eq!(json["sources"][0]["sourceKey"], "s1");
    }

    #[test]
    fn zero_session_source_is_recorded_and_pruned() {
        let mut conn = memory_db();
        let empty = CacheWrite {
            source_key: "empty".to_string(),
            source_stamp: "f:1:1".to_string(),
            parser_version: 1,
            ok: true,
            skipped_lines: 3,
            session: None,
            messages: Vec::new(),
        };
        cache_sessions_in(&mut conn, &[empty]).unwrap();
        let snapshot = load_snapshot_in(&conn).unwrap();
        assert_eq!(snapshot.summaries.len(), 0);
        assert_eq!(snapshot.sources.len(), 1);
        assert_eq!(snapshot.sources[0].skipped_lines, 3);

        cache_sessions_in(
            &mut conn,
            &[write_for(
                "keep",
                "keep",
                "keep",
                &[("m1", 0, "user", "hello")],
            )],
        )
        .unwrap();
        prune_cache_in(&mut conn, &["keep".to_string()]).unwrap();
        let snapshot = load_snapshot_in(&conn).unwrap();
        assert_eq!(snapshot.sources.len(), 1);
        assert_eq!(snapshot.sources[0].source_key, "keep");
        assert!(search_messages_in(&conn, "hello", None)
            .unwrap()
            .iter()
            .all(|h| h.session_id == "keep"));
    }

    #[test]
    fn snippets_escape_log_text() {
        let mut conn = memory_db();
        cache_sessions_in(
            &mut conn,
            &[write_for(
                "s1",
                "s1",
                "danger",
                &[("m1", 0, "user", "<img src=x onerror=alert(1)>")],
            )],
        )
        .unwrap();
        let hits = search_messages_in(&conn, "img", None).unwrap();
        assert_eq!(hits.len(), 1);
        // The match markers split the tag text, so assert on each part: the
        // angle brackets are escaped and no raw markup survives.
        assert!(hits[0].snippet.contains("&lt;"));
        assert!(hits[0].snippet.contains("&gt;"));
        assert!(hits[0].snippet.contains("<mark>img</mark>"));
        assert!(!hits[0].snippet.contains("<img"));
        // The payload outside the highlighted token is escaped too.
        let plain = search_messages_in(&conn, "onerror", None).unwrap();
        assert!(plain[0]
            .snippet
            .contains("<mark>onerror</mark>=alert(1)&gt;"));
    }

    #[test]
    fn write_export_writes_files_and_rejects_unsafe_names() {
        let dir =
            std::env::temp_dir().join(format!("agent-archive-export-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let dir_str = dir.to_string_lossy().to_string();

        let written = write_export_file(&dir_str, "session-1.md", "# Hello\n\n中文").unwrap();
        assert!(Path::new(&written).is_file());
        assert_eq!(fs::read_to_string(&written).unwrap(), "# Hello\n\n中文");

        let nested = dir.join("nested");
        let nested_str = nested.to_string_lossy().to_string();
        write_export_file(&nested_str, "index.md", "[a](session-1.md)").unwrap();
        assert_eq!(
            fs::read_to_string(nested.join("index.md")).unwrap(),
            "[a](session-1.md)"
        );

        for bad in [
            "",
            ".",
            "..",
            "../escape.md",
            "sub/file.md",
            "sub\\file.md",
            "C:drive.md",
            "bad..name.md",
            "nul\0.md",
        ] {
            assert!(
                write_export_file(&dir_str, bad, "x").is_err(),
                "{bad:?} must be rejected"
            );
        }
        assert!(write_export_file("  ", "ok.md", "x").is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn tray_labels_switch_language_and_default_to_english() {
        let en = tray_labels("en");
        assert_eq!(en.show, "Show window");
        assert_eq!(en.quit, "Quit");
        let zh = tray_labels("zh");
        assert_eq!(zh.show, "显示窗口");
        assert_eq!(zh.quit, "退出");
        let fallback = tray_labels("fr");
        assert_eq!(fallback.show, "Show window");
        assert_eq!(fallback.quit, "Quit");
    }

    #[test]
    fn mcp_json_merge_adds_preserves_and_removes_only_our_entry() {
        let mut root = serde_json::json!({
            "theme": "dark",
            "mcpServers": { "other": { "command": "other" } }
        })
        .as_object()
        .unwrap()
        .clone();
        assert!(json_merge_server(&mut root, "claude", "/bin/aa", false));
        assert!(json_has_server(&root, "claude"));
        assert_eq!(root["theme"], "dark");
        assert!(root["mcpServers"].get("other").is_some());
        assert_eq!(root["mcpServers"]["agent-archive"]["args"][0], "mcp");
        assert!(json_merge_server(&mut root, "claude", "", true));
        assert!(!json_has_server(&root, "claude"));
        assert!(root["mcpServers"].get("other").is_some());
    }

    #[test]
    fn mcp_toml_merge_replaces_only_our_table() {
        let original = "model = \"x\"\n\n[mcp_servers.other]\ncommand = \"other\"\n";
        let merged = toml_merge_server(original, "/bin/aa");
        assert!(merged.contains("model = \"x\""));
        assert!(merged.contains("[mcp_servers.other]"));
        assert!(merged.contains("[mcp_servers.agent-archive]"));
        assert!(merged.contains("command = \"/bin/aa\""));
        assert!(toml_has_server(&merged));
        let again = toml_merge_server(&merged, "/bin/aa");
        assert_eq!(again.matches(TOML_HEADER).count(), 1);
        let (removed, changed) = toml_remove_server(&again);
        assert!(changed);
        assert!(!toml_has_server(&removed));
        assert!(removed.contains("[mcp_servers.other]"));
        assert!(removed.contains("model = \"x\""));
    }

    #[test]
    fn find_on_path_checks_platform_executable_names() {
        let dir =
            std::env::temp_dir().join(format!("agent-archive-path-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file_name = if cfg!(windows) {
            "demo-tool.cmd"
        } else {
            "demo-tool"
        };
        fs::write(dir.join(file_name), "x").unwrap();
        let joined = std::env::join_paths([dir.as_os_str()]).unwrap();
        assert!(find_on_path("demo-tool", Some(joined.as_os_str())));
        assert!(!find_on_path("missing-tool", Some(joined.as_os_str())));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn local_agent_detection_only_reports_installed_commands() {
        let found = detect_local_agents_with(|name| matches!(name, "claude" | "opencode"));
        assert_eq!(found, vec!["claude-code", "opencode"]);
        assert!(detect_local_agents_with(|_| false).is_empty());
    }

    #[test]
    fn project_file_listing_is_relative_filtered_and_bounded() {
        let dir = std::env::temp_dir().join(format!("aa-project-files-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("src")).unwrap();
        fs::create_dir_all(dir.join("node_modules/pkg")).unwrap();
        fs::write(dir.join("src").join("app.ts"), "x").unwrap();
        fs::write(dir.join("README.md"), "x").unwrap();
        fs::write(dir.join("node_modules").join("pkg").join("index.js"), "x").unwrap();
        let mut files = list_project_files_blocking(&dir.to_string_lossy());
        files.sort();
        assert_eq!(files, vec!["README.md", "src/app.ts"]);
        assert!(list_project_files_blocking("relative/path").is_empty());
        assert!(list_project_files_blocking(&dir.join("missing").to_string_lossy()).is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn mcp_config_targets_are_allow_listed_under_home() {
        let home = std::env::temp_dir().join("agent-archive-mcp-config-test");
        let (claude, mode) = mcp_config_target("claude", &home).unwrap();
        assert_eq!(mode, "json");
        assert_eq!(claude, home.join(".claude.json"));
        let (codex, mode) = mcp_config_target("codex", &home).unwrap();
        assert_eq!(mode, "toml");
        assert_eq!(codex, home.join(".codex").join("config.toml"));
        let (grok, mode) = mcp_config_target("grok", &home).unwrap();
        assert_eq!(mode, "toml");
        assert_eq!(grok, home.join(".grok").join("config.toml"));
        let (kimi, _) = mcp_config_target("kimi", &home).unwrap();
        assert_eq!(kimi, home.join(".kimi-code").join("mcp.json"));
        let opencode_dir = home.join(".config").join("opencode");
        fs::create_dir_all(&opencode_dir).unwrap();
        fs::write(opencode_dir.join("opencode.jsonc"), "{}").unwrap();
        let (opencode, mode) = mcp_config_target("opencode", &home).unwrap();
        assert_eq!(mode, "opencode");
        assert_eq!(opencode, opencode_dir.join("opencode.jsonc"));
        assert!(mcp_config_target("unknown", &home).is_err());
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn mcp_atomic_write_and_backup_round_trip() {
        let dir = std::env::temp_dir().join(format!(
            "agent-archive-mcp-write-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        let path = dir.join("mcp.json");
        assert!(!backup_config_file(&path).unwrap());
        write_text_atomic(&path, "{\"a\":1}\n").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"a\":1}\n");
        assert!(backup_config_file(&path).unwrap());
        write_text_atomic(&path, "{\"a\":2}\n").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "{\"a\":2}\n");
        assert_eq!(
            fs::read_to_string(dir.join("mcp.json.bak")).unwrap(),
            "{\"a\":1}\n"
        );
        let _ = fs::remove_dir_all(&dir);
    }
}
