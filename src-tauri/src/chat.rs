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

#[derive(Default, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ClaudeOptions {
    mode: Option<String>,
    model: Option<String>,
    effort: Option<String>,
}

impl ClaudeOptions {
    fn args(&self) -> Result<Vec<&str>, String> {
        let mut args = vec![];
        if let Some(mode) = self.mode.as_deref() {
            if !matches!(mode, "manual" | "plan" | "acceptEdits") {
                return Err("options".into());
            }
            args.extend(["--permission-mode", mode]);
        }
        if let Some(model) = self.model.as_deref() {
            // Claude may resolve to a .cmd shim on Windows. Only pass a single model ID.
            if model.len() > 128
                || !model.starts_with(|c: char| c.is_ascii_alphanumeric())
                || !model
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_./:".contains(&b))
            {
                return Err("options".into());
            }
            args.extend(["--model", model]);
        }
        if let Some(effort) = self.effort.as_deref() {
            if !matches!(effort, "low" | "medium" | "high" | "xhigh" | "max") {
                return Err("options".into());
            }
            args.extend(["--effort", effort]);
        }
        Ok(args)
    }
}

fn base_args(tool: &str) -> Option<&'static [&'static str]> {
    Some(match tool {
        "claude" => &[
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
        "codex" => &["app-server", "--listen", "stdio://"],
        "gemini" => &["--acp"],
        "opencode" | "kimi" => &["acp"],
        "copilot" => &["--acp"],
        "grok" => &["agent", "stdio"],
        _ => return None,
    })
}

fn build(
    tool: &str,
    cwd: &Path,
    resume: Option<&str>,
    options: Option<&ClaudeOptions>,
) -> Result<Command, String> {
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err("directory".into());
    }
    let base = base_args(tool).ok_or("unsupported")?;
    if tool != "claude" && (resume.is_some() || options.is_some()) {
        return Err("unsupported".into());
    }
    let mut args: Vec<&str> = base.to_vec();
    if let Some(options) = options {
        args.extend(options.args()?);
    }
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
    options: Option<ClaudeOptions>,
    events: Channel<Option<String>>,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut child = build(&tool, Path::new(&cwd), resume.as_deref(), options.as_ref())?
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
    fn builds_expected_cli_arguments() {
        assert_eq!(base_args("gemini").unwrap().to_vec(), ["--acp"]);
        assert_eq!(base_args("opencode").unwrap().to_vec(), ["acp"]);
        assert_eq!(base_args("kimi").unwrap().to_vec(), ["acp"]);
        assert_eq!(base_args("copilot").unwrap().to_vec(), ["--acp"]);
        assert_eq!(base_args("grok").unwrap().to_vec(), ["agent", "stdio"]);
        assert_eq!(
            base_args("codex").unwrap()[..2].to_vec(),
            ["app-server", "--listen"]
        );
        assert!(base_args("bash").is_none());
    }

    #[test]
    fn restrict_chat_launch() {
        let dir = std::env::temp_dir();
        assert!(build("bash", &dir, None, None).is_err());
        assert!(build("codex", &dir, Some("thread"), None).is_err());
        assert!(build("codex", &dir, None, Some(&ClaudeOptions::default())).is_err());
        for tool in ["gemini", "opencode", "kimi", "copilot", "grok"] {
            assert!(build(tool, &dir, Some("abc"), None).is_err());
            assert!(build(tool, &dir, None, Some(&ClaudeOptions::default())).is_err());
        }
        for bad in ["--other", "a&b", "b\nc", "../a", ""] {
            assert!(build("claude", &dir, Some(bad), None).is_err());
        }
        assert!(build("claude", Path::new("."), None, None).is_err());
    }

    #[test]
    fn restrict_claude_options() {
        assert!(ClaudeOptions::default().args().unwrap().is_empty());
        let mut options = ClaudeOptions {
            mode: Some("plan".into()),
            model: Some("vendor/model-v1.2".into()),
            effort: Some("high".into()),
        };
        assert_eq!(
            options.args().unwrap(),
            [
                "--permission-mode",
                "plan",
                "--model",
                "vendor/model-v1.2",
                "--effort",
                "high"
            ]
        );
        for bad in ["", "--other", "a&b", "a b", "a\nb", "%PATH%", "a|b"] {
            options.model = Some(bad.into());
            assert!(options.args().is_err());
        }
        options.model = None;
        options.mode = Some("bypassPermissions".into());
        assert!(options.args().is_err());
        options.mode = None;
        options.effort = Some("invalid".into());
        assert!(options.args().is_err());
    }
}
