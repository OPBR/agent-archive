use super::find_terminal_program;
use std::{
    io::Read,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[derive(serde::Serialize)]
pub struct Repository {
    root: PathBuf,
    current: Option<String>,
}

// Read only the current ref. Do not spawn Git, run hooks or load project configuration.
fn repository(cwd: &Path) -> Option<Repository> {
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
    let worktree = root.parent()?.canonicalize().ok()?;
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
    let head = head.trim();
    let current = match head.strip_prefix("ref: refs/heads/") {
        Some(name) if !name.is_empty() && !name.contains(char::is_control) => Some(name.to_owned()),
        _ if matches!(head.len(), 40 | 64) && head.bytes().all(|c| c.is_ascii_hexdigit()) => None,
        _ => return None,
    };
    Some(Repository {
        root: worktree,
        current,
    })
}

#[tauri::command]
pub async fn chat_branch(cwd: String) -> Option<Repository> {
    tauri::async_runtime::spawn_blocking(move || repository(Path::new(&cwd)))
        .await
        .ok()
        .flatten()
}

// Only explicit user actions start Git. Never interpolate a branch into a shell.
fn git(root: &Path) -> Result<Command, String> {
    let path = find_terminal_program("git")
        .filter(|p| p.is_absolute())
        .ok_or("missing")?;
    #[cfg(windows)]
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
    {
        return Err("missing".into());
    }
    let mut cmd = Command::new(path);
    cmd.current_dir(root)
        .stdin(Stdio::null())
        .args([
            "--no-pager",
            "-c",
            "core.hooksPath=/dev/null",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "submodule.recurse=false",
        ])
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ALLOW_PROTOCOL", "")
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_LFS_SKIP_SMUDGE", "1")
        .env("LC_ALL", "C");
    for key in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_COMMON_DIR",
        "GIT_INDEX_FILE",
        "GIT_OBJECT_DIRECTORY",
        "GIT_ALTERNATE_OBJECT_DIRECTORIES",
        "GIT_CONFIG_COUNT",
        "GIT_CONFIG_PARAMETERS",
    ] {
        cmd.env_remove(key);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    Ok(cmd)
}

#[derive(Debug, PartialEq, serde::Serialize, serde::Deserialize)]
pub struct Branch {
    name: String,
    local: String,
    remote: bool,
    create: bool,
}

impl Branch {
    fn local(name: &str) -> Self {
        Self {
            name: name.into(),
            local: name.into(),
            remote: false,
            create: false,
        }
    }
}

// Resolve the destination before showing it. Recompute it before switching so
// changes to upstream bindings never silently redirect a selection.
fn branches(repo: &Repository) -> Result<Vec<Branch>, String> {
    use std::collections::{HashMap, HashSet};
    let output = git(&repo.root)?
        .args([
            "for-each-ref",
            "--sort=refname",
            "--format=%(refname)%09%(upstream)%09%(symref)",
            "refs/heads/",
            "refs/remotes/",
        ])
        .output()
        .map_err(|_| "missing")?;
    if !output.status.success() {
        return Err("list".into());
    }
    let mut choices = Vec::new();
    let mut names = HashSet::new();
    let mut tracking = HashMap::new();
    let mut remotes = Vec::new();
    for line in output
        .stdout
        .split(|b| *b == b'\n')
        .filter_map(|line| std::str::from_utf8(line).ok())
    {
        let mut fields = line.trim_end_matches('\r').split('\t');
        let (Some(reference), Some(upstream), Some("")) =
            (fields.next(), fields.next(), fields.next())
        else {
            continue;
        };
        if reference.contains(char::is_control) {
            continue;
        }
        if let Some(name) = reference.strip_prefix("refs/heads/") {
            if name.starts_with('-') {
                continue;
            }
            names.insert(name);
            choices.push(Branch::local(name));
            if let Some(remote) = upstream.strip_prefix("refs/remotes/") {
                let existing = tracking.entry(remote).or_insert(name);
                if repo.current.as_deref() == Some(name) {
                    *existing = name;
                }
            }
        } else if let Some(name) = reference.strip_prefix("refs/remotes/") {
            remotes.push(name);
        }
    }
    // The current branch may be unborn and have no ref yet.
    if let Some(current) = repo.current.as_deref() {
        names.insert(current);
    }
    let mut used: HashSet<String> = names.iter().map(|name| (*name).to_owned()).collect();
    for name in remotes {
        let Some((remote, short)) = name.split_once('/') else {
            continue;
        };
        if short == "HEAD" || short.is_empty() {
            continue;
        }
        let tracked = tracking.get(name);
        let local = if let Some(existing) = tracked {
            (*existing).to_owned()
        } else {
            let base = if used.contains(short) || short.starts_with('-') || short == "@" {
                format!("{remote}-{short}")
            } else {
                short.to_owned()
            };
            let mut candidate = base.clone();
            let mut suffix = 2;
            while used.contains(candidate.as_str()) {
                candidate = format!("{base}-{suffix}");
                suffix += 1;
            }
            candidate
        };
        used.insert(local.clone());
        choices.push(Branch {
            name: name.to_owned(),
            local,
            remote: true,
            create: tracked.is_none(),
        });
    }
    Ok(choices)
}

#[tauri::command]
pub async fn chat_branches(cwd: String) -> Result<Vec<Branch>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        branches(&repository(Path::new(&cwd)).ok_or("list")?)
    })
    .await
    .map_err(|_| "list")?
}

