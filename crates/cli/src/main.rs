use clap::{Parser, Subcommand};
use fs2::FileExt;
use serde_json::{Value, json};
use silicon_contacts_client::{Client, endpoints};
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
    /// The Contacts backend to use, ahead of the saved setting and the default.
    #[arg(long, global = true, env = endpoints::CONTACTS_BACKEND.env)]
    contacts_backend_url: Option<String>,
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
    /// Show or change the settings saved on this computer.
    #[command(subcommand)]
    Config(Config),
    /// Resolve a c:id or si:id to its permanent account identity.
    ///
    /// With several IDs, it also shows what you saved about each of them.
    Lookup {
        #[arg(required = true, value_name = "ID")]
        ids: Vec<String>,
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
#[derive(Subcommand)]
enum Config {
    /// Show the saved settings.
    Get,
    /// Save a setting. A flag or an environment variable still comes first.
    Set { setting: Setting, value: String },
    /// Go back to the default.
    Unset { setting: Setting },
}
#[derive(Clone, clap::ValueEnum)]
enum Setting {
    ContactsBackendUrl,
}
impl Setting {
    fn name(&self) -> &'static str {
        match self {
            Self::ContactsBackendUrl => "contacts-backend-url",
        }
    }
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
    let config_path = dir.join("config.json");
    // Unlike the files below, a damaged one is an error: the default address is not a safe guess.
    let mut config: serde_json::Map<String, Value> = if config_path.exists() {
        serde_json::from_slice(&std::fs::read(&config_path)?).map_err(|_| {
            anyhow::anyhow!(
                "Repair or remove {}: it is not valid.",
                config_path.display()
            )
        })?
    } else {
        Default::default()
    };
    if let Command::Config(change) = args.command {
        match change {
            Config::Get => return Ok(config.into()),
            Config::Set { setting, value } => {
                config.insert(setting.name().into(), endpoints::origin(&value)?.into())
            }
            Config::Unset { setting } => config.remove(setting.name()),
        };
        private_write(&config_path, &config.clone().into())?;
        return Ok(config.into());
    }
    let saved = config.get(Setting::ContactsBackendUrl.name());
    let backend_url = endpoints::origin(
        args.contacts_backend_url
            .as_deref()
            .or(saved.and_then(Value::as_str))
            .unwrap_or(endpoints::CONTACTS_BACKEND.default),
    )?;
    let state = read_value(&state_path);
    let base = Client::new(&backend_url)?;
    if let Command::Accounts = args.command {
        return Ok(json!({"app_id":"silicon-contacts","backend_url":backend_url,"home":home}));
    }
    if let Command::Login {
        action: Some(LoginAction::Status),
        slt_stdin,
    } = args.command
    {
        anyhow::ensure!(!slt_stdin, "Choose login status or login --slt-stdin.");
        if state["backend_url"] != backend_url || state["session_token"].as_str().is_none() {
            return Ok(
                json!({"authenticated": false, "app_id": "silicon-contacts", "backend_url": backend_url}),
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
            &json!({"backend_url":backend_url,"session_token":value["session_token"]}),
        )?;
        if pending_path.exists() {
            std::fs::remove_file(&pending_path)?;
        }
        return Ok(json!({"authenticated":true,"account":value["account"]}));
    }
    anyhow::ensure!(
        state["backend_url"] == backend_url,
        "This home has no session for this Contacts server. Sign in with login --slt-stdin."
    );
    let token = state["session_token"]
        .as_str()
        .ok_or_else(|| anyhow::anyhow!("Sign in first with login --slt-stdin."))?;
    let client = base.session(token);
    let v = match args.command {
        Command::Whoami => client.me().await?,
        Command::Logout => {
            let result = client
                .request("POST", "/v1/auth/logout", Some(json!({})), None)
                .await;
            // A session the server no longer accepts is already signed out: forget it too.
            if matches!(&result, Err(e) if e.status != 401) {
                result?;
            }
            std::fs::remove_file(state_path)?;
            json!({"signed_out":true})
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
            Contacts::Get { uuid } => client.contact(&uuid).await?,
            Contacts::Remove { uuid } => client.remove_contact(&uuid).await?,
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
            Messages::Delete { id } => client.delete_message(&id).await?,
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
                // Repeating a failed send reuses its key and confirmation target.
                let prior = read_value(&pending_path);
                let prior_key = prior["key"].as_str().filter(|_| {
                    key.is_none()
                        && prior["to"] == to
                        && prior["body"] == body
                        && prior["backend_url"] == backend_url
                });
                let session_id = if prior_key.is_some() {
                    prior["session_id"].as_str().map(str::to_owned)
                } else {
                    session_id
                };
                let key = key
                    .or(prior_key.map(str::to_owned))
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                private_write(
                    &pending_path,
                    &json!({"to":to,"body":body,"key":key,"backend_url":backend_url,"session_id":session_id}),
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
        Command::Lookup { ids } => match &ids[..] {
            [id] => client.lookup(id).await?,
            ids => client.lookup_many(ids).await?,
        },
        Command::Login { .. } | Command::Accounts | Command::Config(_) => unreachable!(),
    };
    Ok(v)
}
