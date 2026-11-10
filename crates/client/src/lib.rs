//! Stateless client for Silicon Contacts. Authenticated methods use the caller's session
//! or an Accounts user-verification proof. The client never stores credentials.
use serde_json::{Value, json};
#[derive(Debug)]
pub struct Error {
    pub status: u16,
    pub code: String,
    pub message: String,
}
impl std::fmt::Display for Error {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.message)
    }
}
impl std::error::Error for Error {}
pub type Result<T> = std::result::Result<T, Error>;
#[derive(Clone)]
pub struct Client {
    http: reqwest::Client,
    url: reqwest::Url,
    authorization: Option<String>,
}
impl Client {
    pub fn new(url: &str) -> Result<Self> {
        Ok(Self {
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(30))
                .build()
                .map_err(network)?,
            url: reqwest::Url::parse(url).map_err(|_| Error {
                status: 0,
                code: "invalid_url".into(),
                message: "Enter an absolute Contacts API URL.".into(),
            })?,
            authorization: None,
        })
    }
    pub fn session(mut self, token: &str) -> Self {
        self.authorization = Some(format!("Bearer {token}"));
        self
    }
    pub fn proof(mut self, token: &str) -> Self {
        self.authorization = Some(format!("Proof {token}"));
        self
    }
    pub async fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
        key: Option<&str>,
    ) -> Result<Value> {
        if !path.starts_with('/') || path.starts_with("//") || path.contains('\\') {
            return Err(Error {
                status: 0,
                code: "invalid_path".into(),
                message: "Use an absolute API path on this Contacts server.".into(),
            });
        }
        let url = self.url.join(path).map_err(|_| Error {
            status: 0,
            code: "invalid_path".into(),
            message: "Invalid API path.".into(),
        })?;
        let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|_| Error {
            status: 0,
            code: "invalid_method".into(),
            message: "Invalid HTTP method.".into(),
        })?;
        let mut r = self.http.request(method, url);
        if let Some(auth) = &self.authorization {
            r = r.header("authorization", auth)
        }
        if let Some(v) = body {
            r = r.json(&v)
        }
        if let Some(k) = key {
            r = r.header("idempotency-key", k)
        }
        let response = r.send().await.map_err(network)?;
        let status = response.status().as_u16();
        let value: Value = response.json().await.map_err(network)?;
        if status >= 400 {
            return Err(Error {
                status,
                code: value["error"]["code"]
                    .as_str()
                    .unwrap_or("request_failed")
                    .into(),
                message: value["error"]["message"]
                    .as_str()
                    .unwrap_or("Request failed. Please retry.")
                    .into(),
            });
        }
        Ok(value)
    }
    pub async fn login(&self, slt: &str) -> Result<Value> {
        self.request("POST", "/v1/auth/slt", Some(json!({"slt":slt})), None)
            .await
    }
    /// Upload a private contact picture. PNG, JPEG and WebP are supported, up to 5 MB.
    pub async fn upload_photo(&self, bytes: Vec<u8>) -> Result<Value> {
        let mut request = self
            .http
            .post(self.url.join("/v1/photos").unwrap())
            .multipart(reqwest::multipart::Form::new().part(
                "file",
                reqwest::multipart::Part::bytes(bytes).file_name("contact-photo"),
            ));
        if let Some(auth) = &self.authorization {
            request = request.header("authorization", auth);
        }
        let response = request.send().await.map_err(network)?;
        let status = response.status().as_u16();
        let value: Value = response.json().await.map_err(network)?;
        if status >= 400 {
            return Err(response_error(status, &value));
        }
        Ok(value)
    }
    /// Download one of the caller's pictures as PNG bytes.
    pub async fn photo(&self, id: &str) -> Result<Vec<u8>> {
        let mut url = self.url.join("/v1/photos/").unwrap();
        url.path_segments_mut().unwrap().pop_if_empty().push(id);
        let mut request = self.http.get(url);
        if let Some(auth) = &self.authorization {
            request = request.header("authorization", auth);
        }
        let response = request.send().await.map_err(network)?;
        let status = response.status().as_u16();
        if status >= 400 {
            let value: Value = response.json().await.map_err(network)?;
            return Err(response_error(status, &value));
        }
        Ok(response.bytes().await.map_err(network)?.to_vec())
    }
    pub async fn me(&self) -> Result<Value> {
        self.request("GET", "/v1/me", None, None).await
    }
    pub async fn contacts(&self) -> Result<Value> {
        self.all("/v1/contacts").await
    }
    pub async fn messages(&self) -> Result<Value> {
        self.all("/v1/messages").await
    }
    async fn all(&self, path: &str) -> Result<Value> {
        let mut items = Vec::new();
        let mut offset = 0;
        let mut unread = 0;
        loop {
            let v = self
                .request(
                    "GET",
                    &format!("{path}?limit=200&offset={offset}"),
                    None,
                    None,
                )
                .await?;
            let page = v["items"].as_array().cloned().unwrap_or_default();
            let n = page.len();
            items.extend(page);
            offset += n;
            unread = v["unread"].as_u64().unwrap_or(unread);
            if n == 0 || offset as u64 >= v["total"].as_u64().unwrap_or(0) {
                break;
            }
        }
        Ok(json!({"items":items,"total":offset,"unread":unread}))
    }
    pub async fn save(&self, contact: Value) -> Result<Value> {
        self.request("POST", "/v1/contacts", Some(contact), None)
            .await
    }
    pub async fn send(&self, to: &str, body: &str, key: &str) -> Result<Value> {
        self.send_with_session(to, body, key, None).await
    }
    /// Optionally send an acceptance confirmation to the caller's Ting session.
    /// Recipient delivery remains account-wide. Replays retain the first target.
    pub async fn send_with_session(
        &self,
        to: &str,
        body: &str,
        key: &str,
        session_id: Option<&str>,
    ) -> Result<Value> {
        let mut request = json!({"to":to,"body":body});
        if let Some(session_id) = session_id {
            request["session_id"] = session_id.into();
        }
        self.request("POST", "/v1/messages", Some(request), Some(key))
            .await
    }
    pub async fn read(&self, ids: &[String], all: bool) -> Result<Value> {
        self.request(
            "POST",
            "/v1/messages/read",
            Some(json!({"ids":ids,"all":all})),
            None,
        )
        .await
    }
    pub async fn relationship(
        &self,
        id: &str,
        muted: Option<bool>,
        blocked: Option<bool>,
    ) -> Result<Value> {
        let mut path = self.url.join("/v1/relationships/").unwrap();
        path.path_segments_mut().unwrap().pop_if_empty().push(id);
        self.request(
            "PUT",
            path.path(),
            Some(json!({"muted":muted,"blocked":blocked})),
            None,
        )
        .await
    }
}
fn response_error(status: u16, value: &Value) -> Error {
    Error {
        status,
        code: value["error"]["code"]
            .as_str()
            .unwrap_or("request_failed")
            .into(),
        message: value["error"]["message"]
            .as_str()
            .unwrap_or("Request failed. Please retry.")
            .into(),
    }
}
fn network(_: reqwest::Error) -> Error {
    Error {
        status: 0,
        code: "connection_failed".into(),
        message: "Contacts could not be reached. Retry with the same idempotency key.".into(),
    }
}