fn writable_root(repo: &Repository) -> Result<PathBuf, String> {
    let root = repo.root.canonicalize().map_err(|_| "list")?;
    let home = super::home_dir().canonicalize().map_err(|_| "protected")?;
    let grok = super::grok_home().canonicalize().ok();
    if home.starts_with(&root)
        || grok
            .as_ref()
            .is_some_and(|grok| grok.starts_with(&root) || root.starts_with(grok))
        || root.components().any(|p| {
            super::is_allowed_agent_dir(&p.as_os_str().to_string_lossy().to_ascii_lowercase())
        })
    {
        return Err("protected".into());
    }
    Ok(root)
}

const SWITCH_CONFIG: &str = r"^(filter\..*\.(clean|smudge|process)|merge\..*\.driver)$";
const FETCH_CONFIG: &str =
    r"^(credential(\..+)?\.helper|core\.askpass|core\.gitproxy|remote\..*\.uploadpack|uploadpack)$";

fn config_matches(root: &Path, scope: &str, pattern: &str) -> Result<bool, String> {
    let output = git(root)?
        .args([
            "config",
            scope,
            "--includes",
            "--name-only",
            "--get-regexp",
            pattern,
        ])
        .output()
        .map_err(|_| "list")?;
    match output.status.code() {
        Some(0) => Ok(true),
        Some(1) => Ok(false),
        _ => Err("list".into()),
    }
}

// Repository-local config can still name programs Git would execute
// (credential helpers, askpass, upload-pack, checkout filters or merge
// drivers). Refuse those paths instead of relying on the user spotting them.
fn has_executing_config(root: &Path, pattern: &str) -> Result<bool, String> {
    if config_matches(root, "--local", pattern)? {
        return Ok(true);
    }
    let ext = git(root)?
        .args([
            "config",
            "--local",
            "--type=bool",
            "--get",
            "extensions.worktreeConfig",
        ])
        .output()
        .map_err(|_| "list")?;
    let enabled = match ext.status.code() {
        Some(0) => std::str::from_utf8(&ext.stdout).is_ok_and(|value| value.trim() == "true"),
        Some(1) => false,
        _ => return Err("list".into()),
    };
    if !enabled {
        return Ok(false);
    }
    config_matches(root, "--worktree", pattern)
}

