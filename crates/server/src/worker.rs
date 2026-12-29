use super::*;
use chrono::{Datelike, Timelike};
use silicon_accounts_client::{
    Secret,
    types::{IssueAppVerification, IssueUserVerification},
};
use sqlx::{Postgres, Transaction, postgres::PgRow};
use std::{collections::HashMap, sync::Mutex};
/// For each scope, this app's own proof for Ting and when it ends. None of them is about a person.
pub type Proofs = Mutex<HashMap<String, (Secret, i64)>>;
/// A proof with fewer seconds left than this is not used again.
const PROOF_LEFT: i64 = 60;
/// Every copy runs this. Each waiting notification is taken by one of them, and so is each round of
/// reminders. A copy that has to stop finishes what it started and leaves the rest to the others.
pub async fn run(app: App) {
    let mut catalog = false;
    while !app.stopping() {
        if !catalog {
            match register(&app).await {
                Ok(()) => catalog = true,
                Err(e) => tracing::warn!(code=%e.code,"Ting catalog registration will retry"),
            }
        }
        let turn = turn(&app).await.unwrap_or_else(|e| {
            tracing::warn!(code=%e.code,"Reminder round will retry");
            false
        });
        if turn {
            if let Err(e) = enroll(&app).await {
                tracing::warn!(code=%e.code,"Ting subscription scan will retry");
            }
            if let Err(e) = schedule(&app, chrono::Utc::now()).await {
                tracing::warn!(code=%e.code,"Reminder scheduling will retry");
            }
            // Anyone can start a sign-in; without this, abandoned ones accumulate forever.
            if let Err(e) = sqlx::query("DELETE FROM oauth_flows WHERE created_at<=$1")
                .bind(now() - auth::SIGN_IN_SECONDS)
                .execute(&app.db)
                .await
            {
                tracing::warn!(error=%e,"Expired sign-in cleanup will retry");
            }
        }
        if catalog && let Err(e) = deliver(&app).await {
            tracing::warn!(code=%e.code,"Notification delivery will retry");
        }
        tokio::select! {
            () = tokio::time::sleep(Duration::from_secs(2)) => {}
            () = app.stopped() => {}
        }
    }
}
/// Whether the next round of reminders is this copy's. There is one every 30 seconds, whoever takes it.
async fn turn(app: &App) -> Result<bool> {
    let taken = sqlx::query(
        "INSERT INTO timed_work(name,next_at) VALUES('reminders',now()+interval '30 seconds') \
         ON CONFLICT(name) DO UPDATE SET next_at=excluded.next_at WHERE timed_work.next_at<=now()",
    )
    .execute(&app.db)
    .await?;
    Ok(taken.rows_affected() > 0)
}
/// This app's proof for Ting. Accounts lets a proof be used until it ends, so one serves many calls.
pub(crate) async fn proof(app: &App, scope: &str) -> Result<String> {
    if let Some((token, ends)) = app.proofs.lock().unwrap().get(scope)
        && ends - now() >= PROOF_LEFT
    {
        return Ok(token.expose().into());
    }
    let p = app
        .app()
        .issue_app_verification(
            &IssueAppVerification {
                receiving_app: app.config.ting_app.clone(),
                scopes: vec![scope.into()],
                access_ttl_seconds: Some(300),
            },
            // Never the key of an earlier request: Accounts would answer with that proof again.
            Some(&random()),
        )
        .await?;
    let token = p.proof_token.expose().into();
    if let Some(ends) = p.expires_at {
        let kept = (p.proof_token, ends.unix_timestamp());
        app.proofs.lock().unwrap().insert(scope.into(), kept);
    }
    Ok(token)
}
/// Drops a proof that Ting may have refused, so that the next try asks for a new one.
pub(crate) fn forget(app: &App, scope: &str) {
    app.proofs.lock().unwrap().remove(scope);
}
async fn register(app: &App) -> Result<()> {
    let proof = proof(app, "types.manage").await?;
    for kind in ting::KINDS {
        let r = app
            .http
            .post(format!(
                "{}/v1/apps/{}/types",
                app.config.ting_url, app.config.app_id
            ))
            .bearer_auth(&proof)
            .json(&ting::definition(&app.config.app_id, kind)?)
            .send()
            .await?;
        if !r.status().is_success() {
            forget(app, "types.manage");
            // Ting 0.4 returns 200 for an identical definition. A 409 means a
            // conflicting schema/description and must not be treated as ready.
            return Err(Error::new(
                503,
                "ting_catalog_pending",
                "Ting notification types could not be registered.",
            ));
        }
    }
    Ok(())
}
async fn enroll(app: &App) -> Result<()> {
    let issuer = &app.discovery().await?.issuer;
    let rows = sqlx::query(
        "SELECT DISTINCT ON(s.owner) s.hash,s.owner FROM sessions s \
         LEFT JOIN subscriptions t ON t.owner=s.owner \
         WHERE NOT s.revoked AND s.issuer=$2 AND (t.owner IS NULL OR t.registered_at<$1) \
         ORDER BY s.owner,s.created_at DESC",
    )
    .bind(now() - 3600)
    .bind(issuer)
    .fetch_all(&app.db)
    .await?;
    for r in rows {
        if app.stopping() {
            break;
        }
        let owner: String = r.get("owner");
        let session_hash: String = r.get("hash");
        if let Err(e) = subscribe(app, &owner, &session_hash).await {
            tracing::warn!(code=%e.code,"Ting registration will retry");
        }
    }
    Ok(())
}
async fn subscribe(app: &App, owner: &str, session_hash: &str) -> Result<()> {
    let v = auth::tokens(app, session_hash).await?;
    let token = string(&v, "access_token")?;
    auth::access_actor(app, token, false).await?;
    register_subscription(app, owner, token, false).await
}
pub(crate) async fn register_subscription(
    app: &App,
    owner: &str,
    token: &str,
    interface: bool,
) -> Result<()> {
    let p = app
        .app()
        .issue_user_verification(
            &IssueUserVerification {
                subject_token: token.into(),
                receiving_app: app.config.ting_app.clone(),
                scopes: vec!["subscriptions.register".into()],
                access_ttl_seconds: Some(300),
            },
            Some(&format!("contacts-enroll:{}:{}", hash(token), now() / 120)),
        )
        .await?;
    let r = app
        .http
        .post(format!("{}/v1/subscriptions", app.config.ting_url))
        .bearer_auth(p.proof_token.expose())
        .json(&json!({"app_id":app.config.app_id,"for":owner}))
        .send()
        .await?;
    if !r.status().is_success() {
        return Err(Error::new(
            503,
            "ting_enrollment_pending",
            "Notification subscription is pending.",
        ));
    }
    sqlx::query(
        "INSERT INTO subscriptions(owner,registered_at,interface_enabled) VALUES($1,$2,$3) \
         ON CONFLICT(owner) DO UPDATE SET registered_at=$2, \
         interface_enabled=subscriptions.interface_enabled OR $3",
    )
    .bind(owner)
    .bind(now())
    .bind(interface)
    .execute(&app.db)
    .await?;
    Ok(())
}
pub async fn schedule(app: &App, at: chrono::DateTime<chrono::Utc>) -> Result<()> {
    let owners = sqlx::query(
        "SELECT uuid,timezone FROM identities \
         WHERE EXISTS(SELECT 1 FROM sessions WHERE owner=uuid AND NOT revoked) \
            OR EXISTS(SELECT 1 FROM subscriptions WHERE owner=uuid AND interface_enabled)",
    )
    .fetch_all(&app.db)
    .await?;
    for owner in owners {
        if app.stopping() {
            break;
        }
        let id: String = owner.get("uuid");
        let tz = owner
            .get::<String, _>("timezone")
            .parse::<chrono_tz::Tz>()
            .unwrap_or(chrono_tz::UTC);
        let local = at.with_timezone(&tz);
        let day = local.format("%Y-%m-%d").to_string();
        let mut tx = app.db.begin().await?;
        api::lock(&mut tx, &id).await?;
        if local.hour() >= 20 {
            let first_run = sqlx::query(
                "INSERT INTO schedule_runs(owner,day,kind) VALUES($1,$2,'digest') \
                 ON CONFLICT DO NOTHING",
            )
            .bind(&id)
            .bind(&day)
            .execute(&mut *tx)
            .await?
            .rows_affected()
                > 0;
            if first_run {
                let unread: i64 = sqlx::query_scalar(
                    "SELECT count(*) FROM messages \
                     WHERE recipient=$1 AND read_at IS NULL AND NOT recipient_deleted",
                )
                .bind(&id)
                .fetch_one(&mut *tx)
                .await?;
                if unread > 0 {
                    let body = format!("You have {unread} unread messages.");
                    api::enqueue(
                        &mut tx,
                        &format!("digest:{id}:{day}"),
                        &id,
                        "inbox.unread",
                        &json!({"unread":unread,"body":body,"date":day}),
                        at.timestamp(),
                    )
                    .await?;
                }
            }
        }
        let contacts = sqlx::query(
            "SELECT peer,name,birthday_year FROM contacts \
             WHERE owner=$1 AND birthday_month=$2 AND birthday_day=$3",
        )
        .bind(&id)
        .bind(local.month() as i32)
        .bind(local.day() as i32)
        .fetch_all(&mut *tx)
        .await?;
        for c in contacts {
            let peer: String = c.get("peer");
            let name: String = c.get("name");
            let age = c
                .get::<Option<i32>, _>("birthday_year")
                .map(|y| local.year() - y);
            let body = format!(
                "It's {name}'s birthday today{}.",
                age.map(|n| format!(" ({n})")).unwrap_or_default()
            );
            api::enqueue(
                &mut tx,
                &format!("birthday:{id}:{peer}:{day}"),
                &id,
                "birthday.reminded",
                &json!({"contact":peer,"name":name,"age":age,"body":body,"date":day}),
                at.timestamp(),
            )
            .await?;
        }
        tx.commit().await?;
    }
    Ok(())
}
async fn deliver(app: &App) -> Result<()> {
    for _ in 0..20 {
        if app.stopping() {
            break;
        }
        let mut tx = app.db.begin().await?;
        let Some(row) = sqlx::query(
            "SELECT * FROM outbox WHERE status='pending' AND next_at<=$1 \
             ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
        )
        .bind(now())
        .fetch_optional(&mut *tx)
        .await?
        else {
            break;
        };
        let id: i64 = row.get("id");
        let kind: String = row.get("kind");
        let result = match freeze(app, &mut tx, &row).await {
            Ok(Some(payload)) => {
                tx.commit().await?;
                post(app, &payload, row.get("created_at")).await
            }
            Ok(None) => {
                sqlx::query("UPDATE outbox SET status='suppressed' WHERE id=$1")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
                tx.commit().await?;
                continue;
            }
            // A row that cannot be prepared backs off like a failed send. Returning
            // here instead would retry it first forever and block the whole queue.
            Err(e) => {
                tx.rollback().await?;
                Err(e)
            }
        };
        match result {
            Ok(()) => {
                sqlx::query(
                    "UPDATE outbox SET status='sent',attempts=attempts+1,last_error=NULL \
                     WHERE id=$1",
                )
                .bind(id)
                .execute(&app.db)
                .await?;
            }
            Err(e) => {
                let status = if kind == "message.sent" && e.code == "ting_session_gone" {
                    "expired"
                } else {
                    "pending"
                };
                sqlx::query(
                    "UPDATE outbox SET attempts=attempts+1,\
                     next_at=$2+LEAST(300,(1::bigint << LEAST(attempts,8))),\
                     last_error=$3,status=$4 WHERE id=$1",
                )
                .bind(id)
                .bind(now())
                .bind(e.code)
                .bind(status)
                .execute(&app.db)
                .await?;
            }
        }
    }
    Ok(())
}
/// Applies the recipient's current choices to a queued event and freezes the exact
/// notification to send. `None` means the event is no longer wanted.
async fn freeze(
    app: &App,
    tx: &mut Transaction<'_, Postgres>,
    row: &PgRow,
) -> Result<Option<Value>> {
    let id: i64 = row.get("id");
    let recipient: String = row.get("recipient");
    let kind: String = row.get("kind");
    let key: String = row.get("event_key");
    let mut p: Value = row.get("payload");
    api::lock(tx, &recipient).await?;
    if kind == "message.sent" {
        let deleted: bool = sqlx::query_scalar("SELECT sender_deleted FROM messages WHERE id=$1")
            .bind(string(&p, "message_id")?)
            .fetch_optional(&mut **tx)
            .await?
            .unwrap_or(true);
        if deleted {
            return Ok(None);
        }
    }
    if kind == "message.received" {
        let sender = string(&p, "sender")?;
        let suppress = match api::policy(tx, &recipient, sender).await {
            Ok((_, muted)) => muted,
            Err(e) if e.status == 403 => true,
            Err(e) => return Err(e),
        };
        let deleted: bool =
            sqlx::query_scalar("SELECT recipient_deleted FROM messages WHERE id=$1")
                .bind(string(&p, "message_id")?)
                .fetch_optional(&mut **tx)
                .await?
                .unwrap_or(true);
        if suppress || deleted {
            return Ok(None);
        }
        if p["notification"].is_null() {
            let name: Option<String> =
                sqlx::query_scalar("SELECT name FROM contacts WHERE owner=$1 AND peer=$2")
                    .bind(&recipient)
                    .bind(sender)
                    .fetch_optional(&mut **tx)
                    .await?;
            let public_id: String =
                sqlx::query_scalar("SELECT public_id FROM identities WHERE uuid=$1")
                    .bind(sender)
                    .fetch_one(&mut **tx)
                    .await?;
            p["sender_label"] = json!(name.unwrap_or_else(|| format!("{public_id} (unsaved)")));
        }
    }
    if ting::prepare(app, &kind, &recipient, &key, &mut p)? {
        sqlx::query("UPDATE outbox SET payload=$2 WHERE id=$1")
            .bind(id)
            .bind(&p)
            .execute(&mut **tx)
            .await?;
    }
    // Persist the exact notification before sending, so retries keep Ting's idempotency contract.
    sqlx::query("UPDATE outbox SET next_at=$2 WHERE id=$1")
        .bind(id)
        .bind(now() + 30)
        .execute(&mut **tx)
        .await?;
    Ok(Some(p))
}
/// Hands one frozen notification to Ting.
async fn post(app: &App, p: &Value, created_at: i64) -> Result<()> {
    if let Some(original) = p.get("legacy_notification") {
        if ting::legacy_accepted(app, original).await? {
            return Ok(());
        }
        // The original might have been accepted but no longer appear in
        // history. Never risk replay after its deduplication window.
        if created_at <= now() - 14 * 24 * 60 * 60 + 60 {
            return Err(Error::new(
                503,
                "ting_legacy_review_required",
                "The original Ting receipt may have expired; review before resending.",
            ));
        }
    }
    let proof = proof(app, "tings.send").await?;
    let r = app
        .http
        .post(format!("{}/v1/tings", app.config.ting_url))
        .bearer_auth(proof)
        .json(&p["notification"])
        .send()
        .await?;
    if r.status().is_success() {
        return Ok(());
    }
    let status = r.status().as_u16();
    let body: Value = r.json().await.unwrap_or_default();
    let code = body["error"]["code"]
        .as_str()
        .or_else(|| body["code"].as_str())
        .filter(|code| {
            code.len() <= 80 && code.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
        })
        .map(|code| format!("ting_{code}"))
        .unwrap_or_else(|| "ting_pending".into());
    // Every other refusal is about this one notification, and the proof is still good.
    if status == 401 || code == "ting_permission_denied" {
        forget(app, "tings.send");
    }
    Err(Error::new(
        503,
        &code,
        format!("Ting returned HTTP {status}. Delivery will retry."),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The stand-in numbers its proofs, so each answer shows whether Accounts was asked again.
    #[tokio::test]
    async fn a_proof_serves_many_notifications_until_it_ends_or_is_refused() {
        let asked = Arc::new(Mutex::new(Vec::<(String, Value)>::new()));
        let seen = asked.clone();
        let accounts = Router::new().route(
            "/v1/proofs/app-verification",
            axum::routing::post(move |h: HeaderMap, Json(body): Json<Value>| async move {
                let mut seen = seen.lock().unwrap();
                let key = h["idempotency-key"].to_str().unwrap().to_owned();
                seen.push((key, body));
                let ends = chrono::Utc::now() + chrono::TimeDelta::seconds(300);
                Json(json!({"proof_token":format!("sap_{}", seen.len()),"expires_at":ends}))
            }),
        );
        let ting = Router::new().route(
            "/v1/tings",
            axum::routing::post(|Json(ting): Json<Value>| async move {
                let code = ting["refuse"].as_str().unwrap().to_owned();
                let status = if code.is_empty() { 201 } else { 403 };
                let status = StatusCode::from_u16(status).unwrap();
                (status, Json(json!({"error":{"code":code}})))
            }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let server = axum::serve(listener, accounts.merge(ting));
        let server = tokio::spawn(server.into_future());
        let app = App {
            db: PgPool::connect_lazy("postgres://127.0.0.1:1/unused").unwrap(),
            accounts: AccountsClient::new(&url).unwrap(),
            checker: TokenChecker::new(AccountsClient::new(&url).unwrap(), "", ""),
            discovery: Arc::default(),
            http: reqwest::Client::new(),
            config: Arc::new(Config {
                app_id: "silicon-contacts".into(),
                app_secret: "test".into(),
                pages_url: "http://localhost".into(),
                backend_url: "http://backend.localhost".into(),
                ting_url: url,
                ting_app: "ting".into(),
                key: vec![0; 32],
            }),
            stopping: watch::channel(false).1,
            proofs: Arc::default(),
        };
        let count = || asked.lock().unwrap().len();
        let send = |refuse: &str| {
            let (app, ting) = (app.clone(), json!({"notification":{"refuse":refuse}}));
            async move { post(&app, &ting, now()).await }
        };
        let left = |seconds| {
            let mut proofs = app.proofs.lock().unwrap();
            proofs.get_mut("tings.send").unwrap().1 = now() + seconds;
        };
        for _ in 0..3 {
            send("").await.unwrap();
        }
        assert_eq!(count(), 1);
        // Each scope has its own proof.
        assert_eq!(proof(&app, "tings.read").await.unwrap(), "sap_2");
        assert_eq!(proof(&app, "tings.send").await.unwrap(), "sap_1");
        // It is used again only while it lasts for at least another minute.
        left(PROOF_LEFT + 5);
        assert_eq!(proof(&app, "tings.send").await.unwrap(), "sap_1");
        left(PROOF_LEFT - 1);
        assert_eq!(proof(&app, "tings.send").await.unwrap(), "sap_3");
        // A recipient who does not want it says nothing about the proof. A refused proof is not used again.
        assert!(send("recipient_not_registered").await.is_err());
        assert_eq!(proof(&app, "tings.send").await.unwrap(), "sap_3");
        assert!(send("permission_denied").await.is_err());
        assert_eq!(proof(&app, "tings.send").await.unwrap(), "sap_4");
        assert_eq!(proof(&app, "tings.read").await.unwrap(), "sap_2");
        let asked = asked.lock().unwrap();
        let keys = asked.iter().map(|(key, _)| key);
        assert_eq!(keys.collect::<std::collections::HashSet<_>>().len(), 4);
        assert_eq!(asked[0].1["receiving_app"], "ting");
        assert_eq!(asked[0].1["scopes"], json!(["tings.send"]));
        server.abort();
    }
    #[tokio::test]
    async fn reminders_obey_local_dates_and_are_idempotent() {
        let url = std::env::var("CONTACTS_TEST_DATABASE_URL")
            .expect("Set CONTACTS_TEST_DATABASE_URL to a disposable test database");
        assert!(
            url.ends_with("contacts_scheduler_test"),
            "Only the named test database is allowed"
        );
        let db = PgPool::connect(&url).await.unwrap();
        sqlx::migrate!("../../migrations").run(&db).await.unwrap();
        sqlx::query("TRUNCATE operations,outbox,schedule_runs,subscriptions,oauth_flows,sessions,photos,messages,relationships,contacts,settings,identities RESTART IDENTITY CASCADE").execute(&db).await.unwrap();
        let app = App {
            db,
            accounts: AccountsClient::new("http://127.0.0.1:8797").unwrap(),
            checker: TokenChecker::new(
                AccountsClient::new("http://127.0.0.1:8797").unwrap(),
                "",
                "",
            ),
            discovery: Arc::default(),
            http: reqwest::Client::new(),
            config: Arc::new(Config {
                app_id: "silicon-contacts".into(),
                app_secret: "test".into(),
                pages_url: "http://localhost".into(),
                backend_url: "http://backend.localhost".into(),
                ting_url: "http://127.0.0.1:8797".into(),
                ting_app: "ting".into(),
                key: vec![0; 32],
            }),
            stopping: watch::channel(false).1,
            proofs: Arc::default(),
        };
        for (id, tz) in [
            ("owner", "Asia/Kolkata"),
            ("peer", "UTC"),
            ("new-york", "America/New_York"),
        ] {
            auth::identity(
                &app,
                &json!({"uuid":id,"id":format!("si:{id}"),"timezone":tz}),
            )
            .await
            .unwrap();
        }
        sqlx::query("INSERT INTO sessions(hash,owner,tokens,created_at,expires_at,issuer) VALUES('owner','owner','test',0,0,'test')").execute(&app.db).await.unwrap();
        // The New York owner uses Contacts only through an interface.
        sqlx::query("INSERT INTO subscriptions(owner,registered_at,interface_enabled) VALUES('new-york',0,true)").execute(&app.db).await.unwrap();
        sqlx::query("INSERT INTO contacts(owner,peer,name,birthday_month,birthday_day,birthday_year,created_at,updated_at) VALUES('owner','peer','Buddy',11,6,2000,0,0)").execute(&app.db).await.unwrap();
        let at = |s: &str| {
            chrono::DateTime::parse_from_rfc3339(s)
                .unwrap()
                .with_timezone(&chrono::Utc)
        };
        schedule(&app, at("2026-11-05T18:29:59Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>("SELECT count(*) FROM outbox")
                .fetch_one(&app.db)
                .await
                .unwrap(),
            0
        );
        schedule(&app, at("2026-11-05T18:30:00Z")).await.unwrap();
        let p: Value =
            sqlx::query_scalar("SELECT payload FROM outbox WHERE kind='birthday.reminded'")
                .fetch_one(&app.db)
                .await
                .unwrap();
        assert_eq!(p["age"], 26);
        assert_eq!(p["body"], "It's Buddy's birthday today (26).");
        sqlx::query("INSERT INTO messages(id,sender,recipient,body,created_at) VALUES('one','peer','owner','hello',0),('two','peer','new-york','hello',0)").execute(&app.db).await.unwrap();
        schedule(&app, at("2026-11-06T14:29:59Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE kind='inbox.unread' AND recipient='owner'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            0
        );
        schedule(&app, at("2026-11-06T14:30:00Z")).await.unwrap();
        schedule(&app, at("2026-11-06T14:30:01Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE kind='inbox.unread' AND recipient='owner'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            1
        );
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE kind='birthday.reminded'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            1
        );
        // Read inboxes do not produce the next day's daily notification.
        sqlx::query("UPDATE messages SET read_at=1 WHERE recipient='owner'")
            .execute(&app.db)
            .await
            .unwrap();
        schedule(&app, at("2026-11-07T14:30:00Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE kind='inbox.unread' AND recipient='owner'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            1
        );
        // Midnight without a birth year: no invented age.
        sqlx::query("UPDATE contacts SET birthday_year=NULL")
            .execute(&app.db)
            .await
            .unwrap();
        schedule(&app, at("2027-11-05T18:30:00Z")).await.unwrap();
        let p: Value = sqlx::query_scalar(
            "SELECT payload FROM outbox WHERE event_key='birthday:owner:peer:2027-11-06'",
        )
        .fetch_one(&app.db)
        .await
        .unwrap();
        assert!(p["age"].is_null());
        assert_eq!(p["body"], "It's Buddy's birthday today.");
        // 20:00 after US daylight saving ends is 01:00 UTC, not the summer offset.
        schedule(&app, at("2026-11-02T00:59:59Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE event_key='digest:new-york:2026-11-01'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            0
        );
        schedule(&app, at("2026-11-02T01:00:00Z")).await.unwrap();
        schedule(&app, at("2026-11-02T01:00:00Z")).await.unwrap();
        assert_eq!(
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM outbox WHERE event_key='digest:new-york:2026-11-01'"
            )
            .fetch_one(&app.db)
            .await
            .unwrap(),
            1
        );
    }
}
