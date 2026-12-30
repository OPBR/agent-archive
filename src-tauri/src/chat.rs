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

// Read only the current ref. Do not spawn Git, run hooks or load project configuration.
fn branch_name(cwd: &Path) -> Option<String> {
    fn local_path(path: &Path) -> bool {
        #[cfg(windows)]
        {
            use std::path::{Component, Prefix};
            matches!(path.components().next(), Some(Component::Prefix(p)) if matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
                && path.is_absolute()
        }
        #[cfg(not(windows))]
        path.is_absolute()
    }
    fn read_small(path: &Path) -> Option<String> {
        if !path.symlink_metadata().ok()?.is_file() {
            return None;
        }
        let mut text = String::new();
        std::fs::File::open(path)
            .ok()?
            .take(4097)
            .read_to_string(&mut text)
            .ok()?;
        (text.len() <= 4096).then_some(text)
    }
    if !local_path(cwd) || !cwd.is_dir() {
        return None;
    }
    let root = cwd
        .ancestors()
        .map(|dir| dir.join(".git"))
        .find(|p| p.exists())?;
    let git = if root.symlink_metadata().ok()?.is_file() {
        let link = read_small(&root)?;
        root.parent()?.join(link.trim().strip_prefix("gitdir: ")?)
    } else {
        root
    };
    if !local_path(&git) || !git.symlink_metadata().ok()?.is_dir() {
        return None;
    }
    let head = read_small(&git.join("HEAD"))?;
    let name = head.trim().strip_prefix("ref: refs/heads/")?;
    (!name.is_empty() && !name.contains(char::is_control)).then(|| name.to_owned())
}

#[tauri::command]
pub async fn chat_branch(cwd: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || branch_name(Path::new(&cwd)))
        .await
        .ok()
        .flatten()
}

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

fn build(
    tool: &str,
    cwd: &Path,
    resume: Option<&str>,
    options: Option<&ClaudeOptions>,
) -> Result<Command, String> {
    if !cwd.is_absolute() || !cwd.is_dir() {
        return Err("directory".into());
    }
    let mut args = match tool {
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
        "codex" if resume.is_none() && options.is_none() => {
            vec!["app-server", "--listen", "stdio://"]
        }
        _ => return Err("unsupported".into()),
    };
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
    fn branch_label_handles_subdirectories_worktrees_and_detached_heads() {
        let dir = std::env::temp_dir().join(format!("aa-chat-branch-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let nested = dir.join("src");
        let git = dir.join(".git");
        std::fs::create_dir(&nested).unwrap();
        std::fs::create_dir(&git).unwrap();
        std::fs::write(git.join("HEAD"), "ref: refs/heads/feat/example\n").unwrap();
        assert_eq!(branch_name(&nested).as_deref(), Some("feat/example"));
        std::fs::write(nested.join(".git"), "gitdir: ../.git\n").unwrap();
        assert_eq!(branch_name(&nested).as_deref(), Some("feat/example"));
        std::fs::write(git.join("HEAD"), "abcdef1234").unwrap();
        assert_eq!(branch_name(&nested), None);
        std::fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn restrict_chat_launch() {
        let dir = std::env::temp_dir();
        assert!(build("bash", &dir, None, None).is_err());
        assert!(build("codex", &dir, Some("thread"), None).is_err());
        assert!(build("codex", &dir, None, Some(&ClaudeOptions::default())).is_err());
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
