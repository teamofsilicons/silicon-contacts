use super::*;
use axum::{
    extract::{Query, Request, State},
    http::HeaderValue,
    middleware::Next,
    response::Redirect,
    routing::post,
};
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use silicon_accounts_client::{
    ProofVerification,
    types::{AccountSummary, ProofKind, TokenResponse},
};
use std::collections::HashMap;
use subtle::ConstantTimeEq;
/// How long a browser has to finish a sign-in it started.
pub const SIGN_IN_SECONDS: i64 = 600;
/// How many unfinished sign-ins, one for each tab, a browser keeps.
const MAX_LOGIN_COOKIES: usize = 3;
/// Only the Contacts website's exact address may send the session cookie, which `check_origin` also
/// enforces.
pub fn website_only(pages: &HeaderValue) -> AllowCredentials {
    let pages = pages.clone();
    AllowCredentials::predicate(move |origin, _| origin == pages)
}
/// Sign-in happens on this address, so the browser keeps the session cookie for it alone.
pub fn routes(pages: HeaderValue) -> Router<App> {
    let website = CorsLayer::new()
        .allow_credentials(website_only(&pages))
        .allow_origin(AllowOrigin::list([pages]))
        .allow_methods([Method::POST])
        .allow_headers([header::CONTENT_TYPE]);
    Router::new()
        .route("/auth/start", get(start))
        .route("/auth/callback", get(callback))
        .route("/v1/auth/slt", post(slt))
        .route("/v1/auth/logout", post(logout).layer(website))
}
/// Whether browser code from anywhere but the Contacts website sent this.
fn foreign_origin(app: &App, headers: &HeaderMap) -> bool {
    headers
        .get("origin")
        .is_some_and(|origin| origin != app.config.pages_url.as_str())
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
            "Browser changes must come from the Contacts website.",
        ));
    }
    Ok(next.run(req).await)
}
pub async fn security_headers(req: Request, next: Next) -> Response {
    let mut response = next.run(req).await;
    response
        .headers_mut()
        .entry("cache-control")
        .or_insert(HeaderValue::from_static("no-store"));
    for (name, value) in [
        ("x-content-type-options", "nosniff"),
        ("referrer-policy", "no-referrer"),
        ("x-frame-options", "DENY"),
        // Nothing here is a page. The website sets its own policy in web/server/site.ts.
        (
            "content-security-policy",
            "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        ),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}
fn cookies(headers: &HeaderMap) -> impl Iterator<Item = (&str, &str)> {
    headers
        .get_all("cookie")
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|header| header.split(';'))
        .filter_map(|part| {
            let (k, v) = part.trim().split_once('=')?;
            Some((k.trim(), v.trim()))
        })
}
fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    cookies(headers).find_map(|(k, v)| (k == name).then(|| v.to_owned()))
}
/// Only this address can set or read a cookie with `__Host-`, not its sibling addresses.
fn login_cookie_prefix(app: &App) -> &'static str {
    if app.config.backend_url.starts_with("https://") {
        "__Host-sc_login_"
    } else {
        "sc_login_"
    }
}
/// Every sign-in has its own cookie, so that two tabs don't disturb each other.
fn login_cookie_name(app: &App, state_hash: &str) -> String {
    format!("{}{}", login_cookie_prefix(app), &state_hash[..16])
}
fn other_browser() -> Error {
    Error::new(
        400,
        "invalid_state",
        "This sign-in belongs to another browser. Restart sign-in.",
    )
}
fn expired_state() -> Error {
    Error::new(400, "expired_state", "This sign-in expired. Start again.")
}
fn add_cookie(r: &mut Response, cookie: String) -> Result<()> {
    r.headers_mut()
        .append("set-cookie", cookie.parse().map_err(|_| internal())?);
    Ok(())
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
        if app.config.backend_url.starts_with("https://") {
            "; Secure"
        } else {
            ""
        }
    )
}
#[derive(Clone)]
pub struct Actor {
    pub uuid: String,
    /// Only complete for `/v1/me`. Everything else needs to know who asks, not what they are called.
    pub profile: Value,
}
/// How long a person's own name and time zone stand before Accounts is asked again.
const OWN_PROFILE_SECONDS: i64 = 60;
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
/// Saves what Accounts says about one person. If nothing changed, it is written at most every 30 seconds.
/// With a time zone, it is their own profile.
pub async fn identity(app: &App, profile: &Value) -> Result<()> {
    let uuid = string(profile, "uuid")?;
    let id = string(profile, "id")?;
    let tz = profile["timezone"].as_str().unwrap_or("UTC");
    sqlx::query(
        "WITH saved AS (INSERT INTO identities(uuid,public_id,profile,timezone,updated_at,synced_at) \
         VALUES($1,$2,$3,$4,$5,CASE WHEN $6 THEN $5 ELSE 0 END) \
         ON CONFLICT(uuid) DO UPDATE SET public_id=$2,profile=$3,updated_at=$5,\
         timezone=CASE WHEN $6 THEN $4 ELSE identities.timezone END,\
         synced_at=CASE WHEN $6 THEN $5 ELSE identities.synced_at END \
         WHERE identities.updated_at<$5-30 OR identities.public_id<>$2 OR identities.profile<>$3 \
         OR ($6 AND (identities.timezone<>$4 OR identities.synced_at<$5-30))) \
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
/// Whether Accounts said who this person is within the last minute. `own`: from their own sign-in.
async fn known(app: &App, uuid: &str, own: bool) -> Result<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM identities \
         WHERE uuid=$1 AND CASE WHEN $2 THEN synced_at ELSE updated_at END>$3)",
    )
    .bind(uuid)
    .bind(own)
    .bind(now() - OWN_PROFILE_SECONDS)
    .fetch_one(&app.db)
    .await?)
}
/// Whose access token this is. Accounts is asked once about a token, and tells every copy when its
/// sign-in ends: normally within a second, and at most three minutes later. If it cannot be asked about
/// one that is new here, that is a 503.
async fn access_owner(app: &App, access_token: &str) -> Result<String> {
    let live = app.checker.check(access_token).await?;
    if !live.active
        || live.token_type.as_deref() != Some("access_token")
        || live.client_id.as_deref() != Some(&app.config.app_id)
    {
        return Err(invalid_access());
    }
    live.sub
        .filter(|sub| !sub.is_empty())
        .ok_or_else(invalid_access)
}
/// While Accounts cannot answer, a saved name and time zone stand for another minute. False if there are
/// none yet.
async fn keep_profile(app: &App, uuid: &str) -> Result<bool> {
    let kept = sqlx::query("UPDATE identities SET synced_at=$2 WHERE uuid=$1 AND synced_at>0")
        .bind(uuid)
        .bind(now())
        .execute(&app.db)
        .await?;
    Ok(kept.rows_affected() > 0)
}
/// Bind live access and userinfo to the same permanent owner before writing any profile data.
async fn own_profile(app: &App, access_token: &str, owner: &str) -> Result<Value> {
    let info = app.app().userinfo(access_token).await?;
    if info.account.uuid != owner {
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
fn public_id(id: &str) -> bool {
    id.starts_with("c:") || id.starts_with("si:")
}
fn check_id(id: &str) -> Result<()> {
    let legacy = (3..=12).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric());
    if public_id(id) || legacy || uuid::Uuid::parse_str(id).is_ok() {
        Ok(())
    } else {
        Err(Error::new(422, "invalid_id", "Enter a c:id or si:id."))
    }
}
pub async fn resolve(app: &App, id: &str) -> Result<Value> {
    let person = found(app, id.trim()).await?;
    identity(app, &person).await?;
    Ok(person)
}
async fn found(app: &App, id: &str) -> Result<Value> {
    check_id(id)?;
    let account = if public_id(id) {
        app.app().lookup_by_id(id).await?
    } else {
        app.app().lookup(id).await?
    };
    person(app, account).await
}
/// Asks Accounts about many people, 16 at a time, and saves all in one go. Each answer is what
/// [`resolve`] says about that ID, in the same order.
///
/// The next Accounts package has `lookup_many`, one request for every 100 people. Then it goes in here.
pub async fn resolve_many(app: &App, ids: &[&str]) -> Result<Vec<Result<Value>>> {
    let slots = Arc::new(tokio::sync::Semaphore::new(16));
    let mut people = Vec::with_capacity(ids.len());
    for id in ids {
        let (app, slots, id) = (app.clone(), slots.clone(), id.trim().to_owned());
        people.push(tokio::spawn(async move {
            let _slot = slots.acquire_owned().await.map_err(|_| internal())?;
            found(&app, &id).await
        }));
    }
    let mut answers = Vec::with_capacity(ids.len());
    for person in people {
        answers.push(person.await.unwrap_or_else(|_| Err(internal())));
    }
    let found: Vec<Value> = answers
        .iter()
        .flatten()
        .map(|p| json!({"uuid":p["uuid"],"id":p["id"],"profile":public_profile(p)}))
        .collect();
    if found.is_empty() {
        return Ok(answers);
    }
    // In a fixed order, or two of these at the same moment could wait for each other.
    sqlx::query(
        "WITH found AS (SELECT DISTINCT ON (uuid) * \
         FROM jsonb_to_recordset($1) p(uuid text,id text,profile jsonb) ORDER BY uuid),\
         saved AS (INSERT INTO identities(uuid,public_id,profile,updated_at) \
         SELECT uuid,id,profile,$2 FROM found ORDER BY uuid \
         ON CONFLICT(uuid) DO UPDATE SET public_id=excluded.public_id,profile=excluded.profile,updated_at=$2) \
         INSERT INTO settings(owner) SELECT uuid FROM found ORDER BY uuid ON CONFLICT DO NOTHING",
    )
    .bind(Value::Array(found))
    .bind(now())
    .execute(&app.db)
    .await?;
    Ok(answers)
}
/// What Contacts may show of an account that Accounts found.
async fn person(app: &App, mut p: AccountSummary) -> Result<Value> {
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
    serde_json::to_value(p).map_err(|_| internal())
}
// No database connection may be held while Accounts answers: a few people signing in while it is slow
// would take all of them. So two copies can ask for the same thing at the same moment. They send the
// same key, and Accounts tells the second one that the first is still being answered.
fn in_progress(e: &silicon_accounts_client::Error) -> bool {
    e.is_code("exchange_in_progress") || e.is_code("refresh_in_progress")
}
const AGAIN: Duration = Duration::from_millis(250);
/// The tokens for a code or a short-lived token. With the same key, everyone gets the same ones.
async fn exchange<F>(mut ask: impl FnMut() -> F) -> Result<Value>
where
    F: Future<Output = silicon_accounts_client::Result<TokenResponse>>,
{
    for _ in 0..40 {
        match ask().await {
            Err(e) if in_progress(&e) => tokio::time::sleep(AGAIN).await,
            answer => return serde_json::to_value(answer?).map_err(|_| internal()),
        }
    }
    Err(refresh_pending())
}
fn refresh_pending() -> Error {
    Error::new(
        503,
        "refresh_pending",
        "Your session is recovering. Please retry.",
    )
}
pub async fn tokens(app: &App, session_hash: &str) -> Result<Value> {
    let issuer = &app.discovery().await?.issuer;
    let accounts = app.app();
    let mut refreshes = 0;
    for _ in 0..40 {
        let row =
            sqlx::query("SELECT tokens,expires_at,revoked,issuer FROM sessions WHERE hash=$1")
                .bind(session_hash)
                .fetch_optional(&app.db)
                .await?
                .ok_or_else(|| {
                    Error::new(401, "sign_in_required", "Sign in to Silicon Contacts.")
                })?;
        // Another Accounts must never see the tokens of the one that issued them.
        if row.get::<bool, _>("revoked") || row.get::<String, _>("issuer") != *issuer {
            return Err(Error::new(
                401,
                "session_expired",
                "Sign in again to continue.",
            ));
        }
        let saved: String = row.get("tokens");
        let expires: i64 = row.get("expires_at");
        let v = app.unseal(&saved)?;
        if expires > now() + 60 || (refreshes == 3 && expires > now()) {
            return Ok(v);
        }
        if refreshes == 3 {
            break;
        }
        let refresh = string(&v, "refresh_token")?;
        let key = format!("contacts-refresh:{}", hash(refresh));
        let fresh = match accounts.refresh_with_key(refresh, &key).await {
            // Someone else is refreshing this sign-in, and saves it in a moment.
            Err(e) if in_progress(&e) => {
                tokio::time::sleep(AGAIN).await;
                continue;
            }
            fresh => serde_json::to_value(fresh?).map_err(|_| internal())?,
        };
        refreshes += 1;
        // Only the first to come back saves. The others got the same tokens.
        sqlx::query("UPDATE sessions SET tokens=$2,expires_at=$3 WHERE hash=$1 AND tokens=$4")
            .bind(session_hash)
            .bind(app.seal(&fresh)?)
            .bind(expiry(&fresh))
            .bind(&saved)
            .execute(&app.db)
            .await?;
    }
    Err(refresh_pending())
}
fn expiry(v: &Value) -> i64 {
    v["access_token_expires_at"]
        .as_str()
        .and_then(|s| chrono::DateTime::parse_from_rfc3339(s).ok())
        .map(|x| x.timestamp())
        .unwrap_or(now() + v["expires_in"].as_i64().unwrap_or(0))
}
pub async fn actor(app: &App, h: &HeaderMap, scope: &str) -> Result<Actor> {
    caller(app, h, scope, false).await
}
/// Who sends this request. `whole`: with everything Accounts says about them now.
async fn caller(app: &App, h: &HeaderMap, scope: &str, whole: bool) -> Result<Actor> {
    if crate::developer::connection_used(h) {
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
                let profile = if !whole && known(app, &user.uuid, false).await? {
                    Value::Null
                } else {
                    resolve(app, &user.uuid).await?
                };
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
            return access_actor(app, &token, whole).await;
        }
        if foreign_origin(app, h) {
            return Err(invalid_origin());
        }
    }
    let value = tokens(app, &session_hash).await?;
    access_actor(app, string(&value, "access_token")?, whole).await
}
pub async fn access_actor(app: &App, access: &str, whole: bool) -> Result<Actor> {
    let uuid = access_owner(app, access).await?;
    if !whole && known(app, &uuid, true).await? {
        let profile = Value::Null;
        return Ok(Actor { uuid, profile });
    }
    let profile = match own_profile(app, access, &uuid).await {
        Err(e) if e.status == 503 && !whole && keep_profile(app, &uuid).await? => Value::Null,
        answer => answer?,
    };
    Ok(Actor { uuid, profile })
}
async fn store_session(app: &App, token: &str, v: &Value) -> Result<()> {
    let owner = access_actor(app, string(v, "access_token")?, true).await?;
    sqlx::query(
        "INSERT INTO sessions(hash,owner,tokens,created_at,expires_at,issuer) \
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(hash) DO NOTHING",
    )
    .bind(hash(token))
    .bind(&owner.uuid)
    .bind(app.seal(v)?)
    .bind(now())
    .bind(expiry(v))
    .bind(&app.discovery().await?.issuer)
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
    h: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> Result<Response> {
    let state = random();
    let state_hash = hash(&state);
    let verifier = random();
    let token = random();
    // Unlike the state, this never stands in an address.
    let browser = random();
    sqlx::query(
        "INSERT INTO oauth_flows(state_hash,verifier,session_token,created_at,browser_hash) \
         VALUES($1,$2,$3,$4,$5)",
    )
    .bind(&state_hash)
    .bind(app.seal(&json!({"verifier":verifier}))?)
    .bind(app.seal(&json!({"token":token}))?)
    .bind(now())
    .bind(hash(&browser))
    .execute(&app.db)
    .await?;
    let page = &app.discovery().await?.authorization_endpoint;
    let mut url = url::Url::parse(page).map_err(|_| internal())?;
    url.query_pairs_mut().extend_pairs([
        ("client_id", app.config.app_id.as_str()),
        (
            "redirect_uri",
            &format!("{}/auth/callback", app.config.backend_url),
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
    let name = login_cookie_name(&app, &state_hash);
    add_cookie(&mut r, set_cookie(&app, &name, &browser, SIGN_IN_SECONDS))?;
    // Browsers send the oldest cookie first.
    let waiting: Vec<&str> = cookies(&h)
        .map(|(name, _)| name)
        .filter(|name| name.starts_with(login_cookie_prefix(&app)))
        .collect();
    for oldest in waiting.iter().rev().skip(MAX_LOGIN_COOKIES - 1) {
        add_cookie(&mut r, set_cookie(&app, oldest, "", 0))?;
    }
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
    let state_hash = hash(state);
    let row = sqlx::query("SELECT * FROM oauth_flows WHERE state_hash=$1 AND created_at>$2")
        .bind(&state_hash)
        .bind(now() - SIGN_IN_SECONDS)
        .fetch_optional(&app.db)
        .await?
        .ok_or_else(expired_state)?;
    // The website cannot see this address's cookie, so it is told that there is one. If there is none
    // after all, the website notices and shows its signed-out pages.
    let mut r = Redirect::to(&format!("{}/api/signed-in", app.config.pages_url)).into_response();
    // Reloaded or opened twice: whoever asks goes to the website with the cookies they already have.
    if row.get("finished") {
        return Ok(r);
    }
    let browser_hash = row
        .get::<Option<String>, _>("browser_hash")
        .ok_or_else(expired_state)?;
    let name = login_cookie_name(&app, &state_hash);
    let browser = cookie(&h, &name).ok_or_else(other_browser)?;
    if !bool::from(hash(&browser).as_bytes().ct_eq(browser_hash.as_bytes())) {
        return Err(other_browser());
    }
    let code = q.get("code").ok_or_else(|| {
        Error::new(
            400,
            "sign_in_cancelled",
            "Sign-in was cancelled. Please try again.",
        )
    })?;
    let saved = app.unseal(row.get("session_token"))?;
    let token = string(&saved, "token")?;
    let verifier = app.unseal(row.get("verifier"))?;
    let verifier = string(&verifier, "verifier")?;
    let address = format!("{}/auth/callback", app.config.backend_url);
    let key = format!("contacts-code:{}", hash(code));
    let accounts = app.app();
    let tokens =
        exchange(|| accounts.exchange_code_with_key(code, &address, Some(verifier), &key)).await?;
    // Opened twice at the same moment, this runs twice and saves the same sign-in once.
    store_session(&app, token, &tokens).await?;
    // Only the first to get here hands out the session cookie.
    let first = sqlx::query(
        "UPDATE oauth_flows SET finished=true,verifier='',session_token='' \
         WHERE state_hash=$1 AND NOT finished",
    )
    .bind(&state_hash)
    .execute(&app.db)
    .await?
    .rows_affected()
        == 1;
    if first {
        add_cookie(&mut r, set_cookie(&app, "sc_session", token, 77_760_000))?;
        add_cookie(&mut r, set_cookie(&app, &name, "", 0))?;
    }
    Ok(r)
}
async fn slt(State(app): State<App>, Json(body): Json<Value>) -> Result<Json<Value>> {
    let slt = string(&body, "slt")?;
    let key = format!("contacts-slt:{}", hash(slt));
    let accounts = app.app();
    let value = exchange(|| accounts.exchange_slt_with_key(slt, &key)).await?;
    // A lost CLI response recovers the same opaque session, never a second refresh-token owner.
    let token = hash(&format!("{}:{slt}", STANDARD.encode(&app.config.key)));
    store_session(&app, &token, &value).await?;
    Ok(Json(
        json!({"session_token":token,"account":value["account"]}),
    ))
}
pub async fn me(State(app): State<App>, h: HeaderMap) -> Result<Response> {
    match caller(&app, &h, "contacts.read", true).await {
        Ok(a) => Ok(Json(json!({"account":a.profile,"app_id":app.config.app_id})).into_response()),
        Err(e)
            if e.status == 401
                && !h.contains_key("authorization")
                && cookie(&h, "sc_session").is_some() =>
        {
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
    let owner = access_actor(&app, access, false).await?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};
    use silicon_accounts_client::TokenCheckerOptions;
    use std::sync::Mutex;
    /// What the stand-in for Accounts does.
    #[derive(Default)]
    struct Accounts {
        asked: usize,
        signed_out: bool,
        down: bool,
    }
    pub(super) fn access_token(key: &SigningKey, account: &str) -> String {
        let claims = json!({
            "iss": "https://accounts.example.test", "aud": "silicon-contacts", "sub": account,
            "mid": format!("silicon-contacts:{account}"), "fid": "f1", "exp": now() + 1800,
        });
        let part = |value: Value| URL_SAFE_NO_PAD.encode(value.to_string());
        let signed = format!(
            "{}.{}",
            part(json!({"alg":"EdDSA","kid":"k1"})),
            part(claims)
        );
        let signature = URL_SAFE_NO_PAD.encode(key.sign(signed.as_bytes()).to_bytes());
        format!("{signed}.{signature}")
    }
    /// This Accounts has no feed of sign-outs, so an answer counts for as long as it may be remembered.
    #[tokio::test]
    async fn without_the_feed_an_answer_counts_for_a_limited_time() {
        const REMEMBER: Duration = Duration::from_secs(3);
        let key = SigningKey::from_bytes(&[7; 32]);
        let accounts = Arc::new(Mutex::new(Accounts::default()));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let discovery = json!({
            "issuer": "https://accounts.example.test",
            "authorization_endpoint": format!("{url}/authorize"),
            "token_endpoint": format!("{url}/v1/oauth/token"),
            "jwks_uri": format!("{url}/.well-known/jwks.json"),
        });
        let keys = json!({"keys":[{
            "kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "use": "sig", "kid": "k1",
            "x": URL_SAFE_NO_PAD.encode(key.verifying_key().to_bytes()),
        }]});
        let seen = accounts.clone();
        let introspect = move || async move {
            let mut accounts = seen.lock().unwrap();
            if accounts.down {
                return Err(StatusCode::SERVICE_UNAVAILABLE);
            }
            accounts.asked += 1;
            if accounts.signed_out {
                return Ok(Json(json!({"active":false})));
            }
            Ok(Json(json!({
                "active": true, "token_type": "access_token", "client_id": "silicon-contacts",
                "sub": "someone", "exp": now() + 1800,
            })))
        };
        let router = Router::new()
            .route(
                "/.well-known/openid-configuration",
                get(|| async { Json(discovery) }),
            )
            .route("/.well-known/jwks.json", get(|| async { Json(keys) }))
            .route("/v1/oauth/introspect", post(introspect));
        let server = tokio::spawn(axum::serve(listener, router).into_future());
        let client = AccountsClient::new(&url).unwrap();
        let options = TokenCheckerOptions {
            remember_for: REMEMBER,
            ..Default::default()
        };
        let app = App {
            db: PgPool::connect_lazy("postgres://127.0.0.1:1/unused").unwrap(),
            checker: TokenChecker::with_options(client.clone(), "silicon-contacts", "x", options),
            accounts: client,
            discovery: Arc::default(),
            http: reqwest::Client::new(),
            config: Arc::new(Config {
                app_id: "silicon-contacts".into(),
                app_secret: "x".into(),
                pages_url: "http://localhost".into(),
                backend_url: "http://backend.localhost".into(),
                ting_url: "http://127.0.0.1:1".into(),
                ting_app: "ting".into(),
                key: vec![0; 32],
            }),
            stopping: watch::channel(false).1,
            proofs: Arc::default(),
        };
        let (known, unknown) = (access_token(&key, "someone"), access_token(&key, "else"));
        let status = async |token: &str| access_owner(&app, token).await.map_err(|e| e.status);

        let start = std::time::Instant::now();
        for _ in 0..20 {
            assert_eq!(status(&known).await.as_deref(), Ok("someone"));
        }
        assert_eq!(accounts.lock().unwrap().asked, 1);
        // Accounts is down: who is known here goes on, and nobody else is told to sign in again.
        accounts.lock().unwrap().down = true;
        assert_eq!(status(&known).await.as_deref(), Ok("someone"));
        assert_eq!(status(&unknown).await, Err(503));
        assert!(start.elapsed() < REMEMBER, "too slow to tell");
        // It is back, and the sign-in ended meanwhile.
        *accounts.lock().unwrap() = Accounts {
            signed_out: true,
            ..Default::default()
        };
        tokio::time::sleep(REMEMBER).await;
        assert_eq!(status(&known).await, Err(401));
        // A forged token is refused without a question.
        let forged = access_token(&SigningKey::from_bytes(&[8; 32]), "someone");
        assert_eq!(status(&forged).await, Err(401));
        assert_eq!(accounts.lock().unwrap().asked, 1);
        server.abort();
    }
}
#[cfg(test)]
mod sign_in_tests;
