use clap::{Parser, Subcommand};
use fs2::FileExt;
use serde_json::{Value, json};
use silicon_contacts_client::Client;
use std::{
    io::Read,
    path::{Path, PathBuf},
};
#[derive(Parser)]
#[command(
    name = "silicon-contacts",
    version,
    about = "Your Carbons, Silicons and messages. Contacts are shared across your Silicon apps."
)]
struct Args {
    #[arg(long, global = true, env = "SILICON_HOME")]
    home: Option<PathBuf>,
    #[arg(
        long,
        global = true,
        env = "CONTACTS_URL",
        default_value = "https://contacts.teamofsilicons.com"
    )]
    api_url: String,
    #[arg(long, global = true)]
    json: bool,
    #[command(subcommand)]
    command: Command,
}
#[derive(Subcommand)]
enum Command {
    /// Exchange a short-lived Accounts token read from stdin. Credentials never need to appear in process arguments.
    Login {
        #[arg(long)]
        slt_stdin: bool,
        #[command(subcommand)]
        action: Option<LoginAction>,
    },
    /// End this Contacts session at Silicon Accounts.
    Logout,
    /// Show the signed-in Carbon or Silicon.
    Whoami,
    /// Show app identity and connection details, without secrets.
    Accounts,
    #[command(subcommand)]
    Contacts(Contacts),
    #[command(subcommand)]
    Photos(Photos),
    #[command(subcommand)]
    Messages(Messages),
    /// Mute one saved or unsaved ID. Messages still arrive in the inbox.
    Mute {
        id: String,
    },
    Unmute {
        id: String,
    },
    /// Block a saved or unsaved ID from sending new messages.
    Block {
        id: String,
    },
    Unblock {
        id: String,
    },
    /// List muted and blocked IDs.
    Relationships,
    #[command(subcommand)]
    Settings(Settings),
    /// Resolve a c:id or si:id to its permanent account identity.
    Lookup {
        id: String,
    },
}
#[derive(Subcommand)]
enum LoginAction {
    /// Check the saved session against Accounts without exposing credentials.
    Status,
}
#[derive(Subcommand)]
enum Photos {
    /// Upload a PNG, JPEG or WebP (up to 5 MB); use the returned id as photo_id.
    Upload { file: PathBuf },
    /// Download one of your private contact pictures as PNG.
    Get {
        id: String,
        #[arg(long)]
        output: PathBuf,
    },
}
#[derive(Subcommand)]
enum Contacts {
    List,
    /// Save all details from a JSON file; use - to read stdin. Required: id, name.
    Save {
        file: String,
    },
    Get {
        uuid: String,
    },
    /// Remove the saved contact. Keeps history, mute and block settings.
    Remove {
        uuid: String,
    },
}
#[derive(Subcommand)]
enum Messages {
    /// Read history without changing unread state.
    List,
    /// Send plain text. Failed attempts can be retried safely with the same arguments.
    Send {
        to: String,
        #[arg(long, conflicts_with = "stdin")]
        text: Option<String>,
        #[arg(long)]
        stdin: bool,
        #[arg(long)]
        key: Option<String>,
        /// Send confirmation only to this caller-owned Ting receiver session.
        #[arg(long)]
        session_id: Option<String>,
    },
    /// Explicitly mark selected messages as read, or all with --all.
    Read {
        ids: Vec<String>,
        #[arg(long, conflicts_with = "ids")]
        all: bool,
    },
    /// Delete a message from your history only.
    Delete { id: String },
}
#[derive(Subcommand)]
enum Settings {
    Get,
    Set {
        #[arg(long)]
        mute_unknown: Option<bool>,
        #[arg(long)]
        block_unknown: Option<bool>,
    },
}
fn stdin() -> anyhow::Result<String> {
    let mut s = String::new();
    std::io::stdin().read_to_string(&mut s)?;
    Ok(s)
}
fn private_write(path: &Path, v: &Value) -> anyhow::Result<()> {
    let tmp = path.with_extension("tmp");
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f = opts.open(&tmp)?;
    use std::io::Write;
    f.write_all(serde_json::to_string(v)?.as_bytes())?;
    f.sync_all()?;
    std::fs::rename(tmp, path)?;
    Ok(())
}
fn read_value(path: &Path) -> Value {
    std::fs::read(path)
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or(json!({}))
}
#[tokio::main]
async fn main() {
    let args = Args::parse();
    let json_output = args.json;
    match run(args).await {
        Ok(v) => {
            println!("{}", serde_json::to_string_pretty(&v).unwrap());
        }
        Err(e) => {
            if json_output {
                println!("{}", json!({"error":{"message":e.to_string()}}))
            } else {
                eprintln!("{e}")
            }
            std::process::exit(1)
        }
    }
}
async fn run(args: Args) -> anyhow::Result<Value> {
    let home = args
        .home
        .or_else(dirs::home_dir)
        .ok_or_else(|| anyhow::anyhow!("Set --home or SILICON_HOME."))?;
    let dir = home.join(".contacts");
    std::fs::create_dir_all(&dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))?;
    }
    let lock = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(dir.join("session.lock"))?;
    lock.lock_exclusive()?;
    let state_path = dir.join("session.json");
    let pending_path = dir.join("pending-send.json");
    let state = read_value(&state_path);
    let base = Client::new(&args.api_url)?;
    if let Command::Accounts = args.command {
        return Ok(json!({"app_id":"silicon-contacts","api_url":args.api_url,"home":home}));
    }
    if let Command::Login {
        action: Some(LoginAction::Status),
        slt_stdin,
    } = args.command
    {
        anyhow::ensure!(!slt_stdin, "Choose login status or login --slt-stdin.");
        if state["api_url"] != args.api_url || state["session_token"].as_str().is_none() {
            return Ok(
                json!({"authenticated": false, "app_id": "silicon-contacts", "api_url": args.api_url}),
            );
        }
        return match base
            .session(state["session_token"].as_str().unwrap())
            .me()
            .await
        {
            Ok(v) => {
                Ok(json!({"authenticated":true,"app_id":"silicon-contacts","account":v["account"]}))
            }
            Err(e) if e.status == 401 => {
                Ok(json!({"authenticated":false,"app_id":"silicon-contacts"}))
            }
            Err(e) => Err(e.into()),
        };
    }
    if let Command::Login { slt_stdin, .. } = args.command {
        anyhow::ensure!(
            slt_stdin,
            "Pipe an app-specific SLT to silicon-contacts login --slt-stdin."
        );
        let value = base.login(stdin()?.trim()).await?;
        private_write(
            &state_path,
            &json!({"api_url":args.api_url,"session_token":value["session_token"]}),
        )?;
        if pending_path.exists() {
            std::fs::remove_file(&pending_path)?;
        }
        return Ok(json!({"authenticated":true,"account":value["account"]}));
    }
    anyhow::ensure!(
        state["api_url"] == args.api_url,
        "This home has no session for this Contacts server. Sign in with login --slt-stdin."
    );
    let token = state["session_token"]
        .as_str()
        .ok_or_else(|| anyhow::anyhow!("Sign in first with login --slt-stdin."))?;
    let client = base.session(token);
    let v = match args.command {
        Command::Whoami => client.me().await?,
        Command::Logout => {
            let v = client
                .request("POST", "/v1/auth/logout", Some(json!({})), None)
                .await?;
            std::fs::remove_file(state_path)?;
            v
        }
        Command::Contacts(c) => match c {
            Contacts::List => client.contacts().await?,
            Contacts::Save { file } => {
                let body = if file == "-" {
                    stdin()?
                } else {
                    std::fs::read_to_string(file)?
                };
                client.save(serde_json::from_str(&body)?).await?
            }
            Contacts::Get { uuid } => {
                client
                    .request("GET", &format!("/v1/contacts/{uuid}"), None, None)
                    .await?
            }
            Contacts::Remove { uuid } => {
                client
                    .request("DELETE", &format!("/v1/contacts/{uuid}"), None, None)
                    .await?
            }
        },
        Command::Photos(p) => match p {
            Photos::Upload { file } => {
                anyhow::ensure!(
                    std::fs::metadata(&file)?.len() <= 5 * 1024 * 1024,
                    "Choose an image under 5 MB."
                );
                client.upload_photo(std::fs::read(file)?).await?
            }
            Photos::Get { id, output } => {
                let bytes = client.photo(&id).await?;
                let mut options = std::fs::OpenOptions::new();
                options.write(true).create_new(true);
                #[cfg(unix)]
                {
                    use std::os::unix::fs::OpenOptionsExt;
                    options.mode(0o600);
                }
                use std::io::Write;
                options.open(&output)?.write_all(&bytes)?;
                json!({"saved": output, "bytes": bytes.len()})
            }
        },
        Command::Messages(m) => match m {
            Messages::List => client.messages().await?,
            Messages::Read { ids, all } => {
                anyhow::ensure!(all || !ids.is_empty(), "Supply message IDs or --all.");
                client.read(&ids, all).await?
            }
            Messages::Delete { id } => {
                client
                    .request("DELETE", &format!("/v1/messages/{id}"), None, None)
                    .await?
            }
            Messages::Send {
                to,
                text,
                stdin: from_stdin,
                key,
                session_id,
            } => {
                let body = if from_stdin {
                    stdin()?
                } else {
                    text.ok_or_else(|| anyhow::anyhow!("Use --text or --stdin."))?
                };
                let prior = read_value(&pending_path);
                let retry = key.is_none()
                    && prior["to"] == to
                    && prior["body"] == body
                    && prior["api_url"] == args.api_url;
                let session_id = if retry {
                    prior["session_id"].as_str().map(str::to_owned)
                } else {
                    session_id
                };
                let key = key.unwrap_or_else(|| {
                    if prior["to"] == to
                        && prior["body"] == body
                        && prior["api_url"] == args.api_url
                    {
                        prior["key"].as_str().unwrap_or("").to_owned()
                    } else {
                        uuid::Uuid::new_v4().to_string()
                    }
                });
                private_write(
                    &pending_path,
                    &json!({"to":to,"body":body,"key":key,"api_url":args.api_url,"session_id":session_id}),
                )?;
                let result = client
                    .send_with_session(&to, &body, &key, session_id.as_deref())
                    .await?;
                std::fs::remove_file(pending_path)?;
                result
            }
        },
        Command::Mute { id } => client.relationship(&id, Some(true), None).await?,
        Command::Unmute { id } => client.relationship(&id, Some(false), None).await?,
        Command::Block { id } => client.relationship(&id, None, Some(true)).await?,
        Command::Unblock { id } => client.relationship(&id, None, Some(false)).await?,
        Command::Relationships => {
            client
                .request("GET", "/v1/relationships", None, None)
                .await?
        }
        Command::Settings(s) => match s {
            Settings::Get => client.request("GET", "/v1/settings", None, None).await?,
            Settings::Set {
                mute_unknown,
                block_unknown,
            } => {
                client
                    .request(
                        "PATCH",
                        "/v1/settings",
                        Some(json!({"mute_unknown":mute_unknown,"block_unknown":block_unknown})),
                        None,
                    )
                    .await?
            }
        },
        Command::Lookup { id } => {
            let mut url = reqwest_url(&args.api_url)?;
            url.query_pairs_mut().append_pair("q", &id);
            client
                .request(
                    "GET",
                    &format!("/v1/lookup?{}", url.query().unwrap()),
                    None,
                    None,
                )
                .await?
        }
        Command::Login { .. } | Command::Accounts => unreachable!(),
    };
    Ok(v)
}
fn reqwest_url(base: &str) -> anyhow::Result<url::Url> {
    Ok(url::Url::parse(base)?)
}
