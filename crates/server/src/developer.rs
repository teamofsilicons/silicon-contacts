//! Explicit, revocable first-party developer address-book connection.
//! Developer tokens never authorize Contacts messages, relationships or settings.
use super::*;
use axum::extract::State;
pub fn routes() -> Router<App> {
    Router::new()
        .route(
            "/v1/integrations/developer/connection",
            get(connection).post(connect).delete(disconnect),
        )
        .route("/v1/integrations/developer/lookup", get(lookup))
}
pub async fn actor(app: &App, h: &HeaderMap, connected: bool) -> Result<auth::Actor> {
    let token = h
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Developer "))
        .filter(|t| !t.is_empty() && t.len() <= 16_384)
        .ok_or_else(|| {
            Error::new(
                401,
                "developer_session_required",
                "Use a current developer portal sign-in.",
            )
        })?;
    let info = tokio::time::timeout(
        std::time::Duration::from_secs(10),
        app.accounts.as_app("developer", "").userinfo(token),
    )
    .await
    .map_err(|_| {
        Error::new(
            503,
            "accounts_unavailable",
            "Accounts could not verify the developer sign-in.",
        )
    })??;
    let value = serde_json::to_value(&info).map_err(|_| internal())?;
    let uuid = &info.account.uuid;
    if value["sub"].as_str() != Some(uuid)
        || value["membership_id"].as_str() != Some(format!("developer:{uuid}").as_str())
    {
        return Err(Error::new(
            401,
            "developer_session_required",
            "The token must be issued to the developer portal.",
        ));
    }
    let profile = serde_json::to_value(&info.account).map_err(|_| internal())?;
    auth::identity(app, &profile).await?;
    if connected
        && !sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS(SELECT 1 FROM developer_connections WHERE owner=$1)",
        )
        .bind(uuid)
        .fetch_one(&app.db)
        .await?
    {
        return Err(Error::new(
            403,
            "contacts_connection_required",
            "Connect Silicon Contacts to use your address book in the developer portal.",
        ));
    }
    Ok(auth::Actor {
        uuid: uuid.clone(),
        profile,
    })
}
async fn connection(axum::extract::State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    let a = actor(&app, &h, false).await?;
    let connected: bool =
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM developer_connections WHERE owner=$1)")
            .bind(a.uuid)
            .fetch_one(&app.db)
            .await?;
    Ok(Json(
        json!({"connected":connected,"scopes":["contacts.read","contacts.write"]}),
    ))
}
async fn connect(State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    let a = actor(&app, &h, false).await?;
    sqlx::query("INSERT INTO developer_connections(owner,connected_at) VALUES($1,$2) ON CONFLICT DO NOTHING").bind(a.uuid).bind(now()).execute(&app.db).await?;
    Ok(Json(json!({"connected":true})))
}
async fn disconnect(State(app): State<App>, h: HeaderMap) -> Result<Json<Value>> {
    let a = actor(&app, &h, false).await?;
    sqlx::query("DELETE FROM developer_connections WHERE owner=$1")
        .bind(a.uuid)
        .execute(&app.db)
        .await?;
    Ok(Json(json!({"connected":false})))
}
async fn lookup(
    State(app): State<App>,
    h: HeaderMap,
    axum::extract::Query(q): axum::extract::Query<std::collections::BTreeMap<String, String>>,
) -> Result<Json<Value>> {
    actor(&app, &h, false).await?;
    Ok(Json(
        auth::resolve(&app, q.get("q").map(String::as_str).unwrap_or("")).await?,
    ))
}

