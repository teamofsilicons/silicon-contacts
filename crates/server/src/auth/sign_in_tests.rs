//! The website's sign-in, from `start` to `callback`, against a stand-in for Accounts.
use super::{tests::access_token, *};
use axum::Form;
use ed25519_dalek::SigningKey;
use std::sync::Mutex;

const ALICE: &str = "11111111-1111-4111-8111-111111111111";
const BOB: &str = "22222222-2222-4222-8222-222222222222";
const PAGES: &str = "http://contacts.localhost";

/// Like Accounts: a code works once, and the same key gets the same answer again.
#[derive(Default)]
struct Accounts {
    /// Code: the challenge it was asked for with, and whose it is.
    codes: HashMap<String, (String, String)>,
    /// Key: the request, and its answer once there is one.
    receipts: HashMap<String, (Value, Option<Value>)>,
    /// Access token: whose it is.
    tokens: HashMap<String, String>,
    keys: Vec<String>,
    grants: usize,
    lose_answers: bool,
    delay: Duration,
}
type Shared = Arc<Mutex<Accounts>>;

fn refused(status: StatusCode, code: &str) -> Response {
    (
        status,
        Json(json!({"error":{"code":code,"message":"Refused."}})),
    )
        .into_response()
}
async fn token(State(accounts): State<Shared>, h: HeaderMap, Form(body): Form<Value>) -> Response {
    let key = h["idempotency-key"].to_str().unwrap().to_owned();
    let delay = {
        let mut a = accounts.lock().unwrap();
        a.keys.push(key.clone());
        match a.receipts.get(&key) {
            Some((_, None)) => return refused(StatusCode::CONFLICT, "exchange_in_progress"),
            Some((asked, _)) if *asked != body => {
                return refused(StatusCode::CONFLICT, "idempotency_conflict");
            }
            Some((_, Some(_))) if a.lose_answers => {
                return refused(StatusCode::SERVICE_UNAVAILABLE, "unavailable");
            }
            Some((_, Some(answer))) => return Json(answer.clone()).into_response(),
            None => a.receipts.insert(key.clone(), (body.clone(), None)),
        };
        a.delay
    };
    tokio::time::sleep(delay).await;
    let mut a = accounts.lock().unwrap();
    let verifier = body["code_verifier"].as_str().unwrap();
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier));
    let account = match a.codes.remove(body["code"].as_str().unwrap()) {
        Some((expected, account)) if expected == challenge => account,
        _ => {
            a.receipts.remove(&key);
            return refused(StatusCode::BAD_REQUEST, "invalid_grant");
        }
    };
    let access = access_token(&SigningKey::from_bytes(&[11; 32]), &account);
    a.tokens.insert(access.clone(), account.clone());
    a.grants += 1;
    let answer = json!({
        "access_token": access, "refresh_token": random(), "expires_in": 1800,
        "access_token_expires_at": (chrono::Utc::now() + chrono::Duration::minutes(30)).to_rfc3339(),
        "token_type": "Bearer", "account": profile(&account),
    });
    a.receipts.insert(key, (body, Some(answer.clone())));
    if a.lose_answers {
        return refused(StatusCode::SERVICE_UNAVAILABLE, "unavailable");
    }
    Json(answer).into_response()
}
fn profile(account: &str) -> Value {
    json!({
        "uuid": account, "sub": account, "id": format!("c:{}", &account[..8]),
        "display_name": "Alice Morgan", "kind": "carbon", "timezone": "UTC", "pfp_url": "",
        "status": "active", "membership_id": format!("silicon-contacts:{account}"), "version": 1,
    })
}
async fn introspect(State(accounts): State<Shared>, Form(body): Form<Value>) -> Json<Value> {
    let a = accounts.lock().unwrap();
    Json(match a.tokens.get(body["token"].as_str().unwrap()) {
        Some(account) => json!({
            "active": true, "token_type": "access_token", "client_id": "silicon-contacts",
            "sub": account, "exp": now() + 1800,
        }),
        None => json!({"active":false}),
    })
}
async fn userinfo(State(accounts): State<Shared>, h: HeaderMap) -> Json<Value> {
    Json(profile(
        &accounts.lock().unwrap().tokens[bearer(&h).unwrap()],
    ))
}

