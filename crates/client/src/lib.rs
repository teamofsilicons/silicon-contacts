//! Stateless client for Silicon Contacts. Authenticated methods use the caller's session
//! or an Accounts user-verification proof. The client never stores credentials.
pub mod endpoints;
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
impl Error {
    fn local(code: &str, message: &str) -> Self {
        Self {
            status: 0,
            code: code.into(),
            message: message.into(),
        }
    }
}
pub type Result<T> = std::result::Result<T, Error>;
#[derive(Clone)]
pub struct Client {
    http: reqwest::Client,
    url: reqwest::Url,
    authorization: Option<String>,
}
impl Client {
    pub fn new(url: &str) -> Result<Self> {
        let url = endpoints::origin(url)?;
        Ok(Self {
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(30))
                .build()
                .map_err(network)?,
            url: url.parse().expect("an address that was just checked"),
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
            return Err(Error::local(
                "invalid_path",
                "Use an absolute API path on this Contacts server.",
            ));
        }
        let url = self
            .url
            .join(path)
            .map_err(|_| Error::local("invalid_path", "Invalid API path."))?;
        let method = reqwest::Method::from_bytes(method.as_bytes())
            .map_err(|_| Error::local("invalid_method", "Invalid HTTP method."))?;
        let mut r = self.http.request(method, url);
        if let Some(v) = body {
            r = r.json(&v)
        }
        if let Some(k) = key {
            r = r.header("idempotency-key", k)
        }
        self.execute(r).await?.json().await.map_err(network)
    }
    /// Sends with the caller's credential and turns any HTTP error into [`Error`].
    async fn execute(&self, mut request: reqwest::RequestBuilder) -> Result<reqwest::Response> {
        if let Some(auth) = &self.authorization {
            request = request.header("authorization", auth);
        }
        let response = request.send().await.map_err(network)?;
        let status = response.status().as_u16();
        if status < 400 {
            return Ok(response);
        }
        // Rejected input and proxies answer in plain text, not the JSON error shape.
        let text = response.text().await.unwrap_or_default();
        let value: Value = serde_json::from_str(&text).unwrap_or_default();
        let plain = text.trim();
        Err(Error {
            status,
            code: value["error"]["code"]
                .as_str()
                .unwrap_or("request_failed")
                .into(),
            message: value["error"]["message"]
                .as_str()
                .or((!plain.is_empty() && !plain.starts_with('<')).then_some(plain))
                .unwrap_or("Request failed. Please retry.")
                .chars()
                .take(300)
                .collect(),
        })
    }
    /// The path of one item: `id` becomes a single percent-encoded segment, so an ID
    /// containing `../`, `?` or `#` can never address a different endpoint.
    fn item(&self, collection: &str, id: &str) -> String {
        let mut url = self.url.join(collection).unwrap();
        url.path_segments_mut().unwrap().pop_if_empty().push(id);
        url.path().into()
    }
    pub async fn login(&self, slt: &str) -> Result<Value> {
        self.request("POST", "/v1/auth/slt", Some(json!({"slt":slt})), None)
            .await
    }
    /// Upload a private contact picture. PNG, JPEG and WebP are supported, up to 5 MB.
    pub async fn upload_photo(&self, bytes: Vec<u8>) -> Result<Value> {
        let request = self
            .http
            .post(self.url.join("/v1/photos").unwrap())
            .multipart(reqwest::multipart::Form::new().part(
                "file",
                reqwest::multipart::Part::bytes(bytes).file_name("contact-photo"),
            ));
        self.execute(request).await?.json().await.map_err(network)
    }
    /// Download one of the caller's pictures as PNG bytes.
    pub async fn photo(&self, id: &str) -> Result<Vec<u8>> {
        let url = self.url.join(&self.item("/v1/photos/", id)).unwrap();
        let response = self.execute(self.http.get(url)).await?;
        Ok(response.bytes().await.map_err(network)?.to_vec())
    }
    pub async fn me(&self) -> Result<Value> {
        self.request("GET", "/v1/me", None, None).await
    }
    /// Resolve a c:id, si:id or UUID to its account.
    pub async fn lookup(&self, id: &str) -> Result<Value> {
        let mut url = self.url.join("/v1/lookup").unwrap();
        url.query_pairs_mut().append_pair("q", id);
        let query = url.query().unwrap_or_default();
        self.request("GET", &format!("/v1/lookup?{query}"), None, None)
            .await
    }
    /// Any number of people at once, by c:id, si:id or UUID: who they are, the saved contact, and whether
    /// they are muted or blocked. The answers have the order of `ids`; one that cannot be found has an
    /// `error` instead. Asks once for every 100 IDs.
    pub async fn lookup_many(&self, ids: &[String]) -> Result<Value> {
        let mut items = Vec::with_capacity(ids.len());
        for ids in ids.chunks(100) {
            let v = self
                .request("POST", "/v1/lookup", Some(json!({"ids":ids})), None)
                .await?;
            items.extend(v["items"].as_array().cloned().unwrap_or_default());
        }
        Ok(json!({"items":items}))
    }
    pub async fn contacts(&self) -> Result<Value> {
        self.all("/v1/contacts").await
    }
    pub async fn contact(&self, id: &str) -> Result<Value> {
        self.request("GET", &self.item("/v1/contacts/", id), None, None)
            .await
    }
    /// Remove a saved contact by its account UUID.
    pub async fn remove_contact(&self, uuid: &str) -> Result<Value> {
        self.request("DELETE", &self.item("/v1/contacts/", uuid), None, None)
            .await
    }
    /// Delete the caller's copy of a message.
    pub async fn delete_message(&self, id: &str) -> Result<Value> {
        self.request("DELETE", &self.item("/v1/messages/", id), None, None)
            .await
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
        self.request(
            "PUT",
            &self.item("/v1/relationships/", id),
            Some(json!({"muted":muted,"blocked":blocked})),
            None,
        )
        .await
    }
}
fn network(_: reqwest::Error) -> Error {
    Error::local(
        "connection_failed",
        "Contacts could not be reached. Retry with the same idempotency key.",
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ids_cannot_address_other_endpoints() {
        let client = Client::new("https://contacts.example").unwrap();
        assert_eq!(
            client.item("/v1/messages/", "../contacts/a?b#c"),
            "/v1/messages/..%2Fcontacts%2Fa%3Fb%23c"
        );
        assert_eq!(
            client.item("/v1/contacts/", "c:alice"),
            "/v1/contacts/c:alice"
        );
        // A bare parent reference is dropped, leaving the collection itself.
        assert_eq!(client.item("/v1/messages/", ".."), "/v1/messages");
        assert!(Client::new("http://contacts.example").is_err());
    }
}