/// Whether the developer portal asks, which may not see who is muted or blocked.
pub fn connection_used(headers: &HeaderMap) -> bool {
    headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.starts_with("Developer "))
}
pub fn deny_relationships(headers: &HeaderMap) -> Result<()> {
    if connection_used(headers) {
        return Err(Error::new(
            403,
            "insufficient_scope",
            "The developer connection cannot manage relationship settings.",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    async fn developer_contacts_connection_is_scoped_and_revocable() -> anyhow::Result<()> {
        let Ok(database) = std::env::var("CONTACTS_TEST_DATABASE_URL") else {
            return Ok(());
        };
        let db = PgPool::connect(&database).await?;
        sqlx::migrate!("../../migrations").run(&db).await?;
        let owner = uuid::Uuid::new_v4().to_string();
        let peer = uuid::Uuid::new_v4().to_string();
        let accounts=Router::new().route("/v1/userinfo",get(|h:HeaderMap|async move{
       let token=h.get("authorization").and_then(|v|v.to_str().ok()).unwrap_or("").trim_start_matches("Bearer ");
       let (aud,id)=token.split_once(':').unwrap_or(("wrong",""));
       Json(json!({"uuid":id,"sub":id,"id":"c:contact-owner","kind":"carbon","display_name":"Owner","membership_id":format!("{aud}:{id}")}))
    })).route("/v1/accounts/{id}",get(|axum::extract::Path(id):axum::extract::Path<String>|async move{
       Json(json!({"uuid":id,"id":"si:contact-peer","kind":"silicon","status":"active","display_name":"Peer","pfp_url":"https://example.test/avatar.png"}))
    }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let accounts_url = format!("http://{}", listener.local_addr()?);
        let upstream = tokio::spawn(async move { axum::serve(listener, accounts).await.unwrap() });
        let app = App {
            db: db.clone(),
            accounts: AccountsClient::new(&accounts_url)?,
            checker: TokenChecker::new(AccountsClient::new(&accounts_url)?, "", ""),
            discovery: Arc::default(),
            http: reqwest::Client::new(),
            config: Arc::new(Config {
                app_id: "silicon-contacts".into(),
                app_secret: "fixture".into(),
                pages_url: "http://localhost".into(),
                backend_url: "http://backend.localhost".into(),
                ting_url: "http://127.0.0.1:1".into(),
                ting_app: "silicon-contacts".into(),
                key: vec![7; 32],
            }),
            stopping: watch::channel(false).1,
            proofs: Arc::default(),
        };
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}", listener.local_addr()?);
        let server = tokio::spawn(async move {
            axum::serve(listener, routes().merge(api::routes()).with_state(app))
                .await
                .unwrap()
        });
        let http = reqwest::Client::new();
        let auth = format!("Developer developer:{owner}");
        let root = format!("{url}/v1/integrations/developer");
        assert_eq!(
            http.get(format!("{url}/v1/contacts"))
                .header("authorization", &auth)
                .send()
                .await?
                .status(),
            403
        );
        assert_eq!(
            http.get(format!("{root}/lookup?q={peer}"))
                .header("authorization", &auth)
                .send()
                .await?
                .status(),
            200
        );
        assert_eq!(
            http.post(format!("{root}/connection"))
                .header(
                    "authorization",
                    format!("Developer silicon-contacts:{owner}")
                )
                .send()
                .await?
                .status(),
            401
        );
        assert_eq!(
            http.post(format!("{root}/connection"))
                .header("authorization", &auth)
                .send()
                .await?
                .status(),
            200
        );
        let response=http.post(format!("{url}/v1/contacts")).header("authorization",&auth).json(&json!({"id":peer,"name":"My trusted assistant","trust":230,"note":"Keep this note","email":"local@example.test"})).send().await?;
        assert!(response.status().is_success(), "{}", response.text().await?);
        let list: Value = http
            .get(format!("{url}/v1/contacts"))
            .header("authorization", &auth)
            .send()
            .await?
            .json()
            .await?;
        assert_eq!(list["items"][0]["name"], "My trusted assistant");
        assert_eq!(list["items"][0]["trust"], 230);
        assert_eq!(list["items"][0]["account"]["uuid"], peer);
        let count: i64 =
            sqlx::query_scalar("SELECT count(*) FROM contacts WHERE owner=$1 AND peer=$2")
                .bind(&owner)
                .bind(&peer)
                .fetch_one(&db)
                .await?;
        assert_eq!(count, 1);
        for path in ["messages", "settings", "relationships"] {
            assert_eq!(
                http.get(format!("{url}/v1/{path}"))
                    .header("authorization", &auth)
                    .send()
                    .await?
                    .status(),
                403
            );
        }
        assert_eq!(
            http.delete(format!("{root}/connection"))
                .header("authorization", &auth)
                .send()
                .await?
                .status(),
            200
        );
        assert_eq!(
            http.get(format!("{url}/v1/contacts"))
                .header("authorization", &auth)
                .send()
                .await?
                .status(),
            403
        );
        let count: i64 = sqlx::query_scalar("SELECT count(*) FROM contacts WHERE owner=$1")
            .bind(&owner)
            .fetch_one(&db)
            .await?;
        assert_eq!(count, 1);
        // Unique fixtures remain in this disposable database for inspection.
        server.abort();
        upstream.abort();
        Ok(())
    }
}