/// Copies of Contacts with one database and one Accounts.
struct Site {
    db: PgPool,
    accounts: Shared,
    http: reqwest::Client,
    copies: Vec<String>,
    /// They stop with the test.
    _servers: tokio::task::JoinSet<()>,
}
/// A sign-in that a browser has started and Accounts has approved.
struct Started {
    location: String,
    cookies: Vec<String>,
    state: String,
    /// What the browser asks for when it comes back.
    back: String,
}
impl Started {
    /// `name=value` of its own cookie.
    fn cookie(&self) -> &str {
        pair(&self.cookies[0])
    }
}
impl Site {
    async fn new(copies: usize, backend_url: &str) -> Self {
        let db = std::env::var("CONTACTS_TEST_DATABASE_URL")
            .expect("Set CONTACTS_TEST_DATABASE_URL to a disposable test database");
        assert!(
            db.ends_with("contacts_scheduler_test"),
            "Only the named test database is allowed"
        );
        let db = PgPool::connect(&db).await.unwrap();
        sqlx::migrate!("../../migrations").run(&db).await.unwrap();
        sqlx::query("TRUNCATE oauth_flows,sessions,settings,identities RESTART IDENTITY CASCADE")
            .execute(&db)
            .await
            .unwrap();
        let mut servers = tokio::task::JoinSet::new();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let discovery = json!({
            "issuer": "https://accounts.example.test",
            "authorization_endpoint": format!("{url}/authorize"),
            "token_endpoint": format!("{url}/v1/oauth/token"),
            "jwks_uri": format!("{url}/.well-known/jwks.json"),
        });
        let public = SigningKey::from_bytes(&[11; 32]).verifying_key();
        let keys = json!({"keys":[{
            "kty": "OKP", "crv": "Ed25519", "alg": "EdDSA", "use": "sig", "kid": "k1",
            "x": URL_SAFE_NO_PAD.encode(public.to_bytes()),
        }]});
        let accounts = Shared::default();
        let router = Router::new()
            .route(
                "/.well-known/openid-configuration",
                get(move || async move { Json(discovery) }),
            )
            .route(
                "/.well-known/jwks.json",
                get(move || async move { Json(keys) }),
            )
            .route("/v1/oauth/token", post(token))
            .route("/v1/oauth/introspect", post(introspect))
            .route("/v1/userinfo", get(userinfo))
            .with_state(accounts.clone());
        servers.spawn(async move { axum::serve(listener, router).await.unwrap() });
        let mut addresses = Vec::new();
        for _ in 0..copies {
            let client = AccountsClient::new(&url).unwrap();
            let app = App {
                db: db.clone(),
                checker: TokenChecker::new(client.clone(), "silicon-contacts", "x"),
                accounts: client,
                discovery: Arc::default(),
                http: reqwest::Client::new(),
                config: Arc::new(Config {
                    app_id: "silicon-contacts".into(),
                    app_secret: "x".into(),
                    pages_url: PAGES.into(),
                    backend_url: backend_url.into(),
                    ting_url: "http://127.0.0.1:1".into(),
                    ting_app: "ting".into(),
                    key: vec![7; 32],
                }),
                stopping: watch::channel(false).1,
                proofs: Arc::default(),
            };
            let router = routes(HeaderValue::from_static(PAGES))
                .route("/v1/me", get(me))
                .with_state(app);
            let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
            addresses.push(format!("http://{}", listener.local_addr().unwrap()));
            servers.spawn(async move { axum::serve(listener, router).await.unwrap() });
        }
        let http = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap();
        Self {
            db,
            accounts,
            http,
            copies: addresses,
            _servers: servers,
        }
    }
    async fn get(&self, copy: usize, path: &str, cookies: &str) -> reqwest::Response {
        let url = format!("{}{path}", self.copies[copy]);
        let request = self.http.get(url).header("cookie", cookies);
        request.send().await.unwrap()
    }
    async fn start(&self, path: &str, cookies: &str, account: &str) -> Started {
        let r = self.get(0, path, cookies).await;
        assert_eq!(r.status(), 303);
        let location = r.headers()["location"].to_str().unwrap().to_owned();
        let asked: HashMap<String, String> = url::Url::parse(&location)
            .unwrap()
            .query_pairs()
            .into_owned()
            .collect();
        let (code, state) = (random(), asked["state"].clone());
        self.accounts.lock().unwrap().codes.insert(
            code.clone(),
            (asked["code_challenge"].clone(), account.into()),
        );
        Started {
            location,
            cookies: set(&r),
            back: format!("/auth/callback?code={code}&state={state}"),
            state,
        }
    }
    async fn sessions(&self) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM sessions")
            .fetch_one(&self.db)
            .await
            .unwrap()
    }
    async fn who(&self, session: &str) -> String {
        let r = self.get(0, "/v1/me", session).await;
        assert_eq!(r.status(), 200);
        let me: Value = r.json().await.unwrap();
        me["account"]["uuid"].as_str().unwrap().to_owned()
    }
}
fn set(r: &reqwest::Response) -> Vec<String> {
    let cookies = r.headers().get_all("set-cookie").iter();
    cookies.map(|c| c.to_str().unwrap().to_owned()).collect()
}
fn pair(cookie: &str) -> &str {
    cookie.split(';').next().unwrap()
}
/// The session cookie that this answer hands out.
fn session(r: &reqwest::Response) -> Option<String> {
    let cookies = set(r);
    let found = cookies.iter().find(|c| c.starts_with("sc_session="))?;
    Some(pair(found).to_owned())
}
fn on_the_page(r: &reqwest::Response) {
    assert_eq!(r.status(), 303);
    assert_eq!(r.headers()["location"], format!("{PAGES}/api/signed-in"));
}

