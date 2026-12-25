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
use silicon_accounts_client::{AccountsClient, AppClient};
use sqlx::{PgPool, Row};
use std::sync::Arc;
use tower_http::{
    cors::{Any, CorsLayer},
    services::{ServeDir, ServeFile},
};
pub type Result<T> = std::result::Result<T, Error>;
#[derive(Clone)]
pub struct App {
    db: PgPool,
    accounts: AccountsClient,
    http: reqwest::Client,
    config: Arc<Config>,
}
pub struct Config {
    app_id: String,
    app_secret: String,
    public_url: String,
    accounts_url: String,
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
    fn app(&self) -> AppClient<'_> {
        self.accounts
            .as_app(&self.config.app_id, &self.config.app_secret)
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
#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let env = |k: &str, d: &str| std::env::var(k).unwrap_or_else(|_| d.into());
    let key = STANDARD.decode(std::env::var("CONTACTS_ENCRYPTION_KEY")?)?;
    anyhow::ensure!(
        key.len() == 32,
        "CONTACTS_ENCRYPTION_KEY must encode 32 bytes"
    );
    let cfg = Config {
        app_id: env("CONTACTS_APP_ID", "silicon-contacts"),
        app_secret: std::env::var("CONTACTS_APP_SECRET")?,
        public_url: env("CONTACTS_PUBLIC_URL", "http://localhost:8799")
            .trim_end_matches('/')
            .into(),
        accounts_url: env("ACCOUNTS_URL", "https://accounts.teamofsilicons.com"),
        ting_url: env("TING_URL", "https://ting.teamofsilicons.com"),
        ting_app: env("TING_APP_ID", "ting"),
        key,
    };
    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(12)
        .connect(&std::env::var("DATABASE_URL")?)
        .await?;
    sqlx::migrate!("../../migrations").run(&db).await?;
    let app = App {
        accounts: AccountsClient::new(&cfg.accounts_url)?,
        http: reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(15))
            .build()?,
        db,
        config: Arc::new(cfg),
    };
    tokio::spawn(worker::run(app.clone()));
    let web = env("CONTACTS_WEB_DIR", "web/dist");
    let documentation = Router::new()
        .route_service("/docs/api.md", ServeFile::new(format!("{web}/docs/api.md")))
        .route_service(
            "/docs/openapi.yaml",
            ServeFile::new(format!("{web}/docs/openapi.yaml")),
        )
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
                .allow_methods([Method::GET, Method::HEAD]),
        );
    let resources = api::routes()
        .route("/v1/me", get(auth::me))
        .route(
            "/v1/notifications/subscription",
            axum::routing::post(auth::subscribe),
        )
        .route_layer(from_fn_with_state((app.clone(), true), auth::check_origin))
        .layer(
            CorsLayer::new()
                .allow_origin(Any)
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
        .route("/health", get(health))
        .merge(auth::routes())
        .merge(developer::routes())
        .route(
            "/v1/integrations/dm/contact-check",
            axum::routing::post(briefcase::dm_check),
        )
        .route(
            "/v1/integrations/briefcase/share-check",
            axum::routing::post(briefcase::share_check),
        )
        .route(
            "/v1/{*path}",
            axum::routing::any(|| async {
                Error::new(404, "not_found", "This API endpoint does not exist.")
            }),
        )
        .route(
            "/auth/{*path}",
            axum::routing::any(|| async {
                Error::new(
                    404,
                    "not_found",
                    "This authentication endpoint does not exist.",
                )
            }),
        )
        .route_layer(from_fn_with_state((app.clone(), false), auth::check_origin))
        .merge(resources)
        .merge(documentation)
        .layer(axum::extract::DefaultBodyLimit::max(6 * 1024 * 1024))
        // A built file from an earlier release is missing. It must not be answered with a page.
        .nest_service("/assets", ServeDir::new(format!("{web}/assets")))
        .fallback_service(
            // Client-side routes such as /inbox are pages, not missing files.
            ServeDir::new(&web)
                .append_index_html_on_directories(false)
                .fallback(get(page).with_state(web)),
        )
        .layer(from_fn(auth::security_headers))
        .with_state(app);
    let listener = tokio::net::TcpListener::bind(env("CONTACTS_BIND", "127.0.0.1:8798")).await?;
    tracing::info!(address=%listener.local_addr()?,"Contacts listening");
    axum::serve(listener, router)
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}
/// The app for a browser with a session, else the landing page.
async fn page(
    axum::extract::State(web): axum::extract::State<String>,
    req: axum::extract::Request,
) -> Result<Response> {
    let file = if auth::has_session(req.headers()) {
        "index.html"
    } else {
        "landing.html"
    };
    let response = ServeFile::new(format!("{web}/{file}")).try_call(req).await;
    Ok(response.map_err(|_| internal())?.into_response())
}
async fn health(axum::extract::State(app): axum::extract::State<App>) -> Result<Json<Value>> {
    let ready = tokio::time::timeout(
        std::time::Duration::from_secs(3),
        sqlx::query("SELECT 1").execute(&app.db),
    )
    .await;
    if !matches!(ready, Ok(Ok(_))) {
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
async fn shutdown() {
    #[cfg(unix)]
    {
        let mut terminate =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
                .expect("Install termination handler");
        tokio::select! { _ = tokio::signal::ctrl_c() => {}, _ = terminate.recv() => {} }
    }
    #[cfg(not(unix))]
    {
        let _ = tokio::signal::ctrl_c().await;
    }
}
