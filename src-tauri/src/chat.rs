//! Line-oriented stdio transport. The webview owns both agent protocols.
use super::find_terminal_program;
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Read, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::{ipc::Channel, AppHandle, Manager};

const MAX_LINE: u64 = 16 * 1024 * 1024;
static NEXT: AtomicU64 = AtomicU64::new(1);

struct Process {
    child: Child,
    input: Arc<Mutex<ChildStdin>>,
}

#[derive(Default)]
pub struct Chats(Mutex<HashMap<String, Process>>);

fn build(tool: &str, cwd: &Path, resume: Option<&str>) -> Result<Command, String> {
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err("directory".into());
    }
    let args = match tool {
        "claude" => vec![
            "--print",
            "--verbose",
            "--input-format",
            "stream-json",
            "--output-format",
            "stream-json",
            "--include-partial-messages",
            "--permission-prompt-tool",
            "stdio",
        ],
        "codex" if resume.is_none() => vec!["app-server", "--listen", "stdio://"],
        _ => return Err("unsupported".into()),
    };
    if let Some(id) = resume {
        if id.is_empty()
            || id.len() > 128
            || !id.starts_with(|c: char| c.is_ascii_alphanumeric())
            || !id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        {
            return Err("session".into());
        }
    }
    let path = find_terminal_program(tool)
        .filter(|p| p.is_absolute())
        .ok_or("missing")?;
    let mut cmd = Command::new(path);
    cmd.args(args);
    if let Some(id) = resume {
        cmd.args(["--resume", id]);
    }
    cmd.current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    Ok(cmd)
}

fn finish(mut process: Process) {
    drop(process.input);
    if matches!(process.child.try_wait(), Ok(Some(_))) {
        return;
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/PID", &process.child.id().to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .status();
    }
    #[cfg(unix)]
    {
        let _ = Command::new("/bin/kill")
            .args(["-TERM", "--", &format!("-{}", process.child.id())])
            .status();
    }
    let _ = process.child.kill();
    let _ = process.child.wait();
}

fn remove(app: &AppHandle, id: &str) {
    let process = app.state::<Chats>().0.lock().unwrap().remove(id);
    if let Some(p) = process {
        finish(p);
    }
}

pub fn stop_all(app: &AppHandle) {
    let all = std::mem::take(&mut *app.state::<Chats>().0.lock().unwrap());
    for p in all.into_values() {
        finish(p);
    }
}

#[tauri::command]
pub async fn chat_start(
    app: AppHandle,
    tool: String,
    cwd: String,
    resume: Option<String>,
    events: Channel<Option<String>>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut child = build(&tool, Path::new(&cwd), resume.as_deref())?
            .spawn()
            .map_err(|_| "spawn")?;
        let input = Arc::new(Mutex::new(child.stdin.take().unwrap()));
        let mut reader = BufReader::new(child.stdout.take().unwrap());
        let id = NEXT.fetch_add(1, Ordering::Relaxed).to_string();
        app.state::<Chats>()
            .0
            .lock()
            .unwrap()
            .insert(id.clone(), Process { child, input });
        let key = id.clone();
        std::thread::spawn(move || {
            loop {
                let mut line = String::new();
                let count = reader.by_ref().take(MAX_LINE + 1).read_line(&mut line);
                if !matches!(count,Ok(n) if n>0 && n as u64<=MAX_LINE)
                    || events.send(Some(line)).is_err()
                {
                    break;
                }
            }
            remove(&app, &key);
            let _ = events.send(None);
        });
        Ok(id)
    })
    .await
    .map_err(|_| "spawn")?
}

#[tauri::command]
pub async fn chat_write(app: AppHandle, id: String, line: String) -> Result<(), String> {
    if line.len() > MAX_LINE as usize || line.contains(['\r', '\n']) {
        return Err("invalid".into());
    }
    let input = app
        .state::<Chats>()
        .0
        .lock()
        .unwrap()
        .get(&id)
        .ok_or("closed")?
        .input
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        let mut writer = input.lock().unwrap();
        writeln!(writer, "{line}")
            .and_then(|_| writer.flush())
            .map_err(|_| String::from("write"))
    })
    .await
    .map_err(|_| "write")?
}

#[tauri::command]
pub async fn chat_stop(app: AppHandle, id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || remove(&app, &id))
        .await
        .map_err(|_| "stop".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restrict_chat_launch() {
        let dir = std::env::temp_dir();
        assert!(build("bash", &dir, None).is_err());
        assert!(build("codex", &dir, Some("thread")).is_err());
        for bad in ["--other", "a&b", "b\nc", "../a", ""] {
            assert!(build("claude", &dir, Some(bad)).is_err());
        }
        assert!(build("claude", Path::new("."), None).is_err());
    }
}