#[tokio::test]
async fn a_sign_in_finishes_once() {
    let site = Site::new(1, "http://backend.contacts.localhost").await;
    let started = site.start("/auth/start", "", ALICE).await;
    let r = site.get(0, &started.back, started.cookie()).await;
    on_the_page(&r);
    let mine = session(&r).expect("the first answer signs the browser in");
    let name = started.cookie().split_once('=').unwrap().0;
    // Asked twice, reloaded, reloaded after signing out.
    for cookies in [started.cookie(), &mine, ""] {
        let r = site.get(0, &started.back, cookies).await;
        assert_eq!(session(&r), None, "a finished sign-in signs nobody in");
        on_the_page(&r);
        assert!(set(&r).is_empty());
    }
    assert!(
        set(&r)
            .iter()
            .any(|c| pair(c) == format!("{name}=") && c.contains("Max-Age=0")),
        "the sign-in's own cookie goes"
    );
    assert_eq!(site.who(&mine).await, ALICE);
    assert_eq!(site.sessions().await, 1);
    assert_eq!(site.accounts.lock().unwrap().grants, 1);
    let left: (String, String) = sqlx::query_as("SELECT verifier,session_token FROM oauth_flows")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert_eq!(left, Default::default());
}

#[tokio::test]
async fn the_browser_cookie_is_separate_from_the_state() {
    let site = Site::new(1, "https://backend.contacts.example.test").await;
    let started = site.start("/auth/start", "", ALICE).await;
    let (name, secret) = started.cookie().split_once('=').unwrap();
    assert!(
        !started.location.contains(secret),
        "the cookie's value is in no address"
    );
    assert!(name.starts_with("__Host-"));
    assert_eq!(
        started.cookies[0],
        format!("{name}={secret}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600; Secure")
    );
    let row: String = sqlx::query_scalar("SELECT row_to_json(oauth_flows)::text FROM oauth_flows")
        .fetch_one(&site.db)
        .await
        .unwrap();
    assert!(!row.contains(secret) && row.contains(&hash(secret)));
    let state = &started.state;
    for cookies in [
        String::new(),
        format!("sc_login={state}"),
        format!("{name}={state}"),
        format!("{name}="),
        format!("{name}={}", hash(secret)),
    ] {
        let r = site.get(0, &started.back, &cookies).await;
        assert_eq!(r.status(), 400);
        assert!(set(&r).is_empty());
        assert!(!r.text().await.unwrap().contains(secret));
    }
    assert_eq!(site.accounts.lock().unwrap().grants, 0);
    let r = site.get(0, &started.back, started.cookie()).await;
    on_the_page(&r);
    assert!(session(&r).is_some());
}

