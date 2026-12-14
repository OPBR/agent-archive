// Agent Archive — Tauri backend (v0.1)
//
// Design: the Rust side is deliberately thin. It owns only what a browser
// cannot do — reading local files, and owning the local SQLite cache.
// Parsing lives in TypeScript (src/lib/parsers/*), the single source of
// truth, so a format change is fixed in one place.
//
// Commands:
//   list_log_files  — enumerate allow-listed agent logs, return { agent, path }
//   read_log_file   — read one allow-listed log (read-only, 50 MB cap)
//   index_sessions — upsert already-parsed sessions into SQLite FTS5
//   search_index    — FTS5 search over the local cache
//   write_export    — write frontend-generated Markdown into a chosen folder
//
// Privacy: no background network, no telemetry, no API keys. The updater
// plugin contacts the Cloudflare R2 mirror first, with GitHub Releases as a
// fallback, and only when the user explicitly checks for updates; session data
// is never sent. The SQLite cache lives in the app's local data directory and
// contains only the user's own session text, exactly as it appears in their
// local logs.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::fs;
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};
use tauri::Manager;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LogFile {
    agent: String,
    path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SessionRow {
    id: String,
    agent: String,
    title: String,
    project: String,
    cwd: String,
    started_at: String,
    updated_at: String,
    file_path: String,
    // Flattened searchable text: prompts + replies + tool names/inputs.
    text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SearchHit {
    session_id: String,
    title: String,
    agent: String,
    snippet: String,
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

fn source_roots() -> Vec<(&'static str, PathBuf)> {
    let home = home_dir();
    let mut roots: Vec<(&'static str, PathBuf)> = vec![
        ("claude-code", home.join(".claude").join("projects")),
        ("codex", home.join(".codex").join("sessions")),
        ("cursor", home.join(".cursor").join("projects")),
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

fn is_allowed_log_in(home: &Path, path: &Path) -> bool {
    let home = normalize_path(home);
    let path = normalize_path(path);
    let Ok(relative) = path.strip_prefix(&home) else {
        return false;
    };
    let Some(first) = relative.components().next() else {
        return false;
    };
    let dir = first.as_os_str().to_string_lossy().to_ascii_lowercase();
    if !is_allowed_agent_dir(&dir) {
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
        ".claude" | ".codex" | ".cursor" | ".gemini" | ".dsh" | ".copilot"
    ) || [".workbuddy", ".openclaw", ".codebuddy", ".kimi"]
        .iter()
        .any(|prefix| {
            dir == *prefix
                || dir
                    .strip_prefix(prefix)
                    .is_some_and(|rest| rest.starts_with('-'))
        })
}

/// Gemini CLI keeps resumeable chats under ~/.gemini/tmp/<slug>/chats/. They
/// are plain JSON documents, so they are listed explicitly rather than through
/// the generic .jsonl scan.
fn list_gemini_files() -> Vec<PathBuf> {
    let root = home_dir().join(".gemini").join("tmp");
    if !root.is_dir() {
        return Vec::new();
    }
    WalkDir::new(&root)
        .follow_links(false)
        .into_iter()
        .flatten()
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
    for entry in WalkDir::new(&root)
        .follow_links(false)
        .into_iter()
        .flatten()
    {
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
        .take(50 * 1024 * 1024)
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
    candidates.into_iter().find(|p| p.is_file())
}

fn opencode_connection() -> Option<Connection> {
    let path = opencode_db_path()?;
    Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).ok()
}

fn list_opencode_sessions() -> Vec<String> {
    let Some(conn) = opencode_connection() else {
        return Vec::new();
    };
    let mut stmt = match conn
        .prepare("SELECT id FROM session WHERE time_archived IS NULL ORDER BY time_updated DESC")
    {
        Ok(s) => s,
        Err(_) => match conn.prepare("SELECT id FROM session ORDER BY time_updated DESC") {
            Ok(s) => s,
            Err(_) => return Vec::new(),
        },
    };
    let rows = stmt.query_map([], |row| row.get::<_, String>(0));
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

fn list_copilot_sessions() -> Vec<String> {
    let Some(path) = copilot_db_path() else {
        return Vec::new();
    };
    let Ok(conn) = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY) else {
        return Vec::new();
    };
    let mut stmt = match conn.prepare("SELECT id FROM sessions ORDER BY updated_at DESC") {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(0)) else {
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

    let mut msg_stmt = conn
        .prepare(
            "SELECT id, time_created, data FROM message
             WHERE session_id = ?1 ORDER BY time_created, id LIMIT 2000",
        )
        .map_err(|e| e.to_string())?;
    let msg_rows = msg_stmt
        .query_map(params![id], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut messages: Vec<Value> = Vec::new();
    for row in msg_rows.flatten() {
        let (mid, time_created, data) = row;
        let mut part_stmt = conn
            .prepare(
                "SELECT data FROM part WHERE message_id = ?1
                 ORDER BY time_created, id LIMIT 200",
            )
            .map_err(|e| e.to_string())?;
        let part_rows = part_stmt
            .query_map(params![mid], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        let parts: Vec<Value> = part_rows
            .flatten()
            .map(|p| serde_json::from_str(&p).unwrap_or(Value::Null))
            .collect();
        let message_data = serde_json::from_str(&data).unwrap_or(Value::Null);
        messages.push(json!({
            "id": mid,
            "time_created": time_created,
            "data": message_data,
            "parts": parts,
        }));
    }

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

#[tauri::command]
fn list_log_files() -> Vec<LogFile> {
    let mut out: Vec<LogFile> = Vec::new();
    for (agent, root) in source_roots() {
        if !root.exists() {
            continue;
        }
        for entry in WalkDir::new(&root)
            .follow_links(false)
            .into_iter()
            .flatten()
        {
            let path = entry.path();
            if !entry.file_type().is_file() {
                continue;
            }
            if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
                continue;
            }
            // Codex: only rollout files; Cursor: only agent transcripts.
            let rel = path.to_string_lossy();
            if agent == "codex" && !rel.contains("rollout-") {
                continue;
            }
            if agent == "cursor" && !rel.contains("agent-transcripts") {
                continue;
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
            out.push(LogFile {
                agent: agent.to_string(),
                path: path.to_string_lossy().to_string(),
            });
        }
    }
    for id in list_opencode_sessions() {
        out.push(LogFile {
            agent: "opencode".to_string(),
            path: format!("opencode://{id}"),
        });
    }
    for path in list_dsh_files() {
        out.push(LogFile {
            agent: "dsh".to_string(),
            path: path.to_string_lossy().to_string(),
        });
    }
    for path in list_gemini_files() {
        out.push(LogFile {
            agent: "gemini".to_string(),
            path: path.to_string_lossy().to_string(),
        });
    }
    for id in list_copilot_sessions() {
        out.push(LogFile {
            agent: "copilot".to_string(),
            path: format!("copilot://{id}"),
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

#[tauri::command]
fn read_log_file(path: String) -> Result<String, String> {
    if let Some(id) = path.strip_prefix("opencode://") {
        return read_opencode_session(id);
    }
    if let Some(id) = path.strip_prefix("copilot://") {
        return read_copilot_session(id);
    }
    let p = PathBuf::from(&path);
    if !is_allowed_log(&p) {
        return Err(format!(
            "refusing to read file outside the known agent log locations: {path}"
        ));
    }
    if p.to_string_lossy().ends_with(".jsonl.zstd") {
        return read_zstd_text(&p);
    }
    let meta = fs::metadata(&p).map_err(|e| format!("cannot stat {path}: {e}"))?;
    if meta.len() > 50 * 1024 * 1024 {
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
    let path = db_path(app)?;
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY, agent TEXT, title TEXT, project TEXT,
            cwd TEXT, started_at TEXT, updated_at TEXT, file_path TEXT, text TEXT
         );
         CREATE VIRTUAL TABLE IF NOT EXISTS sessions_fts
           USING fts5(id, title, text, tokenize='unicode61');
         CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at);",
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

#[tauri::command]
fn index_sessions(app: tauri::AppHandle, sessions: Vec<SessionRow>) -> Result<usize, String> {
    let mut conn = open_db(&app)?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    for s in &sessions {
        tx.execute(
            "INSERT INTO sessions (id, agent, title, project, cwd, started_at, updated_at, file_path, text)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(id) DO UPDATE SET
               title=excluded.title, updated_at=excluded.updated_at, text=excluded.text",
            params![s.id, s.agent, s.title, s.project, s.cwd, s.started_at, s.updated_at, s.file_path, s.text],
        )
        .map_err(|e| e.to_string())?;
        tx.execute(
            "INSERT INTO sessions_fts (id, title, text) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET title=excluded.title, text=excluded.text",
            params![s.id, s.title, s.text],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(sessions.len())
}

#[tauri::command]
fn search_index(
    app: tauri::AppHandle,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<SearchHit>, String> {
    let conn = open_db(&app)?;
    // FTS5 query: quote each term so user input cannot break the query.
    let terms: Vec<String> = query
        .split_whitespace()
        .map(|t| format!("\"{}\"", t.replace('"', "")))
        .collect();
    if terms.is_empty() {
        return Ok(Vec::new());
    }
    let fts_query = terms.join(" AND ");
    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.title, s.agent, snippet(sessions_fts, 2, '<mark>', '</mark>', '…', 32)
             FROM sessions_fts
             JOIN sessions s ON s.id = sessions_fts.id
             WHERE sessions_fts MATCH ?1
             ORDER BY rank LIMIT ?2",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![fts_query, limit.unwrap_or(50)], |row| {
            Ok(SearchHit {
                session_id: row.get(0)?,
                title: row.get(1)?,
                agent: row.get(2)?,
                snippet: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
fn write_export(dir: String, filename: String, content: String) -> Result<String, String> {
    if filename.contains('/') || filename.contains('\\') || filename.contains("..") {
        return Err("invalid filename".to_string());
    }
    let path = PathBuf::from(&dir).join(&filename);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(&path, content).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().to_string())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            list_log_files,
            read_log_file,
            index_sessions,
            search_index,
            write_export
        ])
        .run(tauri::generate_context!())
        .expect("error while running Agent Archive");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_home() -> PathBuf {
        std::env::temp_dir().join("agent-archive-allow-list-test")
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
        ] {
            assert!(
                !is_allowed_log_in(&home, &home.join(relative)),
                "{relative} should be rejected"
            );
        }
        let outside = std::env::temp_dir().join("agent-archive-outside.jsonl");
        assert!(!is_allowed_log_in(&home, &outside));
    }
}
