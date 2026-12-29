mod api;
mod auth;
mod briefcase;
mod developer;
mod ting;
mod worker;
use aes_gcm::{
    Aes256Gcm, KeyInit, Nonce,
    aead::{Aead, OsRng, rand_core::RngCore},
};
use anyhow::Context;
use axum::{
    Json, Router,
    http::{HeaderMap, Method, StatusCode, header},
    middleware::{from_fn, from_fn_with_state},
    response::{IntoResponse, Response},
    routing::get,
};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use silicon_accounts_client::{AccountsClient, AppClient, TokenChecker, types::OidcDiscovery};
use silicon_contacts_client::endpoints;
use sqlx::{PgPool, Row};
use std::{sync::Arc, time::Duration};
use tokio::sync::watch;
use tower_http::cors::{AllowCredentials, AllowOrigin, CorsLayer};
pub type Result<T> = std::result::Result<T, Error>;
/// How long a copy that has to stop still accepts requests, until nobody sends it any.
const NOTICE: Duration = Duration::from_secs(10);
/// After this long it ends, finished or not. Kubernetes would end it at 30.
const STOP: Duration = Duration::from_secs(25);
#[derive(Clone)]
pub struct App {
    db: PgPool,
    accounts: AccountsClient,
    /// Knows which access tokens are live. The whole copy shares it, because it remembers the answers.
    checker: TokenChecker,
    discovery: Arc<tokio::sync::OnceCell<OidcDiscovery>>,
    http: reqwest::Client,
    config: Arc<Config>,
    stopping: watch::Receiver<bool>,
    /// The proofs for Ting that can be used again. Only here: never saved, never logged.
    proofs: Arc<worker::Proofs>,
}
pub struct Config {
    app_id: String,
    app_secret: String,
    /// The website, whose browser code may use the session cookie here.
    pages_url: String,
    /// This service.
    backend_url: String,
    ting_url: String,
    ting_app: String,
    key: Vec<u8>,
}
#[derive(Debug)]
pub struct Error {
    status: u16,
    code: String,
    message: String,
}
impl Error {
    fn new(status: u16, code: &str, message: impl Into<String>) -> Self {
        Self {
            status,
            code: code.into(),
            message: message.into(),
        }
    }
}
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
            Json(json!({"error":{"code":self.code,"message":self.message}})),
        )
            .into_response()
    }
}
impl From<sqlx::Error> for Error {
    fn from(e: sqlx::Error) -> Self {
        tracing::error!(error=%e,"Database operation failed");
        Self::new(
            500,
            "database_error",
            "The change could not be saved. Please retry.",
        )
    }
}
impl From<silicon_accounts_client::Error> for Error {
    fn from(e: silicon_accounts_client::Error) -> Self {
        if e.is_code("invalid_grant") || e.is_code("invalid_token") {
            Self::new(401, "session_expired", "Sign in again to continue.")
        } else if e.is_code("not_found") || e.is_code("account_not_found") {
            Self::new(
                404,
                "account_not_found",
                "That Carbon or Silicon could not be found.",
            )
        } else {
            tracing::warn!(error=%e,"Silicon Accounts request failed");
            Self::new(
                503,
                "accounts_unavailable",
                "Silicon Accounts could not complete this request. Please retry.",
            )
        }
    }
}
impl From<reqwest::Error> for Error {
    fn from(e: reqwest::Error) -> Self {
        tracing::warn!(error=%e.without_url(),"Connected service request failed");
        Self::new(
            503,
            "service_unavailable",
            "A connected service could not be reached. Please retry.",
        )
    }
}
fn internal() -> Error {
    Error::new(
        500,
        "internal_error",
        "This request could not be completed.",
    )
}
fn now() -> i64 {
    chrono::Utc::now().timestamp()
}
fn hash(s: &str) -> String {
    format!("{:x}", Sha256::digest(s))
}
fn random() -> String {
    format!(
        "{}{}",
        uuid::Uuid::new_v4().simple(),
        uuid::Uuid::new_v4().simple()
    )
}
fn string<'a>(v: &'a Value, key: &str) -> Result<&'a str> {
    v[key]
        .as_str()
        .ok_or_else(|| Error::new(422, "invalid_input", format!("{key} is required.")))
}
impl App {
    /// Whether this copy has been told to stop, and starts nothing new.
    fn stopping(&self) -> bool {
        *self.stopping.borrow()
    }
    async fn stopped(&self) {
        let _ = self.stopping.clone().wait_for(|stopping| *stopping).await;
    }
    fn app(&self) -> AppClient<'_> {
        self.accounts
            .as_app(&self.config.app_id, &self.config.app_secret)
    }
    /// What Accounts says about itself: its name, which outlives any address, and its sign-in page.
    async fn discovery(&self) -> Result<&OidcDiscovery> {
        self.discovery
            .get_or_try_init(|| async {
                let found = self.accounts.oidc_discovery().await;
                let found =
                    found.inspect_err(|e| tracing::warn!(error=%e,"Accounts discovery failed"));
                found
                    .ok()
                    .filter(|found| {
                        url::Url::parse(&found.authorization_endpoint)
                            .is_ok_and(|url| endpoints::secure(&url))
                    })
                    .ok_or_else(|| {
                        Error::new(
                            503,
                            "accounts_unavailable",
                            "Silicon Accounts could not complete this request. Please retry.",
                        )
                    })
            })
            .await
    }
    fn seal(&self, v: &Value) -> Result<String> {
        let mut nonce = [0u8; 12];
        OsRng.fill_bytes(&mut nonce);
        let cipher = Aes256Gcm::new_from_slice(&self.config.key).map_err(|_| internal())?;
        let bytes = cipher
            .encrypt(&Nonce::from(nonce), v.to_string().as_bytes())
            .map_err(|_| internal())?;
        Ok(STANDARD.encode([nonce.to_vec(), bytes].concat()))
    }
    fn unseal(&self, s: &str) -> Result<Value> {
        let b = STANDARD.decode(s).map_err(|_| internal())?;
        if b.len() < 13 {
            return Err(internal());
        }
        let cipher = Aes256Gcm::new_from_slice(&self.config.key).map_err(|_| internal())?;
        let bytes = cipher
            .decrypt(
                &Nonce::from(<[u8; 12]>::try_from(&b[..12]).map_err(|_| internal())?),
                &b[12..],
            )
            .map_err(|_| internal())?;
        serde_json::from_slice(&bytes).map_err(|_| internal())
    }
}
fn main() {
    let info = tracing::level_filters::LevelFilter::INFO.into();
    tracing_subscriber::fmt()
        .json()
        .with_env_filter(
            tracing_subscriber::EnvFilter::builder()
                .with_default_directive(info)
                .from_env_lossy(),
        )
        .init();
    std::panic::set_hook(Box::new(
        |panic| tracing::error!(%panic, "Contacts panicked"),
    ));
    if let Err(error) = run() {
        tracing::error!(error = format!("{error:#}"), "Contacts ended");
        std::process::exit(1);
    }
}
fn run() -> anyhow::Result<()> {
    let command = std::env::args().nth(1);
    // A pod sees every processor of its server, and would start a thread for each.
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(number("CONTACTS_THREADS", 2)?)
        .enable_all()
        .build()?;
    match command.as_deref() {
        Some("serve") => runtime.block_on(serve()),
        Some("migrate") => runtime.block_on(migrate()),
        _ => anyhow::bail!(
            "Say what to do: `migrate` updates the database once, `serve` answers requests."
        ),
    }
}
fn setting(name: &str) -> anyhow::Result<String> {
    std::env::var(name).with_context(|| format!("{name} is not set"))
}
fn number(name: &str, default: u16) -> anyhow::Result<usize> {
    let Ok(value) = std::env::var(name) else {
        return Ok(default.into());
    };
    let number = value.parse::<u16>().ok().filter(|n| *n > 0);
    Ok(number
        .with_context(|| format!("{name} must be a number from 1"))?
        .into())
}
/// Connects when it is first used, so a copy can start before its database answers.
fn database() -> anyhow::Result<PgPool> {
    Ok(sqlx::postgres::PgPoolOptions::new()
        .max_connections(number("CONTACTS_DB_CONNECTIONS", 5)?.try_into()?)
        .connect_lazy(&setting("DATABASE_URL")?)?)
}
/// Runs once before an update, while copies of the version before it still work: only add things.
async fn migrate() -> anyhow::Result<()> {
    // Going back to an older version runs its `migrate` on a database that is already newer.
    sqlx::migrate!("../../migrations")
        .set_ignore_missing(true)
        .run(&database()?)
        .await?;
    tracing::info!("The database is up to date");
    Ok(())
}
async fn serve() -> anyhow::Result<()> {
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.into());
    let key = STANDARD
        .decode(setting("CONTACTS_ENCRYPTION_KEY")?)
        .ok()
        .filter(|key| key.len() == 32)
        .context("CONTACTS_ENCRYPTION_KEY must encode 32 bytes")?;
    let cfg = Config {
        app_id: env("CONTACTS_APP_ID", "silicon-contacts"),
        app_secret: setting("CONTACTS_APP_SECRET")?,
        pages_url: endpoints::CONTACTS.read()?,
        backend_url: endpoints::CONTACTS_BACKEND.read()?,
        ting_url: endpoints::TING_BACKEND.read()?,
        ting_app: env("TING_APP_ID", "ting"),
        key,
    };
    let (stop, stopping) = watch::channel(false);
    let accounts = AccountsClient::builder()
        .base_url(endpoints::ACCOUNTS_BACKEND.read()?)
        .timeout(Duration::from_secs(10))
        .build()?;
    let app = App {
        checker: TokenChecker::new(accounts.clone(), &cfg.app_id, &cfg.app_secret),
        accounts,
        discovery: Arc::default(),
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()?,
        db: database()?,
        config: Arc::new(cfg),
        stopping,
        proofs: Arc::default(),
    };
    let pages: header::HeaderValue = app.config.pages_url.parse()?;
    let resources = api::routes()
        .route("/v1/me", get(auth::me))
        .route(
            "/v1/notifications/subscription",
            axum::routing::post(auth::subscribe),
        )
        .route_layer(from_fn_with_state((app.clone(), true), auth::check_origin))
        .layer(
            // Any site's browser code may call with an access token of its own, and without cookies.
            CorsLayer::new()
                .allow_origin(AllowOrigin::mirror_request())
                .allow_credentials(auth::website_only(&pages))
                .max_age(Duration::from_secs(7200))
                .allow_methods([
                    Method::GET,
                    Method::HEAD,
                    Method::POST,
                    Method::PUT,
                    Method::PATCH,
                    Method::DELETE,
                ])
                .allow_headers([
                    header::AUTHORIZATION,
                    header::CONTENT_TYPE,
                    header::HeaderName::from_static("idempotency-key"),
                ]),
        );
    let router = Router::new()
        .route("/healthz", get(alive))
        .route("/readyz", get(ready))
        .route("/health", get(alive))
        .merge(auth::routes(pages))
        .merge(developer::routes())
        .route(
            "/v1/integrations/dm/contact-check",
            axum::routing::post(briefcase::dm_check),
        )
        .route(
            "/v1/integrations/briefcase/share-check",
            axum::routing::post(briefcase::share_check),
        )
        .route_layer(from_fn_with_state((app.clone(), false), auth::check_origin))
        .merge(resources)
        .fallback(|| async { Error::new(404, "not_found", "This API endpoint does not exist.") })
        .layer(axum::extract::DefaultBodyLimit::max(6 * 1024 * 1024))
        .layer(from_fn(auth::security_headers))
        .with_state(app.clone());
    let listener = tokio::net::TcpListener::bind(env("CONTACTS_BIND", "0.0.0.0:8080")).await?;
    tracing::info!(address=%listener.local_addr()?,"Contacts listening");
    let mut worker = tokio::spawn(worker::run(app.clone()));
    let (close, closed) = tokio::sync::oneshot::channel::<()>();
    let server = axum::serve(listener, router).with_graceful_shutdown(async {
        let _ = closed.await;
    });
    let mut server = tokio::spawn(server.into_future());
    let notice = tokio::select! {
        notice = told_to_stop() => notice,
        ended = &mut worker => anyhow::bail!("The timed work ended by itself: {ended:?}"),
        ended = &mut server => anyhow::bail!("The server ended by itself: {ended:?}"),
    };
    tracing::info!("Contacts is stopping");
    stop.send_replace(true);
    let finish = async {
        tokio::time::sleep(notice).await;
        let _ = close.send(());
        let _ = tokio::join!(server, worker);
    };
    match tokio::time::timeout(STOP, finish).await {
        Ok(()) => tracing::info!("Contacts stopped"),
        Err(_) => tracing::warn!("Contacts stopped before all its work was finished"),
    }
    Ok(())
}
/// Whether the program runs. Anyone may ask, so it says nothing else.
async fn alive() -> Json<Value> {
    Json(json!({"ok":true}))
}
/// Whether this copy should get requests. Accounts and Ting do not count: when one of them is slow,
/// taking every copy away would only make it worse.
async fn ready(axum::extract::State(app): axum::extract::State<App>) -> Result<Json<Value>> {
    if app.stopping() {
        return Err(Error::new(503, "stopping", "This copy is stopping."));
    }
    let answer = sqlx::query("SELECT 1").execute(&app.db);
    if !matches!(
        tokio::time::timeout(Duration::from_secs(3), answer).await,
        Ok(Ok(_))
    ) {
        return Err(Error::new(
            503,
            "database_unavailable",
            "Database is not ready.",
        ));
    }
    Ok(Json(
        json!({"ok":true,"service":"silicon-contacts","version":env!("CARGO_PKG_VERSION")}),
    ))
}
/// Waits for the signal, and says how long requests may still come in. Nobody sends any after Ctrl-C.
async fn told_to_stop() -> Duration {
    #[cfg(unix)]
    {
        let mut terminate =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                .expect("Install termination handler");
        tokio::select! {
            _ = tokio::signal::ctrl_c() => Duration::ZERO,
            _ = terminate.recv() => NOTICE,
        }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
        Duration::ZERO
    }
}
