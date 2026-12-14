// Agent Archive — Tauri backend (v0.1)
//
// Design: the Rust side is deliberately thin. It owns only what a browser
// cannot do — reading local files, and owning the local SQLite cache.
// Parsing lives in TypeScript (src/lib/parsers/*), the single source of
// truth, so a format change is fixed in one place.
//
// Commands:
//   list_log_files  — walk the four known source trees, return { agent, path }
//   read_log_file   — read one allow-listed .jsonl file (read-only, 50 MB cap)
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

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::fs;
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
    vec![
        ("claude-code", home.join(".claude").join("projects")),
        ("codex", home.join(".codex").join("sessions")),
        ("cursor", home.join(".cursor").join("projects")),
        ("antigravity", home.join(".gemini")),
    ]
}

fn is_allowed_log(path: &Path) -> bool {
    if path.extension().and_then(|e| e.to_str()) != Some("jsonl") {
        return false;
    }
    let home = home_dir();
    source_roots()
        .iter()
        .any(|(_, root)| path.starts_with(root) || path.starts_with(home.join(".claude")))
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
            out.push(LogFile {
                agent: agent.to_string(),
                path: path.to_string_lossy().to_string(),
            });
        }
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

#[tauri::command]
fn read_log_file(path: String) -> Result<String, String> {
    let p = PathBuf::from(&path);
    if !is_allowed_log(&p) {
        return Err(format!(
            "refusing to read file outside the known agent log locations: {path}"
        ));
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