#[tokio::test]
async fn two_tabs_sign_in_side_by_side() {
    let site = Site::new(1, "http://backend.contacts.localhost").await;
    let one = site.start("/auth/start", "", ALICE).await;
    let two = site.start("/auth/start", one.cookie(), BOB).await;
    assert_eq!(two.cookies.len(), 1, "the second leaves the first alone");
    let both = format!("{}; {}", one.cookie(), two.cookie());
    let r = site.get(0, &one.back, &both).await;
    let first = session(&r).unwrap();
    let r = site
        .get(0, &two.back, &format!("{}; {first}", two.cookie()))
        .await;
    let second = session(&r).unwrap();
    assert_eq!(site.who(&first).await, ALICE);
    assert_eq!(site.who(&second).await, BOB);
    let r = site.get(0, &one.back, &second).await;
    assert_eq!(session(&r), None, "reloading the first keeps the second");

    // Of many that nobody finishes, the browser keeps the newest three.
    let mut kept: Vec<String> = Vec::new();
    for n in 0..5 {
        let next = site.start("/auth/start", &kept.join("; "), ALICE).await;
        for gone in &next.cookies[1..] {
            assert_eq!(gone.contains("Max-Age=0"), n >= 3);
            assert_eq!(
                pair(gone),
                format!("{}=", kept[0].split_once('=').unwrap().0)
            );
            kept.remove(0);
        }
        kept.push(next.cookie().to_owned());
        assert_eq!(kept.len(), (n + 1).min(3));
    }
}

#[tokio::test]
async fn a_lost_answer_is_asked_for_again() {
    let site = Site::new(1, "http://backend.contacts.localhost").await;
    let started = site.start("/auth/start", "", ALICE).await;
    site.accounts.lock().unwrap().lose_answers = true;
    let r = site.get(0, &started.back, started.cookie()).await;
    assert_eq!(r.status(), 503);
    assert!(set(&r).is_empty());
    assert_eq!(site.sessions().await, 0);
    site.accounts.lock().unwrap().lose_answers = false;
    let r = site.get(0, &started.back, started.cookie()).await;
    on_the_page(&r);
    assert!(session(&r).is_some());
    assert_eq!(site.sessions().await, 1);
    let a = site.accounts.lock().unwrap();
    assert_eq!(a.grants, 1);
    assert!(a.keys.len() > 1 && a.keys.iter().all(|key| *key == a.keys[0]));
}

#[tokio::test]
async fn two_copies_finish_a_sign_in_once() {
    let site = Site::new(2, "http://backend.contacts.localhost").await;
    let started = site.start("/auth/start", "", ALICE).await;
    site.accounts.lock().unwrap().delay = Duration::from_millis(300);
    let (one, two) = tokio::join!(
        site.get(0, &started.back, started.cookie()),
        site.get(1, &started.back, started.cookie()),
    );
    on_the_page(&one);
    on_the_page(&two);
    let sessions: Vec<String> = [&one, &two].into_iter().filter_map(session).collect();
    assert_eq!(sessions.len(), 1, "one of the two answers signs in");
    assert_eq!(site.who(&sessions[0]).await, ALICE);
    assert_eq!(site.sessions().await, 1);
    assert_eq!(site.accounts.lock().unwrap().grants, 1);
}

#[tokio::test]
async fn a_sign_in_from_the_version_before_starts_again() {
    let site = Site::new(1, "http://backend.contacts.localhost").await;
    // What that version writes still fits.
    sqlx::query(
        "INSERT INTO oauth_flows(state_hash,verifier,session_token,created_at) VALUES($1,'x','x',$2)",
    )
    .bind(hash("old"))
    .bind(now())
    .execute(&site.db)
    .await
    .unwrap();
    let r = site
        .get(0, "/auth/callback?code=c&state=old", "sc_login=old")
        .await;
    assert_eq!(r.status(), 400);
    assert!(set(&r).is_empty());
    let answer: Value = r.json().await.unwrap();
    assert_eq!(answer["error"]["code"], "expired_state");
    assert!(site.accounts.lock().unwrap().keys.is_empty());
}

#[tokio::test]
async fn a_sign_in_ends_only_on_the_page() {
    let site = Site::new(1, "http://backend.contacts.localhost").await;
    for to in [
        "https://other.example",
        "//other.example",
        "/%5Cother.example",
    ] {
        let started = site
            .start(&format!("/auth/start?return_to={to}"), "", ALICE)
            .await;
        assert!(!started.location.contains("other.example"));
        let back = format!("{}&return_to={to}", started.back);
        for _ in 0..2 {
            on_the_page(&site.get(0, &back, started.cookie()).await);
        }
    }
}