// Only an explicit refresh may enable Git transports. Ignore configured fetch
// mappings (including mirrors) so pruning stays inside refs/remotes/<name>/.
fn fetch_branches(cwd: &Path) -> Result<(), String> {
    let repo = repository(cwd).ok_or("list")?;
    let root = writable_root(&repo)?;
    let output = git(&root)?.arg("remote").output().map_err(|_| "list")?;
    if !output.status.success() {
        return Err("list".into());
    }
    let names = std::str::from_utf8(&output.stdout).map_err(|_| "fetch")?;
    if names.trim().is_empty() {
        return Err("noRemote".into());
    }
    if has_executing_config(&root, FETCH_CONFIG)? {
        return Err("config".into());
    }
    let mut failed = false;
    for remote in names.lines() {
        let refspec = format!("+refs/heads/*:refs/remotes/{remote}/*");
        let status = git(&root)?
            .env("GIT_ALLOW_PROTOCOL", "https:http:ssh:git:file")
            .env("GCM_INTERACTIVE", "never")
            .env(
                "GIT_SSH_COMMAND",
                "ssh -o BatchMode=yes -o ConnectTimeout=15",
            )
            .args([
                "-c",
                "http.lowSpeedLimit=1",
                "-c",
                "http.lowSpeedTime=30",
                "fetch",
                "--quiet",
                "--no-tags",
                "--no-recurse-submodules",
                "--no-write-fetch-head",
                "--no-auto-maintenance",
                "--prune",
                "--no-prune-tags",
                "--refmap=",
                "--",
                remote,
                &refspec,
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map_err(|_| "fetch")?;
        failed |= !status.success();
    }
    if failed {
        return Err("fetch".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn chat_fetch_branches(cwd: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || fetch_branches(Path::new(&cwd)))
        .await
        .map_err(|_| "fetch")?
}

fn switch(cwd: &Path, branch: &Branch, expected: Option<&str>) -> Result<(), String> {
    let repo = repository(cwd).ok_or("list")?;
    if repo.current.as_deref() != expected {
        return Err("changed".into());
    }
    let root = writable_root(&repo)?;
    if !branches(&repo)?.contains(branch) {
        return Err("changed".into());
    }
    // Repository-defined filters or merge drivers can run programs during checkout.
    if has_executing_config(&root, SWITCH_CONFIG)? {
        return Err("filters".into());
    }
    // Pin checkout to the pane's worktree, even if core.worktree points elsewhere.
    let mut command = git(&root)?;
    command
        .env("GIT_WORK_TREE", ".")
        .env("GIT_DIR", ".git")
        .args([
            "switch",
            "--no-guess",
            "--no-overwrite-ignore",
            "--no-recurse-submodules",
        ]);
    if branch.create {
        command
            .args(["--track", "-c", &branch.local, "--"])
            .arg(format!("refs/remotes/{}", branch.name));
    } else {
        command.args(["--", &branch.local]);
    }
    let result = command.output().map_err(|_| "missing")?;
    if !result.status.success() {
        let msg = String::from_utf8_lossy(&result.stderr);
        return Err(
            if msg.contains("overwritten") || msg.contains("local changes") {
                "dirty"
            } else if msg.contains("already checked out") || msg.contains("used by worktree") {
                "occupied"
            } else {
                "switch"
            }
            .into(),
        );
    }
    if repository(&root).and_then(|r| r.current).as_deref() != Some(branch.local.as_str()) {
        return Err("changed".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn chat_switch_branch(
    cwd: String,
    branch: Branch,
    expected: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        switch(Path::new(&cwd), &branch, expected.as_deref())
    })
    .await
    .map_err(|_| "switch")?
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
        assert_eq!(
            repository(&nested).unwrap().current.as_deref(),
            Some("feat/example")
        );
        std::fs::write(nested.join(".git"), "gitdir: ../.git\n").unwrap();
        assert_eq!(
            repository(&nested).unwrap().current.as_deref(),
            Some("feat/example")
        );
        std::fs::write(git.join("HEAD"), "a".repeat(40)).unwrap();
        assert_eq!(repository(&nested).unwrap().current, None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn switches_only_existing_local_branches_and_preserves_edits() {
        if find_terminal_program("git").is_none() {
            return;
        }
        let dir = std::env::temp_dir().join(format!("aa-git-switch-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let run = |args: &[&str]| {
            let output = git(&dir)
                .unwrap()
                .args([
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@example.invalid",
                    "-c",
                    "commit.gpgsign=false",
                ])
                .args(args)
                .output()
                .unwrap();
            assert!(
                output.status.success(),
                "{}",
                String::from_utf8_lossy(&output.stderr)
            );
        };
        run(&["init", "-b", "main"]);
        let file = dir.join("example.txt");
        std::fs::write(&file, "original").unwrap();
        run(&["add", "example.txt"]);
        run(&["commit", "-m", "first"]);
        run(&["branch", "feature/demo"]);
        std::fs::write(&file, "new").unwrap();
        run(&["commit", "-am", "second"]);
        assert_eq!(
            branches(&repository(&dir).unwrap()).unwrap(),
            [Branch::local("feature/demo"), Branch::local("main")]
        );
        assert!(switch(&dir, &Branch::local("--detach"), Some("main")).is_err());
        assert!(switch(&dir, &Branch::local("feature/demo"), Some("old")).is_err());
        std::fs::write(&file, "unsaved").unwrap();
        assert_eq!(
            switch(&dir, &Branch::local("feature/demo"), Some("main")).unwrap_err(),
            "dirty"
        );
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "unsaved");
        std::fs::write(&file, "new").unwrap();
        let nested = dir.join("src");
        std::fs::create_dir(&nested).unwrap();
        run(&["pack-refs", "--all"]);
        switch(&nested, &Branch::local("feature/demo"), Some("main")).unwrap();
        assert_eq!(
            repository(&nested).unwrap().current.as_deref(),
            Some("feature/demo")
        );
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "original");
        run(&["config", "--local", "filter.demo.clean", "true"]);
        assert_eq!(
            switch(&dir, &Branch::local("main"), Some("feature/demo")).unwrap_err(),
            "filters"
        );
        run(&["config", "--local", "--unset", "filter.demo.clean"]);
        run(&["config", "--local", "extensions.worktreeConfig", "true"]);
        run(&["config", "--worktree", "merge.demo.driver", "true"]);
        assert_eq!(
            switch(&dir, &Branch::local("main"), Some("feature/demo")).unwrap_err(),
            "filters"
        );
        run(&["config", "--worktree", "--unset", "merge.demo.driver"]);
        run(&["config", "--local", "--unset", "extensions.worktreeConfig"]);
        // Simulate fetched refs with no network or external repository.
        assert_eq!(fetch_branches(&dir).unwrap_err(), "noRemote");
        // Use this fixture itself as a local remote. Never contact a network.
        run(&["remote", "add", "fixture", "."]);
        run(&["branch", "fresh"]);
        run(&["config", "--local", "credential.helper", "manager"]);
        assert_eq!(fetch_branches(&dir).unwrap_err(), "config");
        run(&["config", "--local", "--unset", "credential.helper"]);
        let before = std::fs::read(&file).unwrap();
        fetch_branches(&dir).unwrap();
        assert!(branches(&repository(&dir).unwrap())
            .unwrap()
            .iter()
            .any(|b| b.name == "fixture/fresh"));
        run(&["branch", "-d", "fresh"]);
        fetch_branches(&dir).unwrap();
        let after = repository(&dir).unwrap();
        assert_eq!(after.current.as_deref(), Some("feature/demo"));
        assert!(!branches(&after)
            .unwrap()
            .iter()
            .any(|b| b.name == "fixture/fresh"));
        assert_eq!(std::fs::read(&file).unwrap(), before);
        run(&["remote", "remove", "fixture"]);
        run(&["remote", "add", "origin", "../unused"]);
        run(&["remote", "add", "team", "../unused"]);
        run(&["update-ref", "refs/remotes/origin/feature/login", "main"]);
        run(&[
            "update-ref",
            "refs/remotes/team/feature/login",
            "feature/demo",
        ]);
        run(&[
            "symbolic-ref",
            "refs/remotes/origin/HEAD",
            "refs/remotes/origin/feature/login",
        ]);
        run(&["update-ref", "refs/remotes/origin/main", "main"]);
        run(&["update-ref", "refs/remotes/origin/shared", "main"]);
        run(&["update-ref", "refs/remotes/team/shared", "main"]);
        run(&["branch", "--track", "custom", "origin/main"]);
        let options = || branches(&repository(&dir).unwrap()).unwrap();
        let remote = |name: &str| {
            options()
                .into_iter()
                .find(|b| b.remote && b.name == name)
                .unwrap()
        };
        assert!(!options().iter().any(|b| b.name == "origin/HEAD"));
        assert_eq!(remote("origin/shared").local, "shared");
        assert_eq!(remote("team/shared").local, "team-shared");
        let login = remote("origin/feature/login");
        assert!(login.create);
        assert_eq!(login.local, "feature/login");
        switch(&dir, &login, Some("feature/demo")).unwrap();
        assert!(!remote("origin/feature/login").create);
        let other = remote("team/feature/login");
        assert_eq!(other.local, "team-feature/login");
        switch(&dir, &other, Some("feature/login")).unwrap();
        let custom = remote("origin/main");
        assert!(!custom.create);
        assert_eq!(custom.local, "custom");
        switch(&dir, &custom, Some("team-feature/login")).unwrap();
        assert_eq!(switch(&dir, &login, Some("custom")).unwrap_err(), "changed");
        std::fs::remove_dir_all(dir).unwrap();
    }
}
