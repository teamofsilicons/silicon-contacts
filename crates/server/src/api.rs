use super::*;
use axum::{
    extract::{Multipart, Path, Query, State},
    routing::{post, put},
};
use chrono::{Datelike, NaiveDate};
use serde::Deserialize;
use sqlx::{Postgres, Transaction, postgres::PgRow};
use std::collections::{HashMap, HashSet};
/// A big picture takes much memory while it is opened, so a copy opens one at a time.
static PHOTO: tokio::sync::Semaphore = tokio::sync::Semaphore::const_new(1);
/// How long a listed name and picture stand before Accounts is asked again. All people who use Contacts
/// share the 600 accounts a minute that Contacts may ask about.
const PROFILE_SECONDS: i64 = 600;
/// The most people one `POST /v1/lookup` asks for.
const PEOPLE: usize = 100;
pub fn routes() -> Router<App> {
    Router::new()
        .route("/v1/lookup", get(lookup).post(people))
        .route("/v1/contacts", get(contacts).post(save_contact))
        .route(
            "/v1/contacts/{id}",
            get(contact).put(update_contact).delete(remove_contact),
        )
        .route("/v1/relationships", get(relationships))
        .route("/v1/relationships/{id}", put(relationship))
        .route("/v1/settings", get(settings).patch(set_settings))
        .route("/v1/messages", get(messages).post(send))
        .route("/v1/conversations", get(conversations))
        .route("/v1/messages/read", post(read))
        .route("/v1/messages/{id}", axum::routing::delete(delete_message))
        .route("/v1/photos", post(upload_photo))
        .route("/v1/photos/{id}", get(photo))
}
// Each page query shares its filter with its count, so the two cannot drift apart.
// Macros keep every statement a compile-time literal; no SQL is assembled at run time.
macro_rules! contact_select {
    () => {
        "SELECT c.*,i.profile,i.updated_at refreshed_at,COALESCE(r.muted,false) muted,COALESCE(r.blocked,false) blocked \
         FROM contacts c JOIN identities i ON i.uuid=c.peer \
         LEFT JOIN relationships r ON r.owner=c.owner AND r.peer=c.peer WHERE "
    };
}
macro_rules! contact_filter {
    () => {
        "c.owner=$1 AND (c.name ILIKE $2 OR i.public_id ILIKE $2) \
         AND ($3::text IS NULL OR i.profile->>'kind'=$3) AND ($4::smallint IS NULL OR c.trust=$4)"
    };
}
macro_rules! message_peer {
    () => {
        "CASE WHEN m.sender=$1 THEN m.recipient ELSE m.sender END"
    };
}
macro_rules! message_filter {
    () => {
        concat!(
            "((m.recipient=$1 AND NOT m.recipient_deleted AND $2<>'sent') \
             OR (m.sender=$1 AND NOT m.sender_deleted AND $2<>'inbox')) \
             AND ($3::text IS NULL OR (",
            message_peer!(),
            ")=$3)"
        )
    };
}
macro_rules! own_messages {
    () => {
        "WITH own AS (SELECT id,position,CASE WHEN sender=$1 THEN recipient ELSE sender END peer,\
         recipient=$1 AND read_at IS NULL unread FROM messages \
         WHERE (recipient=$1 AND NOT recipient_deleted) OR (sender=$1 AND NOT sender_deleted)) "
    };
}
#[derive(Deserialize, Default)]
struct List {
    #[serde(default)]
    offset: i64,
    limit: Option<i64>,
    q: Option<String>,
    kind: Option<silicon_accounts_client::types::AccountKind>,
    trust: Option<u8>,
    peer: Option<String>,
    #[serde(rename = "box")]
    box_: Option<String>,
}
fn paging(q: &List) -> Result<(i64, i64)> {
    if q.offset < 0 {
        return Err(Error::new(
            422,
            "invalid_page",
            "Offset must be zero or higher.",
        ));
    }
    Ok((q.limit.unwrap_or(100).clamp(1, 200), q.offset))
}
pub async fn lock(tx: &mut Transaction<'_, Postgres>, id: &str) -> Result<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
        .bind(id)
        .execute(&mut **tx)
        .await?;
    Ok(())
}
async fn lookup(
    State(app): State<App>,
    h: HeaderMap,
    Query(q): Query<List>,
) -> Result<Json<Value>> {
    auth::actor(&app, &h, "contacts.read").await?;
    Ok(Json(
        auth::resolve(&app, q.q.as_deref().unwrap_or("")).await?,
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct People {
    ids: Vec<String>,
}
/// Up to 100 people in one call: who each of them is, what the caller saved about them, and whether they
/// are muted or blocked. The answers have the order of the IDs, and one that cannot be found fails alone.
/// As in lists, the name of a UUID can be ten minutes old. A `c:id` or `si:id` can move to another
/// account, so Accounts is always asked who has it now.
async fn people(
    State(app): State<App>,
    h: HeaderMap,
    Json(People { ids }): Json<People>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.read").await?;
    if !(1..=PEOPLE).contains(&ids.len()) {
        return Err(Error::new(
            422,
            "invalid_ids",
            "List between 1 and 100 IDs.",
        ));
    }
    let ids: Vec<&str> = ids.iter().map(|id| id.trim()).collect();
    let remembered: HashMap<String, Value> =
        sqlx::query("SELECT uuid,profile FROM identities WHERE uuid=ANY($1) AND updated_at>$2")
            .bind(&ids)
            .bind(now() - PROFILE_SECONDS)
            .fetch_all(&app.db)
            .await?
            .iter()
            .map(|r| (r.get("uuid"), saved_profile(r)))
            .collect();
    let unknown: Vec<&str> = ids
        .iter()
        .copied()
        .filter(|id| !remembered.contains_key(*id))
        .collect();
    let mut asked = auth::resolve_many(&app, &unknown).await?.into_iter();
    let found: Vec<Result<Value>> = ids
        .iter()
        .map(|id| match remembered.get(*id) {
            Some(profile) => Ok(profile.clone()),
            None => {
                let answer = asked.next().unwrap_or_else(|| Err(internal()))?;
                Ok(auth::public_profile(&answer))
            }
        })
        .collect();
    let uuids: Vec<&str> = found
        .iter()
        .flatten()
        .filter_map(|account| account["uuid"].as_str())
        .collect();
    let saved: HashMap<String, Value> =
        sqlx::query(concat!(contact_select!(), "c.owner=$1 AND c.peer=ANY($2)"))
            .bind(&a.uuid)
            .bind(&uuids)
            .fetch_all(&app.db)
            .await?
            .iter()
            .map(|r| (r.get("peer"), contact_json(&h, r)))
            .collect();
    let rules: HashMap<String, (bool, bool)> = if developer::connection_used(&h) {
        HashMap::new()
    } else {
        sqlx::query("SELECT peer,muted,blocked FROM relationships WHERE owner=$1 AND peer=ANY($2)")
            .bind(&a.uuid)
            .bind(&uuids)
            .fetch_all(&app.db)
            .await?
            .iter()
            .map(|r| (r.get("peer"), (r.get("muted"), r.get("blocked"))))
            .collect()
    };
    let items: Vec<Value> = ids
        .iter()
        .zip(found)
        .map(|(id, account)| match account {
            Ok(account) => {
                let uuid = account["uuid"].as_str().unwrap_or_default();
                let contact = saved.get(uuid);
                let mut item = json!({"query":id,"account":account,"contact":contact});
                if !developer::connection_used(&h) {
                    let (muted, blocked) = rules.get(uuid).copied().unwrap_or_default();
                    item["muted"] = muted.into();
                    item["blocked"] = blocked.into();
                }
                item
            }
            Err(e) => json!({"query":id,"error":{"code":e.code,"message":e.message}}),
        })
        .collect();
    Ok(Json(json!({"items":items})))
}

/// Asks Accounts about the listed accounts that it was not asked about in the last ten minutes.
/// One that cannot be refreshed is left out, and keeps its saved profile.
async fn refreshed(app: &App, rows: &[PgRow]) -> HashMap<String, Value> {
    let stale: HashSet<String> = rows
        .iter()
        .filter(|r| r.get::<i64, _>("refreshed_at") < now() - PROFILE_SECONDS)
        .filter_map(|r| Some(r.get::<Value, _>("profile")["uuid"].as_str()?.to_owned()))
        .collect();
    if stale.is_empty() {
        return HashMap::new();
    }
    let stale: Vec<&str> = stale.iter().map(String::as_str).collect();
    let found = auth::resolve_many(app, &stale).await.unwrap_or_default();
    stale
        .iter()
        .zip(found)
        .filter_map(|(uuid, profile)| Some((uuid.to_string(), profile.ok()?)))
        .collect()
}
/// Photos uploaded to Accounts moved to its backend address. A profile keeps the old link until it is
/// saved again, which the mute and block list and closed accounts never do. Other links stay.
fn moved_photo(mut profile: Value) -> Value {
    let moved = profile["pfp_url"]
        .as_str()
        .and_then(|link| link.strip_prefix("https://accounts.teamofsilicons.com/v1/photos/"))
        .map(|photo| format!("{}/v1/photos/{photo}", endpoints::ACCOUNTS_BACKEND.default));
    if let Some(link) = moved {
        profile["pfp_url"] = link.into();
    }
    profile
}
fn saved_profile(r: &PgRow) -> Value {
    moved_photo(r.get("profile"))
}
fn profile(r: &PgRow, refreshed: &HashMap<String, Value>) -> Value {
    let saved = saved_profile(r);
    saved["uuid"]
        .as_str()
        .and_then(|uuid| refreshed.get(uuid).cloned())
        .unwrap_or(saved)
}
/// One saved contact. The developer portal does not learn who is muted or blocked.
fn contact_json(h: &HeaderMap, r: &PgRow) -> Value {
    let mut contact = json!({
        "uuid": r.get::<String, _>("peer"),
        "account": saved_profile(r),
        "name": r.get::<String, _>("name"),
        "note": r.get::<String, _>("note"),
        "photo_id": r.get::<Option<String>, _>("photo_id"),
        "phone": r.get::<String, _>("phone"),
        "email": r.get::<String, _>("email"),
        "birthday_month": r.get::<Option<i32>, _>("birthday_month"),
        "birthday_day": r.get::<Option<i32>, _>("birthday_day"),
        "birthday_year": r.get::<Option<i32>, _>("birthday_year"),
        "trust": r.get::<i16, _>("trust"),
    });
    if !developer::connection_used(h) {
        contact["muted"] = r.get::<bool, _>("muted").into();
        contact["blocked"] = r.get::<bool, _>("blocked").into();
    }
    contact
}
async fn contacts(
    State(app): State<App>,
    h: HeaderMap,
    Query(q): Query<List>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.read").await?;
    let (limit, offset) = paging(&q)?;
    let search = format!("%{}%", q.q.as_deref().unwrap_or(""));
    let kind = q.kind.map(|kind| kind.as_str());
    let trust = q.trust.map(i16::from);
    let rows = sqlx::query(concat!(
        contact_select!(),
        contact_filter!(),
        " ORDER BY lower(c.name),c.peer LIMIT $5 OFFSET $6"
    ))
    .bind(&a.uuid)
    .bind(&search)
    .bind(kind)
    .bind(trust)
    .bind(limit)
    .bind(offset)
    .fetch_all(&app.db)
    .await?;
    let total: i64 = sqlx::query_scalar(concat!(
        "SELECT count(*) FROM contacts c JOIN identities i ON i.uuid=c.peer WHERE ",
        contact_filter!()
    ))
    .bind(&a.uuid)
    .bind(&search)
    .bind(kind)
    .bind(trust)
    .fetch_one(&app.db)
    .await?;
    let current = refreshed(&app, &rows).await;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            let mut v = contact_json(&h, r);
            v["account"] = profile(r, &current);
            v
        })
        .collect();
    Ok(Json(
        json!({"items":items,"total":total,"offset":offset,"limit":limit}),
    ))
}
async fn get_contact(app: &App, h: &HeaderMap, owner: &str, peer: &str) -> Result<Value> {
    let row = sqlx::query(concat!(contact_select!(), "c.owner=$1 AND c.peer=$2"))
        .bind(owner)
        .bind(peer)
        .fetch_optional(&app.db)
        .await?
        .ok_or_else(contact_not_found)?;
    Ok(contact_json(h, &row))
}
fn contact_not_found() -> Error {
    Error::new(
        404,
        "contact_not_found",
        "This account is not in your contacts.",
    )
}
async fn contact(
    State(app): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.read").await?;
    let p = auth::resolve(&app, &id).await?;
    Ok(Json(
        get_contact(&app, &h, &a.uuid, string(&p, "uuid")?).await?,
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ContactInput {
    id: Option<String>,
    name: String,
    #[serde(default)]
    note: String,
    photo_id: Option<String>,
    #[serde(default)]
    phone: String,
    #[serde(default)]
    email: String,
    birthday_month: Option<i32>,
    birthday_day: Option<i32>,
    birthday_year: Option<i32>,
    trust: Option<u8>,
}
/// Whether a text has more Unicode characters than that, however many bytes each of them takes.
fn longer(text: &str, characters: usize) -> bool {
    text.chars().nth(characters).is_some()
}
fn validate(c: &ContactInput) -> Result<()> {
    if c.name.trim().is_empty()
        || longer(&c.name, 200)
        || longer(&c.note, 10_000)
        || longer(&c.phone, 100)
        || longer(&c.email, 320)
    {
        return Err(Error::new(
            422,
            "invalid_contact",
            "A name is required (up to 200 characters). Keep notes under 10,000 characters.",
        ));
    }
    if c.trust == Some(0) {
        return Err(Error::new(
            422,
            "invalid_trust",
            "Saved contacts have trust from 1 to 255. Zero means not saved.",
        ));
    }
    match (c.birthday_month, c.birthday_day, c.birthday_year) {
        (None, None, None) => {}
        (Some(m), Some(d), y)
            if (1..=12).contains(&m)
                && (1..=31).contains(&d)
                && y.is_none_or(|y| (1..=chrono::Utc::now().year()).contains(&y))
                && NaiveDate::from_ymd_opt(y.unwrap_or(2000), m as u32, d as u32).is_some() => {}
        _ => {
            return Err(Error::new(
                422,
                "invalid_birthday",
                "Enter a valid month and day, with an optional birth year.",
            ));
        }
    };
    Ok(())
}
async fn save_contact(
    State(app): State<App>,
    h: HeaderMap,
    Json(c): Json<ContactInput>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.write").await?;
    let id =
        c.id.as_deref()
            .ok_or_else(|| Error::new(422, "id_required", "Choose a c:id or si:id."))?;
    let peer = auth::resolve(&app, id).await?;
    save(&app, &h, &a.uuid, string(&peer, "uuid")?, &c).await
}
async fn update_contact(
    State(app): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(c): Json<ContactInput>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.write").await?;
    let peer = auth::resolve(&app, &id).await?;
    save(&app, &h, &a.uuid, string(&peer, "uuid")?, &c).await
}
async fn save(
    app: &App,
    h: &HeaderMap,
    owner: &str,
    peer: &str,
    c: &ContactInput,
) -> Result<Json<Value>> {
    validate(c)?;
    if owner == peer {
        return Err(Error::new(
            422,
            "self_contact",
            "Choose another Carbon or Silicon.",
        ));
    }
    if let Some(photo) = &c.photo_id {
        let valid: bool =
            sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM photos WHERE id=$1 AND owner=$2)")
                .bind(photo)
                .bind(owner)
                .fetch_one(&app.db)
                .await?;
        if !valid {
            return Err(Error::new(
                422,
                "invalid_photo",
                "Upload a profile picture in your account first.",
            ));
        }
    }
    let mut tx = app.db.begin().await?;
    lock(&mut tx, owner).await?;
    sqlx::query(
        "INSERT INTO contacts(owner,peer,name,note,photo_id,phone,email,\
         birthday_month,birthday_day,birthday_year,trust,created_at,updated_at) \
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) \
         ON CONFLICT(owner,peer) DO UPDATE SET name=$3,note=$4,photo_id=$5,phone=$6,email=$7,\
         birthday_month=$8,birthday_day=$9,birthday_year=$10,trust=$11,updated_at=$12",
    )
    .bind(owner)
    .bind(peer)
    .bind(c.name.trim())
    .bind(&c.note)
    .bind(&c.photo_id)
    .bind(&c.phone)
    .bind(&c.email)
    .bind(c.birthday_month)
    .bind(c.birthday_day)
    .bind(c.birthday_year)
    .bind(i16::from(c.trust.unwrap_or(1)))
    .bind(now())
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(get_contact(app, h, owner, peer).await?))
}
async fn remove_contact(
    State(app): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.write").await?;
    let mut tx = app.db.begin().await?;
    lock(&mut tx, &a.uuid).await?;
    let removed = sqlx::query("DELETE FROM contacts WHERE owner=$1 AND peer=$2")
        .bind(&a.uuid)
        .bind(id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    tx.commit().await?;
    // The path is a UUID, never resolved: contacts of deleted accounts stay removable.
    // A current c:id or si:id matches nothing, and must not look like a removal.
    if removed == 0 {
        return Err(contact_not_found());
    }
    Ok(Json(json!({"deleted":true})))
}
async fn relationships(State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    developer::deny_relationships(&h)?;
    let a = auth::actor(&app, &h, "contacts.read").await?;
    let rows = sqlx::query(
        "SELECT r.*,i.profile,c.name FROM relationships r JOIN identities i ON i.uuid=r.peer \
         LEFT JOIN contacts c ON c.owner=r.owner AND c.peer=r.peer \
         WHERE r.owner=$1 AND (r.muted OR r.blocked) ORDER BY i.public_id",
    )
    .bind(&a.uuid)
    .fetch_all(&app.db)
    .await?;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "uuid": r.get::<String, _>("peer"),
                "account": saved_profile(r),
                "name": r.get::<Option<String>, _>("name"),
                "muted": r.get::<bool, _>("muted"),
                "blocked": r.get::<bool, _>("blocked"),
            })
        })
        .collect();
    Ok(Json(json!({"items":items})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Relationship {
    muted: Option<bool>,
    blocked: Option<bool>,
}
async fn relationship(
    State(app): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
    Json(v): Json<Relationship>,
) -> Result<Json<Value>> {
    developer::deny_relationships(&h)?;
    let a = auth::actor(&app, &h, "contacts.write").await?;
    let p = auth::resolve(&app, &id).await?;
    let peer = string(&p, "uuid")?;
    if peer == a.uuid {
        return Err(Error::new(
            422,
            "self_contact",
            "Choose another Carbon or Silicon.",
        ));
    }
    let mut tx = app.db.begin().await?;
    lock(&mut tx, &a.uuid).await?;
    sqlx::query(
        "INSERT INTO relationships(owner,peer,muted,blocked) \
         VALUES($1,$2,COALESCE($3,false),COALESCE($4,false)) \
         ON CONFLICT(owner,peer) DO UPDATE SET \
         muted=COALESCE($3,relationships.muted),blocked=COALESCE($4,relationships.blocked)",
    )
    .bind(&a.uuid)
    .bind(peer)
    .bind(v.muted)
    .bind(v.blocked)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"updated":true})))
}
async fn settings(State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "settings.read").await?;
    let r = sqlx::query(
        "SELECT s.*,i.timezone FROM settings s JOIN identities i ON i.uuid=s.owner WHERE owner=$1",
    )
    .bind(&a.uuid)
    .fetch_one(&app.db)
    .await?;
    Ok(Json(json!({
        "mute_unknown": r.get::<bool, _>("mute_unknown"),
        "block_unknown": r.get::<bool, _>("block_unknown"),
        "timezone": r.get::<String, _>("timezone"),
    })))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Settings {
    mute_unknown: Option<bool>,
    block_unknown: Option<bool>,
}
async fn set_settings(
    State(app): State<App>,
    h: HeaderMap,
    Json(v): Json<Settings>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "settings.write").await?;
    let mut tx = app.db.begin().await?;
    lock(&mut tx, &a.uuid).await?;
    sqlx::query(
        "UPDATE settings SET mute_unknown=COALESCE($2,mute_unknown),\
         block_unknown=COALESCE($3,block_unknown) WHERE owner=$1",
    )
    .bind(&a.uuid)
    .bind(v.mute_unknown)
    .bind(v.block_unknown)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(json!({"updated":true})))
}
pub async fn policy(
    tx: &mut Transaction<'_, Postgres>,
    owner: &str,
    peer: &str,
) -> Result<(bool, bool)> {
    let row = sqlx::query(
        "SELECT s.mute_unknown,s.block_unknown,\
         EXISTS(SELECT 1 FROM contacts WHERE owner=$1 AND peer=$2) saved,\
         COALESCE(r.muted,false) muted,COALESCE(r.blocked,false) blocked \
         FROM settings s LEFT JOIN relationships r ON r.owner=s.owner AND r.peer=$2 \
         WHERE s.owner=$1",
    )
    .bind(owner)
    .bind(peer)
    .fetch_one(&mut **tx)
    .await?;
    let saved = row.get::<bool, _>("saved");
    let blocked = row.get::<bool, _>("blocked");
    if blocked {
        return Err(Error::new(
            403,
            "contact_blocked",
            "You can't contact this ID.",
        ));
    }
    if !saved && row.get::<bool, _>("block_unknown") {
        return Err(Error::new(
            403,
            "non_contacts_disallowed",
            "This carbon/silicon doesn't accept messages from non contacts. Ask them to add you to contact first.",
        ));
    }
    Ok((
        saved,
        row.get::<bool, _>("muted") || (!saved && row.get::<bool, _>("mute_unknown")),
    ))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Send {
    to: String,
    body: String,
    session_id: Option<String>,
}
async fn send(State(app): State<App>, h: HeaderMap, Json(v): Json<Send>) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "messages.write").await?;
    if v.body.trim().is_empty() || longer(&v.body, 10_000) {
        return Err(Error::new(
            422,
            "invalid_message",
            "Write a message between 1 and 10,000 characters.",
        ));
    }
    if v.session_id.as_ref().is_some_and(|id| {
        id.is_empty()
            || id.len() > 255
            || !id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'-'))
    }) {
        return Err(Error::new(
            422,
            "invalid_session_id",
            "Supply the initiating Ting receiver session ID.",
        ));
    }
    let key = h
        .get("idempotency-key")
        .and_then(|x| x.to_str().ok())
        .filter(|x| !x.is_empty() && x.len() <= 200)
        .ok_or_else(|| {
            Error::new(
                422,
                "idempotency_key_required",
                "Supply an Idempotency-Key so retrying sends the message only once.",
            )
        })?;
    let peer = auth::resolve(&app, &v.to).await?;
    let recipient = string(&peer, "uuid")?;
    if recipient == a.uuid {
        return Err(Error::new(
            422,
            "self_message",
            "Choose another Carbon or Silicon.",
        ));
    }
    let fingerprint = hash(&json!({"to":recipient,"body":v.body}).to_string());
    let mut tx = app.db.begin().await?;
    let mut locks = vec![a.uuid.as_str(), recipient];
    locks.sort();
    for id in locks {
        lock(&mut tx, id).await?
    }
    if let Some(row) =
        sqlx::query("SELECT fingerprint,response FROM operations WHERE owner=$1 AND key=$2")
            .bind(&a.uuid)
            .bind(key)
            .fetch_optional(&mut *tx)
            .await?
    {
        if row.get::<String, _>("fingerprint") != fingerprint {
            return Err(Error::new(
                409,
                "idempotency_conflict",
                "This key was used for a different message.",
            ));
        }
        return Ok(Json(row.get("response")));
    }
    let (_, muted) = policy(&mut tx, recipient, &a.uuid).await?;
    let id = uuid::Uuid::new_v4().to_string();
    let time = now();
    sqlx::query("INSERT INTO messages(id,sender,recipient,body,created_at) VALUES($1,$2,$3,$4,$5)")
        .bind(&id)
        .bind(&a.uuid)
        .bind(recipient)
        .bind(&v.body)
        .bind(time)
        .execute(&mut *tx)
        .await?;
    if !muted {
        enqueue(
            &mut tx,
            &format!("message:{id}"),
            recipient,
            "message.received",
            &json!({"message_id":id,"sender":a.uuid,"body":v.body}),
            time,
        )
        .await?
    }
    let mut response = json!({
        "id": id,
        "sender": a.uuid,
        "recipient": recipient,
        "body": v.body,
        "created_at": time,
        "read_at": null,
        "notification": if muted { "muted" } else { "pending" },
    });
    if let Some(session_id) = v.session_id {
        // Feedback is independent of recipient delivery. The account is always
        // the authenticated sender; Ting verifies that it owns this session.
        let confirmation = json!({
            "message_id": id,
            "recipient": recipient,
            "status": "accepted",
            "session_id": session_id,
        });
        enqueue(
            &mut tx,
            &format!("message-sent:{id}"),
            &a.uuid,
            "message.sent",
            &confirmation,
            time,
        )
        .await?;
        response["confirmation_session_id"] = session_id.into();
    }
    sqlx::query(
        "INSERT INTO operations(owner,key,fingerprint,response,created_at) VALUES($1,$2,$3,$4,$5)",
    )
    .bind(&a.uuid)
    .bind(key)
    .bind(fingerprint)
    .bind(&response)
    .bind(time)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(response))
}
pub async fn enqueue(
    tx: &mut Transaction<'_, Postgres>,
    key: &str,
    to: &str,
    kind: &str,
    payload: &Value,
    at: i64,
) -> Result<()> {
    sqlx::query(
        "INSERT INTO outbox(event_key,recipient,kind,payload,created_at) VALUES($1,$2,$3,$4,$5) \
         ON CONFLICT(event_key) DO NOTHING",
    )
    .bind(key)
    .bind(to)
    .bind(kind)
    .bind(payload)
    .bind(at)
    .execute(&mut **tx)
    .await?;
    Ok(())
}
async fn messages(
    State(app): State<App>,
    h: HeaderMap,
    Query(q): Query<List>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "messages.read").await?;
    let (limit, offset) = paging(&q)?;
    let mailbox = q.box_.as_deref().unwrap_or("all");
    let rows = sqlx::query(concat!(
        "SELECT m.*,i.profile,i.updated_at refreshed_at,c.name,COALESCE(r.muted,false) muted,COALESCE(r.blocked,false) blocked \
         FROM messages m JOIN identities i ON i.uuid=",
        message_peer!(),
        " LEFT JOIN contacts c ON c.owner=$1 AND c.peer=i.uuid \
         LEFT JOIN relationships r ON r.owner=$1 AND r.peer=i.uuid WHERE ",
        message_filter!(),
        " ORDER BY m.position DESC LIMIT $4 OFFSET $5"
    ))
    .bind(&a.uuid)
    .bind(mailbox)
    .bind(&q.peer)
    .bind(limit)
    .bind(offset)
    .fetch_all(&app.db)
    .await?;
    let total: i64 = sqlx::query_scalar(concat!(
        "SELECT count(*) FROM messages m WHERE ",
        message_filter!()
    ))
    .bind(&a.uuid)
    .bind(mailbox)
    .bind(&q.peer)
    .fetch_one(&app.db)
    .await?;
    let unread: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM messages \
         WHERE recipient=$1 AND read_at IS NULL AND NOT recipient_deleted",
    )
    .bind(&a.uuid)
    .fetch_one(&app.db)
    .await?;
    let current = refreshed(&app, &rows).await;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "id": r.get::<String, _>("id"),
                "sender": r.get::<String, _>("sender"),
                "recipient": r.get::<String, _>("recipient"),
                "body": r.get::<String, _>("body"),
                "created_at": r.get::<i64, _>("created_at"),
                "read_at": r.get::<Option<i64>, _>("read_at"),
                "peer": profile(r, &current),
                "name": r.get::<Option<String>, _>("name"),
                "muted": r.get::<bool, _>("muted"),
                "blocked": r.get::<bool, _>("blocked"),
            })
        })
        .collect();
    Ok(Json(
        json!({"items":items,"total":total,"unread":unread,"offset":offset,"limit":limit}),
    ))
}
/// The inbox: each account's latest message and unread count, without the history behind them.
async fn conversations(
    State(app): State<App>,
    h: HeaderMap,
    Query(q): Query<List>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "messages.read").await?;
    let (limit, offset) = paging(&q)?;
    let rows = sqlx::query(concat!(
        own_messages!(),
        "SELECT l.unread,m.id,m.sender,left(m.body,200) body,m.created_at,\
         i.profile,i.updated_at refreshed_at,c.name,c.photo_id,\
         COALESCE(r.muted,false) muted,COALESCE(r.blocked,false) blocked \
         FROM (SELECT peer,count(*) FILTER (WHERE unread) unread,\
         (array_agg(id ORDER BY position DESC))[1] id FROM own GROUP BY peer) l \
         JOIN messages m ON m.id=l.id JOIN identities i ON i.uuid=l.peer \
         LEFT JOIN contacts c ON c.owner=$1 AND c.peer=l.peer \
         LEFT JOIN relationships r ON r.owner=$1 AND r.peer=l.peer \
         ORDER BY m.position DESC LIMIT $2 OFFSET $3"
    ))
    .bind(&a.uuid)
    .bind(limit)
    .bind(offset)
    .fetch_all(&app.db)
    .await?;
    let counts = sqlx::query(concat!(
        own_messages!(),
        "SELECT count(DISTINCT peer) total,count(*) FILTER (WHERE unread) unread FROM own"
    ))
    .bind(&a.uuid)
    .fetch_one(&app.db)
    .await?;
    let current = refreshed(&app, &rows).await;
    let items: Vec<Value> = rows
        .iter()
        .map(|r| {
            json!({
                "peer": profile(r, &current),
                "name": r.get::<Option<String>, _>("name"),
                "photo_id": r.get::<Option<String>, _>("photo_id"),
                "muted": r.get::<bool, _>("muted"),
                "blocked": r.get::<bool, _>("blocked"),
                "unread": r.get::<i64, _>("unread"),
                "message": {
                    "id": r.get::<String, _>("id"),
                    "sender": r.get::<String, _>("sender"),
                    "body": r.get::<String, _>("body"),
                    "created_at": r.get::<i64, _>("created_at"),
                },
            })
        })
        .collect();
    Ok(Json(json!({
        "items": items,
        "total": counts.get::<i64, _>("total"),
        "unread": counts.get::<i64, _>("unread"),
        "offset": offset,
        "limit": limit,
    })))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Read {
    #[serde(default)]
    all: bool,
    #[serde(default)]
    ids: Vec<String>,
}
async fn read(State(app): State<App>, h: HeaderMap, Json(v): Json<Read>) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "messages.write").await?;
    if v.ids.len() > 1000 {
        return Err(Error::new(
            422,
            "too_many_messages",
            "Mark at most 1,000 messages or use all.",
        ));
    }
    let result = sqlx::query(
        "UPDATE messages SET read_at=$2 WHERE recipient=$1 AND NOT recipient_deleted \
         AND read_at IS NULL AND ($3 OR id=ANY($4))",
    )
    .bind(&a.uuid)
    .bind(now())
    .bind(v.all)
    .bind(v.ids)
    .execute(&app.db)
    .await?;
    Ok(Json(json!({"marked_read":result.rows_affected()})))
}
async fn delete_message(
    State(app): State<App>,
    h: HeaderMap,
    Path(id): Path<String>,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "messages.write").await?;
    let result = sqlx::query(
        "UPDATE messages SET sender_deleted=sender_deleted OR sender=$1,\
         recipient_deleted=recipient_deleted OR recipient=$1 \
         WHERE id=$2 AND (sender=$1 OR recipient=$1)",
    )
    .bind(&a.uuid)
    .bind(id)
    .execute(&app.db)
    .await?;
    if result.rows_affected() == 0 {
        return Err(Error::new(
            404,
            "message_not_found",
            "This message is not in your history.",
        ));
    }
    Ok(Json(json!({"deleted":true})))
}
async fn upload_photo(
    State(app): State<App>,
    h: HeaderMap,
    mut upload: Multipart,
) -> Result<Json<Value>> {
    let a = auth::actor(&app, &h, "contacts.write").await?;
    let field = upload
        .next_field()
        .await
        .map_err(|_| Error::new(422, "invalid_upload", "Choose an image under 5 MB."))?
        .ok_or_else(|| Error::new(422, "photo_required", "Choose a photo."))?;
    let bytes = field
        .bytes()
        .await
        .map_err(|_| Error::new(422, "invalid_upload", "The image could not be read."))?;
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(Error::new(
            413,
            "image_too_large",
            "Choose an image under 5 MB.",
        ));
    }
    let turn = PHOTO.acquire().await.map_err(|_| internal())?;
    // Decoding is CPU-bound and can allocate a full-size bitmap: keep it off the async workers.
    let data = tokio::task::spawn_blocking(move || {
        let _until_closed = turn; // Also when the sender has gone away meanwhile.
        let mut reader = image::ImageReader::new(std::io::Cursor::new(bytes))
            .with_guessed_format()
            .map_err(|_| internal())?;
        let mut limits = image::Limits::default();
        limits.max_image_width = Some(8192);
        limits.max_image_height = Some(8192);
        reader.limits(limits);
        let image = reader
            .decode()
            .map_err(|_| Error::new(422, "invalid_image", "Choose a PNG, JPEG or WebP image."))?
            .thumbnail(512, 512);
        let mut data = std::io::Cursor::new(Vec::new());
        image
            .write_to(&mut data, image::ImageFormat::Png)
            .map_err(|_| internal())?;
        Ok::<_, Error>(data.into_inner())
    })
    .await
    .map_err(|_| internal())??;
    let id = uuid::Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO photos(id,owner,data,created_at) VALUES($1,$2,$3,$4)")
        .bind(&id)
        .bind(&a.uuid)
        .bind(data)
        .bind(now())
        .execute(&app.db)
        .await?;
    Ok(Json(json!({"id":id,"url":format!("/v1/photos/{id}")})))
}
async fn photo(State(app): State<App>, h: HeaderMap, Path(id): Path<String>) -> Result<Response> {
    let a = auth::actor(&app, &h, "contacts.read").await?;
    let bytes: Vec<u8> = sqlx::query_scalar("SELECT data FROM photos WHERE id=$1 AND owner=$2")
        .bind(id)
        .bind(&a.uuid)
        .fetch_optional(&app.db)
        .await?
        .ok_or_else(|| Error::new(404, "photo_not_found", "Photo not found."))?;
    // A photo's ID never gets another picture, so its owner's browser keeps it for a day.
    Ok((
        [
            ("content-type", "image/png"),
            ("cache-control", "private, max-age=86400, immutable"),
            ("vary", "cookie, authorization"),
        ],
        bytes,
    )
        .into_response())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_uploaded_accounts_photos_get_the_new_address() {
        let old = "https://accounts.teamofsilicons.com";
        for (saved, shown) in [
            (
                json!(format!("{old}/v1/photos/a.png?v=2")),
                json!("https://backend.accounts.teamofsilicons.com/v1/photos/a.png?v=2"),
            ),
            (
                json!(format!("{old}/other/a.png")),
                json!(format!("{old}/other/a.png")),
            ),
            (
                json!("https://example.test/v1/photos/a.png"),
                json!("https://example.test/v1/photos/a.png"),
            ),
            (json!(""), json!("")),
            (json!(null), json!(null)),
        ] {
            let profile = moved_photo(json!({"uuid":"a","pfp_url":saved}));
            assert_eq!(profile, json!({"uuid":"a","pfp_url":shown}));
        }
        assert_eq!(moved_photo(json!({"uuid":"a"})), json!({"uuid":"a"}));
    }
}
