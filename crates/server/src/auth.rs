use super::*;
use axum::{
    extract::{Query, Request, State},
    http::HeaderValue,
    middleware::Next,
    response::Redirect,
    routing::post,
};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use silicon_accounts_client::{ProofVerification, types::ProofKind};
use std::collections::HashMap;
/// How long a browser has to finish a sign-in it started.
pub const SIGN_IN_SECONDS: i64 = 600;
pub fn routes() -> Router<App> {
    Router::new()
        .route("/auth/start", get(start))
        .route("/auth/callback", get(callback))
        .route("/v1/auth/slt", post(slt))
        .route("/v1/auth/logout", post(logout))
}
fn foreign_origin(app: &App, headers: &HeaderMap) -> bool {
    headers
        .get("origin")
        .is_some_and(|origin| origin != app.config.public_url.as_str())
}
fn invalid_origin() -> Error {
    Error::new(
        403,
        "invalid_origin",
        "Use a Contacts app access token without cookies from this origin.",
    )
}
pub async fn check_origin(
    State((app, interface_routes)): State<(App, bool)>,
    req: Request,
    next: Next,
) -> Result<Response> {
    let headers = req.headers();
    let write = !matches!(req.method().as_str(), "GET" | "HEAD" | "OPTIONS");
    if foreign_origin(&app, headers) && (write || interface_routes) {
        if !interface_routes {
            return Err(Error::new(
                403,
                "invalid_origin",
                "This origin cannot change Contacts.",
            ));
        }
        if bearer(headers).is_none() || headers.contains_key("cookie") {
            return Err(invalid_origin());
        }
    } else if write && !headers.contains_key("origin") && cookie(headers, "sc_session").is_some() {
        return Err(Error::new(
            403,
            "origin_required",
            "Browser changes require the same origin.",
        ));
    }
    Ok(next.run(req).await)
}
pub async fn security_headers(req: Request, next: Next) -> Response {
    let asset = req.uri().path().starts_with("/assets/");
    let mut response = next.run(req).await;
    // Built files carry a hash of their content in their name, so a browser never asks for one twice.
    let cache = if asset && response.status().as_u16() < 400 {
        "public, max-age=31536000, immutable"
    } else {
        "no-store"
    };
    response
        .headers_mut()
        .entry("cache-control")
        .or_insert(HeaderValue::from_static(cache));
    for (name, value) in [
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("x-frame-options", "DENY"),
        // Code and data load only from this origin; account pictures may be remote.
        // Inline styles stay allowed because the dialog components inject them.
        (
            "content-security-policy",
            "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; \
             object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        ),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}
fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get("cookie")?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|part| {
            let (k, v) = part.trim().split_once('=')?;
            (k == name).then(|| v.to_owned())
        })
}
/// Whether to serve the app or the landing page. Not a check: the API verifies the session itself.
pub fn has_session(headers: &HeaderMap) -> bool {
    cookie(headers, "sc_session").is_some_and(|token| !token.is_empty())
}
fn bearer(headers: &HeaderMap) -> Option<&str> {
    let (scheme, token) = headers
        .get("authorization")?
        .to_str()
        .ok()?
        .split_once(' ')?;
    (scheme.eq_ignore_ascii_case("Bearer") && !token.is_empty()).then_some(token)
}
fn session_token(headers: &HeaderMap) -> Option<String> {
    if headers.contains_key("authorization") {
        bearer(headers).map(str::to_owned)
    } else {
        cookie(headers, "sc_session")
    }
}
fn set_cookie(app: &App, name: &str, value: &str, age: i64) -> String {
    format!(
        "{name}={value}; Path=/; HttpOnly; SameSite=Lax; Max-Age={age}{}",
        if app.config.public_url.starts_with("https://") {
            "; Secure"
        } else {
            ""
        }
    )
}
#[derive(Clone)]
pub struct Actor {
    pub uuid: String,
    pub profile: Value,
}
// This cache is shared by address books. Never put consented private profile fields in it.
pub fn public_profile(profile: &Value) -> Value {
    let mut result = serde_json::Map::new();
    for key in ["uuid", "id", "kind", "display_name", "pfp_url", "status"] {
        if let Some(value) = profile.get(key) {
            result.insert(key.into(), value.clone());
        }
    }
    Value::Object(result)
}
/// Every request passes through here, so an unchanged identity is written at most every 30 seconds.
pub async fn identity(app: &App, profile: &Value) -> Result<()> {
    let uuid = string(profile, "uuid")?;
    let id = string(profile, "id")?;
    let tz = profile["timezone"].as_str().unwrap_or("UTC");
    sqlx::query(
        "WITH saved AS (INSERT INTO identities(uuid,public_id,profile,timezone,updated_at) \
         VALUES($1,$2,$3,$4,$5) \
         ON CONFLICT(uuid) DO UPDATE SET public_id=$2,profile=$3,updated_at=$5,\
         timezone=CASE WHEN $6 THEN $4 ELSE identities.timezone END \
         WHERE identities.updated_at<$5-30 OR identities.public_id<>$2 OR identities.profile<>$3 \
         OR ($6 AND identities.timezone<>$4)) \
         INSERT INTO settings(owner) VALUES($1) ON CONFLICT DO NOTHING",
    )
    .bind(uuid)
    .bind(id)
    .bind(public_profile(profile))
    .bind(tz)
    .bind(now())
    .bind(profile.get("timezone").is_some())
    .execute(&app.db)
    .await?;
    Ok(())
}
/// Bind live access and userinfo to the same permanent owner before writing any profile data.
pub async fn sync_identity(app: &App, access_token: &str) -> Result<Value> {
    // Asked together to save a round trip, but nothing is read from userinfo until the token checks out.
    let accounts = app.app();
    let (live, info) = tokio::join!(
        accounts.introspect(access_token),
        accounts.userinfo(access_token)
    );
    let live = live?;
    if !live.active
        || live.token_type.as_deref() != Some("access_token")
        || live.client_id.as_deref() != Some(&app.config.app_id)
        || live.sub.as_deref().is_none_or(str::is_empty)
    {
        return Err(invalid_access());
    }
    let info = info?;
    if live.sub.as_deref() != Some(info.account.uuid.as_str()) {
        return Err(invalid_access());
    }
    let timezone = info
        .account
        .timezone
        .clone()
        .unwrap_or_else(|| "UTC".into());
    let mut profile = serde_json::to_value(info.account).map_err(|_| internal())?;
    profile["timezone"] = json!(timezone);
    identity(app, &profile).await?;
    Ok(profile)
}
fn invalid_access() -> Error {
    Error::new(
        401,
        "session_expired",
        "An active Accounts access token issued for Contacts is required.",
    )
}
pub async fn resolve(app: &App, id: &str) -> Result<Value> {
    let id = id.trim();
    let mut p = if id.starts_with("c:") || id.starts_with("si:") {
        app.app().lookup_by_id(id).await?
    } else {
        let legacy = (3..=12).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric());
        if uuid::Uuid::parse_str(id).is_err() && !legacy {
            return Err(Error::new(422, "invalid_id", "Enter a c:id or si:id."));
        }
        app.app().lookup(id).await?
    };
    if p.status == "deleted" || p.id.is_empty() {
        return Err(Error::new(
            404,
            "account_not_found",
            "That account is no longer available.",
        ));
    }
    // Accounts can explicitly authorize Contacts to read basic directory names/photos.
    // Preserve those fields even when the target has never signed into Contacts. Older
    // Accounts deployments return a thin identity, so retain the consented-member fallback.
    if p.display_name.is_empty() && p.pfp_url.is_empty() {
        match app.app().user(&p.uuid).await {
            Ok(member)
                if member.uuid == p.uuid
                    && member.status == "active"
                    && member.granted_scopes.iter().any(|scope| scope == "profile") =>
            {
                p.display_name = member.display_name;
                p.pfp_url = member.pfp_url.unwrap_or_default();
            }
            Ok(_) => {}
            Err(error) if error.status() == Some(404) => {}
            Err(error) => return Err(error.into()),
        }
    }
    let v = serde_json::to_value(p).map_err(|_| internal())?;
    identity(app, &v).await?;
    Ok(v)
}
pub async fn tokens(app: &App, session_hash: &str) -> Result<Value> {
    let mut tx = app.db.begin().await?;
    let row =
        sqlx::query("SELECT tokens,expires_at,revoked FROM sessions WHERE hash=$1 FOR UPDATE")
            .bind(session_hash)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| Error::new(401, "sign_in_required", "Sign in to Silicon Contacts."))?;
    if row.get::<bool, _>("revoked") {
        return Err(Error::new(
            401,
            "session_expired",
            "Sign in again to continue.",
        ));
    }
    let mut v = app.unseal(row.get("tokens"))?;
    let mut expires = row.get::<i64, _>("expires_at");
    for _ in 0..3 {
        if expires > now() + 60 {
            break;
        }
        let refresh = string(&v, "refresh_token")?;
        let response = app
            .app()
            .refresh_with_key(refresh, &format!("contacts-refresh:{}", hash(refresh)))
            .await?;
        v = serde_json::to_value(response).map_err(|_| internal())?;
        expires = expiry(&v);
        sqlx::query("UPDATE sessions SET tokens=$2,expires_at=$3 WHERE hash=$1")
            .bind(session_hash)
            .bind(app.seal(&v)?)
            .bind(expires)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    if expires <= now() {
        return Err(Error::new(
            503,
            "refresh_pending",
            "Your session is recovering. Please retry.",
        ));
    }
    Ok(v)
}
fn expiry(v: &Value) -> i64 {
    v["access_token_expires_at"]
        .as_str()
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .map(|x| x.timestamp())
        .unwrap_or(now() + v["expires_in"].as_i64().unwrap_or(0))
}
pub async fn actor(app: &App, h: &HeaderMap, scope: &str) -> Result<Actor> {
    if h.get("authorization")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("Developer "))
    {
        if !matches!(scope, "contacts.read" | "contacts.write") {
            return Err(Error::new(
                403,
                "insufficient_scope",
                "The developer connection only permits contact lookup and editing.",
            ));
        }
        return crate::developer::actor(app, h, true).await;
    }
    if let Some(proof) = h
        .get("authorization")
        .and_then(|h| h.to_str().ok())
        .and_then(|s| s.strip_prefix("Proof "))
    {
        match app.app().verify_proof(proof).await? {
            ProofVerification::Valid(p)
                if p.kind == ProofKind::UserVerification
                    && p.receiving_app.app_id == app.config.app_id
                    && p.scopes.iter().any(|s| s == scope) =>
            {
                let user = p.user.ok_or_else(|| {
                    Error::new(
                        403,
                        "invalid_proof",
                        "A user verification proof is required.",
                    )
                })?;
                let profile = resolve(app, &user.uuid).await?;
                return Ok(Actor {
                    uuid: user.uuid,
                    profile,
                });
            }
            _ => {
                return Err(Error::new(
                    403,
                    "insufficient_scope",
                    format!("A valid OBO proof with {scope} is required."),
                ));
            }
        }
    }
    let token = session_token(h)
        .ok_or_else(|| Error::new(401, "sign_in_required", "Sign in to Silicon Contacts."))?;
    let session_hash = hash(&token);
    if bearer(h).is_some() {
        let local: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sessions WHERE hash=$1)")
            .bind(&session_hash)
            .fetch_one(&app.db)
            .await?;
        if !local {
            return access_actor(app, &token).await;
        }
        if foreign_origin(app, h) {
            return Err(invalid_origin());
        }
    }
    let value = tokens(app, &session_hash).await?;
    access_actor(app, string(&value, "access_token")?).await
}
async fn access_actor(app: &App, access: &str) -> Result<Actor> {
    let profile = sync_identity(app, access).await?;
    Ok(Actor {
        uuid: string(&profile, "uuid")?.into(),
        profile,
    })
}
async fn store_session(app: &App, token: &str, v: &Value) -> Result<()> {
    let profile = sync_identity(app, string(v, "access_token")?).await?;
    sqlx::query(
        "INSERT INTO sessions(hash,owner,tokens,created_at,expires_at) VALUES($1,$2,$3,$4,$5) \
         ON CONFLICT(hash) DO NOTHING",
    )
    .bind(hash(token))
    .bind(string(&profile, "uuid")?)
    .bind(app.seal(v)?)
    .bind(now())
    .bind(expiry(v))
    .execute(&app.db)
    .await?;
    let revoked: bool = sqlx::query_scalar("SELECT revoked FROM sessions WHERE hash=$1")
        .bind(hash(token))
        .fetch_one(&app.db)
        .await?;
    if revoked {
        return Err(Error::new(
            401,
            "session_expired",
            "This sign-in has ended. Obtain a new short-lived token.",
        ));
    }
    Ok(())
}
async fn start(
    State(app): State<App>,
    Query(q): Query<HashMap<String, String>>,
) -> Result<Response> {
    let state = random();
    let verifier = random();
    let token = random();
    sqlx::query(
        "INSERT INTO oauth_flows(state_hash,verifier,session_token,created_at) VALUES($1,$2,$3,$4)",
    )
    .bind(hash(&state))
    .bind(app.seal(&json!({"verifier":verifier}))?)
    .bind(app.seal(&json!({"token":token}))?)
    .bind(now())
    .execute(&app.db)
    .await?;
    let mut url = url::Url::parse(&format!(
        "{}/authorize",
        app.config.accounts_url.trim_end_matches('/')
    ))
    .map_err(|_| internal())?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", app.config.app_id.as_str()),
        (
            "redirect_uri",
            &format!("{}/auth/callback", app.config.public_url),
        ),
        ("response_type", "code"),
        ("scope", "profile timezone"),
        ("state", state.as_str()),
        (
            "code_challenge",
            &URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())),
        ),
        ("code_challenge_method", "S256"),
    ]);
    if q.get("intent").is_some_and(|intent| intent == "signup") {
        url.query_pairs_mut().append_pair("intent", "signup");
    }
    let mut r = Redirect::to(url.as_str()).into_response();
    r.headers_mut().insert(
        "set-cookie",
        set_cookie(&app, "sc_login", &state, SIGN_IN_SECONDS)
            .parse()
            .map_err(|_| internal())?,
    );
    Ok(r)
}
async fn callback(
    State(app): State<App>,
    h: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> Result<Response> {
    let state = q
        .get("state")
        .ok_or_else(|| Error::new(400, "invalid_state", "Restart sign-in."))?;
    if cookie(&h, "sc_login").as_deref() != Some(state) {
        return Err(Error::new(
            400,
            "invalid_state",
            "This sign-in belongs to another browser. Restart sign-in.",
        ));
    }
    let mut tx = app.db.begin().await?;
    let row =
        sqlx::query("SELECT * FROM oauth_flows WHERE state_hash=$1 AND created_at>$2 FOR UPDATE")
            .bind(hash(state))
            .bind(now() - SIGN_IN_SECONDS)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| {
                Error::new(400, "expired_state", "This sign-in expired. Start again.")
            })?;
    let saved = app.unseal(row.get("session_token"))?;
    let token = string(&saved, "token")?;
    if !row.get::<bool, _>("finished") {
        let code = q.get("code").ok_or_else(|| {
            Error::new(
                400,
                "sign_in_cancelled",
                "Sign-in was cancelled. Please try again.",
            )
        })?;
        let verifier = app.unseal(row.get("verifier"))?;
        let response = app
            .app()
            .exchange_code_with_key(
                code,
                &format!("{}/auth/callback", app.config.public_url),
                Some(string(&verifier, "verifier")?),
                &format!("contacts-code:{}", hash(code)),
            )
            .await?;
        store_session(
            &app,
            token,
            &serde_json::to_value(response).map_err(|_| internal())?,
        )
        .await?;
        sqlx::query("UPDATE oauth_flows SET finished=true WHERE state_hash=$1")
            .bind(hash(state))
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    let mut r = Redirect::to("/").into_response();
    r.headers_mut().append(
        "set-cookie",
        set_cookie(&app, "sc_session", token, 77_760_000)
            .parse()
            .map_err(|_| internal())?,
    );
    Ok(r)
}
async fn slt(State(app): State<App>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let slt = string(&body, "slt")?;
    let response = app
        .app()
        .exchange_slt_with_key(slt, &format!("contacts-slt:{}", hash(slt)))
        .await?;
    let value = serde_json::to_value(response).map_err(|_| internal())?;
    // A lost CLI response recovers the same opaque session, never a second refresh-token owner.
    let token = hash(&format!("{}:{slt}", STANDARD.encode(&app.config.key)));
    store_session(&app, &token, &value).await?;
    Ok(Json(
        json!({"session_token":token,"account":value["account"]}),
    ))
}
pub async fn me(State(app): State<App>, h: HeaderMap) -> Result<Response> {
    match actor(&app, &h, "contacts.read").await {
        Ok(a) => Ok(Json(json!({"account":a.profile,"app_id":app.config.app_id})).into_response()),
        // A browser whose session has ended gets the landing page again once its cookie is gone.
        Err(e) if e.status == 401 && !h.contains_key("authorization") && has_session(&h) => {
            let mut r = e.into_response();
            r.headers_mut().insert(
                "set-cookie",
                set_cookie(&app, "sc_session", "", 0)
                    .parse()
                    .map_err(|_| internal())?,
            );
            Ok(r)
        }
        Err(e) => Err(e),
    }
}
pub async fn subscribe(State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    let access = bearer(&h).ok_or_else(invalid_access)?;
    let owner = access_actor(&app, access).await?;
    worker::register_subscription(&app, &owner.uuid, access, true).await?;
    Ok(Json(json!({"subscribed":true})))
}
async fn logout(State(app): State<App>, h: HeaderMap) -> Result<Response> {
    let token = session_token(&h)
        .ok_or_else(|| Error::new(401, "sign_in_required", "No session to sign out."))?;
    let session = hash(&token);
    let upstream = async {
        let v = tokens(&app, &session).await?;
        app.app().revoke(string(&v, "access_token")?).await?;
        Ok::<_, Error>(())
    }
    .await;
    // The local session ends even when Accounts cannot be reached or has already ended it.
    let ended = sqlx::query("UPDATE sessions SET revoked=true WHERE hash=$1 AND NOT revoked")
        .bind(&session)
        .execute(&app.db)
        .await?
        .rows_affected()
        > 0;
    if let Err(e) = upstream {
        if !ended {
            return Err(e);
        }
        tracing::warn!(code=%e.code,"Accounts revocation failed; the local session has ended");
    }
    let mut r = Json(json!({"signed_out":true})).into_response();
    r.headers_mut().insert(
        "set-cookie",
        set_cookie(&app, "sc_session", "", 0)
            .parse()
            .map_err(|_| internal())?,
    );
    Ok(r)
}
