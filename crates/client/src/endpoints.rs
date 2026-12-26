//! Every Team of Silicons address the Contacts service and CLI use, and the setting that changes it.
//! Pages a person opens are on `<app>.`, backends on `backend.<app>.`. The website keeps its own
//! list in `web/server/endpoints.ts`.
use crate::{Error, Result};

pub struct Endpoint {
    /// The environment variable that replaces the default.
    pub env: &'static str,
    pub default: &'static str,
}
/// The Contacts website.
pub const CONTACTS: Endpoint = Endpoint {
    env: "SILICON_CONTACTS_URL",
    default: "https://contacts.teamofsilicons.com",
};
/// This service.
pub const CONTACTS_BACKEND: Endpoint = Endpoint {
    env: "SILICON_CONTACTS_BACKEND_URL",
    default: "https://backend.contacts.teamofsilicons.com",
};
/// The sign-in page and the issuer's name are read from here, never built from it.
pub const ACCOUNTS_BACKEND: Endpoint = Endpoint {
    env: "SILICON_ACCOUNTS_BACKEND_URL",
    default: "https://backend.accounts.teamofsilicons.com",
};
pub const TING_BACKEND: Endpoint = Endpoint {
    env: "SILICON_TING_BACKEND_URL",
    default: "https://backend.ting.teamofsilicons.com",
};
impl Endpoint {
    /// The environment's address, else the default.
    pub fn read(&self) -> Result<String> {
        match std::env::var(self.env) {
            Ok(value) => origin(&value),
            Err(_) => Ok(self.default.into()),
        }
    }
}
/// `value` as a bare address such as `https://backend.example.com`. Credentials travel to it, so
/// anything but this computer has to use HTTPS.
pub fn origin(value: &str) -> Result<String> {
    reqwest::Url::parse(value)
        .ok()
        .filter(secure)
        .filter(|url| url.path() == "/" && url.query().is_none() && url.fragment().is_none())
        .filter(|url| url.username().is_empty() && url.password().is_none())
        .map(|url| url.origin().ascii_serialization())
        .ok_or_else(|| {
            Error::local(
                "invalid_url",
                &format!(
                    "Use an address such as https://backend.example.com, without a path. \
                     Only localhost may use http. This is not one: {value}"
                ),
            )
        })
}
/// HTTPS, or plain HTTP that never leaves this computer.
pub fn secure(url: &reqwest::Url) -> bool {
    let local = url.host_str().is_some_and(|host| {
        matches!(host, "localhost" | "127.0.0.1" | "[::1]") || host.ends_with(".localhost")
    });
    url.scheme() == "https" || (url.scheme() == "http" && local)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_https_or_this_computer() {
        for (value, expected) in [
            (
                "https://backend.example.com/",
                "https://backend.example.com",
            ),
            (
                "https://backend.example.com:8443",
                "https://backend.example.com:8443",
            ),
            ("http://127.0.0.1:8798", "http://127.0.0.1:8798"),
            ("http://[::1]:8798", "http://[::1]:8798"),
            (
                "http://backend.contacts.localhost:8798",
                "http://backend.contacts.localhost:8798",
            ),
        ] {
            assert_eq!(origin(value).unwrap(), expected);
        }
        for value in [
            "http://backend.example.com",
            "http://localhost.example.com",
            "http://127.0.0.1.example.com",
            "https://user:pass@backend.example.com",
            "https://backend.example.com/v1",
            "https://backend.example.com/?a=b",
            "mailto:someone",
            "backend.example.com",
            "",
        ] {
            assert!(origin(value).is_err(), "{value}");
        }
        for endpoint in [CONTACTS, CONTACTS_BACKEND, ACCOUNTS_BACKEND, TING_BACKEND] {
            assert_eq!(origin(endpoint.default).unwrap(), endpoint.default);
        }
    }
}
