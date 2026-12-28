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
use silicon_accounts_client::{AccountsClient, AppClient, types::OidcDiscovery};
use silicon_contacts_client::endpoints;
use sqlx::{PgPool, Row};
use std::{
    collections::BTreeMap,
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
    sync::{Arc, Mutex, OnceLock},
    time::{Duration, Instant},
};
use tokio::sync::watch;
use tower_http::cors::{AllowCredentials, AllowOrigin, CorsLayer};
pub type Result<T> = std::result::Result<T, Error>;
/// How long a copy that has to stop still accepts requests, until nobody sends it any.
const NOTICE: Duration = Duration::from_secs(10);
/// After this long it ends, finished or not. Kubernetes would end it at 30.
const STOP: Duration = Duration::from_secs(25);

struct HealthMetrics {
    started: Instant,
    requests_total: AtomicU64,
    requests_by_endpoint: Mutex<BTreeMap<String, u64>>,
}
static HEALTH_METRICS: OnceLock<HealthMetrics> = OnceLock::new();
fn metrics() -> &'static HealthMetrics {
    HEALTH_METRICS.get_or_init(|| HealthMetrics {
        started: Instant::now(),
        requests_total: AtomicU64::new(0),
        requests_by_endpoint: Mutex::new(BTreeMap::new()),
    })
}
async fn count_requests(
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> axum::response::Response {
    let path = request.uri().path().to_owned();
    let method = request.method().to_string();
    let endpoint = request
        .extensions()
        .get::<axum::extract::MatchedPath>()
        .map(|matched| matched.as_str().to_owned())
        .unwrap_or_else(|| path.clone());
    let response = next.run(request).await;
    if !matches!(path.as_str(), "/health" | "/healthz" | "/readyz") {
        let current = metrics();
        current.requests_total.fetch_add(1, Ordering::Relaxed);
        if let Ok(mut counts) = current.requests_by_endpoint.lock() {
            *counts.entry(format!("{method} {endpoint}")).or_default() += 1;
        }
    }
    response
}
fn proc_bytes(file: &str, key: &str) -> Option<u64> {
    std::fs::read_to_string(file)
        .ok()?
        .lines()
        .find_map(|line| {
            let (name, value) = line.split_once(':')?;
            (name.trim() == key)
                .then(|| value.split_whitespace().next()?.parse::<u64>().ok())
                .flatten()
        })
        .map(|value| value * 1024)
}
fn storage() -> (Option<u64>, Option<u64>) {
    let Ok(output) = Command::new("df").args(["-kP", "/"]).output() else {
        return (None, None);
    };
    let Some(line) = String::from_utf8_lossy(&output.stdout)
        .lines()
        .nth(1)
        .map(str::to_owned)
    else {
        return (None, None);
    };
    let fields: Vec<_> = line.split_whitespace().collect();
    if fields.len() < 3 {
        return (None, None);
    }
    (
        fields[2].parse::<u64>().ok().map(|value| value * 1024),
        fields[1].parse::<u64>().ok().map(|value| value * 1024),
    )
}
#[derive(Clone)]
pub struct App {
    db: PgPool,
    accounts: AccountsClient,
    discovery: Arc<tokio::sync::OnceCell<OidcDiscovery>>,
    http: reqwest::Client,
    config: Arc<Config>,
    stopping: watch::Receiver<bool>,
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
    let app = App {
        accounts: AccountsClient::builder()
            .base_url(endpoints::ACCOUNTS_BACKEND.read()?)
            .timeout(Duration::from_secs(10))
            .build()?,
        discovery: Arc::default(),
        http: reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()?,
        db: database()?,
        config: Arc::new(cfg),
        stopping,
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
        .route("/healthz", get(|| async { Json(json!({"ok":true})) }))
        .route("/readyz", get(ready))
        .route("/health", get(metrics_health))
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
        .layer(from_fn(count_requests))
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
/// Whether this copy should get requests. Accounts and Ting do not count: when one of them is slow,
/// taking every copy away would only make it worse.
async fn ready(axum::extract::State(app): axum::extract::State<App>) -> Result<Json<Value>> {
    if app.stopping() {
        return Err(Error::new(503, "stopping", "This copy is stopping."));
    }
    health(axum::extract::State(app)).await
}
async fn health(axum::extract::State(app): axum::extract::State<App>) -> Result<Json<Value>> {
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
async fn metrics_health(
    axum::extract::State(app): axum::extract::State<App>,
) -> Result<Json<Value>> {
    // Keep the liveness/readiness check in one place while exposing process metrics only here.
    let _ = health(axum::extract::State(app)).await?;
    let current = metrics();
    let (storage_used, storage_total) = storage();
    let requests_by_endpoint = current
        .requests_by_endpoint
        .lock()
        .map(|counts| counts.clone())
        .unwrap_or_default();
    Ok(Json(json!({
        "status":"ok",
        "service":"silicon-contacts",
        "uptime_seconds":current.started.elapsed().as_secs(),
        "memory":{"used_bytes":proc_bytes("/proc/self/status", "VmRSS"),"total_bytes":proc_bytes("/proc/meminfo", "MemTotal")},
        "storage":{"used_bytes":storage_used,"total_bytes":storage_total},
        "requests_total":current.requests_total.load(Ordering::Relaxed),
        "requests_by_endpoint":requests_by_endpoint,
        "process":{"pid":std::process::id()},
    })))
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

#[cfg(test)]
mod health_tests {
    use super::*;

    #[test]
    fn resource_helpers_return_optional_values() {
        let (used, total) = storage();
        assert!(used.is_none() || total.is_some());
        assert!(metrics().started.elapsed() < Duration::from_secs(1));
    }
}
